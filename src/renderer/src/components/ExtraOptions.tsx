import { useMemo, useState } from 'react';
import { clock, parseTime } from '@shared/links';
import type { Clip, SubtitleChoice, SubtitleTrack } from '@shared/types';
import { Segmented, Select, Toggle, cx } from './ui';

function Option({ label, hint, checked, onChange, children }: { label: string; hint: string; checked: boolean; onChange: (v: boolean) => void; children?: React.ReactNode }) {
  return (
    <div className="py-3">
      <label className="flex cursor-pointer items-center gap-3">
        <span className="min-w-0 flex-1">
          <span className="block text-[13.5px] font-medium">{label}</span>
          <span className="block text-[12.5px] text-muted">{hint}</span>
        </span>
        <Toggle label={label} checked={checked} onChange={onChange} />
      </label>
      {checked && children && <div className="mt-3 animate-in">{children}</div>}
    </div>
  );
}

// ---------------------------------------------------------------- part of the video

export interface ClipState { on: boolean; start: string; end: string }
export const initialClip = (duration?: number, start?: number): ClipState => ({ on: false, start: clock(start && (!duration || start < duration) ? start : 0), end: duration ? clock(duration) : '' });

/** The chosen part, `undefined` when off, or the reason it can't be used. */
export function readClip(c: ClipState, duration?: number): { clip?: Clip; error?: string } {
  if (!c.on) return {};
  const toEnd = !c.end.trim();
  const start = parseTime(c.start), end = toEnd ? duration : parseTime(c.end);
  if (start === undefined || (end === undefined && !toEnd)) return { error: 'Escreva os tempos como 1:30 ou 1:02:03.' };
  if (end === undefined) return start > 0 ? { clip: { start } } : {}; // the site doesn't say how long it is
  if (end <= start) return { error: 'O fim precisa vir depois do início.' };
  if (duration && end > duration + 1) return { error: `O vídeo termina em ${clock(duration)}.` };
  if (duration && start <= 0 && end >= duration - 0.5) return {}; // that's the whole video
  return { clip: { start, end } };
}

export function ClipOption({ value, onChange, duration, linkStart }: { value: ClipState; onChange: (c: ClipState) => void; duration?: number; linkStart?: number }) {
  const { clip, error } = readClip(value, duration);
  const field = (key: 'start' | 'end', label: string) => (
    <label className="flex items-center gap-2 text-[13px] text-muted">
      {label}
      <input
        value={value[key]}
        onChange={(e) => onChange({ ...value, [key]: e.target.value })}
        onFocus={(e) => e.target.select()}
        placeholder={key === 'end' ? 'até o fim' : '0:00'}
        spellCheck={false}
        aria-invalid={!!error}
        className={cx('focus-ring h-9 w-[104px] rounded-lg border bg-elev/60 px-3 text-[13.5px] tabular-nums text-fg', error ? 'border-bad/60' : 'border-line/70')}
      />
    </label>
  );
  return (
    <Option label="Baixar só um trecho" hint={linkStart ? `O link aponta para ${clock(linkStart)}.` : 'Escolha onde começa e onde termina.'} checked={value.on} onChange={(on) => onChange({ ...value, on })}>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        {field('start', 'Início')}
        {field('end', 'Fim')}
        <span className={cx('text-[12.5px]', error ? 'text-bad' : 'text-muted')}>{error ?? (!clip ? 'O vídeo inteiro' : clip.end === undefined ? `De ${clock(clip.start)} até o fim` : `Trecho de ${clock(clip.end - clip.start)}`)}</span>
      </div>
      <p className="mt-2 text-[12.5px] text-faint">O corte exato recodifica o trecho, então demora mais que um download comum. Se pausar, ele recomeça do início.</p>
    </Option>
  );
}

// ---------------------------------------------------------------- subtitles

const names = new Intl.DisplayNames(['pt-BR'], { type: 'language' });
export function languageName(code: string): string {
  try {
    const n = names.of(code.replace(/-orig$/, '')) ?? code;
    return n.charAt(0).toUpperCase() + n.slice(1);
  } catch {
    return code;
  }
}
const quote = (lang: string) => lang.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** What yt-dlp accepts when the languages of each video are not known (playlists). */
const ANY: SubtitleTrack[] = [{ lang: 'pt.*', name: 'Português', auto: false }, { lang: 'en.*', name: 'Inglês', auto: false }, { lang: 'es.*', name: 'Espanhol', auto: false }];

export interface SubsState { on: boolean; key: string; as: SubtitleChoice['as'] }
const keyOf = (t: SubtitleTrack) => `${t.auto ? 'a' : 'm'}:${t.lang}`;

export function useSubtitles(tracks?: SubtitleTrack[]) {
  const options = useMemo(() => {
    const order = (t: SubtitleTrack) => (/^pt/i.test(t.lang) ? 0 : /^en/i.test(t.lang) ? 1 : 2) + (t.auto ? 0.5 : 0);
    return tracks ? [...tracks].sort((a, b) => order(a) - order(b)) : ANY;
  }, [tracks]);
  const [state, setState] = useState<SubsState>({ on: false, key: options[0] ? keyOf(options[0]) : '', as: 'embed' });
  const chosen = options.find((t) => keyOf(t) === state.key);
  const choice: SubtitleChoice | undefined = state.on && chosen ? { langs: [tracks ? quote(chosen.lang) : chosen.lang], auto: chosen.auto, as: state.as } : undefined;
  return { options, state, setState, choice, known: !!tracks };
}

export function SubtitleOption({ subs, cut }: { subs: ReturnType<typeof useSubtitles>; cut?: boolean }) {
  const { options, state, setState, known } = subs;
  if (!options.length) return null;
  if (cut) return <p className="py-3 text-[12.5px] text-muted">Legendas só estão disponíveis para o vídeo inteiro, porque ficariam fora de sincronia no trecho.</p>;
  return (
    <Option label="Legendas" hint={known ? `${options.length} ${options.length === 1 ? 'opção disponível' : 'opções disponíveis'} neste vídeo.` : 'Nos vídeos que tiverem o idioma escolhido.'} checked={state.on} onChange={(on) => setState({ ...state, on })}>
      <div className="flex flex-wrap items-center gap-3">
        <Select
          label="Idioma da legenda"
          className="w-[250px]"
          value={state.key}
          onChange={(key) => setState({ ...state, key })}
          options={options.map((t) => ({ value: keyOf(t), label: `${known ? languageName(t.lang) : t.name}${t.auto ? ' (automática)' : ''}` }))}
        />
        <Segmented<SubtitleChoice['as']> size="sm" value={state.as} onChange={(as) => setState({ ...state, as })} options={[{ value: 'embed', label: 'Dentro do vídeo' }, { value: 'srt', label: 'Arquivo .srt' }]} />
      </div>
    </Option>
  );
}
