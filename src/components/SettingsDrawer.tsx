import React, { useState } from 'react';
import {
  X,
  Download,
  RefreshCw,
  Play,
  Square,
  Save,
  Upload,
  Lock,
  AlertTriangle,
  Coffee,
  Image as ImageIcon,
  Plane,
  Sun,
} from 'lucide-react';
import { getShiftAgents, VENDING_ITEMS } from '../office/agents';
import { getAgentModelSummary, MODEL_LAYERS } from '../office/models';
import {
  DEFAULT_REPO_NAME,
  estimateCodespaceUsage,
  getSelectedAgentName,
  parseGitHubRepoInput,
} from '../office/rules';
import { TelegramBotInfo } from '../services/telegram';
import {
  DatasetDetail,
  LocalSecrets,
  OfficeState,
  VendingItemId,
} from '../types';

interface SettingsDrawerProps {
  open: boolean;
  onClose: () => void;
  state: OfficeState;
  secrets: LocalSecrets;
  isBusyAnim: boolean;
  onUpdateSecrets: (next: LocalSecrets) => void;
  onSelectAgent: (seatIndex: number) => void;
  onConnectGitHub: (token: string, repo: string, isPublic: boolean) => Promise<string>;
  onSaveToGitHub: () => Promise<string>;
  onRestoreFromGitHub: (repoInput: string) => Promise<string>;
  onCheckCodespace: () => Promise<string>;
  onStartCodespace: () => Promise<string>;
  onStopCodespace: () => Promise<string>;
  onVendingBuy: (agentName: string, itemId: VendingItemId) => void;
  onGiveRestDay: (agentName: string) => void;
  onTeamTrip: () => void;
  onAddDatasetPhoto: (file: File, label: string, details: DatasetDetail[]) => { ok: boolean; reason?: string };
  onExportZip: () => Promise<void>;
  tgBotInfo: TelegramBotInfo | null;
  tgLastChatId: number | null;
  tgLastEvent: string;
  onConnectTelegram: (token: string) => Promise<string>;
  onDisconnectTelegram: () => void;
  onSendTelegramSummary: () => Promise<string>;
}

const DETAIL_OPTIONS: Array<{ id: DatasetDetail; label: string }> = [
  { id: 'sign', label: 'Sign board' },
  { id: 'plate', label: 'Number plate' },
  { id: 'language', label: 'Bhasha' },
  { id: 'building', label: 'Building' },
];

export const SettingsDrawer: React.FC<SettingsDrawerProps> = ({
  open,
  onClose,
  state,
  secrets,
  isBusyAnim,
  onUpdateSecrets,
  onSelectAgent,
  onConnectGitHub,
  onSaveToGitHub,
  onRestoreFromGitHub,
  onCheckCodespace,
  onStartCodespace,
  onStopCodespace,
  onVendingBuy,
  onGiveRestDay,
  onTeamTrip,
  onAddDatasetPhoto,
  onExportZip,
  tgBotInfo,
  tgLastChatId,
  tgLastEvent,
  onConnectTelegram,
  onDisconnectTelegram,
  onSendTelegramSummary,
}) => {
  const [ghTokenDraft, setGhTokenDraft] = useState(secrets.ghToken);
  const [tgTokenDraft, setTgTokenDraft] = useState(secrets.telegramToken);
  const [repoDraft, setRepoDraft] = useState(state.gh.repo || DEFAULT_REPO_NAME);
  const [publicDraft, setPublicDraft] = useState(Boolean(state.gh.isPublic));
  const [restoreInput, setRestoreInput] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [statusKind, setStatusKind] = useState<'ok' | 'err'>('ok');
  const [actionBusy, setActionBusy] = useState(false);

  // Dataset form
  const [pickedFile, setPickedFile] = useState<File | null>(null);
  const [cityLabel, setCityLabel] = useState('');
  const [details, setDetails] = useState<DatasetDetail[]>(['sign']);
  const [datasetMsg, setDatasetMsg] = useState('');

  if (!open) return null;

  const shiftAgents = getShiftAgents(state.shift);
  const selectedName = getSelectedAgentName(state);
  const selectedCfg = shiftAgents.find((a) => a.name === selectedName) ?? shiftAgents[0];
  const selectedStats = state.agents[selectedCfg.name] ?? { coins: 50, mood: 80, energy: 85, done: 0 };
  const csUsage = estimateCodespaceUsage(state.gh);

  const showStatus = (msg: string, kind: 'ok' | 'err' = 'ok') => {
    setStatusMsg(msg);
    setStatusKind(kind);
  };

  const runAction = async (fn: () => Promise<string>) => {
    setActionBusy(true);
    try {
      const msg = await fn();
      showStatus(msg, 'ok');
    } catch (err) {
      showStatus(err instanceof Error ? err.message : 'Action fail hua.', 'err');
    } finally {
      setActionBusy(false);
    }
  };

  const toggleDetail = (id: DatasetDetail) => {
    setDetails((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSaveDataset = (e: React.FormEvent) => {
    e.preventDefault();
    setDatasetMsg('');
    if (!pickedFile) {
      setDatasetMsg('Pehle ek photo chuno.');
      return;
    }
    const res = onAddDatasetPhoto(pickedFile, cityLabel, details);
    if (!res.ok) {
      setDatasetMsg(res.reason || 'Photo save nahi hui.');
      return;
    }
    setPickedFile(null);
    setCityLabel('');
    setDatasetMsg('Dataset photo save ho gayi.');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/55"
      role="dialog"
      aria-modal="true"
      aria-label="Office Settings"
    >
      {/* Click outside to close */}
      <button
        type="button"
        aria-label="Close settings overlay"
        onClick={onClose}
        className="flex-1 h-full cursor-default"
      />

      <aside className="w-full max-w-[420px] h-full bg-[#151d2a] border-l border-slate-700/80 flex flex-col shadow-2xl">
        {/* Drawer Header */}
        <div className="h-[48px] shrink-0 px-4 flex items-center justify-between border-b border-slate-800">
          <h2 className="text-sm font-bold text-slate-100 tracking-tight">Settings · Office Control</h2>
          <button
            type="button"
            aria-label="Close Settings"
            onClick={onClose}
            className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-100 hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto drawer-scroll p-4 space-y-5">
          {statusMsg && (
            <div
              role="status"
              className={`rounded-lg px-3 py-2 text-xs leading-snug border ${
                statusKind === 'ok'
                  ? 'bg-emerald-950/60 border-emerald-700/70 text-emerald-200'
                  : 'bg-red-950/60 border-red-700/70 text-red-200'
              }`}
            >
              {statusMsg}
            </div>
          )}

          {/* 1. Selected Agent Controls */}
          <section className="space-y-2.5 pb-4 border-b border-slate-800">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wide text-amber-400">
                Selected Agent
              </h3>
              <span className="text-[11px] font-mono text-slate-400">
                {state.shift === 'day' ? 'Din' : 'Raat'} shift
              </span>
            </div>

            <div className="flex gap-1.5 flex-wrap">
              {shiftAgents.map((a) => (
                <button
                  key={a.name}
                  type="button"
                  onClick={() => onSelectAgent(a.seatIndex)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors ${
                    a.name === selectedCfg.name
                      ? 'bg-amber-500 text-slate-950 border-amber-400'
                      : 'bg-slate-800/80 text-slate-300 border-slate-700 hover:bg-slate-700'
                  }`}
                >
                  {a.name}
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between rounded-lg bg-[#0f1622] border border-slate-800 px-3 py-2">
              <div>
                <div className="text-sm font-bold text-slate-100">
                  {selectedCfg.name} · {selectedCfg.role}
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-400 mt-0.5">
                  Coins {selectedStats.coins} · Mood {selectedStats.mood}% · Energy {selectedStats.energy}% · Done {selectedStats.done}
                </div>
              </div>
            </div>

            {/* Vending machine buttons */}
            <div className="grid grid-cols-3 gap-2">
              {VENDING_ITEMS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  disabled={isBusyAnim}
                  onClick={() => {
                    onVendingBuy(selectedCfg.name, item.id);
                    onClose();
                  }}
                  className="h-9 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-50 border border-slate-700 text-slate-100 text-xs font-semibold flex items-center justify-center gap-1"
                >
                  <Coffee className="w-3.5 h-3.5 text-amber-400" />
                  <span>{item.label} {item.cost}</span>
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  onGiveRestDay(selectedCfg.name);
                  showStatus(`${selectedCfg.name} ko chhutti mili — mood & energy 100%.`);
                }}
                className="h-9 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <Sun className="w-3.5 h-3.5 text-emerald-400" />
                <span>Chhutti Do</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onTeamTrip();
                  showStatus('Team Trip done! Sabka mood 100%, photo board par lagi.');
                }}
                className="h-9 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <Plane className="w-3.5 h-3.5 text-sky-400" />
                <span>Team Trip</span>
              </button>
            </div>
          </section>

          {/* 2. GitHub Sync */}
          <section className="space-y-2.5 pb-4 border-b border-slate-800">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wide text-amber-400">GitHub</h3>
              <span className="text-[11px] font-mono text-slate-400">
                {state.gh.owner ? `${state.gh.owner}/${state.gh.repo}` : 'Not connected'}
              </span>
            </div>

            <div>
              <label htmlFor="s-gh-token" className="block text-[11px] text-slate-300 mb-1">
                GitHub Token (classic: repo + codespace)
              </label>
              <input
                id="s-gh-token"
                type="password"
                value={ghTokenDraft}
                onChange={(e) => setGhTokenDraft(e.target.value)}
                placeholder="ghp_... ya github_pat_..."
                autoComplete="off"
                className="w-full h-9 rounded-lg bg-[#0f1622] border border-slate-700 px-3 text-xs text-slate-100 font-mono"
              />
            </div>

            <div className="grid grid-cols-2 gap-2 items-center">
              <input
                type="text"
                aria-label="GitHub repo name"
                value={repoDraft}
                onChange={(e) => setRepoDraft(e.target.value)}
                placeholder={DEFAULT_REPO_NAME}
                className="h-9 rounded-lg bg-[#0f1622] border border-slate-700 px-3 text-xs text-slate-100 font-mono"
              />
              <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={publicDraft}
                  onChange={(e) => setPublicDraft(e.target.checked)}
                  className="w-4 h-4 accent-amber-500"
                />
                <span>Public repo</span>
              </label>
            </div>

            {publicDraft && (
              <p className="flex items-start gap-1.5 text-[11px] text-amber-300 leading-snug">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>Public repo mein office data sabko dikhega.</span>
              </p>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => runAction(() => onConnectGitHub(ghTokenDraft, repoDraft, publicDraft))}
                className="h-9 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-bold"
              >
                Connect
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => runAction(onSaveToGitHub)}
                className="h-9 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-50 border border-slate-700 text-slate-100 text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Repo Me Save</span>
              </button>
            </div>
          </section>

          {/* 3. Codespace Control & Quota Estimate */}
          <section className="space-y-2.5 pb-4 border-b border-slate-800">
            <h3 className="text-xs font-bold uppercase tracking-wide text-amber-400">Codespace</h3>
            <div className="rounded-lg bg-[#0f1622] border border-slate-800 px-3 py-2 text-xs space-y-1 font-mono tabular-nums">
              <div className="flex justify-between">
                <span className="text-slate-400">State:</span>
                <span className="text-slate-100">{state.gh.csState || 'Not created'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Used (est):</span>
                <span className="text-slate-100">{csUsage.usedCoreHours} / {csUsage.monthlyLimit} core-hr</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Remaining:</span>
                <span className={csUsage.remainingPercent < 15 ? 'text-amber-400' : 'text-emerald-400'}>
                  {csUsage.remainingCoreHours} hr ({csUsage.remainingPercent}%)
                </span>
              </div>
              <p className="text-[10.5px] font-sans text-slate-400 pt-1">
                GitHub exact quota nahi deta; ye time × core ka andaaza hai. 10% se kam bache to auto-save & stop hoga.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => runAction(onCheckCodespace)}
                className="h-9 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-50 border border-slate-700 text-slate-100 text-[11px] font-semibold flex items-center justify-center gap-1"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Check</span>
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => runAction(onStartCodespace)}
                className="h-9 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-50 border border-slate-700 text-emerald-300 text-[11px] font-semibold flex items-center justify-center gap-1"
              >
                <Play className="w-3 h-3" />
                <span>Banao/Start</span>
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => runAction(onStopCodespace)}
                className="h-9 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-50 border border-slate-700 text-red-300 text-[11px] font-semibold flex items-center justify-center gap-1"
              >
                <Square className="w-3 h-3" />
                <span>Roko</span>
              </button>
            </div>
          </section>

          {/* 4. Data Restore */}
          <section className="space-y-2 pb-4 border-b border-slate-800">
            <h3 className="text-xs font-bold uppercase tracking-wide text-amber-400">Data Restore</h3>
            <div className="flex gap-2">
              <input
                type="text"
                aria-label="Owner/repo or GitHub link"
                value={restoreInput}
                onChange={(e) => setRestoreInput(e.target.value)}
                placeholder="owner/repo ya GitHub link"
                className="flex-1 h-9 rounded-lg bg-[#0f1622] border border-slate-700 px-3 text-xs text-slate-100 font-mono"
              />
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => {
                  const parsed = parseGitHubRepoInput(restoreInput);
                  if (!parsed) {
                    showStatus('Sahi owner/repo ya GitHub URL likho.', 'err');
                    return;
                  }
                  void runAction(() => onRestoreFromGitHub(restoreInput));
                }}
                className="h-9 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-50 border border-slate-700 text-slate-100 text-xs font-semibold flex items-center gap-1.5 shrink-0"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Restore</span>
              </button>
            </div>
          </section>

          {/* 5. Telegram Bot Direct Connect & Live Control */}
          <section className="space-y-2.5 pb-4 border-b border-slate-800">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wide text-amber-400">
                Telegram Bot Connect
              </h3>
              <span
                className={`text-[10.5px] font-mono ${
                  tgBotInfo ? 'text-emerald-400' : 'text-slate-400'
                }`}
              >
                {tgBotInfo ? `@${tgBotInfo.username}` : 'Not connected'}
              </span>
            </div>

            <div>
              <label htmlFor="s-tg-token" className="block text-[11px] text-slate-300 mb-1">
                Telegram Bot Token (device only)
              </label>
              <input
                id="s-tg-token"
                type="password"
                value={tgTokenDraft}
                onChange={(e) => {
                  setTgTokenDraft(e.target.value);
                  onUpdateSecrets({ ...secrets, telegramToken: e.target.value });
                }}
                placeholder="123456789:AAH... (BotFather token)"
                autoComplete="off"
                className="w-full h-9 rounded-lg bg-[#0f1622] border border-slate-700 px-3 text-xs text-slate-100 font-mono"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => runAction(() => onConnectTelegram(tgTokenDraft))}
                className="h-9 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 text-xs font-bold"
              >
                Bot Connect Karo
              </button>
              {tgBotInfo ? (
                <button
                  type="button"
                  onClick={() => {
                    onDisconnectTelegram();
                    showStatus('Telegram bot disconnect hua.');
                  }}
                  className="h-9 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-red-300 text-xs font-semibold"
                >
                  Bot Roko
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!tgBotInfo || !tgLastChatId || actionBusy}
                  onClick={() => runAction(onSendTelegramSummary)}
                  className="h-9 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 border border-slate-700 text-slate-100 text-xs font-semibold"
                >
                  Report Bhejo
                </button>
              )}
            </div>

            {tgBotInfo && (
              <div className="rounded-lg bg-[#0f1622] border border-slate-800 px-3 py-2 text-[11px] space-y-1 text-slate-300">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Live Bot:</span>
                  <span className="font-mono text-emerald-300">@{tgBotInfo.username}</span>
                </div>
                <div className="text-[10.5px] text-slate-400">
                  Telegram par bhejo: <span className="font-mono text-slate-200">/status</span>,{' '}
                  <span className="font-mono text-slate-200">/training</span>,{' '}
                  <span className="font-mono text-slate-200">/agents</span>,{' '}
                  <span className="font-mono text-slate-200">/models</span> ya koi photo.
                </div>
                {tgLastEvent && (
                  <div className="text-[10.5px] font-mono text-sky-300 pt-0.5 truncate">
                    Last: {tgLastEvent}
                  </div>
                )}
                {tgLastChatId && (
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => runAction(onSendTelegramSummary)}
                    className="mt-1 w-full h-8 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-[11px] font-semibold"
                  >
                    Live Status & Models Bhejo
                  </button>
                )}
              </div>
            )}

            <div className="pt-1">
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="s-ai-key" className="block text-[11px] text-slate-300">
                  AI API Key (image scan & hard coding)
                </label>
                <span className="flex items-center gap-1 text-[10px] text-slate-400">
                  <Lock className="w-3 h-3" /> Device only
                </span>
              </div>
              <input
                id="s-ai-key"
                type="password"
                value={secrets.aiApiKey}
                onChange={(e) => onUpdateSecrets({ ...secrets, aiApiKey: e.target.value })}
                placeholder="Gemini API key (AIza...) — sirf phone mein rahegi"
                autoComplete="off"
                className="w-full h-9 rounded-lg bg-[#0f1622] border border-slate-700 px-3 text-xs text-slate-100 font-mono"
              />
            </div>
          </section>

          {/* 5b. AI Models & Sharing Architecture */}
          <section className="space-y-2 pb-4 border-b border-slate-800">
            <h3 className="text-xs font-bold uppercase tracking-wide text-amber-400">
              AI Models · Local & Shared
            </h3>
            <p className="text-[11px] text-slate-400 leading-snug">
              Selected: <strong className="text-slate-200">{selectedCfg.name}</strong> →{' '}
              <span className="font-mono text-sky-300">{getAgentModelSummary(selectedCfg).primary}</span>{' '}
              ({getAgentModelSummary(selectedCfg).location})
            </p>
            <div className="space-y-1.5">
              {MODEL_LAYERS.map((m) => (
                <div
                  key={m.id}
                  className="rounded-lg bg-[#0f1622] border border-slate-800 px-2.5 py-2 text-[11px] space-y-0.5"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                    <span className="font-bold text-slate-100 leading-snug">
                      {m.name} <span className="font-mono font-normal text-slate-400">({m.sizeLabel})</span>
                    </span>
                    <span className="text-[10px] font-mono text-amber-300 shrink-0 whitespace-nowrap">
                      {m.runtime}
                    </span>
                  </div>
                  <div className="text-slate-400 leading-snug">
                    {m.id === 'api'
                      ? secrets.aiApiKey.trim()
                        ? 'API Key configured'
                        : 'API Key not set'
                      : m.status}{' '}
                    · {m.sharedAcross}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* 6. Photo Dataset */}
          <section className="space-y-2.5 pb-4 border-b border-slate-800">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wide text-amber-400">
                Photo Dataset
              </h3>
              <span className="text-[11px] font-mono tabular-nums text-slate-400">
                {state.dataset.length} saved
              </span>
            </div>

            <form onSubmit={handleSaveDataset} className="space-y-2">
              <label className="flex items-center gap-2 h-9 px-3 rounded-lg bg-[#0f1622] border border-dashed border-slate-600 text-xs text-slate-300 cursor-pointer hover:border-amber-400">
                <ImageIcon className="w-4 h-4 text-slate-400 shrink-0" />
                <span className="truncate">{pickedFile ? pickedFile.name : 'Public jagah ki photo chuno...'}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => setPickedFile(e.target.files?.[0] ?? null)}
                  className="sr-only"
                />
              </label>

              <input
                type="text"
                aria-label="City or Area label"
                value={cityLabel}
                onChange={(e) => setCityLabel(e.target.value)}
                placeholder="City / Area (jaise: Jaipur, Rajasthan)"
                className="w-full h-9 rounded-lg bg-[#0f1622] border border-slate-700 px-3 text-xs text-slate-100"
              />

              <div className="grid grid-cols-2 gap-1.5">
                {DETAIL_OPTIONS.map((opt) => (
                  <label
                    key={opt.id}
                    className="flex items-center gap-2 px-2.5 py-1.5 rounded-md bg-[#0f1622] border border-slate-800 text-xs text-slate-200 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={details.includes(opt.id)}
                      onChange={() => toggleDetail(opt.id)}
                      className="w-3.5 h-3.5 accent-amber-500"
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>

              {datasetMsg && (
                <p className="text-[11px] text-amber-300">{datasetMsg}</p>
              )}

              <button
                type="submit"
                className="w-full h-9 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-semibold"
              >
                Dataset Me Save Karo
              </button>
            </form>

            {state.dataset.length > 0 && (
              <ul className="space-y-1 max-h-24 overflow-y-auto drawer-scroll pt-1">
                {state.dataset.slice(0, 8).map((d, i) => (
                  <li
                    key={`${d.file}-${i}`}
                    className="text-[11px] font-mono text-slate-300 flex justify-between gap-2 border-b border-slate-800/70 pb-1"
                  >
                    <span className="truncate">{d.label}</span>
                    <span className="text-slate-500 shrink-0">{d.details.join(', ') || 'city'}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* 7. ZIP Export */}
          <section className="space-y-2 pb-4 border-b border-slate-800">
            <h3 className="text-xs font-bold uppercase tracking-wide text-amber-400">ZIP Export</h3>
            <p className="text-[11px] text-slate-400">
              README.txt, state.json, dataset.json, logs.txt — tokens/API keys kabhi nahi jaate.
            </p>
            <button
              type="button"
              onClick={() => {
                void onExportZip().then(() => showStatus('ZIP download ho gayi.'));
              }}
              className="w-full h-9 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Office ZIP</span>
            </button>
          </section>

          {/* 8. Office Log */}
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wide text-amber-400">Office Log</h3>
              <span className="text-[11px] font-mono tabular-nums text-slate-500">
                {state.logs.length}
              </span>
            </div>
            <ul className="space-y-1.5 text-[11px] font-mono text-slate-300">
              {state.logs.map((entry, idx) => (
                <li
                  key={`${idx}-${entry.slice(0, 12)}`}
                  className="border-b border-slate-800/70 pb-1.5 leading-snug"
                >
                  {entry}
                </li>
              ))}
            </ul>
          </section>
        </div>
      </aside>
    </div>
  );
};
