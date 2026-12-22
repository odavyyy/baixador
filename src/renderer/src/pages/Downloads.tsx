import { memo, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, ChevronDown, Download, FileVideo, ListStart, FolderOpen, Pause, Play, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import type { Job } from '@shared/types';
import { clock } from '@shared/links';
import { api, useStore, type Page } from '../lib/store';
import { Badge, Button, Card, Empty, IconButton, PageHeader, Progress, Thumb, cx } from '../components/ui';
import { bytes, eta, isAudioMode, modeLabel, speed } from '../lib/format';

// Covers of jobs left from an earlier run are not fetched again from the site just because the list is shown:
// finished ones use the copy cached with the history, the others show a placeholder.
const SESSION_START = Date.now();

const STATUS: Record<Job['status'], { label: string; tone: 'muted' | 'accent' | 'ok' | 'bad' | 'warn' }> = {
  queued: { label: 'Aguardando', tone: 'muted' },
  downloading: { label: 'Baixando', tone: 'accent' },
  processing: { label: 'Convertendo', tone: 'warn' },
  paused: { label: 'Pausado', tone: 'muted' },
  completed: { label: 'Concluído', tone: 'ok' },
  error: { label: 'Erro', tone: 'bad' },
  canceled: { label: 'Cancelado', tone: 'muted' },
};

export function DownloadsPage() {
  const { jobs, go, history, openFile } = useStore();
  const covers = useMemo(() => new Map(history.map((h) => [h.id, h.thumbnail])), [history]);
  const cardProps = (j: Job) => {
    const cached = covers.get(j.id);
    return { cover: cached?.startsWith('thumb://') ? cached : j.createdAt >= SESSION_START ? j.thumbnail : undefined, go, openFile };
  };
  const active = jobs.filter((j) => j.status === 'downloading' || j.status === 'processing');
  // the queue is taken from the end of the list, so the next one to start is shown first
  const waiting = jobs.filter((j) => j.status === 'queued' || j.status === 'paused').reverse().sort((a, b) => Number(a.status === 'paused') - Number(b.status === 'paused'));
  const done = jobs.filter((j) => j.status === 'completed' || j.status === 'error' || j.status === 'canceled').sort((a, b) => (b.finishedAt ?? b.createdAt) - (a.finishedAt ?? a.createdAt));
  const canPause = jobs.some((j) => j.status === 'downloading' || j.status === 'queued');
  const paused = jobs.filter((j) => j.status === 'paused').length;
  const totalSpeed = active.reduce((s, j) => s + (j.speed ?? 0), 0);

  return (
    <div>
      <PageHeader
        title="Downloads"
        subtitle={active.length ? `${active.length} em andamento${totalSpeed ? ` · ${speed(totalSpeed)}` : ''}${waiting.length ? ` · ${waiting.length} na fila` : ''}` : waiting.length ? `${waiting.length} na fila` : 'Acompanhe aqui tudo o que você está baixando.'}
        right={<>
          {canPause && <Button icon={<Pause size={15} />} onClick={() => api.pauseAll()}>Pausar tudo</Button>}
          {!canPause && paused > 1 && <Button icon={<Play size={15} />} onClick={() => api.resumeAll()}>Continuar tudo</Button>}
          <Button variant="primary" icon={<Plus size={16} />} onClick={() => go('home')}>Novo download</Button>
        </>}
      />
      {!jobs.length && (
        <Empty icon={<Download size={24} />} title="Nenhum download ainda" msg="Cole um link na tela Início, escolha a qualidade e clique em Baixar." action={<Button variant="primary" onClick={() => go('home')}>Ir para o Início</Button>} />
      )}
      {active.length > 0 && <Section title="Em andamento">{active.map((j) => <JobCard key={j.id} job={j} {...cardProps(j)} />)}</Section>}
      {waiting.length > 0 && <Section title="Fila e pausados">{waiting.map((j, i) => <JobCard key={j.id} job={j} canPromote={i > 0} {...cardProps(j)} />)}</Section>}
      {done.length > 0 && (
        <Section title="Finalizados" right={<Button size="sm" variant="ghost" icon={<Trash2 size={14} />} onClick={() => api.clearFinished()}>Limpar lista</Button>}>
          {done.map((j) => <JobCard key={j.id} job={j} {...cardProps(j)} />)}
        </Section>
      )}
    </div>
  );
}

function Section({ title, right, children }: { title: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="mb-7">
      <div className="mb-2.5 flex items-center justify-between">
        <h2 className="text-[13px] font-medium text-muted">{title}</h2>
        {right}
      </div>
      <div className="space-y-2">{children}</div>
    </section>
  );
}

/** Every update sends new objects for the whole list; only the cards whose job really changed are drawn again. */
export const JobCard = memo(JobCardView, (a, b) => a.canPromote === b.canPromote && a.cover === b.cover && JSON.stringify(a.job) === JSON.stringify(b.job));

interface CardProps { job: Job; canPromote?: boolean; cover?: string; go: (p: Page) => void; openFile: (path: string) => Promise<void> }

function JobCardView({ job: j, canPromote, cover, go, openFile }: CardProps) {
  const [showDetail, setShowDetail] = useState(false);
  const st = STATUS[j.status];
  const running = j.status === 'downloading' || j.status === 'processing';
  const processing = j.status === 'processing';
  const canPause = j.status === 'downloading' || j.status === 'queued';
  const finished = j.status === 'completed' || j.status === 'error' || j.status === 'canceled';

  const line = (() => {
    if (j.status === 'completed') return j.notice ?? `${bytes(j.total)} · salvo em ${j.outputDir}`;
    if (j.status === 'error') return j.error;
    if (j.status === 'canceled') return 'Download cancelado.';
    if (j.status === 'queued') return j.stage ?? 'Aguardando vaga na fila…';
    if (j.status === 'paused') return j.downloaded ? `Pausado em ${Math.floor(j.progress)}% · ${bytes(j.downloaded)} baixados` : 'Pausado';
    if (processing) return `${j.stage ?? 'Processando'}…`;
    return [j.stage, j.downloaded ? `${bytes(j.downloaded)} de ${bytes(j.total)}` : '', speed(j.speed), eta(j.eta)].filter(Boolean).join(' · ');
  })();

  return (
    <Card className={cx('lazy-row p-3.5 transition-colors', j.status === 'error' && 'border-bad/30')}>
      <div className="flex items-center gap-4">
        <Thumb src={cover} audio={isAudioMode(j.mode)} className="aspect-video w-[112px] shrink-0 rounded-md" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <div className="truncate text-[14px] font-medium" title={j.title}>{j.title}</div>
          </div>
          <div className="mt-1 flex items-center gap-1.5">
            <Badge tone={st.tone}>
              {j.status === 'completed' && <CheckCircle2 size={12} />}
              {j.status === 'error' && <AlertCircle size={12} />}
              {st.label}
            </Badge>
            <Badge>{modeLabel[j.mode]}</Badge>
            <Badge>{j.qualityLabel}</Badge>
            {j.clip && <Badge>{clock(j.clip.start)} a {j.clip.end === undefined ? 'fim' : clock(j.clip.end)}</Badge>}
            {j.subtitles && <Badge>Legendas</Badge>}
            {running && !processing && <span className="ml-1 text-[12.5px] font-semibold tabular-nums text-fg">{Math.floor(j.progress)}%</span>}
          </div>
          {!finished && (
            <div className="mt-2.5">
              <Progress value={j.progress} tone={j.status === 'paused' || j.status === 'queued' ? 'muted' : 'accent'} indeterminate={processing} />
            </div>
          )}
          <div className={cx('mt-1.5 truncate text-[12.5px] tabular-nums', j.status === 'error' ? 'text-bad' : 'text-muted')} title={line}>{line}</div>
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          {canPromote && <IconButton title="Baixar antes dos outros" tone="accent" onClick={() => api.prioritize(j.id)}><ListStart size={16} /></IconButton>}
          {canPause && <IconButton title="Pausar" onClick={() => api.pause(j.id)}><Pause size={16} /></IconButton>}
          {j.status === 'paused' && <IconButton title="Continuar" tone="accent" onClick={() => api.resume(j.id)}><Play size={16} /></IconButton>}
          {(j.status === 'error' || j.status === 'canceled') && <IconButton title="Tentar novamente" tone="accent" onClick={() => api.retry(j.id)}><RotateCcw size={16} /></IconButton>}
          {j.status === 'completed' && j.filePath && (
            <>
              <IconButton title="Abrir arquivo" tone="accent" onClick={() => openFile(j.filePath!)}><FileVideo size={16} /></IconButton>
              <IconButton title="Abrir pasta" onClick={() => api.showInFolder(j.filePath!)}><FolderOpen size={16} /></IconButton>
            </>
          )}
          {!finished && <IconButton title="Cancelar" tone="bad" onClick={() => api.cancel(j.id)}><X size={16} /></IconButton>}
          {finished && <IconButton title="Remover da lista" tone="bad" onClick={() => api.removeJob(j.id)}><Trash2 size={15} /></IconButton>}
        </div>
      </div>
      {j.status === 'error' && j.errorDetail && (
        <div className="mt-2 pl-[128px]">
          <button onClick={() => setShowDetail((v) => !v)} className="flex items-center gap-1 text-[12px] text-faint hover:text-muted">
            <ChevronDown size={13} className={cx('transition-transform', showDetail && 'rotate-180')} /> Detalhes técnicos
          </button>
          {showDetail && (
            <div className="mt-2 animate-in">
              <pre className="selectable max-h-40 overflow-auto whitespace-pre-wrap rounded-lg bg-bg p-3 font-mono text-[11.5px] text-muted">{j.errorDetail.split('\n').slice(-8).join('\n')}</pre>
              <button onClick={() => go('diagnostics')} className="mt-1.5 text-[12px] text-accent hover:underline">Abrir Diagnóstico</button>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
