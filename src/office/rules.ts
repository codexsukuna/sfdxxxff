import {
  ALL_AGENTS,
  PIPELINE_SEAT_ORDER,
  VENDING_ITEMS,
  getShiftAgents,
} from './agents';
import {
  AgentState,
  DatasetItem,
  GitHubMeta,
  OfficeState,
  Shift,
  TrainingStats,
  VendingItemId,
} from '../types';

export const DEFAULT_REPO_NAME = 'sukuna-office-data';
export const DEFAULT_MONTHLY_LIMIT_CORE_HOURS = 120;
export const DEFAULT_CORE_COUNT = 2;
export const CYCLES_PER_SHIFT = 2;
export const BATCH_SIZE = 5;

export function createDefaultTrainingStats(): TrainingStats {
  return {
    queuedImages: 0,
    trainedImages: 0,
    batchCount: 0,
    lastBatchLabel: 'Abhi koi batch deliver nahi hua',
    activeStatus: 'idle',
    weekNumber: 1,
    dayOfWeek: 1,
    weeklyMeetingsDone: 0,
  };
}

export function getTrainingStats(state: OfficeState): TrainingStats {
  const base = createDefaultTrainingStats();
  const cur = state.training;
  if (!cur) return base;
  return {
    queuedImages: Number.isFinite(cur.queuedImages) ? Math.max(0, Math.floor(cur.queuedImages)) : 0,
    trainedImages: Number.isFinite(cur.trainedImages) ? Math.max(0, Math.floor(cur.trainedImages)) : 0,
    batchCount: Number.isFinite(cur.batchCount) ? Math.max(0, Math.floor(cur.batchCount)) : 0,
    lastBatchLabel: typeof cur.lastBatchLabel === 'string' ? cur.lastBatchLabel : base.lastBatchLabel,
    activeStatus: cur.activeStatus || 'idle',
    weekNumber: Number.isFinite(cur.weekNumber) && cur.weekNumber >= 1 ? Math.floor(cur.weekNumber) : 1,
    dayOfWeek: clamp(Number.isFinite(cur.dayOfWeek) ? Math.floor(cur.dayOfWeek) : 1, 1, 7),
    weeklyMeetingsDone:
      Number.isFinite(cur.weeklyMeetingsDone) ? Math.max(0, Math.floor(cur.weeklyMeetingsDone)) : 0,
  };
}

const PRIVATE_LOCATION_KEYWORDS = [
  'home',
  'ghar',
  'house',
  'bedroom',
  'flat no',
  'apartment',
  'my address',
  'private',
  'residence',
  'personal',
  'room no',
];

export function formatClockTime(date: Date = new Date()): string {
  return date.toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

export function sanitizeLogEntry(raw: string): string {
  return raw
    .replace(/gh[pousr]_[A-Za-z0-9_]{12,}/g, '[redacted-token]')
    .replace(/github_pat_[A-Za-z0-9_]{12,}/g, '[redacted-token]')
    .replace(/sk-[A-Za-z0-9_-]{12,}/g, '[redacted-key]')
    .replace(/AIza[A-Za-z0-9_-]{20,}/g, '[redacted-key]')
    .replace(/\b\d{7,12}:[A-Za-z0-9_-]{20,}\b/g, '[redacted-bot-token]');
}

function appendLog(logs: string[], message: string, now: Date = new Date()): string[] {
  const entry = sanitizeLogEntry(`${formatClockTime(now)} — ${message}`);
  return [entry, ...logs].slice(0, 80);
}

export function createInitialOfficeState(now: Date = new Date()): OfficeState {
  const agents: Record<string, AgentState> = {};
  for (const agent of ALL_AGENTS) {
    agents[agent.name] = {
      coins: 50,
      mood: agent.shift === 'day' ? 82 : 78,
      energy: agent.shift === 'day' ? 86 : 84,
      done: 0,
    };
  }

  return {
    shift: 'day',
    sel: 0,
    agents,
    dataset: [],
    logs: [
      `${formatClockTime(now)} — Sukuna Software Company office shuru hua (Din shift).`,
    ],
    gh: {
      owner: '',
      repo: DEFAULT_REPO_NAME,
      used: 0.0,
      lastCheck: 0,
      csName: '',
      csState: '',
      isPublic: false,
      coreCount: DEFAULT_CORE_COUNT,
      monthlyLimit: DEFAULT_MONTHLY_LIMIT_CORE_HOURS,
    },
    tripPhotos: [],
    autoRun: false,
    cycleCount: 0,
    training: createDefaultTrainingStats(),
  };
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function computeTotalCoins(state: OfficeState): number {
  return Object.values(state.agents).reduce((sum, a) => sum + (Number.isFinite(a.coins) ? a.coins : 0), 0);
}

export function findBestAgent(state: OfficeState): { name: string; coins: number; done: number } {
  let bestName = ALL_AGENTS[0].name;
  let bestScore = -1;
  let bestCoins = 0;
  let bestDone = 0;

  for (const cfg of ALL_AGENTS) {
    const a = state.agents[cfg.name];
    if (!a) continue;
    const score = a.done * 20 + a.coins;
    if (score > bestScore) {
      bestScore = score;
      bestName = cfg.name;
      bestCoins = a.coins;
      bestDone = a.done;
    }
  }
  return { name: bestName, coins: bestCoins, done: bestDone };
}

export function getSelectedAgentName(state: OfficeState): string {
  const shiftAgents = getShiftAgents(state.shift);
  const idx = clamp(state.sel, 0, shiftAgents.length - 1);
  return shiftAgents[idx]?.name ?? shiftAgents[0].name;
}

export function getPipelineSequence(shift: Shift) {
  const shiftAgents = getShiftAgents(shift);
  return PIPELINE_SEAT_ORDER.map((seatIdx) => shiftAgents[seatIdx]).filter(Boolean);
}

export function applyPipelineStep(
  state: OfficeState,
  agentName: string,
  line: string,
  now: Date = new Date()
): OfficeState {
  const current = state.agents[agentName] ?? { coins: 50, mood: 80, energy: 85, done: 0 };
  const nextAgent: AgentState = {
    coins: current.coins + 10,
    mood: clamp(current.mood + 3, 0, 100),
    energy: clamp(current.energy - 4, 10, 100),
    done: current.done + 1,
  };

  return {
    ...state,
    agents: {
      ...state.agents,
      [agentName]: nextAgent,
    },
    logs: appendLog(state.logs, `${agentName}: ${line} (+10 coins)`, now),
  };
}

export function applyVendingPurchase(
  state: OfficeState,
  agentName: string,
  itemId: VendingItemId,
  now: Date = new Date()
): { state: OfficeState; ok: boolean; reason?: string } {
  const item = VENDING_ITEMS.find((v) => v.id === itemId);
  if (!item) {
    return { state, ok: false, reason: 'Item nahi mila.' };
  }
  const current = state.agents[agentName];
  if (!current) {
    return { state, ok: false, reason: 'Agent nahi mila.' };
  }
  if (current.coins < item.cost) {
    return {
      state,
      ok: false,
      reason: `${agentName} ke paas kam coins hain (${current.coins}/${item.cost}).`,
    };
  }

  const nextAgent: AgentState = {
    ...current,
    coins: current.coins - item.cost,
    energy: clamp(current.energy + item.energyGain, 0, 100),
    mood: clamp(current.mood + item.moodGain, 0, 100),
  };

  return {
    ok: true,
    state: {
      ...state,
      agents: {
        ...state.agents,
        [agentName]: nextAgent,
      },
      logs: appendLog(
        state.logs,
        `${agentName} ne ${item.label} liya (-${item.cost} coins, energy ${nextAgent.energy}%).`,
        now
      ),
    },
  };
}

export function applyRestDay(
  state: OfficeState,
  agentName: string,
  now: Date = new Date()
): OfficeState {
  const current = state.agents[agentName] ?? { coins: 50, mood: 80, energy: 85, done: 0 };
  return {
    ...state,
    agents: {
      ...state.agents,
      [agentName]: {
        ...current,
        mood: 100,
        energy: 100,
      },
    },
    logs: appendLog(state.logs, `${agentName} ko chhutti di gayi (mood & energy 100%).`, now),
  };
}

export function applyTeamTrip(state: OfficeState, now: Date = new Date()): OfficeState {
  const updatedAgents: Record<string, AgentState> = {};
  for (const cfg of ALL_AGENTS) {
    const cur = state.agents[cfg.name] ?? { coins: 50, mood: 80, energy: 85, done: 0 };
    updatedAgents[cfg.name] = {
      ...cur,
      mood: 100,
      energy: clamp(cur.energy + 20, 0, 100),
    };
  }

  const tripNumber = state.tripPhotos.length + 1;
  const tripPhoto = {
    id: `trip-${now.getTime()}`,
    title: `Team Trip #${tripNumber}`,
    caption: `Sabhi 14 agents ka mood full (100%).`,
    addedAt: now.toISOString(),
  };

  return {
    ...state,
    agents: updatedAgents,
    tripPhotos: [tripPhoto, ...state.tripPhotos].slice(0, 6),
    logs: appendLog(state.logs, `Team Trip #${tripNumber} complete — sabka mood 100%, photo board par lagi.`, now),
  };
}

export function applyShiftSwitch(state: OfficeState, now: Date = new Date()): OfficeState {
  const nextShift: Shift = state.shift === 'day' ? 'night' : 'day';
  const outgoing = state.shift === 'day' ? 'Din' : 'Raat';
  const incoming = nextShift === 'day' ? 'Din' : 'Raat';

  // Outgoing team rests between shifts so non-stop office stays healthy & balanced
  const refreshedAgents: Record<string, AgentState> = { ...state.agents };
  for (const cfg of ALL_AGENTS) {
    if (cfg.shift === state.shift) {
      const cur = state.agents[cfg.name] ?? { coins: 50, mood: 80, energy: 85, done: 0 };
      refreshedAgents[cfg.name] = {
        ...cur,
        energy: clamp(cur.energy + 35, 0, 100),
        mood: clamp(cur.mood + 15, 0, 100),
      };
    }
  }

  const prevTr = getTrainingStats(state);
  const nextDay = prevTr.dayOfWeek < 7 ? prevTr.dayOfWeek + 1 : 7;

  return {
    ...state,
    shift: nextShift,
    sel: 0,
    agents: refreshedAgents,
    training: {
      ...prevTr,
      dayOfWeek: nextDay,
    },
    logs: appendLog(
      state.logs,
      `${outgoing} team ne handover diya: "bacha kaam log mein hai" — ${incoming} shift shuru (Week ${prevTr.weekNumber}, Day ${nextDay}/7).`,
      now
    ),
  };
}

export function applyBatchDelivery(
  state: OfficeState,
  senderName: string,
  receiverName: string,
  batchSize: number = BATCH_SIZE,
  now: Date = new Date()
): OfficeState {
  const prevTr = getTrainingStats(state);
  const safeSize = Math.max(1, Math.floor(batchSize));
  const nextBatch = prevTr.batchCount + 1;
  const nextQueued = prevTr.queuedImages + safeSize;
  const label = `Batch #${nextBatch} · ${safeSize} photos (${senderName} → ${receiverName})`;

  return {
    ...state,
    training: {
      ...prevTr,
      queuedImages: nextQueued,
      batchCount: nextBatch,
      lastBatchLabel: label,
      activeStatus: 'batch_delivered',
    },
    logs: appendLog(
      state.logs,
      `${senderName} → ${receiverName}: ${safeSize} photos ka batch (#${nextBatch}) deliver kiya (queue: ${nextQueued}).`,
      now
    ),
  };
}

export function applyTrainingBatchProcess(
  state: OfficeState,
  trainerName: string,
  batchSize: number = BATCH_SIZE,
  now: Date = new Date()
): OfficeState {
  const prevTr = getTrainingStats(state);
  const take = Math.min(Math.max(1, Math.floor(batchSize)), prevTr.queuedImages);
  if (take <= 0) {
    return state;
  }
  const csRunning =
    state.gh.csState.toLowerCase() === 'available' ||
    state.gh.csState.toLowerCase() === 'running';

  return {
    ...state,
    training: {
      ...prevTr,
      queuedImages: prevTr.queuedImages - take,
      trainedImages: prevTr.trainedImages + take,
      activeStatus: csRunning ? 'training_running' : 'training_queued',
    },
    logs: appendLog(
      state.logs,
      csRunning
        ? `${trainerName}: ${take} photos Cloud Codespace par training mein process hui (total: ${prevTr.trainedImages + take}).`
        : `${trainerName}: ${take} photos batch queue pass (local prep: ${prevTr.trainedImages + take}; real GPU run pending).`,
      now
    ),
  };
}

export function shouldTriggerWeeklyMeeting(state: OfficeState): boolean {
  const tr = getTrainingStats(state);
  return tr.dayOfWeek >= 7;
}

export function applyWeeklyMeetingComplete(
  state: OfficeState,
  now: Date = new Date()
): OfficeState {
  const prevTr = getTrainingStats(state);
  const best = findBestAgent(state);
  const nextAgents: Record<string, AgentState> = { ...state.agents };
  for (const cfg of ALL_AGENTS) {
    const cur = state.agents[cfg.name] ?? { coins: 50, mood: 80, energy: 85, done: 0 };
    nextAgents[cfg.name] = {
      ...cur,
      mood: clamp(cur.mood + 8, 0, 100),
      energy: clamp(cur.energy + 12, 0, 100),
    };
  }

  return {
    ...state,
    agents: nextAgents,
    training: {
      ...prevTr,
      weekNumber: prevTr.weekNumber + 1,
      dayOfWeek: 1,
      weeklyMeetingsDone: prevTr.weeklyMeetingsDone + 1,
    },
    logs: appendLog(
      state.logs,
      `Weekly Conference Meeting #${prevTr.weeklyMeetingsDone + 1} (Week ${prevTr.weekNumber}): ${prevTr.batchCount} batches, ${prevTr.trainedImages} processed, ${prevTr.queuedImages} queued, Star: ${best.name}. Week ${prevTr.weekNumber + 1} shuru!`,
      now
    ),
  };
}

export interface CodespaceSummary {
  name: string;
  state: string;
  repository?: { full_name?: string };
  machine?: { cpus?: number };
}

export type CodespaceDecision =
  | { action: 'reuse_running'; codespace: CodespaceSummary }
  | { action: 'start_existing'; codespace: CodespaceSummary }
  | { action: 'create_new' };

/**
 * Picks whether to reuse an already-running Codespace, start an existing stopped one,
 * or create a brand new one when none exists.
 */
export function chooseCodespaceAction(
  list: CodespaceSummary[],
  targetFullName: string
): CodespaceDecision {
  if (!Array.isArray(list) || list.length === 0) {
    return { action: 'create_new' };
  }
  const normalizedTarget = targetFullName.trim().toLowerCase();
  const preferred =
    list.find((c) => c.repository?.full_name?.toLowerCase() === normalizedTarget) ?? list[0];

  const st = (preferred.state || '').toLowerCase();
  if (st === 'available' || st === 'running' || st === 'starting' || st === 'rebuilding') {
    return { action: 'reuse_running', codespace: preferred };
  }
  return { action: 'start_existing', codespace: preferred };
}

export function shouldAutoSwitchShift(completedCycles: number): boolean {
  return completedCycles > 0 && completedCycles % CYCLES_PER_SHIFT === 0;
}

export function containsPrivateLocationLabel(label: string): boolean {
  const lower = label.toLowerCase();
  return PRIVATE_LOCATION_KEYWORDS.some((kw) => lower.includes(kw));
}

export function addDatasetItem(
  state: OfficeState,
  item: DatasetItem,
  now: Date = new Date()
): { state: OfficeState; ok: boolean; reason?: string } {
  const cleanLabel = item.label.trim();
  if (!cleanLabel) {
    return { state, ok: false, reason: 'City/Area ka naam likho.' };
  }
  if (containsPrivateLocationLabel(cleanLabel)) {
    return {
      state: {
        ...state,
        logs: appendLog(
          state.logs,
          `Security ne private/ghar location label roka: "${cleanLabel.slice(0, 32)}".`,
          now
        ),
      },
      ok: false,
      reason: 'Security rule: ghar ya private location ka data allowed nahi hai. Sirf public city/area dalen.',
    };
  }

  const nextItem: DatasetItem = {
    ...item,
    label: cleanLabel,
  };

  return {
    ok: true,
    state: {
      ...state,
      dataset: [nextItem, ...state.dataset],
      logs: appendLog(
        state.logs,
        `Dataset photo save hui: ${nextItem.file} (${nextItem.label}).`,
        now
      ),
    },
  };
}

export function parseGitHubRepoInput(raw: string): { owner: string; repo: string } | null {
  const trimmed = raw.trim().replace(/\.git$/i, '').replace(/\/+$/, '');
  if (!trimmed) return null;

  // Match full GitHub URL
  const urlMatch = trimmed.match(/^https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)(?:\/.*)?$/i);
  if (urlMatch) {
    return { owner: urlMatch[1], repo: urlMatch[2] };
  }

  // Match owner/repo
  const shortMatch = trimmed.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
  if (shortMatch) {
    return { owner: shortMatch[1], repo: shortMatch[2] };
  }

  return null;
}

export function isValidRepoName(name: string): boolean {
  return /^[A-Za-z0-9_.-]{1,100}$/.test(name.trim());
}

export function estimateCodespaceUsage(
  gh: GitHubMeta,
  nowMs: number = Date.now()
): {
  usedCoreHours: number;
  monthlyLimit: number;
  remainingCoreHours: number;
  remainingPercent: number;
  shouldAutoStop: boolean;
  isRunning: boolean;
} {
  const monthlyLimit = gh.monthlyLimit && gh.monthlyLimit > 0 ? gh.monthlyLimit : DEFAULT_MONTHLY_LIMIT_CORE_HOURS;
  const cores = gh.coreCount && gh.coreCount > 0 ? gh.coreCount : DEFAULT_CORE_COUNT;
  const isRunning = gh.csState.toLowerCase() === 'available' || gh.csState.toLowerCase() === 'running';

  let usedCoreHours = Number.isFinite(gh.used) ? Math.max(0, gh.used) : 0;
  if (isRunning && gh.lastCheck > 0 && nowMs > gh.lastCheck) {
    const elapsedHours = (nowMs - gh.lastCheck) / (1000 * 60 * 60);
    // Cap a single jump to 12 hours (max Codespace session) to avoid clock drift spikes
    const safeElapsed = Math.min(elapsedHours, 12);
    usedCoreHours += safeElapsed * cores;
  }

  const remainingCoreHours = Math.max(0, monthlyLimit - usedCoreHours);
  const remainingPercent = clamp((remainingCoreHours / monthlyLimit) * 100, 0, 100);
  const shouldAutoStop = isRunning && remainingPercent < 10;

  return {
    usedCoreHours: Number(usedCoreHours.toFixed(2)),
    monthlyLimit,
    remainingCoreHours: Number(remainingCoreHours.toFixed(2)),
    remainingPercent: Number(remainingPercent.toFixed(1)),
    shouldAutoStop,
    isRunning,
  };
}

/**
 * Produces clean state.json payload strictly stripped of any secret tokens or API keys.
 */
export function serializeStateForRepo(state: OfficeState): string {
  const safeAgents: Record<string, AgentState> = {};
  for (const cfg of ALL_AGENTS) {
    const a = state.agents[cfg.name];
    safeAgents[cfg.name] = a
      ? {
          coins: Number(a.coins) || 0,
          mood: clamp(Number(a.mood) || 0, 0, 100),
          energy: clamp(Number(a.energy) || 0, 0, 100),
          done: Number(a.done) || 0,
        }
      : { coins: 50, mood: 80, energy: 85, done: 0 };
  }

  const payload: OfficeState = {
    shift: state.shift === 'night' ? 'night' : 'day',
    sel: clamp(Number(state.sel) || 0, 0, 6),
    agents: safeAgents,
    dataset: state.dataset.map((d) => ({
      file: String(d.file),
      size: Number(d.size) || 0,
      label: String(d.label),
      details: Array.isArray(d.details) ? d.details : [],
      addedAt: String(d.addedAt),
      shift: d.shift === 'night' ? 'night' : 'day',
    })),
    logs: state.logs.slice(0, 80).map((l) => sanitizeLogEntry(String(l))),
    gh: {
      owner: String(state.gh.owner || ''),
      repo: String(state.gh.repo || DEFAULT_REPO_NAME),
      used: Number(state.gh.used) || 0,
      lastCheck: Number(state.gh.lastCheck) || 0,
      csName: String(state.gh.csName || ''),
      csState: String(state.gh.csState || ''),
      isPublic: Boolean(state.gh.isPublic),
      coreCount: Number(state.gh.coreCount) || DEFAULT_CORE_COUNT,
      monthlyLimit: Number(state.gh.monthlyLimit) || DEFAULT_MONTHLY_LIMIT_CORE_HOURS,
    },
    tripPhotos: Array.isArray(state.tripPhotos) ? state.tripPhotos.slice(0, 6) : [],
    autoRun: Boolean(state.autoRun),
    cycleCount: typeof state.cycleCount === 'number' && state.cycleCount >= 0 ? state.cycleCount : 0,
    training: getTrainingStats(state),
  };

  return JSON.stringify(payload, null, 2);
}

export function mergeRestoredState(raw: unknown, fallback: OfficeState): OfficeState {
  if (!raw || typeof raw !== 'object') {
    throw new Error('state.json format sahi nahi hai.');
  }
  const obj = raw as Record<string, unknown>;
  const shift: Shift = obj.shift === 'night' ? 'night' : 'day';
  const sel = clamp(typeof obj.sel === 'number' ? obj.sel : 0, 0, 6);

  const rawAgents = (obj.agents && typeof obj.agents === 'object' ? obj.agents : {}) as Record<
    string,
    Partial<AgentState>
  >;
  const agents: Record<string, AgentState> = {};
  for (const cfg of ALL_AGENTS) {
    const incoming = rawAgents[cfg.name];
    const base = fallback.agents[cfg.name] ?? { coins: 50, mood: 80, energy: 85, done: 0 };
    agents[cfg.name] = {
      coins: typeof incoming?.coins === 'number' ? incoming.coins : base.coins,
      mood: typeof incoming?.mood === 'number' ? clamp(incoming.mood, 0, 100) : base.mood,
      energy: typeof incoming?.energy === 'number' ? clamp(incoming.energy, 0, 100) : base.energy,
      done: typeof incoming?.done === 'number' ? incoming.done : base.done,
    };
  }

  const dataset: DatasetItem[] = Array.isArray(obj.dataset)
    ? obj.dataset
        .filter((d): d is Record<string, unknown> => Boolean(d && typeof d === 'object'))
        .map((d) => ({
          file: String(d.file || 'photo.jpg'),
          size: Number(d.size) || 0,
          label: String(d.label || 'Unknown City'),
          details: Array.isArray(d.details)
            ? d.details.filter(
                (x): x is DatasetItem['details'][number] =>
                  x === 'sign' || x === 'plate' || x === 'language' || x === 'building'
              )
            : [],
          addedAt: String(d.addedAt || new Date().toISOString()),
          shift: d.shift === 'night' ? 'night' : 'day',
        }))
    : fallback.dataset;

  const logs: string[] = Array.isArray(obj.logs)
    ? obj.logs.slice(0, 80).map((l) => sanitizeLogEntry(String(l)))
    : fallback.logs;

  const rawGh = (obj.gh && typeof obj.gh === 'object' ? obj.gh : {}) as Partial<GitHubMeta>;
  const gh: GitHubMeta = {
    owner: typeof rawGh.owner === 'string' ? rawGh.owner : fallback.gh.owner,
    repo: typeof rawGh.repo === 'string' ? rawGh.repo : fallback.gh.repo,
    used: typeof rawGh.used === 'number' ? rawGh.used : fallback.gh.used,
    lastCheck: typeof rawGh.lastCheck === 'number' ? rawGh.lastCheck : fallback.gh.lastCheck,
    csName: typeof rawGh.csName === 'string' ? rawGh.csName : fallback.gh.csName,
    csState: typeof rawGh.csState === 'string' ? rawGh.csState : fallback.gh.csState,
    isPublic: typeof rawGh.isPublic === 'boolean' ? rawGh.isPublic : fallback.gh.isPublic,
    coreCount: typeof rawGh.coreCount === 'number' ? rawGh.coreCount : DEFAULT_CORE_COUNT,
    monthlyLimit:
      typeof rawGh.monthlyLimit === 'number'
        ? rawGh.monthlyLimit
        : DEFAULT_MONTHLY_LIMIT_CORE_HOURS,
  };

  const tripPhotos = Array.isArray(obj.tripPhotos)
    ? obj.tripPhotos
        .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
        .slice(0, 6)
        .map((p, idx) => ({
          id: String(p.id || `trip-${idx}`),
          title: String(p.title || 'Team Trip'),
          caption: String(p.caption || 'Sabka mood full.'),
          addedAt: String(p.addedAt || new Date().toISOString()),
        }))
    : fallback.tripPhotos;

  const rawTr = (obj.training && typeof obj.training === 'object' ? obj.training : {}) as Partial<TrainingStats>;
  const trFallback = getTrainingStats(fallback);
  const training: TrainingStats = {
    queuedImages:
      typeof rawTr.queuedImages === 'number' ? Math.max(0, Math.floor(rawTr.queuedImages)) : trFallback.queuedImages,
    trainedImages:
      typeof rawTr.trainedImages === 'number' ? Math.max(0, Math.floor(rawTr.trainedImages)) : trFallback.trainedImages,
    batchCount:
      typeof rawTr.batchCount === 'number' ? Math.max(0, Math.floor(rawTr.batchCount)) : trFallback.batchCount,
    lastBatchLabel:
      typeof rawTr.lastBatchLabel === 'string' ? sanitizeLogEntry(rawTr.lastBatchLabel) : trFallback.lastBatchLabel,
    activeStatus:
      rawTr.activeStatus === 'idle' ||
      rawTr.activeStatus === 'collecting' ||
      rawTr.activeStatus === 'batch_delivered' ||
      rawTr.activeStatus === 'training_queued' ||
      rawTr.activeStatus === 'training_running'
        ? rawTr.activeStatus
        : trFallback.activeStatus,
    weekNumber:
      typeof rawTr.weekNumber === 'number' && rawTr.weekNumber >= 1
        ? Math.floor(rawTr.weekNumber)
        : trFallback.weekNumber,
    dayOfWeek:
      typeof rawTr.dayOfWeek === 'number' ? clamp(Math.floor(rawTr.dayOfWeek), 1, 7) : trFallback.dayOfWeek,
    weeklyMeetingsDone:
      typeof rawTr.weeklyMeetingsDone === 'number'
        ? Math.max(0, Math.floor(rawTr.weeklyMeetingsDone))
        : trFallback.weeklyMeetingsDone,
  };

  return {
    shift,
    sel,
    agents,
    dataset,
    logs,
    gh,
    tripPhotos,
    autoRun: Boolean(obj.autoRun),
    cycleCount: typeof obj.cycleCount === 'number' && obj.cycleCount >= 0 ? obj.cycleCount : 0,
    training,
  };
}
