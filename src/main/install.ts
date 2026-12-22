// Installs yt-dlp, FFmpeg and Deno into the app's own data folder. Only runs when the user clicks "Instalar",
// only talks to the projects' official GitHub releases, and keeps nothing whose SHA-256 doesn't match the
// checksum file published with the release.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { hashFromSums } from '../shared/update';
import type { InstallState, ToolName } from '../shared/types';
import { logger } from './logger';

interface Source {
  label: string;
  base: string;
  file: string;
  sums: string;
  /** the wanted files inside the zip; none = the download is the program itself */
  pick?: RegExp;
  exe: string;
}

export const SOURCES: Record<ToolName, Source> = {
  ytdlp: { label: 'yt-dlp', base: 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/', file: 'yt-dlp.exe', sums: 'SHA2-256SUMS', exe: 'yt-dlp.exe' },
  // the "shared" build has the same features in half the size: small programs plus DLLs
  ffmpeg: { label: 'FFmpeg', base: 'https://github.com/yt-dlp/FFmpeg-Builds/releases/latest/download/', file: 'ffmpeg-master-latest-win64-gpl-shared.zip', sums: 'checksums.sha256', pick: /[\\/]bin[\\/](ffmpeg\.exe|ffprobe\.exe|[^\\/]+\.dll)$/i, exe: 'ffmpeg.exe' },
  deno: { label: 'Deno', base: 'https://github.com/denoland/deno/releases/latest/download/', file: 'deno-x86_64-pc-windows-msvc.zip', sums: 'deno-x86_64-pc-windows-msvc.zip.sha256sum', pick: /(^|[\\/])deno\.exe$/i, exe: 'deno.exe' },
};

/** Deno publishes the output of PowerShell's Get-FileHash instead of a sha256sum file. */
export function expectedHash(text: string, file: string): string | undefined {
  const listed = hashFromSums(text, file);
  if (listed) return listed;
  const hash = /^Hash\s*:\s*([0-9a-f]{64})\s*$/im.exec(text)?.[1];
  const from = /^Path\s*:\s*(.+?)\s*$/im.exec(text)?.[1];
  return hash && from?.split(/[\\/]/).pop() === file ? hash.toLowerCase() : undefined;
}

class UserError extends Error {}
const STALL_MS = 30_000;
const allowedHost = (h: string) => h === 'github.com' || h.endsWith('.githubusercontent.com');

export class ToolInstaller {
  state: InstallState = { status: 'idle' };
  private abort: AbortController | null = null;

  /** `sources` is replaced only by the tests. */
  constructor(private dir: string, private emit: (s: InstallState) => void, private sources = SOURCES, private testOrigin?: string) {}

  private set(patch: Partial<InstallState>) {
    this.state = { ...this.state, ...patch };
    this.emit(this.state);
  }

  cancel() { this.abort?.abort(); }

  /** fetch with manual redirects, so every hop is checked against the allow list. */
  private async get(url: string, signal: AbortSignal): Promise<Response> {
    let current = new URL(url);
    for (let hop = 0; hop < 6; hop++) {
      const ok = current.origin === this.testOrigin || (current.protocol === 'https:' && allowedHost(current.hostname));
      if (!ok) throw new UserError('O endereço de download não é o oficial. Nada foi instalado.');
      const res = await fetch(current, { redirect: 'manual', signal, headers: { 'User-Agent': 'Baixador-installer' } });
      const next = res.headers.get('location');
      if (res.status >= 300 && res.status < 400 && next) { current = new URL(next, current); continue; }
      if (!res.ok) throw new UserError(`O GitHub respondeu com erro (${res.status}). Tente de novo mais tarde.`);
      return res;
    }
    throw new UserError('Redirecionamentos demais.');
  }

  /** Installs the given tools one after the other; the ones already done stay when a later one fails. */
  async install(tools: ToolName[], onInstalled: (tool: ToolName, exe: string) => void): Promise<InstallState> {
    if (this.state.status === 'running') return this.state;
    const { signal } = (this.abort = new AbortController());
    this.state = { status: 'running' };
    let stalled = false;
    try {
      for (const tool of tools) {
        const exe = await this.one(tool, signal, () => { stalled = true; this.abort?.abort(); });
        onInstalled(tool, exe);
      }
      this.set({ status: 'done', stage: undefined });
    } catch (e: any) {
      if (signal.aborted && !stalled) this.set({ status: 'canceled', stage: undefined });
      else {
        logger.error('install', `${e.message}${e.cause ? ` · ${e.cause.message}` : ''}`);
        this.set({ status: 'error', stage: undefined, error: stalled ? 'O download parou de responder. Tente de novo.' : e instanceof UserError ? e.message : /EBUSY|EPERM|EACCES/.test(e.code ?? '') ? 'Não foi possível gravar os arquivos. Feche outros programas que usem o yt-dlp ou o FFmpeg e tente de novo.' : 'Falha de conexão. Verifique sua internet e tente de novo.' });
      }
    } finally {
      this.abort = null;
      fs.rmSync(path.join(this.dir, '.tmp'), { recursive: true, force: true });
    }
    return this.state;
  }

  private async one(tool: ToolName, signal: AbortSignal, onStall: () => void): Promise<string> {
    const src = this.sources[tool];
    if (!src) throw new UserError('Programa desconhecido.');
    const tmp = path.join(this.dir, '.tmp');
    fs.rmSync(tmp, { recursive: true, force: true });
    fs.mkdirSync(tmp, { recursive: true });
    this.set({ tool, stage: 'downloading', received: 0, total: undefined });
    logger.info('install', `Baixando ${src.label}: ${src.base}${src.file}`);
    let timer = setTimeout(onStall, STALL_MS);
    const kick = () => { clearTimeout(timer); timer = setTimeout(onStall, STALL_MS); };
    const file = path.join(tmp, src.file);
    try {
      const expected = expectedHash((await (await this.get(src.base + src.sums, signal)).text()).slice(0, 200_000), src.file);
      if (!expected) throw new UserError(`O ${src.label} não publicou o código de verificação deste arquivo. Nada foi instalado.`);
      const res = await this.get(src.base + src.file, signal);
      const total = Number(res.headers.get('content-length')) || undefined;
      const sha = createHash('sha256');
      const fd = fs.openSync(file, 'w');
      let received = 0, shown = 0;
      try {
        for await (const chunk of res.body as any as AsyncIterable<Uint8Array>) {
          kick();
          sha.update(chunk);
          fs.writeSync(fd, chunk);
          received += chunk.length;
          if (Date.now() - shown > 200) { shown = Date.now(); this.set({ received, total }); }
        }
      } finally { fs.closeSync(fd); }
      clearTimeout(timer);
      this.set({ stage: 'verifying', received, total });
      if (sha.digest('hex') !== expected) throw new UserError(`A verificação do ${src.label} falhou: o arquivo recebido não é o publicado. Ele foi apagado; tente de novo.`);
    } finally { clearTimeout(timer); }

    if (src.pick) {
      this.set({ stage: 'extracting' });
      const out = path.join(tmp, 'x');
      fs.mkdirSync(out);
      const tar = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
      await new Promise<void>((resolve, reject) => execFile(tar, ['-xf', file, '-C', out], { windowsHide: true, timeout: 300_000, signal }, (err) => (err ? reject(signal.aborted ? err : new UserError(`Não foi possível extrair o ${src.label}.`)) : resolve())));
      const wanted = (fs.readdirSync(out, { recursive: true }) as string[]).filter((f) => src.pick!.test(f));
      if (!wanted.some((f) => path.basename(f).toLowerCase() === src.exe)) throw new UserError(`O pacote do ${src.label} não contém o programa esperado.`);
      for (const f of wanted) this.place(path.join(out, f), path.basename(f));
    } else this.place(file, src.exe);
    logger.info('install', `${src.label} instalado em ${this.dir} (SHA-256 confere)`);
    return path.join(this.dir, src.exe);
  }

  private place(from: string, name: string) {
    const to = path.join(this.dir, name);
    fs.rmSync(to, { force: true, maxRetries: 5, retryDelay: 100 });
    fs.renameSync(from, to);
  }
}
