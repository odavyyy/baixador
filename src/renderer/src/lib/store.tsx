import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { extractUrls } from '@shared/links';
import type { ConvertRequest, ConvertSettings, ConvertState, EncoderPref, MediaProbe } from '@shared/convert';
import type { Api, FailedLink, HistoryItem, InstallState, Job, MediaInfo, PlaylistInfo, Settings, ToolName, ToolStatus } from '@shared/types';

declare global { interface Window { api: Api } }
export const api = window.api;

/** Converter page choices, kept here so they survive switching pages. */
export interface ConverterUi {
  probe?: MediaProbe;
  mode: 'simple' | 'custom';
  presetId: string;
  overrides: Partial<ConvertSettings>;
  limitMB?: number;
  custom: ConvertSettings | null;
  encoder: EncoderPref;
  outputDir?: string;
  retryCpu?: () => void;
}

export type Page = 'converter' | 'home' | 'downloads' | 'completed' | 'history' | 'settings' | 'diagnostics';

export interface Toast {
  id: number;
  kind: 'ok' | 'error' | 'info';
  title: string;
  msg?: string;
  action?: { label: string; run: () => void };
}

/** State of the Início page, kept here so it survives switching pages. */
export interface HomeState {
  url: string;
  phase: 'idle' | 'analyzing' | 'ready' | 'error';
  info?: MediaInfo;
  playlist?: PlaylistInfo;
  error?: string;
  errorDetail?: string;
  /** "several links" mode and the text typed in it */
  batchMode?: boolean;
  batchText?: string;
  batchProgress?: { done: number; total: number };
  failed?: FailedLink[];
}

interface Store {
  settings: Settings | null;
  updateSettings: (p: Partial<Settings>) => Promise<void>;
  jobs: Job[];
  history: HistoryItem[];
  page: Page;
  go: (p: Page) => void;
  toasts: Toast[];
  toast: (t: Omit<Toast, 'id'>) => void;
  dismiss: (id: number) => void;
  dark: boolean;
  home: HomeState;
  setHome: React.Dispatch<React.SetStateAction<HomeState>>;
  analyzeUrl: (url: string) => Promise<void>;
  analyzeList: (urls: string[], text: string) => Promise<void>;
  tools: ToolStatus | null;
  recheckTools: () => Promise<void>;
  install: InstallState;
  startInstall: (tools: ToolName[]) => Promise<void>;
  /** opens a file made by the app, saying why when it can't */
  openFile: (path: string) => Promise<void>;
  /** what every pasted or dropped text goes through: one link is analyzed, several open the list */
  takeText: (text: string) => boolean;
  convert: ConvertState;
  conv: ConverterUi;
  setConv: React.Dispatch<React.SetStateAction<ConverterUi>>;
  startConvert: (req: ConvertRequest) => Promise<{ ok: boolean; error?: string }>;
  dismissConvert: () => void;
}

const Ctx = createContext<Store>(null as any);
export const useStore = () => useContext(Ctx);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [page, setPage] = useState<Page>('home');
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [systemDark, setSystemDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches);
  const [home, setHome] = useState<HomeState>({ url: '', phase: 'idle' });
  const [tools, setTools] = useState<ToolStatus | null>(null);
  const [convert, setConvert] = useState<ConvertState>({ status: 'idle', progress: 0 });
  const [conv, setConv] = useState<ConverterUi>({ mode: 'simple', presetId: 'whatsapp', overrides: {}, custom: null, encoder: 'auto' });
  useEffect(() => { api.getConversion().then(setConvert); return api.onConversion(setConvert); }, []);
  const startConvert = useCallback(async (req: ConvertRequest) => {
    const r = await api.startConversion(req);
    // a CPU retry is offered after a GPU failure, never started on its own
    if (r.ok) setConv((c) => ({ ...c, retryCpu: () => { void startConvert({ ...req, pref: 'cpu' }); } }));
    return r;
  }, []);
  const dismissConvert = useCallback(() => setConvert({ status: 'idle', progress: 0 }), []);
  const prevStatus = useRef(new Map<string, string>());
  const tid = useRef(1);
  const announced = useRef(new Set<string>());

  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const toast = useCallback((t: Omit<Toast, 'id'>) => {
    const id = tid.current++;
    setToasts((all) => [...all.slice(-3), { ...t, id }]);
    setTimeout(() => dismiss(id), t.kind === 'error' ? 8000 : 4500);
  }, [dismiss]);

  const go = useCallback((p: Page) => setPage(p), []);

  // initial load + subscriptions
  useEffect(() => {
    api.getSettings().then(setSettings);
    api.listJobs().then((j) => { j.forEach((x) => prevStatus.current.set(x.id, x.status)); setJobs(j); });
    api.listHistory().then(setHistory);
    const offs = [
      api.onJobs((j) => setJobs(j)),
      api.onHistory((h) => setHistory(h)),
      api.onNavigate((p) => setPage(p as Page)),
    ];
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const onMq = () => setSystemDark(mq.matches);
    mq.addEventListener('change', onMq);
    return () => { offs.forEach((o) => o()); mq.removeEventListener('change', onMq); };
  }, []);

  // toasts on job transitions
  useEffect(() => {
    for (const j of jobs) {
      const before = prevStatus.current.get(j.id);
      if (before && before !== j.status && j.batchId) {
        const batch = jobs.filter((x) => x.batchId === j.batchId);
        const ended = ['completed', 'error'].includes(j.status) && batch.every((x) => ['completed', 'error', 'canceled'].includes(x.status));
        if (ended && !announced.current.has(j.batchId)) {
          announced.current.add(j.batchId);
          const ok = batch.filter((x) => x.status === 'completed').length;
          toast({ kind: ok === batch.length ? 'ok' : 'error', title: j.batchKind === 'list' ? 'Lote finalizado' : 'Playlist finalizada', msg: `${j.batchTitle} · ${ok} de ${batch.length} concluídos`, action: { label: 'Ver downloads', run: () => setPage('downloads') } });
        }
      } else if (before && before !== j.status) {
        if (j.status === 'completed') {
          toast({ kind: 'ok', title: 'Download concluído', msg: j.title, action: j.filePath ? { label: 'Abrir pasta', run: () => api.showInFolder(j.filePath!) } : undefined });
        } else if (j.status === 'error') {
          toast({ kind: 'error', title: 'Falha no download', msg: j.error, action: { label: 'Ver', run: () => setPage('downloads') } });
        }
      }
      prevStatus.current.set(j.id, j.status);
    }
  }, [jobs, toast]);

  // re-check yt-dlp / FFmpeg whenever their paths change
  const recheckTools = useCallback(async () => setTools(await api.checkTools()), []);
  useEffect(() => { if (settings) void recheckTools(); }, [settings?.ytdlpPath, settings?.ffmpegPath]);

  const [install, setInstall] = useState<InstallState>({ status: 'idle' });
  useEffect(() => api.onInstall(setInstall), []);
  const startInstall = useCallback(async (names: ToolName[]) => {
    const r = await api.installTools(names);
    setInstall(r);
    setSettings(await api.getSettings()); // the paths now point at the installed copies
    await recheckTools();
    if (r.status === 'done') toast({ kind: 'ok', title: 'Tudo pronto', msg: 'Os programas foram instalados e conferidos.' });
  }, [recheckTools, toast]);

  const openFile = useCallback(async (p: string) => {
    const error = await api.openFile(p);
    if (error) toast({ kind: 'error', title: 'Não foi possível abrir', msg: error });
  }, [toast]);

  const dark = settings ? settings.theme === 'dark' || (settings.theme === 'system' && systemDark) : true;
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    document.documentElement.classList.toggle('light', !dark);
    api.setTitleBarTheme(dark);
  }, [dark]);

  const updateSettings = useCallback(async (p: Partial<Settings>) => {
    setSettings((s) => (s ? { ...s, ...p } : s));
    setSettings(await api.setSettings(p));
  }, []);

  const analyzeUrl = useCallback(async (url: string) => {
    url = url.trim();
    setHome({ url, phase: 'analyzing' });
    setPage('home');
    const r = await api.analyze(url);
    setHome((h) => {
      if (h.url !== url || h.phase !== 'analyzing') return h; // user moved on
      return r.ok ? { url, phase: 'ready', info: r.info, playlist: r.playlist } : { url, phase: r.error === 'Análise cancelada.' ? 'idle' : 'error', error: r.error, errorDetail: r.detail };
    });
  }, []);

  const listRun = useRef(0);
  useEffect(() => api.onBatchProgress((p) => setHome((h) => (h.batchMode && h.phase === 'analyzing' ? { ...h, batchProgress: p } : h))), []);
  const analyzeList = useCallback(async (urls: string[], text: string) => {
    const run = ++listRun.current;
    const base = { url: '', batchMode: true, batchText: text };
    setHome({ ...base, phase: 'analyzing', batchProgress: { done: 0, total: urls.length } });
    setPage('home');
    const r = await api.analyzeBatch(urls);
    setHome((h) => {
      if (run !== listRun.current || !h.batchMode || h.phase !== 'analyzing') return h; // user moved on
      if (r.ok) return { ...base, phase: 'ready', playlist: r.playlist };
      return r.error === 'Análise cancelada.' ? { ...base, phase: 'idle' } : { ...base, phase: 'error', error: r.error, failed: r.failed };
    });
  }, []);

  const takeText = useCallback((text: string) => {
    const { urls } = extractUrls(text);
    if (!urls.length) return false;
    if (urls.length === 1) void analyzeUrl(urls[0]);
    else {
      void api.cancelAnalyze();
      setHome({ url: '', phase: 'idle', batchMode: true, batchText: urls.join('\n') });
      setPage('home');
    }
    return true;
  }, [analyzeUrl]);

  const value = useMemo<Store>(
    () => ({ settings, updateSettings, jobs, history, page, go, toasts, toast, dismiss, dark, home, setHome, analyzeUrl, analyzeList, tools, recheckTools, install, startInstall, openFile, takeText, convert, conv, setConv, startConvert, dismissConvert }),
    [convert, conv, startConvert, dismissConvert, settings, updateSettings, jobs, history, page, go, toasts, toast, dismiss, dark, home, analyzeUrl, analyzeList, tools, recheckTools, install, startInstall, openFile, takeText],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
