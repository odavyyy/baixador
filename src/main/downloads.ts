// Download queue: spawns yt-dlp per job, parses real progress, handles pause/resume/cancel/retry.
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { randomUUID } from 'node:crypto';
import type { DownloadRequest, FilenameStyle, HistoryItem, Job, Settings } from '../shared/types';
import { JsonFile } from './store';
import { logger } from './logger';
import { clock } from '../shared/links';
import { baseArgs, childEnv, fatalLines, friendlyError, killTree, NETWORK_ERROR } from './ytdlp';

const TEMPLATES: Record<FilenameStyle, string> = {
  title: '%(title)s.%(ext)s',
  'title-id': '%(title)s [%(id)s].%(ext)s',
  'channel-title': '%(uploader,channel|Desconhecido)s - %(title)s.%(ext)s',
  'date-title': '%(upload_date>%Y-%m-%d|sem data)s - %(title)s.%(ext)s',
};

const PP_LABEL: Record<string, string> = {
  Merger: 'Juntando vídeo e áudio',
  ExtractAudio: 'Convertendo áudio',
  EmbedThumbnail: 'Adicionando capa',
  FFmpegMetadata: 'Gravando informações',
  Metadata: 'Gravando informações',
  VideoRemuxer: 'Convertendo para MP4',
  VideoConvertor: 'Convertendo vídeo',
  EmbedSubtitle: 'Adicionando legendas',
  SubtitlesConvertor: 'Preparando legendas',
  FixupM3u8: 'Ajustando arquivo',
  FixupM4a: 'Ajustando arquivo',
  FixupStretched: 'Ajustando arquivo',
  FixupDuplicateMoov: 'Ajustando arquivo',
  FixupTimestamp: 'Ajustando arquivo',
};

/** Folder inside the destination that holds the unfinished files, one subfolder per download. */
export const TEMP_ROOT = '.baixador-tmp';
const SUBTITLE = /\.(vtt|srt|ass|ssa|ttml|lrc|json3|srv\d)$/i;
/** "x.f137.mp4": one of the two halves (video, audio) of a download that is not merged yet */
const HALF = /\.f[\w-]+\.\w+$/;
const RETRY_DELAYS = [5_000, 20_000, 60_000];
const FINISHED: Job['status'][] = ['completed', 'canceled', 'error'];

function wipe(dir: string) {
  // antivirus and just-killed processes can hold a file for a moment
  try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 }); } catch (e: any) { logger.warn('queue', `Pasta temporária não removida: ${e.message}`); }
}

/** A name that is still free in the folder, trying each ending in turn and then numbers. */
export function freeName(dir: string, base: string, ext: string, endings: string[] = []): string {
  for (const name of [base, ...endings.map((e) => `${base} (${e})`)]) {
    if (!fs.existsSync(path.join(dir, name + ext))) return name;
  }
  for (let i = 2; ; i++) if (!fs.existsSync(path.join(dir, `${base} (${i})${ext}`))) return `${base} (${i})`;
}

interface Runtime {
  child: ChildProcess;
  files: Map<string, { downloaded: number; total?: number }>;
  phases: number;
  stopReason?: 'pause' | 'cancel';
  errTail: string[];
  finalPath?: string;
  lastDest?: string;
  alreadyExists?: boolean;
}

export interface ManagerHooks {
  settings: () => Settings;
  onChange: (jobs: Job[]) => void;
  onFinished: (job: Job) => void;
  addHistory: (item: HistoryItem, thumbUrl?: string) => void;
}

const num = (s: string) => (s === 'NA' || s === 'None' || s === '' ? undefined : Number(s));

export class DownloadManager {
  private store = new JsonFile<Job[]>('jobs.json', []);
  private running = new Map<string, Runtime>();
  private emitTimer: NodeJS.Timeout | null = null;
  /** set while the app closes: nothing new may start */
  private closing = false;

  constructor(private hooks: ManagerHooks) {
    // Jobs interrupted by closing the app come back paused (partial files are kept, so they resume).
    for (const j of this.store.value) {
      if (['downloading', 'processing', 'queued'].includes(j.status)) {
        j.status = 'paused';
        j.speed = undefined;
        j.eta = undefined;
        j.stage = undefined;
        j.retryAt = undefined;
      }
    }
    this.store.scheduleSave();
  }

  get jobs() { return this.store.value; }
  list() { return this.jobs; }
  private find(id: string) { return this.jobs.find((j) => j.id === id); }

  private changed(immediate = false) {
    this.store.scheduleSave(1000);
    if (immediate) {
      if (this.emitTimer) { clearTimeout(this.emitTimer); this.emitTimer = null; }
      this.hooks.onChange(this.jobs);
      return;
    }
    if (this.emitTimer) return;
    this.emitTimer = setTimeout(() => { this.emitTimer = null; this.hooks.onChange(this.jobs); }, 150);
  }

  enqueue(req: DownloadRequest): Job {
    const job = this.add(req);
    this.changed(true);
    this.schedule();
    return job;
  }

  /** Adds a whole batch before starting anything, so the batch can't look finished halfway through. */
  enqueueMany(reqs: DownloadRequest[]): number {
    // add() puts jobs at the top and schedule() takes from the bottom, so the first item still starts first.
    for (const r of reqs) this.add(r);
    this.changed(true);
    this.schedule();
    return reqs.length;
  }

  private add(req: DownloadRequest): Job {
    const s = this.hooks.settings();
    const job: Job = {
      ...req,
      id: randomUUID(),
      status: 'queued',
      progress: 0,
      downloaded: 0,
      createdAt: Date.now(),
      outputDir: req.outputDir || s.downloadDir,
    };
    this.jobs.unshift(job);
    logger.info('queue', `Adicionado: "${job.title}" (${job.mode}, ${job.qualityLabel})`);
    return job;
  }

  schedule() {
    if (this.closing) return;
    const max = Math.max(1, Math.min(10, this.hooks.settings().maxConcurrent || 1));
    // oldest queued first
    const queued = this.jobs.filter((j) => j.status === 'queued').reverse();
    for (const j of queued) {
      if (this.running.size >= max) break;
      // a job that fails right away calls schedule() again, so this list may already be out of date
      if (j.status !== 'queued' || (j.retryAt && j.retryAt > Date.now())) continue;
      this.start(j);
    }
  }

  /** Same quality, but only HLS (m3u8) streams: they keep working when YouTube rejects direct links with 403. */
  private fallbackSpec(job: Job): string {
    const h = job.height ? `[height<=${job.height}]` : '';
    const hls = '[protocol*=m3u8]';
    if (job.mode === 'mp3' || job.mode === 'audio') return `ba${hls}/b${hls}`;
    return `bv*${h}${hls}+ba${hls}/b${h}${hls}`;
  }

  /** Where yt-dlp works. Jobs started before 1.5.0 keep their partial files next to the final one. */
  private workDir(job: Job): string {
    if (!job.tempDir && !job.downloaded) job.tempDir = path.join(job.outputDir, TEMP_ROOT, job.id.slice(0, 8));
    return job.tempDir ?? job.outputDir;
  }

  private dropTemp(job: Job) {
    if (!job.tempDir) return;
    wipe(job.tempDir);
    try { fs.rmdirSync(path.dirname(job.tempDir)); } catch {} // fails, as it should, while another download uses it
    job.tempDir = undefined;
  }

  private template(job: Job, s: Settings): string {
    const base = TEMPLATES[s.filenameStyle] ?? TEMPLATES.title;
    return job.nameWithId && !base.includes('%(id)s') ? base.replace('.%(ext)s', ' [%(id)s].%(ext)s') : base;
  }

  private buildArgs(job: Job, s: Settings): string[] {
    const args = [
      ...baseArgs(s),
      '--newline', '--no-playlist', '--no-mtime', '--trim-filenames', '180',
      '-P', this.workDir(job),
      '-o', this.template(job, s),
      '-f', job.usedFallback ? this.fallbackSpec(job) : job.formatSpec,
      '--progress-template', 'download:[[P]]%(progress.status)s|%(progress.downloaded_bytes)s|%(progress.total_bytes)s|%(progress.total_bytes_estimate)s|%(progress.speed)s|%(progress.eta)s|%(progress.filename)s',
      '--progress-template', 'postprocess:[[PP]]%(progress.status)s|%(progress.postprocessor)s',
      '--print', 'after_move:[[FILE]]%(filepath)s',
      '--no-quiet', '--progress',
    ];
    if (job.formatSort && !job.usedFallback) args.push('-S', job.formatSort);
    // several fragments at once make HLS/DASH much faster; with a limit, one at a time keeps the limit exact
    if (s.speedLimit > 0) args.push('--limit-rate', `${Math.round(s.speedLimit)}K`);
    else args.push('--concurrent-fragments', '4');
    switch (job.mode) {
      case 'video':
        args.push('--merge-output-format', 'mp4', '--remux-video', 'mp4');
        break;
      case 'video-original':
        args.push('--merge-output-format', 'mkv');
        break;
      case 'mp3':
        // 0 means yt-dlp's best variable bitrate (--audio-quality 0)
        args.push('-x', '--audio-format', 'mp3', '--audio-quality', job.bitrate === 0 ? '0' : `${job.bitrate ?? s.defaultBitrate}K`);
        if (s.embedMetadata) args.push('--embed-thumbnail', '--convert-thumbnails', 'jpg');
        break;
      case 'audio':
        // Keep the original codec: only remux to its natural container (.m4a / .opus), no re-encoding.
        args.push('-x', '--audio-format', 'best');
        break;
    }
    // yt-dlp doesn't cut subtitles, so with a part of the video they would be out of sync
    if (job.subtitles?.langs.length && !job.clip) {
      args.push('--sub-langs', job.subtitles.langs.join(','));
      if (job.subtitles.auto) args.push('--write-auto-subs');
      if (job.subtitles.as === 'embed') args.push('--embed-subs');
      else args.push('--write-subs', '--convert-subs', 'srt');
    }
    // without the keyframe option the cut would start at the nearest keyframe, often seconds off
    if (job.clip) args.push('--download-sections', `*${job.clip.start}-${job.clip.end ?? 'inf'}`, '--force-keyframes-at-cuts');
    if (s.embedMetadata) args.push('--embed-metadata');
    args.push('--', job.url);
    return args;
  }

  /** Moves the finished file (and .srt files) from the temporary folder to the destination, never over another file. */
  private deliver(job: Job, file: string): string {
    if (!job.tempDir) return file;
    const ext = path.extname(file);
    const base = path.basename(file, ext);
    const clip = job.clip ? ` (${clock(job.clip.start)}-${job.clip.end === undefined ? 'fim' : clock(job.clip.end)})`.replace(/:/g, '.') : '';
    const quality = job.qualityLabel.replace(/[<>:"/\\|?*%]/g, '').trim();
    const name = freeName(job.outputDir, `${job.namePrefix ?? ''}${base}${clip}`, ext, quality ? [quality] : []);
    const target = path.join(job.outputDir, name + ext);
    fs.renameSync(file, target);
    if (job.subtitles?.as === 'srt') {
      for (const f of fs.readdirSync(job.tempDir).filter((x) => x.startsWith(`${base}.`) && x.endsWith('.srt'))) {
        const sub = name + f.slice(base.length, -4); // "Título.pt"
        fs.renameSync(path.join(job.tempDir, f), path.join(job.outputDir, `${freeName(job.outputDir, sub, '.srt')}.srt`));
      }
    }
    return target;
  }

  private start(job: Job) {
    const s = this.hooks.settings();
    if (!fs.existsSync(s.ytdlpPath)) return this.fail(job, 'O yt-dlp não foi encontrado. Confira o caminho em Configurações.');
    try {
      fs.mkdirSync(job.outputDir, { recursive: true });
      const dir = this.workDir(job);
      if (job.tempDir) {
        fs.mkdirSync(dir, { recursive: true });
        execFile('attrib', ['+h', path.dirname(dir)], { windowsHide: true }, () => {});
      }
    } catch (e: any) {
      return this.fail(job, 'Não foi possível criar a pasta de destino. Escolha outra pasta em Configurações.', e.message);
    }
    const args = this.buildArgs(job, s);
    const tag = `job:${job.id.slice(0, 6)}`;
    logger.info(tag, `"${job.title}" → yt-dlp ${args.map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(' ')}`);

    const child = spawn(s.ytdlpPath, args, { windowsHide: true, env: childEnv(), cwd: job.outputDir });
    const rt: Runtime = {
      child,
      files: new Map(),
      phases: job.mode === 'video' || job.mode === 'video-original' ? (job.formatSpec.split('/')[0].includes('+') ? 2 : 1) : 1,
      errTail: [],
    };
    this.running.set(job.id, rt);
    Object.assign(job, {
      status: 'downloading', error: undefined, errorDetail: undefined, stage: 'Iniciando…',
      speed: undefined, eta: undefined, filePath: undefined, finishedAt: undefined, retryAt: undefined,
    });
    this.changed(true);

    const onLine = (line: string, isErr: boolean) => {
      line = line.trimEnd();
      if (!line) return;
      if (line.startsWith('[[P]]')) return this.onProgress(job, rt, line.slice(5));
      if (line.startsWith('[[PP]]')) {
        const [st, pp] = line.slice(6).split('|');
        if (st === 'started' && pp !== 'MoveFiles') {
          job.status = 'processing';
          job.stage = pp === 'ExtractAudio' && job.mode === 'mp3' ? 'Convertendo para MP3' : PP_LABEL[pp] ?? 'Processando';
          job.speed = undefined;
          job.eta = undefined;
          this.changed();
        }
        logger.info(tag, `pós-processamento ${pp}: ${st}`);
        return;
      }
      if (line.startsWith('[[FILE]]')) { rt.finalPath = line.slice(8).trim(); return; }
      const dest = line.match(/^\[(?:download|ExtractAudio|VideoRemuxer)\] Destination: (.+)$/) || line.match(/^\[Merger\] Merging formats into "(.+)"$/);
      if (dest) rt.lastDest = dest[1];
      const already = line.match(/^\[download\] (.+) has already been downloaded/);
      if (already) {
        rt.lastDest = already[1];
        if (HALF.test(already[1])) {
          // resuming: this half was complete, so it counts as progress
          try { const { size } = fs.statSync(already[1]); rt.files.set(already[1], { downloaded: size, total: size }); } catch {}
        } else rt.alreadyExists = true;
      }
      if (/^\[(youtube|info|generic)/.test(line) && job.status === 'downloading' && !rt.files.size) {
        job.stage = 'Preparando…';
        this.changed();
      }
      if (isErr || /^ERROR|WARNING/.test(line)) {
        rt.errTail.push(line);
        if (rt.errTail.length > 40) rt.errTail.shift();
      }
      logger[/^ERROR/.test(line) ? 'error' : /^WARNING/.test(line) ? 'warn' : 'info'](tag, line);
    };
    const lineReader = (isErr: boolean) => {
      let buf = '';
      const decoder = new StringDecoder('utf8'); // a chunk may end in the middle of an accented letter
      return (d: Buffer) => {
        buf += decoder.write(d);
        const parts = buf.split(/\r?\n|\r/);
        buf = parts.pop() ?? '';
        for (const p of parts) onLine(p, isErr);
      };
    };
    child.stdout.on('data', lineReader(false));
    child.stderr.on('data', lineReader(true));
    child.on('error', (e) => {
      logger.error(tag, e.message);
      rt.errTail.push(e.message);
    });
    child.on('close', (code) => this.onExit(job, rt, code));
  }

  private onProgress(job: Job, rt: Runtime, payload: string) {
    const parts = payload.split('|');
    const [status, dl, tot, totEst, speed, eta] = parts;
    const filename = parts.slice(6).join('|');
    if (SUBTITLE.test(filename)) return;
    const f = rt.files.get(filename) ?? { downloaded: 0 };
    f.downloaded = num(dl) ?? f.downloaded;
    f.total = num(tot) ?? num(totEst) ?? f.total;
    if (status === 'finished' && f.total === undefined) f.total = f.downloaded;
    rt.files.set(filename, f);

    let sumDl = 0, sumTot = 0;
    for (const v of rt.files.values()) { sumDl += v.downloaded; sumTot += v.total ?? v.downloaded; }
    const pending = Math.max(0, rt.phases - rt.files.size);
    let total = sumTot;
    if (pending > 0) {
      const rest = job.expectedSize ? job.expectedSize - sumTot : 0;
      total += rest > 0 ? rest : sumTot * 0.15 * pending; // unknown audio track: small share
    }
    const pct = total > 0 ? Math.min(99.5, (sumDl / total) * 100) : 0;
    job.progress = Math.max(job.progress, pct);
    job.downloaded = sumDl;
    job.total = total || undefined;
    job.speed = num(speed);
    job.eta = num(eta);
    // new data is arriving again (what was already on disk doesn't count, or it would retry forever)
    if (job.retries && sumDl > (job.retryFrom ?? 0) + 256 * 1024) job.retries = undefined;
    if (job.status !== 'processing') {
      job.status = 'downloading';
      job.stage = rt.phases === 2 ? (rt.files.size <= 1 ? 'Baixando vídeo' : 'Baixando áudio') : job.mode === 'mp3' || job.mode === 'audio' ? 'Baixando áudio' : 'Baixando';
    }
    this.changed();
  }

  private onExit(job: Job, rt: Runtime, code: number | null) {
    this.running.delete(job.id);
    const tag = `job:${job.id.slice(0, 6)}`;
    logger.info(tag, `yt-dlp terminou (código ${code})${rt.stopReason ? ` — ${rt.stopReason}` : ''}`);
    job.speed = undefined;
    job.eta = undefined;

    const requeue = (why: string) => {
      logger.warn(tag, why);
      Object.assign(job, { status: 'queued', progress: 0, downloaded: 0, stage: undefined });
    };
    const file = rt.finalPath || rt.lastDest;
    const errors = rt.errTail.join('\n');
    const fatal = fatalLines(errors);
    // a download from an older version, whose name was already taken by another file
    const taken = !!rt.alreadyExists && !job.tempDir;
    // the file may become ready in the same instant the user pauses or the app closes
    const ready = code === 0 && !taken && !!file && fs.existsSync(file);

    if (rt.stopReason === 'cancel') {
      job.status = 'canceled';
      job.stage = undefined;
      this.cleanupPartials(rt);
      this.dropTemp(job);
    } else if (ready) {
      this.finish(job, file, tag);
    } else if (rt.stopReason === 'pause') {
      if (job.status === 'processing') this.dropHalfConverted(job);
      job.status = 'paused';
      job.stage = undefined;
    } else if (code === 0 && taken) {
      requeue(`Já existe um arquivo com esse nome (${file}). Baixando de novo com outro nome.`);
    } else if (!job.usedFallback && /HTTP Error 403/.test(errors)) {
      this.cleanupPartials(rt);
      this.dropTemp(job);
      requeue('Link direto recusado (403). Tentando de novo pelo método alternativo (HLS)…');
      job.usedFallback = true;
      job.stage = 'Tentando outro método…';
    } else if (code !== 0 && job.subtitles && /subtitle/i.test(fatal)) {
      // the video matters more than its subtitles
      requeue('As legendas falharam. Baixando sem elas.');
      job.subtitles = undefined;
      job.notice = 'As legendas não puderam ser baixadas; o vídeo foi salvo sem elas.';
    } else if (code !== 0 && NETWORK_ERROR.test(fatal) && (job.retries ?? 0) < RETRY_DELAYS.length) {
      const wait = RETRY_DELAYS[job.retries ?? 0];
      job.retries = (job.retries ?? 0) + 1;
      job.retryFrom = Math.max(job.retryFrom ?? 0, job.downloaded);
      job.retryAt = Date.now() + wait;
      job.status = 'queued'; // the partial files stay, so it continues from where it stopped
      job.stage = `Falha de conexão. Nova tentativa em ${wait / 1000} s`;
      logger.warn(tag, `${job.stage} (${job.retries} de ${RETRY_DELAYS.length})`);
      setTimeout(() => this.schedule(), wait + 50).unref?.();
    } else {
      this.fail(job, code === 0 ? 'O download terminou, mas o arquivo final não foi encontrado.' : friendlyError(errors), errors, false);
    }
    this.changed(true);
    if (job.status === 'completed' || job.status === 'error') this.hooks.onFinished(job);
    this.schedule();
  }

  private finish(job: Job, from: string, tag: string) {
    let file: string;
    try {
      file = this.deliver(job, from);
    } catch (e: any) {
      return this.fail(job, 'O download terminou, mas não foi possível salvar o arquivo na pasta de destino.', e.message, false);
    }
    this.dropTemp(job);
    Object.assign(job, { status: 'completed', progress: 100, stage: undefined, filePath: file, finishedAt: Date.now(), retries: undefined });
    try { job.total = fs.statSync(file).size; job.downloaded = job.total; } catch {}
    logger.info(tag, `Concluído: ${file}`);
    this.hooks.addHistory(
      {
        id: job.id, title: job.title, url: job.url, filePath: file, uploader: job.uploader,
        mode: job.mode, qualityLabel: job.qualityLabel, size: job.total, date: job.finishedAt!,
      },
      job.thumbnail,
    );
  }

  private fail(job: Job, msg: string, detail?: string, notify = true) {
    job.status = 'error';
    job.error = msg;
    job.errorDetail = detail;
    job.stage = undefined;
    job.speed = undefined;
    job.eta = undefined;
    logger.error(`job:${job.id.slice(0, 6)}`, `${msg}${detail ? '\n' + detail : ''}`);
    if (notify) { this.changed(true); this.hooks.onFinished(job); this.schedule(); }
  }

  /**
   * After a conversion is killed, a truncated output would be taken for the finished file when the download
   * resumes. Audio is converted straight into its final name, so everything is dropped; for video only the
   * intermediate file goes and the downloaded halves are kept.
   */
  private dropHalfConverted(job: Job) {
    if (!job.tempDir) return;
    if (job.mode === 'mp3' || job.mode === 'audio' || job.clip) {
      this.dropTemp(job);
      job.progress = 0;
      job.downloaded = 0;
      return;
    }
    try { for (const f of fs.readdirSync(job.tempDir)) if (/\.temp\.\w+$/.test(f)) fs.rmSync(path.join(job.tempDir, f), { force: true }); } catch {}
  }

  /** Only finds anything for jobs without a temporary folder of their own. */
  private cleanupPartials(rt: Runtime) {
    for (const name of rt.files.keys()) {
      const dir = path.dirname(name);
      const base = path.basename(name);
      try {
        for (const f of fs.readdirSync(dir)) {
          if (f.startsWith(base) && /\.(part|ytdl)$|\.part-Frag\d+|\.temp$/.test(f.slice(base.length) || '')) {
            fs.rmSync(path.join(dir, f), { force: true });
          }
        }
        // the finished-but-unmerged stream file (e.g. "x.f137.mp4") is useless after cancel
        if (/\.f[\w-]+\.\w+$/.test(base) && fs.existsSync(name)) fs.rmSync(name, { force: true });
      } catch {}
    }
  }

  async pauseAll() {
    // the waiting ones first, or they would take the place of the ones being stopped
    for (const j of this.jobs) if (j.status === 'queued') Object.assign(j, { status: 'paused', stage: undefined, retryAt: undefined });
    this.changed(true);
    await Promise.all(this.jobs.filter((j) => j.status === 'downloading').map((j) => this.pause(j.id)));
  }

  resumeAll() {
    for (const j of this.jobs) if (j.status === 'paused') { j.status = 'queued'; j.stage = undefined; }
    this.changed(true);
    this.schedule();
  }

  /** Makes a waiting job the next to start: the queue is taken from the end of the list. */
  prioritize(id: string) {
    const job = this.find(id);
    if (!job || this.running.has(id) || !['queued', 'paused'].includes(job.status)) return;
    Object.assign(job, { status: 'queued', stage: undefined, retryAt: undefined });
    this.store.set([...this.jobs.filter((j) => j !== job), job]);
    this.changed(true);
    this.schedule();
  }

  async pause(id: string) {
    const rt = this.running.get(id);
    const job = this.find(id);
    if (!job) return;
    if (rt) { rt.stopReason = 'pause'; await killTree(rt.child); }
    else if (job.status === 'queued') { Object.assign(job, { status: 'paused', stage: undefined, retryAt: undefined }); this.changed(true); }
  }

  resume(id: string) {
    const job = this.find(id);
    if (!job || job.status !== 'paused') return;
    job.status = 'queued';
    job.stage = undefined;
    this.changed(true);
    this.schedule();
  }

  async cancel(id: string) {
    const rt = this.running.get(id);
    const job = this.find(id);
    if (!job) return;
    if (rt) { rt.stopReason = 'cancel'; await killTree(rt.child); }
    else if (['queued', 'paused', 'error'].includes(job.status)) {
      Object.assign(job, { status: 'canceled', stage: undefined, retryAt: undefined });
      this.dropTemp(job);
      this.changed(true);
    }
  }

  retry(id: string) {
    const job = this.find(id);
    if (!job || this.running.has(id)) return;
    Object.assign(job, { status: 'queued', usedFallback: false, retries: undefined, retryFrom: undefined, retryAt: undefined, notice: undefined, progress: 0, downloaded: 0, total: undefined, error: undefined, errorDetail: undefined, stage: undefined });
    this.changed(true);
    this.schedule();
  }

  remove(id: string) {
    if (this.running.has(id)) return;
    const job = this.find(id);
    if (job) this.dropTemp(job);
    this.store.set(this.jobs.filter((j) => j.id !== id));
    this.changed(true);
  }

  clearFinished() {
    for (const j of this.jobs) if (FINISHED.includes(j.status)) this.dropTemp(j);
    this.store.set(this.jobs.filter((j) => !FINISHED.includes(j.status)));
    this.changed(true);
  }

  activeCount() { return this.running.size; }

  /** 0..1 over everything running, or -1 when nothing is. */
  overallProgress(): number {
    const active = this.jobs.filter((j) => this.running.has(j.id));
    return active.length ? active.reduce((s, j) => s + j.progress, 0) / active.length / 100 : -1;
  }

  async shutdown() {
    this.closing = true;
    await Promise.all([...this.running.values()].map(async (rt) => {
      rt.stopReason ??= 'pause';
      const closed = new Promise<void>((r) => { rt.child.once('close', () => r()); setTimeout(r, 5000).unref?.(); });
      await killTree(rt.child);
      await closed; // onExit() has recorded the final state
    }));
    this.store.saveNow();
  }
}
