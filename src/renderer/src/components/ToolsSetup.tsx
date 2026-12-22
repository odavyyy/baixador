import { AlertCircle, Download, Loader2 } from 'lucide-react';
import type { ToolName } from '@shared/types';
import { api, useStore } from '../lib/store';
import { bytes } from '../lib/format';
import { Button, Progress, cx } from './ui';

const NAMES: Record<ToolName, string> = { ytdlp: 'yt-dlp', ffmpeg: 'FFmpeg', deno: 'Deno' };
const STAGE = { downloading: 'Baixando', verifying: 'Conferindo', extracting: 'Extraindo' };
const list = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}` : names[0]);

/** Offers to install whatever is missing among yt-dlp, FFmpeg and Deno, and shows the progress. */
export function ToolsSetup({ className }: { className?: string }) {
  const { tools, install, startInstall, go, page } = useStore();
  if (!tools) return null;
  const missing = (Object.keys(NAMES) as ToolName[]).filter((t) => !tools[t].ok);
  const running = install.status === 'running';
  if (!missing.length && !running) return null;
  const required = missing.some((t) => t !== 'deno');
  const names = list(missing.map((t) => NAMES[t]));

  return (
    <div className={cx('rounded-xl border bg-card p-4 animate-in', required ? 'border-warn/40' : 'border-line/70', className)} role="status">
      {running ? (
        <>
          <div className="flex items-center gap-3">
            <Loader2 size={17} className="shrink-0 animate-spin text-accent" />
            <div className="min-w-0 flex-1 text-[13.5px]">
              <span className="font-medium">{STAGE[install.stage ?? 'downloading']} {install.tool ? NAMES[install.tool] : ''}</span>
              {install.stage === 'downloading' && install.received ? <span className="tabular-nums text-muted"> · {bytes(install.received)}{install.total ? ` de ${bytes(install.total)}` : ''}</span> : null}
            </div>
            <Button size="sm" variant="ghost" onClick={() => api.cancelInstall()}>Cancelar</Button>
          </div>
          <div className="mt-3"><Progress value={install.total ? ((install.received ?? 0) / install.total) * 100 : 0} indeterminate={install.stage !== 'downloading'} /></div>
        </>
      ) : (
        <div className="flex items-start gap-3">
          <AlertCircle size={17} className={cx('mt-0.5 shrink-0', required ? 'text-warn' : 'text-muted')} />
          <div className="min-w-0 flex-1 text-[13px] text-muted">
            <div className="text-[13.5px] font-medium text-fg">{required ? `Falta instalar ${names}` : 'O YouTube funciona melhor com o Deno'}</div>
            <p className="mt-0.5">
              {required ? 'O Baixador usa esses programas gratuitos para baixar e converter. ' : 'Sem ele, o yt-dlp pode não encontrar todas as qualidades. '}
              A instalação baixa {missing.length > 1 ? 'os arquivos oficiais' : 'o arquivo oficial'} do GitHub, confere {missing.length > 1 ? 'cada um' : 'o arquivo'} e guarda na pasta do app.
            </p>
            {install.status === 'error' && <p className="mt-1.5 text-bad">{install.error}</p>}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {required && page !== 'settings' && <Button size="sm" variant="ghost" onClick={() => go('settings')}>Já tenho</Button>}
            <Button size="sm" variant={required ? 'primary' : 'secondary'} icon={<Download size={14} />} onClick={() => startInstall(missing)}>{install.status === 'error' ? 'Tentar de novo' : 'Instalar'}</Button>
          </div>
        </div>
      )}
    </div>
  );
}
