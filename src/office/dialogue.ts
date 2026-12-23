import { AgentConfig, OfficeState } from '../types';
import { BATCH_SIZE, findBestAgent, getTrainingStats } from './rules';

export interface ConversationPair {
  senderLine: string;
  senderSub?: string;
  receiverLine: string;
  receiverSub?: string;
}

export interface MeetingTurn {
  agentName: string;
  seatIndex: number;
  line: string;
  sub: string;
}

const CITY_THEMES = ['Jaipur-Delhi', 'Mumbai-Pune', 'Lucknow-Varanasi', 'Bengaluru', 'Ahmedabad'];

function pick<T>(items: T[], seed: number): T {
  return items[Math.abs(seed) % items.length];
}

/**
 * Generates authentic Hinglish agent-to-agent conversations grounded in real office state.
 */
export function getPipelineDialogue(
  sender: AgentConfig,
  receiver: AgentConfig | undefined,
  state: OfficeState,
  stepIndex: number
): ConversationPair {
  const tr = getTrainingStats(state);
  const seed = (state.cycleCount ?? 0) * 7 + stepIndex + sender.seatIndex;
  const city = pick(CITY_THEMES, seed);
  const nextBatchNum = tr.batchCount + 1;

  if (!receiver) {
    // CEO / Night Manager closing the cycle
    const totalProcessed = tr.trainedImages;
    return {
      senderLine:
        sender.shift === 'day'
          ? `Cycle #${(state.cycleCount ?? 0) + 1} pass! Day ${tr.dayOfWeek}/7 track par hai.`
          : `Night cycle #${(state.cycleCount ?? 0) + 1} done! Subah handover clean rahega.`,
      senderSub: `${totalProcessed} batch-imgs processed · ${tr.queuedImages} queued`,
      receiverLine: '',
    };
  }

  // Step 0: Data Hunter carries 5-photo batch straight to Trainer
  if (sender.seatIndex === 1 && receiver.seatIndex === 4) {
    const senderOptions = [
      `${receiver.name} bhai, ${city} ki ${BATCH_SIZE} nayi photos ka batch laayi hoon!`,
      `${receiver.name}, batch #${nextBatchNum} ready hai — ${BATCH_SIZE} public sign photos.`,
      `${BATCH_SIZE} verified photos download karke laayi hoon, queue mein laga do!`,
    ];
    const receiverOptions = [
      `Mil gaya ${BATCH_SIZE} photos ka batch! Queue mein daal raha hoon.`,
      `Shabash ${sender.name}! Ab total ${tr.queuedImages + BATCH_SIZE} queued hain.`,
      `Perfect ${sender.name}, training pipeline mein add kar diya!`,
    ];
    return {
      senderLine: pick(senderOptions, seed),
      senderSub: `Batch #${nextBatchNum} · ${BATCH_SIZE} images`,
      receiverLine: pick(receiverOptions, seed + 1),
      receiverSub: `Queue: ${tr.queuedImages + BATCH_SIZE} images`,
    };
  }

  // Detail Scanner / Language -> Model Coder
  if (sender.seatIndex === 3 && receiver.seatIndex === 2) {
    return {
      senderLine: pick(
        [
          `${receiver.name}, ${city} ke sign boards & plates tag kar diye!`,
          `Regional bhasha tags clean hain — model input mein jod do.`,
        ],
        seed
      ),
      senderSub: 'Sign · Plate · Bhasha tags',
      receiverLine: pick(
        [
          `Mil gaye tags ${sender.name}, classifier head update kar raha hoon.`,
          `Badhiya! Isse city match aur sharp hoga.`,
        ],
        seed + 1
      ),
    };
  }

  // Model Coder -> Trainer
  if (sender.seatIndex === 2 && receiver.seatIndex === 4) {
    return {
      senderLine: pick(
        [
          `${receiver.name}, updated classifier code & config ready hai!`,
          `Checkpoint save fix daal diya — ab batch fast chalega.`,
        ],
        seed
      ),
      senderSub: 'Shared coder config',
      receiverLine: pick(
        [
          `Chalo, isi config par ${BATCH_SIZE} image batch chalata hoon.`,
          `Code load kar liya ${sender.name}, queue start kar raha hoon.`,
        ],
        seed + 1
      ),
    };
  }

  // Trainer -> Designer / Librarian
  if (sender.seatIndex === 4 && receiver.seatIndex === 5) {
    const moved = Math.min(BATCH_SIZE, tr.queuedImages);
    return {
      senderLine: pick(
        [
          `${receiver.name}, ${moved > 0 ? moved : BATCH_SIZE} photos ka batch queue se pass ho gaya!`,
          `Batch log update hai — duplicate records ek baar check kar lo.`,
        ],
        seed
      ),
      senderSub: `Processed: ${tr.trainedImages + moved} imgs`,
      receiverLine: pick(
        [
          `Dekh rahi hoon ${sender.name}, board aur records clean rakhungi.`,
          `Log saaf hai, ab QA ko bhej deti hoon.`,
        ],
        seed + 1
      ),
    };
  }

  // Designer / Librarian -> QA
  if (sender.seatIndex === 5 && receiver.seatIndex === 6) {
    return {
      senderLine: pick(
        [
          `${receiver.name}, duplicates hata diye aur layout crisp hai.`,
          `Sab boards update ho gaye — ek baar final check kar lo.`,
        ],
        seed
      ),
      senderSub: 'Clean records ready',
      receiverLine: pick(
        [
          `Check kar raha hoon ${sender.name}, phir Telegram report bhejunga.`,
          `Sab sahi dikh raha hai, audit run karta hoon.`,
        ],
        seed + 1
      ),
    };
  }

  // QA -> CEO / Night Manager
  if (sender.seatIndex === 6 && receiver.seatIndex === 0) {
    return {
      senderLine: pick(
        [
          `${receiver.name} sir, batch #${tr.batchCount} QA pass hai — koi private tag nahi.`,
          `Quality & points audit complete! ${tr.trainedImages} imgs track par hain.`,
        ],
        seed
      ),
      senderSub: 'QA passed · Safety clean',
      receiverLine: pick(
        [
          `Great team! ${receiver.name === 'Kabir' ? 'Agla batch nikalte hain.' : 'Night shift smooth chal rahi hai.'}`,
          `Approved! Sab log data sync rakho.`,
        ],
        seed + 1
      ),
    };
  }

  return {
    senderLine: sender.pipelineLine,
    receiverLine: `Mil gaya ${sender.name}, aage badha raha hoon!`,
  };
}

/**
 * Generates realistic round-table Weekly Review conversation for all 7 active agents on Day 7.
 */
export function getWeeklyMeetingRound(agents: AgentConfig[], state: OfficeState): MeetingTurn[] {
  const tr = getTrainingStats(state);
  const best = findBestAgent(state);
  const sorted = [...agents].sort((a, b) => a.seatIndex - b.seatIndex);
  // Put CEO (seat 0) LAST so everyone shares their report and CEO concludes the week
  const ordered = [...sorted.filter((a) => a.seatIndex !== 0), ...sorted.filter((a) => a.seatIndex === 0)];

  return ordered.map((cfg) => {
    const st = state.agents[cfg.name] ?? { coins: 50, mood: 80, energy: 85, done: 0 };
    if (cfg.seatIndex === 1) {
      return {
        agentName: cfg.name,
        seatIndex: cfg.seatIndex,
        line: `Is week maine ${tr.batchCount} batches (${tr.batchCount * BATCH_SIZE} imgs) deliver kiye!`,
        sub: `${cfg.role} · ${st.done} tasks · ${st.coins}c`,
      };
    }
    if (cfg.seatIndex === 4) {
      return {
        agentName: cfg.name,
        seatIndex: cfg.seatIndex,
        line: `${tr.trainedImages} batch-imgs process hue, ${tr.queuedImages} abhi queue mein hain.`,
        sub: `${cfg.role} · ${st.done} tasks`,
      };
    }
    if (cfg.seatIndex === 3) {
      return {
        agentName: cfg.name,
        seatIndex: cfg.seatIndex,
        line: `Sign boards, number plates aur regional scripts sab tag kiye.`,
        sub: `${cfg.role} · ${st.done} tasks · ${st.coins}c`,
      };
    }
    if (cfg.seatIndex === 2) {
      return {
        agentName: cfg.name,
        seatIndex: cfg.seatIndex,
        line: `Classifier head aur checkpoint logic ready hai — cloud run ka wait.`,
        sub: `${cfg.role} · ${st.done} tasks`,
      };
    }
    if (cfg.seatIndex === 5) {
      return {
        agentName: cfg.name,
        seatIndex: cfg.seatIndex,
        line: `Duplicates saaf kiye aur office board crisp rakha.`,
        sub: `${cfg.role} · ${st.done} tasks · ${st.coins}c`,
      };
    }
    if (cfg.seatIndex === 6) {
      return {
        agentName: cfg.name,
        seatIndex: cfg.seatIndex,
        line: `Safety audit 100% pass — koi ghar/private photo save nahi hui.`,
        sub: `${cfg.role} · ${st.done} tasks`,
      };
    }
    // CEO / Night Manager closes the weekly conference meeting
    return {
      agentName: cfg.name,
      seatIndex: cfg.seatIndex,
      line: `Week ${tr.weekNumber} wrap! Star: ${best.name}. Monday se Week ${tr.weekNumber + 1} shuru!`,
      sub: `${tr.batchCount} batches · ${state.dataset.length} real photos`,
    };
  });
}
