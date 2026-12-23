import { ALL_AGENTS } from './agents';
import { BATCH_SIZE, computeTotalCoins, findBestAgent, getTrainingStats } from './rules';
import { AgentConfig, OfficeState } from '../types';

export interface ModelLayerInfo {
  id: string;
  name: string;
  sizeLabel: string;
  runtime: 'Local (Phone)' | 'Shared (VPS / Codespace)' | 'Cloud API (Optional)';
  status: string;
  sharedAcross: string;
  purpose: string;
}

export const MODEL_LAYERS: ModelLayerInfo[] = [
  {
    id: 'needle',
    name: 'Cactus Needle 3',
    sizeLabel: '8–29 MB',
    runtime: 'Local (Phone)',
    status: 'Planned (Phase 2)',
    sharedAcross: 'All 14 agents (1 shared router)',
    purpose: 'Fast tool-router, data lookup & matching. Ye chatbot nahi hai aur photo nahi dekhta.',
  },
  {
    id: 'coder',
    name: 'Qwen2.5-Coder',
    sizeLabel: '0.5B–1.5B',
    runtime: 'Shared (VPS / Codespace)',
    status: 'Planned (Phase 2)',
    sharedAcross: 'Coders & trainers (1 shared copy, alag branch/prompt)',
    purpose: 'Code likhna & checkpoint update; 14 alag copy RAM waste karegi.',
  },
  {
    id: 'vision',
    name: 'CLIP / DINO Encoder + Classifier',
    sizeLabel: 'Pretrained',
    runtime: 'Shared (VPS / Codespace)',
    status: 'Pending training',
    sharedAcross: 'Data Hunters, Scanners & QA',
    purpose: 'Sign board, number plate, bhasha aur building style se public city/area pehchanna.',
  },
  {
    id: 'paperclip',
    name: 'Paperclip Layer',
    sizeLabel: 'Lightweight',
    runtime: 'Shared (VPS / Codespace)',
    status: 'Active in office UI',
    sharedAcross: 'Org chart (all 14 agents)',
    purpose: 'Task ticket, coins/points, shift handover, heartbeat & approval manager.',
  },
  {
    id: 'api',
    name: 'External Vision/Chat API',
    sizeLabel: 'Cloud',
    runtime: 'Cloud API (Optional)',
    status: 'Active when API key set',
    sharedAcross: 'Telegram photo Q&A & hard coding',
    purpose: 'Aapki AI API Key se photo dekh kar jawab dena aur mushkil coding solve karna.',
  },
];

export function getAgentModelSummary(cfg: AgentConfig): {
  primary: string;
  location: string;
  sharedTag: string;
} {
  switch (cfg.screenStyle) {
    case 'code':
      return {
        primary: 'Qwen2.5-Coder (0.5–1.5B)',
        location: 'Codespace/VPS',
        sharedTag: 'Shared coding model + Needle 3 router',
      };
    case 'training':
      return {
        primary: 'CLIP/DINO + Classifier',
        location: 'Codespace/VPS',
        sharedTag: 'Shared vision training + Needle 3',
      };
    case 'dataset':
    case 'scanner':
      return {
        primary: 'CLIP/DINO Encoder',
        location: 'Codespace/VPS',
        sharedTag: 'Shared vision encoder + Needle 3',
      };
    case 'testing':
      return {
        primary: 'Vision QA + Telegram Bot',
        location: 'Phone / API',
        sharedTag: 'Shared Needle 3 + Optional API key',
      };
    case 'ceo':
      return {
        primary: 'Paperclip Manager',
        location: 'Local + Cloud',
        sharedTag: 'Org manager + Needle 3 router',
      };
    case 'design':
    default:
      return {
        primary: 'Needle 3 Router',
        location: 'Local (Phone)',
        sharedTag: 'Shared tool-router (8–29 MB)',
      };
  }
}

export function formatTelegramStatusReport(state: OfficeState): string {
  const totalCoins = computeTotalCoins(state);
  const best = findBestAgent(state);
  const tr = getTrainingStats(state);
  const shiftLabel = state.shift === 'day' ? 'Din Shift' : 'Raat Shift';
  const csText = state.gh.csState || 'Not created';
  return [
    'Sukuna Software Company — Live Status',
    `Shift: ${shiftLabel} · Week ${tr.weekNumber} (Day ${tr.dayOfWeek}/7)`,
    `Auto-Loop: ${state.autoRun ? `ON (Cycle #${state.cycleCount ?? 0})` : 'OFF'}`,
    `Batches (5 imgs/batch): ${tr.batchCount} (${tr.queuedImages} queued · ${tr.trainedImages} processed)`,
    `Dataset Photos (real uploaded): ${state.dataset.length}`,
    `Total Points: ${totalCoins} coins (internal only)`,
    `Best Agent: ${best.name} (${best.done} tasks)`,
    `Codespace: ${csText}`,
    '',
    'Commands: /status · /training · /agents · /models · ya koi photo bhejo.',
  ].join('\n');
}

export function formatTelegramTrainingReport(state: OfficeState): string {
  const tr = getTrainingStats(state);
  const csText = state.gh.csState || 'Not created';
  const csRunning =
    csText.toLowerCase() === 'available' || csText.toLowerCase() === 'running';
  const statusLabel = (() => {
    switch (tr.activeStatus) {
      case 'training_running':
        return 'Running on Cloud Codespace';
      case 'training_queued':
        return 'Queued / Local pipeline prep (Cloud GPU pending)';
      case 'batch_delivered':
        return 'Fresh 5-photo batch delivered to Trainer';
      case 'collecting':
        return 'Collecting next 5-photo batch';
      default:
        return 'Idle (Kaam Chalao dabao ya token connect karo)';
    }
  })();

  return [
    'Sukuna — Training & Batch Progress (Honest Report)',
    '',
    `Active Status: ${statusLabel}`,
    `Images Ready in Queue: ${tr.queuedImages}`,
    `Batch Images Processed: ${tr.trainedImages}${csRunning ? ' (Cloud Codespace active)' : ' (Office prep; real GPU training pending)'}`,
    `Batches Delivered (${BATCH_SIZE} imgs/batch): ${tr.batchCount}`,
    `Last Batch: ${tr.lastBatchLabel}`,
    `Real Uploaded Dataset Photos: ${state.dataset.length}`,
    `Codespace: ${csText}`,
    '',
    `Calendar: Week ${tr.weekNumber} · Day ${tr.dayOfWeek}/7`,
    `Weekly Conference Meetings Done: ${tr.weeklyMeetingsDone}`,
    '',
    'Note: Fake accuracy number yahan kabhi nahi dikhaya jaata.',
  ].join('\n');
}

export function formatTelegramAgentsReport(state: OfficeState): string {
  const lines = ['Sukuna — 14 Fixed Agents & Model Sharing', ''];
  for (const shift of ['day', 'night'] as const) {
    lines.push(shift === 'day' ? '--- DIN SHIFT ---' : '--- RAAT SHIFT ---');
    const group = ALL_AGENTS.filter((a) => a.shift === shift).sort((a, b) => a.seatIndex - b.seatIndex);
    for (const cfg of group) {
      const st = state.agents[cfg.name];
      const mod = getAgentModelSummary(cfg);
      lines.push(
        `${cfg.name} (${cfg.role}) · ${st?.coins ?? 0}c · E:${st?.energy ?? 0}% · ${mod.primary} [${mod.location}]`
      );
    }
    lines.push('');
  }
  return lines.join('\n').trim();
}

export function formatTelegramModelsReport(hasAiApiKey: boolean): string {
  const lines = [
    'Sukuna — AI Model Architecture (Honest Status)',
    '',
  ];
  for (const m of MODEL_LAYERS) {
    const liveStatus =
      m.id === 'api' ? (hasAiApiKey ? 'API Key configured' : 'API Key not set') : m.status;
    lines.push(`• ${m.name} (${m.sizeLabel})`);
    lines.push(`  Runtime: ${m.runtime} · Status: ${liveStatus}`);
    lines.push(`  Shared: ${m.sharedAcross}`);
    lines.push(`  Kaam: ${m.purpose}`);
    lines.push('');
  }
  return lines.join('\n').trim();
}
