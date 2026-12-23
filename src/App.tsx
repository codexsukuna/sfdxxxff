import { useCallback, useEffect, useRef, useState } from 'react';
import { ConnectScreen } from './components/ConnectScreen';
import { OfficeActionCommand, OfficeCanvas } from './components/OfficeCanvas';
import { SettingsDrawer } from './components/SettingsDrawer';
import { TopBar } from './components/TopBar';
import {
  addDatasetItem,
  applyBatchDelivery,
  applyPipelineStep,
  applyRestDay,
  applyShiftSwitch,
  applyTeamTrip,
  applyTrainingBatchProcess,
  applyVendingPurchase,
  applyWeeklyMeetingComplete,
  BATCH_SIZE,
  computeTotalCoins,
  estimateCodespaceUsage,
  formatClockTime,
  getTrainingStats,
  parseGitHubRepoInput,
  shouldAutoSwitchShift,
  shouldTriggerWeeklyMeeting,
} from './office/rules';
import {
  connectAndEnsureRepo,
  createCodespace,
  ensureAutoCodespace,
  listCodespaces,
  restoreStateFromRepo,
  saveStateToRepo,
  startCodespace,
  stopCodespace,
} from './services/github';
import {
  formatTelegramAgentsReport,
  formatTelegramModelsReport,
  formatTelegramStatusReport,
  formatTelegramTrainingReport,
} from './office/models';
import {
  analyzeTelegramPhotoWithApi,
  fetchTelegramUpdates,
  sendTelegramMessage,
  TelegramBotInfo,
  verifyTelegramBot,
} from './services/telegram';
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
  const [tgBotInfo, setTgBotInfo] = useState<TelegramBotInfo | null>(null);
  const [tgLastChatId, setTgLastChatId] = useState<number | null>(null);
  const [tgLastEvent, setTgLastEvent] = useState<string>('');
  const tgOffsetRef = useRef<number>(0);
  const tgPollingBusyRef = useRef<boolean>(false);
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

  // Telegram Bot live polling when connected (every 3.5s)
  useEffect(() => {
    if (!tgBotInfo || !secrets.telegramToken.trim()) return;
    const poll = async () => {
      if (tgPollingBusyRef.current) return;
      tgPollingBusyRef.current = true;
      try {
        const token = secretsRef.current.telegramToken.trim();
        if (!token) return;
        const updates = await fetchTelegramUpdates(token, tgOffsetRef.current);
        for (const u of updates) {
          tgOffsetRef.current = Math.max(tgOffsetRef.current, u.update_id + 1);
          const msg = u.message;
          if (!msg?.chat?.id) continue;
          const chatId = msg.chat.id;
          setTgLastChatId(chatId);

          if (msg.photo && msg.photo.length > 0) {
            const bestPhoto = msg.photo[msg.photo.length - 1];
            setTgLastEvent('Photo aayi — scan ho rahi hai...');
            const reply = await analyzeTelegramPhotoWithApi(
              token,
              bestPhoto.file_id,
              msg.caption || '',
              secretsRef.current.aiApiKey
            );
            await sendTelegramMessage(token, chatId, reply);
            setTgLastEvent('Photo reply bhej diya.');
            continue;
          }

          const cmd = (msg.text || '').trim().toLowerCase().split(' ')[0];
          const curState = officeStateRef.current;
          if (cmd === '/agents') {
            await sendTelegramMessage(token, chatId, formatTelegramAgentsReport(curState));
            setTgLastEvent('/agents bhej diya');
          } else if (cmd === '/training' || cmd === '/batch') {
            await sendTelegramMessage(token, chatId, formatTelegramTrainingReport(curState));
            setTgLastEvent('/training bhej diya');
          } else if (cmd === '/models') {
            await sendTelegramMessage(
              token,
              chatId,
              formatTelegramModelsReport(Boolean(secretsRef.current.aiApiKey.trim()))
            );
            setTgLastEvent('/models bhej diya');
          } else if (cmd === '/status' || cmd === '/start' || cmd === '/help') {
            await sendTelegramMessage(token, chatId, formatTelegramStatusReport(curState));
            setTgLastEvent(`${cmd} bhej diya`);
          } else if (msg.text) {
            await sendTelegramMessage(token, chatId, formatTelegramStatusReport(curState));
            setTgLastEvent(`Message mila: ${msg.text.slice(0, 24)}`);
          }
        }
      } catch {
        // Ignore transient network errors quietly
      } finally {
        tgPollingBusyRef.current = false;
      }
    };
    const id = window.setInterval(() => {
      void poll();
    }, 3500);
    return () => window.clearInterval(id);
  }, [tgBotInfo, secrets.telegramToken]);

  // Expose lightweight testable DOM attributes
  const totalCoins = computeTotalCoins(officeState);
  useEffect(() => {
    document.body.dataset.view = enteredOffice ? 'office' : 'connect';
    document.body.dataset.shift = officeState.shift;
    document.body.dataset.coins = String(totalCoins);
    document.body.dataset.autorun = officeState.autoRun ? 'on' : 'off';
  }, [enteredOffice, officeState.shift, officeState.autoRun, totalCoins]);

  const triggerCommand = useCallback(
    (
      type: OfficeActionCommand['type'],
      extra?: { agentName?: string; itemId?: VendingItemId },
      force?: boolean
    ) => {
      if (!force && isBusyAnim) return;
      cmdSeqRef.current += 1;
      setCommand({ id: cmdSeqRef.current, type, ...extra });
    },
    [isBusyAnim]
  );

  // Continuous Non-Stop Auto-Run scheduler: whenever autoRun is ON and office is idle, launch next pipeline cycle automatically
  useEffect(() => {
    if (!enteredOffice || !officeState.autoRun || isBusyAnim) return;
    const t = window.setTimeout(() => {
      if (officeStateRef.current.autoRun) {
        triggerCommand('pipeline', undefined, true);
      }
    }, 900);
    return () => window.clearTimeout(t);
  }, [enteredOffice, officeState.autoRun, isBusyAnim, officeState.cycleCount, officeState.shift, triggerCommand]);

  const runAutoCodespaceSetup = async (
    token: string,
    owner: string,
    repo: string
  ): Promise<{ csName: string; csState: string; coreCount: number; note: string }> => {
    try {
      const { mode, codespace } = await ensureAutoCodespace(token, owner, repo);
      const modeText =
        mode === 'reused'
          ? `Pehle se bana Codespace reuse kiya: ${codespace.name}`
          : mode === 'started'
            ? `Pehle se bana Codespace start kiya: ${codespace.name}`
            : `Naya Codespace bana diya: ${codespace.name}`;
      return {
        csName: codespace.name,
        csState: codespace.state || 'Starting',
        coreCount: codespace.machine?.cpus || 2,
        note: modeText,
      };
    } catch (err) {
      return {
        csName: '',
        csState: 'Permission/Limit',
        coreCount: 2,
        note: `Codespace auto-setup skipped (${err instanceof Error ? err.message : 'check codespace permission'}).`,
      };
    }
  };

  const handleConnectInitial = async (token: string, repoName: string, isPublic: boolean) => {
    const res = await connectAndEnsureRepo(token, repoName, isPublic, officeStateRef.current);
    setSecrets((prev) => ({ ...prev, ghToken: token }));

    // Automatically check existing Codespace (reuse/start) or create one
    const csResult = await runAutoCodespaceSetup(token, res.owner, res.repo);

    const nextState: OfficeState = {
      ...res.state,
      autoRun: true, // Token daalte hi sab kaam khud chalu ho jayega!
      gh: {
        ...res.state.gh,
        csName: csResult.csName || res.state.gh.csName,
        csState: csResult.csState,
        coreCount: csResult.coreCount,
        lastCheck: Date.now(),
      },
      logs: [
        `${formatClockTime()} — Auto work ON: sabhi agents apne kaam par lag gaye.`,
        `${formatClockTime()} — ${csResult.note}`,
        `${formatClockTime()} — GitHub connected: ${res.owner}/${res.repo} (${res.created ? 'naya repo bana' : 'existing repo'}).`,
        ...res.state.logs,
      ].slice(0, 80),
    };

    setOfficeState(nextState);
    void saveStateToRepo(token, res.owner, res.repo, nextState).catch(() => {});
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

    const csResult = await runAutoCodespaceSetup(token.trim(), res.owner, res.repo);
    const nextState: OfficeState = {
      ...res.state,
      autoRun: true,
      gh: {
        ...res.state.gh,
        csName: csResult.csName || res.state.gh.csName,
        csState: csResult.csState,
        coreCount: csResult.coreCount,
        lastCheck: Date.now(),
      },
      logs: [
        `${formatClockTime()} — ${csResult.note}`,
        `${formatClockTime()} — GitHub connected: ${res.owner}/${res.repo}. Auto work ON.`,
        ...res.state.logs,
      ].slice(0, 80),
    };
    setOfficeState(nextState);
    void saveStateToRepo(token.trim(), res.owner, res.repo, nextState).catch(() => {});
    setConnectedFlag(true);
    return `Connected: ${res.owner}/${res.repo}. ${csResult.note}`;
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

  const handleBatchDeliver = useCallback((senderName: string, receiverName: string) => {
    setOfficeState((prev) => applyBatchDelivery(prev, senderName, receiverName, BATCH_SIZE));
  }, []);

  const handleTrainingProcess = useCallback((trainerName: string) => {
    setOfficeState((prev) => applyTrainingBatchProcess(prev, trainerName, BATCH_SIZE));
  }, []);

  const handlePipelineCycleComplete = useCallback(() => {
    let shouldSwitch = false;
    setOfficeState((prev) => {
      const nextCycles = (prev.cycleCount ?? 0) + 1;
      shouldSwitch = Boolean(prev.autoRun) && shouldAutoSwitchShift(nextCycles);
      return {
        ...prev,
        cycleCount: nextCycles,
      };
    });

    if (shouldSwitch) {
      window.setTimeout(() => {
        if (officeStateRef.current.autoRun) {
          triggerCommand('shift', undefined, true);
        }
      }, 650);
    }
  }, [triggerCommand]);

  const handleToggleAutoRun = useCallback(() => {
    setOfficeState((prev) => {
      const nextAuto = !prev.autoRun;
      return {
        ...prev,
        autoRun: nextAuto,
        logs: [
          `${formatClockTime()} — ${nextAuto ? 'Continuous auto-work CHALU hua (shift apne aap badlegi).' : 'Auto-work PAUSE kiya gaya.'}`,
          ...prev.logs,
        ].slice(0, 80),
      };
    });
  }, []);

  const handleShiftHandoverCommit = useCallback(() => {
    let triggerMeeting = false;
    setOfficeState((prev) => {
      const next = applyShiftSwitch(prev);
      triggerMeeting = Boolean(next.autoRun) && shouldTriggerWeeklyMeeting(next);
      return next;
    });
    if (triggerMeeting) {
      window.setTimeout(() => {
        if (officeStateRef.current.autoRun) {
          triggerCommand('meeting', undefined, true);
        }
      }, 3600);
    }
  }, [triggerCommand]);

  const handleMeetingComplete = useCallback(() => {
    let nextSnapshot: OfficeState | null = null;
    setOfficeState((prev) => {
      const updated = applyWeeklyMeetingComplete(prev);
      nextSnapshot = updated;
      return updated;
    });
    const token = secretsRef.current.telegramToken.trim();
    if (token && tgLastChatId && nextSnapshot) {
      void sendTelegramMessage(
        token,
        tgLastChatId,
        `Weekly Conference Meeting complete!\n\n${formatTelegramTrainingReport(nextSnapshot)}`
      ).catch(() => {});
    }
  }, [tgLastChatId]);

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

  const handleConnectTelegram = useCallback(async (token: string): Promise<string> => {
    const clean = token.trim();
    const info = await verifyTelegramBot(clean);
    setSecrets((prev) => ({ ...prev, telegramToken: clean }));
    setTgBotInfo(info);
    setTgLastEvent('Connected · waiting for command');
    setOfficeState((prev) => ({
      ...prev,
      logs: [
        `${formatClockTime()} — Telegram bot connected: @${info.username}.`,
        ...prev.logs,
      ].slice(0, 80),
    }));
    return `Telegram bot connected: @${info.username}`;
  }, []);

  const handleDisconnectTelegram = useCallback(() => {
    setTgBotInfo(null);
    setTgLastEvent('');
    setOfficeState((prev) => ({
      ...prev,
      logs: [`${formatClockTime()} — Telegram bot disconnect hua.`, ...prev.logs].slice(0, 80),
    }));
  }, []);

  const handleSendTelegramSummary = useCallback(async (): Promise<string> => {
    const token = secretsRef.current.telegramToken.trim();
    if (!token || !tgBotInfo || !tgLastChatId) {
      throw new Error('Pehle bot ko Telegram par ek message (/start) bhejo.');
    }
    const text =
      `${formatTelegramStatusReport(officeStateRef.current)}\n\n` +
      formatTelegramModelsReport(Boolean(secretsRef.current.aiApiKey.trim()));
    await sendTelegramMessage(token, tgLastChatId, text);
    setTgLastEvent('Status & Models bhej diya');
    return 'Telegram par live status aur models bhej diye.';
  }, [tgBotInfo, tgLastChatId]);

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

  const trStats = getTrainingStats(officeState);

  return (
    <div className="h-screen w-screen bg-[#11161d] flex flex-col overflow-hidden">
      <TopBar
        shift={officeState.shift}
        clockText={clockText}
        isBusy={isBusyAnim}
        autoRun={Boolean(officeState.autoRun)}
        weekNumber={trStats.weekNumber}
        dayOfWeek={trStats.dayOfWeek}
        onToggleAutoRun={handleToggleAutoRun}
        onStartMeeting={() => triggerCommand('meeting')}
        onSwitchShift={() => triggerCommand('shift')}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <OfficeCanvas
        state={officeState}
        command={command}
        onSelectAgent={handleSelectAgent}
        onPipelineStepComplete={handlePipelineStepComplete}
        onBatchDeliver={handleBatchDeliver}
        onTrainingProcess={handleTrainingProcess}
        onPipelineCycleComplete={handlePipelineCycleComplete}
        onShiftHandoverCommit={handleShiftHandoverCommit}
        onMeetingComplete={handleMeetingComplete}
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
        tgBotInfo={tgBotInfo}
        tgLastChatId={tgLastChatId}
        tgLastEvent={tgLastEvent}
        onConnectTelegram={handleConnectTelegram}
        onDisconnectTelegram={handleDisconnectTelegram}
        onSendTelegramSummary={handleSendTelegramSummary}
      />
    </div>
  );
}
