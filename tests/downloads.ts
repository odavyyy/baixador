// Download engine tests: the real yt-dlp and FFmpeg against a small web server on 127.0.0.1 (nothing from the internet).
// The media is generated with FFmpeg. Usage: npm run test:downloads [-- <filter>] (YTDLP_PATH / FFMPEG_PATH override the tools)
// Several copies can run at the same time with different filters.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DownloadManager } from '../src/main/downloads';
import { defaultSettings } from '../src/main/store';
import { logger } from '../src/main/logger';
import { analyze, findTool } from '../src/main/ytdlp';
import type { DownloadRequest, HistoryItem, Job, Settings } from '../src/shared/types';

const only = process.argv[2];
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'baixador-dl-'));
const www = path.join(root, 'www');
fs.mkdirSync(www);
const settings: Settings = {
  ...defaultSettings,
  ytdlpPath: process.env.YTDLP_PATH || findTool('yt-dlp.exe') || '',
  ffmpegPath: process.env.FFMPEG_PATH || findTool('ffmpeg.exe') || '',
  maxConcurrent: 2,
};
const ffprobe = path.join(path.dirname(settings.ffmpegPath), 'ffprobe.exe');
const ff = (...a: string[]) => execFileSync(settings.ffmpegPath, ['-v', 'error', '-y', ...a], { cwd: www });
const probe = (f: string) => JSON.parse(execFileSync(ffprobe, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', f], { encoding: 'utf8' }));
const lengthOf = (f: string) => Number(probe(f).format.duration);

// ---------------------------------------------------------------- media + server
fs.mkdirSync(path.join(www, 'dash'));
ff('-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=30', '-f', 'lavfi', '-i', 'sine=f=440:r=48000', '-t', '20', '-c:v', 'libx264', '-preset', 'ultrafast', '-g', '30', '-b:v', '800k', '-c:a', 'aac', '-b:a', '128k',
  '-f', 'dash', '-seg_duration', '1', '-adaptation_sets', 'id=0,streams=v id=1,streams=a', 'dash/x.mpd');
ff('-f', 'lavfi', '-i', 'testsrc=s=320x180:r=30', '-t', '4', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', 'a.mp4');
ff('-f', 'lavfi', '-i', 'testsrc=s=320x180:r=30', '-t', '7', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', 'b.mp4');
const LONG = 3000;
if (!only || /conv|mp3|fechar/.test(only)) ff('-f', 'lavfi', '-i', 'sine=f=300:r=48000', '-t', String(LONG), '-c:a', 'aac', '-b:a', '32k', 'longo.m4a');
fs.writeFileSync(path.join(www, 'l.vtt'), 'WEBVTT\n\n00:00.000 --> 00:03.000\nOlá, legenda ção\n');

// video and audio as whole files, so one can finish while the other fails
fs.mkdirSync(path.join(www, 'half'));
ff('-i', 'a.mp4', '-c', 'copy', '-an', 'half/v.mp4');
ff('-f', 'lavfi', '-i', 'sine=f=440:r=48000', '-t', '4', '-c:a', 'aac', 'half/a.m4a');
fs.writeFileSync(path.join(www, 'half/x.mpd'), `<?xml version="1.0"?><MPD xmlns="urn:mpeg:dash:schema:mpd:2011" type="static" mediaPresentationDuration="PT4S"><Period>
<AdaptationSet mimeType="video/mp4"><Representation id="v" codecs="avc1.42c00d" width="320" height="180" bandwidth="200000"><BaseURL>v.mp4</BaseURL></Representation></AdaptationSet>
<AdaptationSet mimeType="audio/mp4"><Representation id="a" codecs="mp4a.40.2" audioSamplingRate="48000" bandwidth="128000"><BaseURL>a.m4a</BaseURL></Representation></AdaptationSet></Period></MPD>`);

const hits: string[] = [];
/** ms to wait before answering each audio / video segment, and paths that fail */
let slow: (p: string) => number = () => 0;
let fail: (p: string) => number = () => 0;
const page = (title: string, src: string, type: string, extra = '') =>
  `<!doctype html><html><head><title>${title}</title></head><body><video controls><source src="${src}" type="${type}">${extra}</video></body></html>`;
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url!, 'http://x').pathname);
  if (req.method === 'GET') hits.push(p);
  const code = fail(p);
  if (code) return void res.writeHead(code).end();
  const html = (s: string) => void res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(s);
  if (p.startsWith('/dash-page')) return html(page('Vídeo é ção “aspas” – 日本', '/dash/x.mpd', 'application/dash+xml'));
  if (p.startsWith('/sub-page')) return html(page('Com legenda', '/dash/x.mpd', 'application/dash+xml', '<track kind="subtitles" srclang="pt" src="/l.vtt">'));
  if (p === '/same/a') return html(page('Mesmo título', '/a.mp4', 'video/mp4'));
  if (p === '/same/b') return html(page('Mesmo título', '/b.mp4', 'video/mp4'));
  if (p === '/long-title') return html(page('Título muito longo '.repeat(20), '/dash/x.mpd', 'application/dash+xml'));
  const file = path.join(www, p);
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return void res.writeHead(404).end();
  const type = { '.mpd': 'application/dash+xml', '.mp4': 'video/mp4', '.m4s': 'video/iso.segment', '.m4a': 'audio/mp4', '.vtt': 'text/vtt' }[path.extname(p)] ?? 'application/octet-stream';
  setTimeout(() => {
    const size = fs.statSync(file).size;
    const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? '');
    const from = m ? Number(m[1]) : 0, to = m && m[2] ? Math.min(size - 1, Number(m[2])) : size - 1;
    if (from >= size) return void res.writeHead(416, { 'content-range': `bytes */${size}` }).end();
    res.writeHead(m ? 206 : 200, { 'content-type': type, 'content-length': to - from + 1, 'accept-ranges': 'bytes', ...(m ? { 'content-range': `bytes ${from}-${to}/${size}` } : {}) });
    if (req.method === 'HEAD') return void res.end();
    fs.createReadStream(file, { start: from, end: to }).pipe(res);
  }, req.method === 'GET' ? slow(p) : 0);
});
await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${(server.address() as any).port}`;
const isVideoSeg = (p: string) => /stream0.*\.m4s/.test(p);
const isAudioSeg = (p: string) => /stream1.*\.m4s/.test(p);

// ---------------------------------------------------------------- helpers
const results: { name: string; ok: boolean }[] = [];
let current = '';
const check = (what: string, ok: boolean, info: unknown = '') => { results.push({ name: `${current}: ${what}`, ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${current}: ${what}${ok || info === '' ? '' : '  -> ' + JSON.stringify(info)}`); };
let out = '';
let history: HistoryItem[] = [];
let spawns: string[] = [];
logger.onEntry((e) => { if (process.env.VERBOSE) console.log(`   [${e.scope}] ${e.msg}`); if (/→ yt-dlp /.test(e.msg)) spawns.push(e.scope); });
const open = () => new DownloadManager({ settings: () => settings, onChange: () => {}, onFinished: () => {}, addHistory: (i) => { history.push(i); } });
const video = (url: string, more: Partial<DownloadRequest> = {}): DownloadRequest => ({ url: base + url, title: url, mode: 'video', formatSpec: 'bv*+ba/b', qualityLabel: '360p', outputDir: out, ...more });
const mp3 = (url: string, more: Partial<DownloadRequest> = {}): DownloadRequest => video(url, { mode: 'mp3', formatSpec: 'bestaudio/best', bitrate: 128, qualityLabel: '128 kbps', ...more });
const until = async (what: string, f: () => boolean, ms = 45_000) => {
  const end = Date.now() + ms;
  while (!f()) { if (Date.now() > end) throw new Error(`tempo esgotado: ${what}`); await new Promise((r) => setTimeout(r, 20)); }
};
const ended = (j: Job) => ['completed', 'error', 'canceled'].includes(j.status);
const files = () => (fs.readdirSync(out, { recursive: true }) as string[]).filter((f) => fs.statSync(path.join(out, f)).isFile());
const everything = () => fs.readdirSync(out);
const settle = () => new Promise((r) => setTimeout(r, 400));

async function test(name: string, f: (m: DownloadManager) => Promise<void>) {
  if (only && !new RegExp(only).test(name)) return;
  current = name;
  out = fs.mkdtempSync(path.join(root, 'saída ção-'));
  history = []; spawns = []; hits.length = 0; slow = () => 0; fail = () => 0;
  Object.assign(settings, { maxConcurrent: 2 });
  const m = open();
  for (const j of [...m.list()]) { await m.cancel(j.id); m.remove(j.id); }
  try { await f(m); } catch (e: any) { check(e.message, false, m.list().map((j) => [j.status, j.stage, j.error, j.errorDetail?.slice(-300)])); }
  for (const j of [...m.list()]) { await m.cancel(j.id); }
  await settle();
  await m.shutdown();
}

// ---------------------------------------------------------------- scenarios
await test('vídeo simples', async (m) => {
  const j = m.enqueue(video('/dash-page'));
  await until('fim', () => ended(j));
  check('concluído', j.status === 'completed', j.errorDetail);
  check('um arquivo só, com o nome certo', everything().length === 1 && files()[0]?.startsWith('Vídeo é ção'), everything());
  check('vídeo e áudio', probe(j.filePath!).streams.length === 2);
  check('no histórico', history.length === 1 && history[0].filePath === j.filePath);
});

await test('pausar no áudio e continuar', async (m) => {
  slow = (p) => (isAudioSeg(p) ? 150 : 0);
  const j = m.enqueue(video('/dash-page'));
  await until('áudio', () => hits.filter(isAudioSeg).length > 5);
  await m.pause(j.id);
  await until('pausa', () => j.status === 'paused');
  const before = hits.filter(isVideoSeg).length;
  slow = () => 0;
  m.resume(j.id);
  await until('fim', () => ended(j));
  check('concluído', j.status === 'completed', j.errorDetail);
  check('não baixa o vídeo de novo', hits.filter(isVideoSeg).length === before, [before, hits.filter(isVideoSeg).length]);
  check('um arquivo só, sem sufixo nem sobras', everything().length === 1 && !/360p/.test(files()[0]), everything());
});

await test('cancelar pausado', async (m) => {
  slow = (p) => (isVideoSeg(p) ? 150 : 0);
  const j = m.enqueue(video('/dash-page'));
  await until('vídeo', () => hits.filter(isVideoSeg).length > 4);
  await m.pause(j.id);
  await until('pausa', () => j.status === 'paused');
  await m.cancel(j.id);
  await settle();
  check('cancelado, sem sobras', j.status === 'canceled' && everything().length === 0, everything());
});

await test('cancelar baixando', async (m) => {
  slow = (p) => (isAudioSeg(p) ? 150 : 0);
  const j = m.enqueue(video('/dash-page'));
  await until('áudio', () => hits.filter(isAudioSeg).length > 4);
  await m.cancel(j.id);
  await until('fim', () => ended(j));
  await settle();
  check('sem sobras', everything().length === 0, everything());
});

await test('cancelar na conversão', async (m) => {
  const j = m.enqueue(mp3('/longo.m4a'));
  await until('conversão', () => j.status === 'processing');
  await new Promise((r) => setTimeout(r, 700));
  await m.cancel(j.id);
  await until('fim', () => ended(j));
  await settle();
  check('sem sobras', everything().length === 0, everything());
});

await test('fechar na conversão e reabrir (mp3)', async (m) => {
  const j = m.enqueue(mp3('/longo.m4a'));
  await until('conversão', () => j.status === 'processing');
  await new Promise((r) => setTimeout(r, 700));
  await m.shutdown();
  const again = open();
  const k = again.list().find((x) => x.id === j.id)!;
  check('volta pausado', k.status === 'paused', k.status);
  again.resume(k.id);
  await until('fim', () => ended(k), 90_000);
  check('concluído', k.status === 'completed', k.errorDetail);
  check('mp3 inteiro', Math.abs(lengthOf(k.filePath!) - LONG) < 5, k.filePath && lengthOf(k.filePath));
  check('um arquivo só', everything().length === 1, everything());
  await again.shutdown();
});

await test('fechar com fila', async (m) => {
  slow = (p) => (isVideoSeg(p) ? 200 : 0);
  Object.assign(settings, { maxConcurrent: 1 });
  const jobs = ['1', '2', '3', '4'].map((n) => m.enqueue(video(`/dash-page${n}`)));
  await until('início', () => hits.some(isVideoSeg));
  await m.shutdown();
  await settle();
  check('os da fila não começam ao fechar', spawns.length === 1, spawns);
  check('todos ficam pausados ou na fila', jobs.every((j) => j.status === 'paused' || j.status === 'queued'), jobs.map((j) => j.status));
});

await test('falha imediata não duplica o próximo', async (m) => {
  Object.assign(settings, { maxConcurrent: 3 });
  const blocker = path.join(out, 'arquivo');
  fs.writeFileSync(blocker, 'x');
  m.enqueueMany([video('/same/a', { outputDir: path.join(blocker, 'dentro') }), video('/dash-page')]);
  const j = m.list()[0];
  await until('fim', () => m.list().every(ended));
  check('um processo por item', spawns.length === 1, spawns);
  check('o outro conclui', j.status === 'completed', j.errorDetail);
});

await test('mesmo título ao mesmo tempo', async (m) => {
  m.enqueueMany([video('/same/a'), video('/same/b')]);
  await until('fim', () => m.list().every(ended));
  const [b, a] = m.list();
  check('os dois concluem', a.status === 'completed' && b.status === 'completed', [a.errorDetail, b.errorDetail]);
  check('dois arquivos, cada um com o seu conteúdo', everything().length === 2 && Math.round(lengthOf(a.filePath!)) === 4 && Math.round(lengthOf(b.filePath!)) === 7, everything());
});

await test('nome já existe', async (m) => {
  const first = path.join(out, 'Mesmo título.mp4');
  fs.writeFileSync(first, 'arquivo do usuário');
  const j = m.enqueue(video('/same/a'));
  await until('fim', () => ended(j));
  check('não sobrescreve', fs.readFileSync(first, 'utf8') === 'arquivo do usuário');
  check('salva com outro nome', j.status === 'completed' && j.filePath !== first && lengthOf(j.filePath!) > 3, j.filePath);
  check('sem sobras', everything().length === 2, everything());
});

await test('título muito longo', async (m) => {
  const j = m.enqueue(video('/long-title'));
  await until('fim', () => ended(j));
  check('concluído', j.status === 'completed' && fs.existsSync(j.filePath!), j.errorDetail);
  check('um arquivo só', everything().length === 1, everything());
});
await test('legenda embutida', async (m) => {
  const j = m.enqueue(video('/sub-page', { subtitles: { langs: ['pt'], auto: false, as: 'embed' } }));
  await until('fim', () => ended(j));
  check('faixa de legenda no vídeo', j.status === 'completed' && probe(j.filePath!).streams.some((s: any) => s.codec_type === 'subtitle'), j.errorDetail);
  check('sem arquivos extras', everything().length === 1, everything());
});

await test('legenda em srt', async (m) => {
  const j = m.enqueue(video('/sub-page', { subtitles: { langs: ['pt'], auto: false, as: 'srt' }, namePrefix: '01 - ' }));
  await until('fim', () => ended(j));
  const srt = everything().find((f) => f.endsWith('.pt.srt'));
  check('vídeo e srt com o mesmo nome', !!srt && srt === path.basename(j.filePath!).replace(/\.mp4$/, '.pt.srt') && srt.startsWith('01 - '), everything());
  check('acentos corretos', !!srt && fs.readFileSync(path.join(out, srt), 'utf8').includes('legenda ção'));
});

await test('legenda com erro', async (m) => {
  fail = (p) => (p.endsWith('.vtt') ? 404 : 0);
  const j = m.enqueue(video('/sub-page', { subtitles: { langs: ['pt'], auto: false, as: 'embed' } }));
  await until('fim', () => ended(j));
  check('o vídeo é salvo mesmo assim, com aviso', j.status === 'completed' && !!j.notice, [j.status, j.errorDetail]);
});

await test('trecho de vídeo', async (m) => {
  const j = m.enqueue(video('/dash-page', { clip: { start: 5.5, end: 12 } }));
  await until('fim', () => ended(j), 60_000);
  check('duração do trecho', j.status === 'completed' && Math.abs(lengthOf(j.filePath!) - 6.5) < 0.3, j.filePath ? lengthOf(j.filePath) : j.errorDetail);
  check('trecho no nome', /\(0\.05\.5-0\.12\)\.mp4$/.test(j.filePath ?? ''), j.filePath);
  check('sem sobras', everything().length === 1, everything());
});

await test('trecho até o fim', async (m) => {
  const j = m.enqueue(video('/dash-page', { clip: { start: 15 } }));
  await until('fim', () => ended(j), 60_000);
  check('duração do trecho', j.status === 'completed' && Math.abs(lengthOf(j.filePath!) - 5) < 0.3, j.filePath ? lengthOf(j.filePath) : j.errorDetail);
});

await test('trecho em mp3', async (m) => {
  const j = m.enqueue(mp3('/dash-page', { clip: { start: 3, end: 8 } }));
  await until('fim', () => ended(j), 60_000);
  check('duração do trecho', j.status === 'completed' && Math.abs(lengthOf(j.filePath!) - 5) < 0.3, j.filePath ? lengthOf(j.filePath) : j.errorDetail);
});

await test('falha de conexão', async (m) => {
  let down = true;
  fail = (p) => (down && p.startsWith('/dash-page') ? 503 : 0);
  const j = m.enqueue(video('/dash-page'));
  await until('espera', () => !!j.retryAt);
  check('fica na fila com aviso', j.status === 'queued' && /Nova tentativa/.test(j.stage ?? ''), j.stage);
  down = false;
  await until('fim', () => ended(j));
  check('conclui sozinho', j.status === 'completed', j.errorDetail);
});

await test('falha de conexão repetida no áudio', async (m) => {
  fail = (p) => (p === '/half/a.m4a' ? 503 : 0);
  const j = m.enqueue(video('/half/x.mpd'));
  await until('primeira espera', () => j.retries === 1 && !!j.retryAt);
  const first = j.retryAt;
  await until('segunda espera', () => !!j.retryAt && j.retryAt !== first, 60_000);
  check('o vídeo já baixado não zera a contagem', j.retries === 2, [j.retries, j.stage]);
});

await test('download iniciado na versão 1.4.0', async (m) => {
  slow = (p) => (isAudioSeg(p) ? 150 : 0);
  const j = m.enqueue(video('/dash-page'));
  await until('áudio', () => hits.filter(isAudioSeg).length > 5);
  await m.pause(j.id);
  await until('pausa', () => j.status === 'paused');
  // as 1.4.0 left it: partial files directly in the destination, and no tempDir in jobs.json
  for (const f of fs.readdirSync(j.tempDir!)) fs.renameSync(path.join(j.tempDir!, f), path.join(out, f));
  fs.rmSync(path.dirname(j.tempDir!), { recursive: true });
  j.tempDir = undefined;
  const before = hits.filter(isVideoSeg).length;
  slow = () => 0;
  m.resume(j.id);
  await until('fim', () => ended(j));
  check('continua de onde parou', j.status === 'completed' && hits.filter(isVideoSeg).length === before, [j.errorDetail, everything()]);
  check('um arquivo só', everything().length === 1, everything());
});

await test('fila: pausar tudo, continuar tudo e passar na frente', async (m) => {
  slow = (p) => (isVideoSeg(p) ? 60 : 0);
  Object.assign(settings, { maxConcurrent: 1 });
  const [a, b, c] = ['1', '2', '3'].map((n) => m.enqueue(video(`/dash-page${n}`)));
  await until('início', () => hits.some(isVideoSeg));
  await m.pauseAll();
  await until('pausa', () => m.list().every((j) => j.status === 'paused'));
  check('nenhum começa ao pausar tudo', spawns.length === 1, spawns);
  slow = () => 0;
  m.prioritize(c.id);
  m.resumeAll();
  await until('fim', () => m.list().every(ended), 60_000);
  check('todos concluem', m.list().every((j) => j.status === 'completed'));
  check('o priorizado vai primeiro', c.finishedAt! < a.finishedAt! && c.finishedAt! < b.finishedAt!);
});

await test('limite de velocidade', async (m) => {
  Object.assign(settings, { speedLimit: 400 });
  const t = Date.now();
  const j = m.enqueue(video('/dash-page'));
  await until('fim', () => ended(j));
  Object.assign(settings, { speedLimit: 0 });
  const kb = fs.statSync(j.filePath!).size / 1024;
  check('respeitado', (Date.now() - t) / 1000 > (kb / 400) * 0.8, [kb, (Date.now() - t) / 1000]);
});

await test('análise', async () => {
  const r = await analyze(settings, `${base}/sub-page`);
  check('lê formatos e legendas', r.ok && !!r.info && r.info.videoOptions[0]?.height === 360 && r.info.subtitles.some((s) => s.lang === 'pt' && !s.auto), r);
});

server.close();
await settle();
try { fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }); } catch {}
const bad = results.filter((r) => !r.ok);
console.log(`\n${results.length - bad.length}/${results.length} passaram`);
process.exit(bad.length ? 1 : 0);
