// Fast tests without yt-dlp or FFmpeg: reading links, times, yt-dlp's answers and errors, and the tool installer
// (against a fake server on 127.0.0.1). Usage: npm run test:unit
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { clock, extractUrls, parseTime, startTimeOf, videoKey } from '../src/shared/links';
import { childEnv, fatalLines, friendlyError, NETWORK_ERROR, parseInfo, parsePlaylist, parseSubtitles, playlistUrlOf } from '../src/main/ytdlp';
import { freeName } from '../src/main/downloads';
import { expectedHash, SOURCES, ToolInstaller } from '../src/main/install';
import { eta } from '../src/renderer/src/lib/format';
import type { InstallState, ToolName } from '../src/shared/types';

let bad = 0, total = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  total++;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) bad++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `\n      veio     ${JSON.stringify(got)}\n      esperado ${JSON.stringify(want)}`}`);
};

// ---------------------------------------------------------------- links and times
const same = ['https://youtu.be/aqz-KE-bpKQ?t=608', 'https://www.youtube.com/watch?v=aqz-KE-bpKQ', 'https://m.youtube.com/watch?list=PL1&v=aqz-KE-bpKQ', 'https://www.youtube.com/shorts/aqz-KE-bpKQ', 'https://music.youtube.com/watch?v=aqz-KE-bpKQ'];
eq('um vídeo, vários endereços', [...new Set(same.map(videoKey))], ['youtube:aqz-KE-bpKQ']);
eq('outros sites: o endereço sem a âncora', videoKey('https://vimeo.com/1?a=2#x'), 'https://vimeo.com/1?a=2');
eq('links em um texto', extractUrls('veja (https://a.com/x) e https://b.com/y, https://a.com/x.'), { urls: ['https://a.com/x', 'https://b.com/y'], duplicates: 1 });
eq('tempos', ['95', '95s', '1m35s', '1:35', '1:02:03,5', '1h', '', 'abc', '1:75'].map(parseTime), [95, 95, 95, 95, 3723.5, 3600, undefined, undefined, undefined]);
eq('início no link', ['https://youtu.be/x?t=608', 'https://youtube.com/embed/x?start=90', 'https://a.com/v#t=1m30s', 'https://youtu.be/x?t=0', 'https://youtu.be/x'].map(startTimeOf), [608, 90, 90, undefined, undefined]);
eq('relógio', [0, 95, 3723.5, 59.96].map(clock), ['0:00', '1:35', '1:02:03.5', '1:00']);
eq('tempo restante', [30, 3599, 7170, 7199].map(eta), ['30 s restantes', '1 h restante', '2 h restantes', '2 h restantes']);
eq('playlist no link', [playlistUrlOf('https://www.youtube.com/watch?v=a&list=PLx'), playlistUrlOf('https://www.youtube.com/watch?v=a&list=RDa')], ['https://www.youtube.com/playlist?list=PLx', undefined]);

// ---------------------------------------------------------------- yt-dlp's answers
const info = parseInfo({
  id: 'x', title: 'T', duration: 100, extractor_key: 'Youtube', language: 'en',
  formats: [
    { format_id: 'sb0', ext: 'mhtml', format_note: 'storyboard' },
    { format_id: '140', ext: 'm4a', vcodec: 'none', acodec: 'mp4a.40.2', abr: 129, filesize: 1000 },
    { format_id: '251', ext: 'webm', vcodec: 'none', acodec: 'opus', abr: 140, filesize: 1200 },
    { format_id: '137', ext: 'mp4', vcodec: 'avc1.64', acodec: 'none', height: 1080, width: 1920, fps: 30, tbr: 4000, filesize: 50000, protocol: 'https' },
    { format_id: '399', ext: 'mp4', vcodec: 'av01.0', acodec: 'none', height: 1080, width: 1920, fps: 30, tbr: 4100, filesize: 40000, protocol: 'https' },
    { format_id: '313', ext: 'webm', vcodec: 'vp9', acodec: 'none', height: 2160, width: 3840, fps: 30, tbr: 9000, protocol: 'https' },
  ],
}, 'https://youtu.be/x?t=5');
eq('resoluções', info.videoOptions.map((o) => [o.label, o.mp4FormatId, o.mp4Codec, o.bestFormatId]), [['2160p', '313', 'VP9', '313'], ['1080p', '137', 'H.264', '399']]);
eq('tamanho do MP4 soma o áudio', info.videoOptions[1].mp4Size, 51000);
eq('áudios, do melhor ao pior', info.audioOptions.map((a) => a.formatId), ['251', '140']);
eq('mantém o endereço original', info.url, 'https://youtu.be/x?t=5');
const odd = parseInfo({ id: 'x', title: 'T', formats: [
  { format_id: '773', ext: 'm4a', format_note: 'medium', tbr: 336 },
  { format_id: '328', ext: 'm4a', vcodec: 'none', acodec: 'ec-3', abr: 384, filesize: 900 },
  { format_id: '140', ext: 'm4a', vcodec: 'none', acodec: 'mp4a.40.2', abr: 129, filesize: 300 },
  { format_id: '137', ext: 'mp4', vcodec: 'avc1', acodec: 'none', height: 1080, fps: 30, filesize: 5000 },
] }, 'u');
eq('áudio de codec desconhecido não vira resolução', [odd.videoOptions.map((o) => o.label), odd.audioOptions.map((a) => a.formatId)], [['1080p'], ['328', '140']]);
eq('MP4 usa AAC, não Dolby', odd.videoOptions[0].mp4Size, 5300);
const only = parseInfo({ id: 'x', title: 'T', format_id: '0', ext: 'mp3', url: 'x' }, 'u');
eq('link direto de mp3 é só áudio', only.videoOptions.length, 0);
const track = [{ ext: 'vtt', name: 'N' }];
eq('legendas úteis', parseSubtitles({ subtitles: { fr: track, live_chat: track }, automatic_captions: { 'en-orig': track, en: track, pt: track, de: track, fr: track } }).map((s) => [s.lang, s.auto]), [['fr', false], ['en-orig', true], ['pt', true]]);
eq('playlist sem itens privados', parsePlaylist({ title: 'P', entries: [{ id: 'a', url: 'https://a.com/1', title: 'A' }, { id: 'b', url: 'https://a.com/2', title: '[Private video]' }, null] }, 'u'), { url: 'u', title: 'P', entries: [{ id: 'a', url: 'https://a.com/1', title: 'A' }], skipped: 1 });

const says = (text: string, part: string) => eq(`erro: ${text.slice(0, 60)}`, friendlyError(`WARNING: x\nERROR: ${text}`).includes(part), true);
says('[youtube] x: Video unavailable. The uploader has not made this video available in your country', 'região');
says('[youtube] x: Video unavailable. This video has been removed by the uploader', 'removido');
const PAGE_404 = 'ERROR: [generic] x: Unable to download webpage: HTTP Error 404: Not Found (caused by <HTTPError 404: Not Found>)';
eq('página inexistente não é falha de conexão', NETWORK_ERROR.test(PAGE_404), false);
eq('avisos não contam como a causa', fatalLines('WARNING: subtitle timed out\n[download] Got error: timed out. Retrying (1/10)...\nERROR: Private video'), 'ERROR: Private video');
eq('erro explicado na linha seguinte', friendlyError('ERROR: \n[download] Got error: HTTP Error 503: Service Unavailable. Giving up after 10 retries').includes('conexão'), true);
eq('pasta dos programas entra no fim do PATH', Object.entries(childEnv()).filter(([k]) => /^path$/i.test(k)).map(([, v]) => /bin$/.test(v!)), [true]);
eq('site fora do ar é falha de conexão', NETWORK_ERROR.test("Unable to download webpage: <urlopen error [Errno 11001] getaddrinfo failed>"), true);
says('[youtube] x: Sign in to confirm your age', 'idade');
says('[youtube] x: Sign in to confirm you’re not a bot', 'robô');
says('Failed to decrypt with DPAPI', 'Firefox');
says('Could not copy Chrome cookie database', 'cookies');
says('Unable to download webpage: <urlopen error [Errno 11001] getaddrinfo failed>', 'conexão');
says('unable to download video data: HTTP Error 403: Forbidden', '403');
eq('só falhas de conexão são tentadas de novo', ['HTTP Error 503: x', 'The read operation timed out', 'Private video', 'HTTP Error 403'].map((t) => NETWORK_ERROR.test(t)), [true, true, false, false]);

// ---------------------------------------------------------------- files
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'baixador-unit-'));
const seen: string[] = [];
for (let i = 0; i < 4; i++) { const n = freeName(dir, 'a', '.mp4', ['720p']); seen.push(n); fs.writeFileSync(path.join(dir, `${n}.mp4`), ''); }
eq('nomes livres', seen, ['a', 'a (720p)', 'a (2)', 'a (3)']);

// ---------------------------------------------------------------- installer
eq('hash no formato do Deno', expectedHash(`\nAlgorithm : SHA256\nHash      : ${'A'.repeat(64)}\nPath      : C:\\a\\deno\\${SOURCES.deno.file}\n`, SOURCES.deno.file), 'a'.repeat(64));
eq('hash de outro arquivo não serve', expectedHash(`Hash : ${'A'.repeat(64)}\nPath : C:\\outro.zip`, SOURCES.deno.file), undefined);

const pack = path.join(dir, 'pack');
fs.mkdirSync(path.join(pack, 'ffmpeg-x', 'bin'), { recursive: true });
for (const f of ['ffmpeg.exe', 'ffprobe.exe', 'ffplay.exe', 'avcodec-62.dll']) fs.writeFileSync(path.join(pack, 'ffmpeg-x', 'bin', f), f);
fs.writeFileSync(path.join(pack, 'ffmpeg-x', 'LICENSE.txt'), 'x');
const tar = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
execFileSync(tar, ['-a', '-cf', path.join(dir, SOURCES.ffmpeg.file), '-C', pack, 'ffmpeg-x']);
const served: Record<string, Buffer> = { [SOURCES.ffmpeg.file]: fs.readFileSync(path.join(dir, SOURCES.ffmpeg.file)), 'yt-dlp.exe': Buffer.from('MZ yt-dlp') };
let trick: 'none' | 'hash' | 'redirect' | 'slow' = 'none';
const server = http.createServer((req, res) => {
  const name = req.url!.slice(1);
  if (name === SOURCES.ytdlp.sums || name === SOURCES.ffmpeg.sums) return void res.end(Object.entries(served).map(([n, b]) => `${trick === 'hash' ? '0'.repeat(64) : createHash('sha256').update(b).digest('hex')}  ${n}`).join('\n'));
  if (!served[name]) return void res.writeHead(404).end();
  if (trick === 'redirect') return void res.writeHead(302, { location: 'https://example.com/x.exe' }).end();
  res.writeHead(200, { 'content-length': served[name].length });
  if (trick === 'slow') return void res.write(served[name].subarray(0, 3));
  res.end(served[name]);
});
await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${(server.address() as any).port}`;
const fake = Object.fromEntries(Object.entries(SOURCES).map(([k, v]) => [k, { ...v, base: `${origin}/` }])) as typeof SOURCES;
async function install(what: ToolName[], how: typeof trick, during?: (i: ToolInstaller) => void) {
  trick = how;
  const bin = fs.mkdtempSync(path.join(dir, 'bin-'));
  const done: string[] = [];
  const it = new ToolInstaller(bin, () => {}, fake, origin);
  const run = it.install(what, (tool, exe) => { done.push(`${tool}:${path.basename(exe)}`); });
  if (during) setTimeout(() => during(it), 300);
  const s: InstallState = await run;
  return [s.status, done, fs.readdirSync(bin).sort()];
}
eq('instala yt-dlp e FFmpeg (só o necessário)', await install(['ytdlp', 'ffmpeg'], 'none'), ['done', ['ytdlp:yt-dlp.exe', 'ffmpeg:ffmpeg.exe'], ['avcodec-62.dll', 'ffmpeg.exe', 'ffprobe.exe', 'yt-dlp.exe']]);
eq('hash errado: nada é instalado', await install(['ytdlp'], 'hash'), ['error', [], []]);
eq('desvio para outro site: nada é instalado', await install(['ytdlp'], 'redirect'), ['error', [], []]);
eq('cancelar: nada fica', await install(['ytdlp'], 'slow', (i) => i.cancel()), ['canceled', [], []]);

server.closeAllConnections();
server.close();
fs.rmSync(dir, { recursive: true, force: true });
console.log(`\n${total - bad}/${total} passaram`);
process.exit(bad ? 1 : 0);
