import { useCallback, useEffect, useRef, useState } from 'react';
import { ConnectScreen } from './components/ConnectScreen';
import { OfficeActionCommand, OfficeCanvas } from './components/OfficeCanvas';
import { SettingsDrawer } from './components/SettingsDrawer';
import { TopBar } from './components/TopBar';
import {
  addDatasetItem,
  applyPipelineStep,
  applyRestDay,
  applyShiftSwitch,
  applyTeamTrip,
  applyVendingPurchase,
  computeTotalCoins,
  estimateCodespaceUsage,
  formatClockTime,
  parseGitHubRepoInput,
} from './office/rules';
import {
  connectAndEnsureRepo,
  createCodespace,
  listCodespaces,
  restoreStateFromRepo,
  saveStateToRepo,
  startCodespace,
  stopCodespace,
} from './services/github';
import {
  isPreviouslyConnected,
  loadLocalSecrets,
  loadOfficeState,
  saveLocalSecrets,
  saveOfficeState,
  setConnectedFlag,
} from './services/storage';
import { exportOfficeZip } from './services/zipExport';
import { DatasetDetail, LocalSecrets, OfficeState, VendingItemId } from './types';

function shouldSkipConnectOnBoot(): boolean {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  if (params.get('autostart') === '1') return true;
  return isPreviouslyConnected();
}

export default function App() {
  const [officeState, setOfficeState] = useState<OfficeState>(() => loadOfficeState());
  const [secrets, setSecrets] = useState<LocalSecrets>(() => loadLocalSecrets());
  const [enteredOffice, setEnteredOffice] = useState<boolean>(() => shouldSkipConnectOnBoot());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [isBusyAnim, setIsBusyAnim] = useState(false);
  const [clockText, setClockText] = useState(() => formatClockTime());
  const [command, setCommand] = useState<OfficeActionCommand | null>(null);
  const cmdSeqRef = useRef(1);
  const officeStateRef = useRef(officeState);
  const secretsRef = useRef(secrets);

  officeStateRef.current = officeState;
  secretsRef.current = secrets;

  // Persist office state & device-local secrets separately
  useEffect(() => {
    saveOfficeState(officeState);
  }, [officeState]);

  useEffect(() => {
    saveLocalSecrets(secrets);
  }, [secrets]);

  // Live clock tick (once per 30s — light on battery & Snapdragon 665)
  useEffect(() => {
    const id = window.setInterval(() => setClockText(formatClockTime()), 30000);
    return () => window.clearInterval(id);
  }, []);

  // Auto-save to GitHub every 5 minutes when connected
  useEffect(() => {
    if (!enteredOffice || !secrets.ghToken || !officeState.gh.owner) return;
    const id = window.setInterval(() => {
      const s = officeStateRef.current;
      const tk = secretsRef.current.ghToken;
      if (tk && s.gh.owner && s.gh.repo) {
        void saveStateToRepo(tk, s.gh.owner, s.gh.repo, s).catch(() => {
          // Silent retry on next cycle
        });
      }
    }, 5 * 60 * 1000);
    return () => window.clearInterval(id);
  }, [enteredOffice, secrets.ghToken, officeState.gh.owner]);

  // Codespace quota check every 60 seconds when connected & running
  useEffect(() => {
    if (!enteredOffice || !secrets.ghToken || !officeState.gh.owner) return;
    const id = window.setInterval(async () => {
      const s = officeStateRef.current;
      const tk = secretsRef.current.ghToken;
      if (!tk || !s.gh.csName) return;

      const estimate = estimateCodespaceUsage(s.gh, Date.now());
      if (estimate.shouldAutoStop) {
        try {
          await saveStateToRepo(tk, s.gh.owner, s.gh.repo, s);
          await stopCodespace(tk, s.gh.csName);
          setOfficeState((prev) => ({
            ...prev,
            gh: {
              ...prev.gh,
              used: estimate.usedCoreHours,
              lastCheck: Date.now(),
              csState: 'Shutdown',
            },
            logs: [
              `${formatClockTime()} — Codespace limit 10% se kam: data save karke auto-stop kiya.`,
              ...prev.logs,
            ].slice(0, 80),
          }));
        } catch {
          // Ignore transient network errors
        }
      } else if (estimate.isRunning) {
        setOfficeState((prev) => ({
          ...prev,
          gh: {
            ...prev.gh,
            used: estimate.usedCoreHours,
            lastCheck: Date.now(),
          },
        }));
      }
    }, 60 * 1000);
    return () => window.clearInterval(id);
  }, [enteredOffice, secrets.ghToken, officeState.gh.owner]);

  // Expose lightweight testable DOM attributes
  const totalCoins = computeTotalCoins(officeState);
  useEffect(() => {
    document.body.dataset.view = enteredOffice ? 'office' : 'connect';
    document.body.dataset.shift = officeState.shift;
    document.body.dataset.coins = String(totalCoins);
  }, [enteredOffice, officeState.shift, totalCoins]);

  const triggerCommand = (
    type: OfficeActionCommand['type'],
    extra?: { agentName?: string; itemId?: VendingItemId }
  ) => {
    if (isBusyAnim) return;
    cmdSeqRef.current += 1;
    setCommand({ id: cmdSeqRef.current, type, ...extra });
  };

  const handleConnectInitial = async (token: string, repoName: string, isPublic: boolean) => {
    const res = await connectAndEnsureRepo(token, repoName, isPublic, officeStateRef.current);
    setSecrets((prev) => ({ ...prev, ghToken: token }));
    setOfficeState({
      ...res.state,
      logs: [
        `${formatClockTime()} — GitHub connected: ${res.owner}/${res.repo} (${res.created ? 'naya repo bana' : 'existing repo'}).`,
        ...res.state.logs,
      ].slice(0, 80),
    });
    setConnectedFlag(true);
    setEnteredOffice(true);
  };

  const handleConnectFromSettings = async (
    token: string,
    repoName: string,
    isPublic: boolean
  ): Promise<string> => {
    const res = await connectAndEnsureRepo(token, repoName, isPublic, officeStateRef.current);
    setSecrets((prev) => ({ ...prev, ghToken: token.trim() }));
    setOfficeState({
      ...res.state,
      logs: [
        `${formatClockTime()} — GitHub connected: ${res.owner}/${res.repo}.`,
        ...res.state.logs,
      ].slice(0, 80),
    });
    setConnectedFlag(true);
    return `Connected: ${res.owner}/${res.repo} (${res.isPublic ? 'public' : 'private'}).`;
  };

  const handleSaveToGitHub = async (): Promise<string> => {
    const tk = secretsRef.current.ghToken;
    const s = officeStateRef.current;
    if (!tk || !s.gh.owner || !s.gh.repo) {
      throw new Error('Pehle GitHub connect karo.');
    }
    await saveStateToRepo(tk, s.gh.owner, s.gh.repo, s);
    setOfficeState((prev) => ({
      ...prev,
      logs: [`${formatClockTime()} — state.json repo mein save hua.`, ...prev.logs].slice(0, 80),
    }));
    return 'state.json repo mein save ho gaya.';
  };

  const handleRestoreFromGitHub = async (repoInput: string): Promise<string> => {
    const parsed = parseGitHubRepoInput(repoInput);
    if (!parsed) throw new Error('Sahi owner/repo ya GitHub URL likho.');
    const restored = await restoreStateFromRepo(
      parsed.owner,
      parsed.repo,
      officeStateRef.current,
      secretsRef.current.ghToken || undefined
    );
    setOfficeState({
      ...restored,
      logs: [
        `${formatClockTime()} — Data restored from ${parsed.owner}/${parsed.repo}.`,
        ...restored.logs,
      ].slice(0, 80),
    });
    return `Data restore hua: ${parsed.owner}/${parsed.repo}`;
  };

  const handleCheckCodespace = async (): Promise<string> => {
    const tk = secretsRef.current.ghToken;
    if (!tk) throw new Error('Pehle GitHub token dalo.');
    const list = await listCodespaces(tk);
    const s = officeStateRef.current;
    const fullName = s.gh.owner && s.gh.repo ? `${s.gh.owner}/${s.gh.repo}`.toLowerCase() : '';
    const match =
      list.find((c) => c.repository?.full_name?.toLowerCase() === fullName) ?? list[0];

    if (!match) {
      setOfficeState((prev) => ({
        ...prev,
        gh: { ...prev.gh, csName: '', csState: 'Not created', lastCheck: Date.now() },
      }));
      return 'Koi Codespace abhi nahi bana hai.';
    }

    const cores = match.machine?.cpus || 2;
    const est = estimateCodespaceUsage(
      { ...s.gh, csState: match.state, coreCount: cores },
      Date.now()
    );
    setOfficeState((prev) => ({
      ...prev,
      gh: {
        ...prev.gh,
        csName: match.name,
        csState: match.state,
        coreCount: cores,
        used: est.usedCoreHours,
        lastCheck: Date.now(),
      },
    }));
    return `Codespace: ${match.name} (${match.state}).`;
  };

  const handleStartCodespace = async (): Promise<string> => {
    const tk = secretsRef.current.ghToken;
    const s = officeStateRef.current;
    if (!tk || !s.gh.owner || !s.gh.repo) throw new Error('Pehle GitHub connect karo.');

    let cs;
    if (s.gh.csName) {
      cs = await startCodespace(tk, s.gh.csName);
    } else {
      cs = await createCodespace(tk, s.gh.owner, s.gh.repo);
    }

    setOfficeState((prev) => ({
      ...prev,
      gh: {
        ...prev.gh,
        csName: cs.name,
        csState: cs.state,
        coreCount: cs.machine?.cpus || 2,
        lastCheck: Date.now(),
      },
      logs: [
        `${formatClockTime()} — Codespace start/create: ${cs.name} (${cs.state}).`,
        ...prev.logs,
      ].slice(0, 80),
    }));
    return `Codespace ${cs.state}: ${cs.name}`;
  };

  const handleStopCodespace = async (): Promise<string> => {
    const tk = secretsRef.current.ghToken;
    const s = officeStateRef.current;
    if (!tk || !s.gh.csName) throw new Error('Koi running Codespace nahi hai.');
    await saveStateToRepo(tk, s.gh.owner, s.gh.repo, s).catch(() => {});
    const cs = await stopCodespace(tk, s.gh.csName);
    setOfficeState((prev) => ({
      ...prev,
      gh: { ...prev.gh, csState: cs.state || 'Shutdown', lastCheck: Date.now() },
      logs: [`${formatClockTime()} — Codespace roka gaya (${cs.name}).`, ...prev.logs].slice(0, 80),
    }));
    return `Codespace roka gaya: ${cs.name}`;
  };

  const handleSelectAgent = useCallback((seatIndex: number) => {
    setOfficeState((prev) => ({ ...prev, sel: seatIndex }));
  }, []);

  const handlePipelineStepComplete = useCallback((agentName: string, line: string) => {
    setOfficeState((prev) => applyPipelineStep(prev, agentName, line));
  }, []);

  const handleShiftHandoverCommit = useCallback(() => {
    setOfficeState((prev) => applyShiftSwitch(prev));
  }, []);

  const handleVendingCommit = useCallback((agentName: string, itemId: VendingItemId): boolean => {
    let ok = false;
    setOfficeState((prev) => {
      const res = applyVendingPurchase(prev, agentName, itemId);
      ok = res.ok;
      return res.state;
    });
    return ok;
  }, []);

  const handleGiveRestDay = useCallback((agentName: string) => {
    setOfficeState((prev) => applyRestDay(prev, agentName));
  }, []);

  const handleTeamTrip = useCallback(() => {
    setOfficeState((prev) => applyTeamTrip(prev));
  }, []);

  const handleAddDatasetPhoto = useCallback(
    (file: File, label: string, details: DatasetDetail[]) => {
      let result: { ok: boolean; reason?: string } = { ok: false };
      setOfficeState((prev) => {
        const res = addDatasetItem(prev, {
          file: file.name,
          size: file.size,
          label,
          details,
          addedAt: new Date().toISOString(),
          shift: prev.shift,
        });
        result = { ok: res.ok, reason: res.reason };
        return res.state;
      });
      return result;
    },
    []
  );

  if (!enteredOffice) {
    return (
      <ConnectScreen
        initialToken={secrets.ghToken}
        initialRepo={officeState.gh.repo}
        initialIsPublic={Boolean(officeState.gh.isPublic)}
        onConnect={handleConnectInitial}
        onSkipOffline={() => setEnteredOffice(true)}
      />
    );
  }

  return (
    <div className="h-screen w-screen bg-[#11161d] flex flex-col overflow-hidden">
      <TopBar
        shift={officeState.shift}
        clockText={clockText}
        isBusy={isBusyAnim}
        onRunWork={() => triggerCommand('pipeline')}
        onSwitchShift={() => triggerCommand('shift')}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <OfficeCanvas
        state={officeState}
        command={command}
        onSelectAgent={handleSelectAgent}
        onPipelineStepComplete={handlePipelineStepComplete}
        onShiftHandoverCommit={handleShiftHandoverCommit}
        onVendingCommit={handleVendingCommit}
        onBusyChange={setIsBusyAnim}
      />

      <SettingsDrawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        state={officeState}
        secrets={secrets}
        isBusyAnim={isBusyAnim}
        onUpdateSecrets={setSecrets}
        onSelectAgent={handleSelectAgent}
        onConnectGitHub={handleConnectFromSettings}
        onSaveToGitHub={handleSaveToGitHub}
        onRestoreFromGitHub={handleRestoreFromGitHub}
        onCheckCodespace={handleCheckCodespace}
        onStartCodespace={handleStartCodespace}
        onStopCodespace={handleStopCodespace}
        onVendingBuy={(agentName, itemId) => triggerCommand('vending', { agentName, itemId })}
        onGiveRestDay={handleGiveRestDay}
        onTeamTrip={handleTeamTrip}
        onAddDatasetPhoto={handleAddDatasetPhoto}
        onExportZip={() => exportOfficeZip(officeStateRef.current)}
      />
    </div>
  );
}
