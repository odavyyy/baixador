// Reading a pasted block of text as a list of links (batch download).

export const MAX_BATCH_LINKS = 100;

/** Every http(s) link in the text, in order, without repeats. */
export function extractUrls(text: string): { urls: string[]; duplicates: number } {
  const found = (text.match(/https?:\/\/[^\s<>"']+/gi) ?? []).map((u) => {
    let s = u.replace(/[.,;!]+$/, '');
    // "(see https://x.com/a)" ends with a ")" that is not part of the link
    while (s.endsWith(')') && s.split(')').length > s.split('(').length) s = s.slice(0, -1);
    return s;
  });
  const urls = [...new Set(found)];
  return { urls, duplicates: found.length - urls.length };
}

/** The same for every address of one video (youtu.be/X, watch?v=X&t=9, shorts/X), so repeats can be found. */
export function videoKey(url: string): string {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^(www|m|music)\./, '');
    const id = host === 'youtu.be' ? u.pathname.split('/')[1]
      : host === 'youtube.com' ? u.searchParams.get('v') ?? /^\/(?:shorts|embed|live)\/([^/]+)/.exec(u.pathname)?.[1]
        : undefined;
    if (id) return `youtube:${id}`;
    u.hash = '';
    return u.href;
  } catch {
    return url;
  }
}

/** Seconds in "95", "95s", "1m35s", "1:35" or "1:02:03.5"; undefined when it is none of them. */
export function parseTime(text: string): number | undefined {
  const t = text.trim().toLowerCase().replace(',', '.');
  if (/^\d+(\.\d+)?s?$/.test(t)) return parseFloat(t);
  if (/^\d+(:[0-5]?\d){1,2}(\.\d+)?$/.test(t)) return t.split(':').reduce((sum, part) => sum * 60 + Number(part), 0);
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(t);
  return m && t ? Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : undefined;
}

/** Start time carried by a link (?t=608, &start=90, #t=1m30s). */
export function startTimeOf(url: string): number | undefined {
  try {
    const u = new URL(url);
    const raw = u.searchParams.get('t') ?? u.searchParams.get('start') ?? /^#t=(.+)$/.exec(u.hash)?.[1];
    return raw ? parseTime(raw) || undefined : undefined;
  } catch {
    return undefined;
  }
}

/** 95 -> "1:35", 3723.5 -> "1:02:03.5" */
export function clock(seconds: number): string {
  const tenths = Math.round(seconds * 10);
  const s = Math.floor(tenths / 10) % 60, m = Math.floor(tenths / 600) % 60, h = Math.floor(tenths / 36000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${h ? `${h}:${pad(m)}` : m}:${pad(s)}${tenths % 10 ? `.${tenths % 10}` : ''}`;
}
