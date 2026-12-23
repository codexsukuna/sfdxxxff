import { createInitialOfficeState, mergeRestoredState } from '../office/rules';
import { LocalSecrets, OfficeState } from '../types';

const STATE_KEY = 'sukuna_office_state_v1';
const SECRETS_KEY = 'sukuna_local_secrets_v1';
const CONNECTED_KEY = 'sukuna_connected_v1';

export function loadOfficeState(): OfficeState {
  const fallback = createInitialOfficeState();
  try {
    const raw = localStorage.getItem(STATE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return mergeRestoredState(parsed, fallback);
  } catch {
    return fallback;
  }
}

export function saveOfficeState(state: OfficeState): void {
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function loadLocalSecrets(): LocalSecrets {
  try {
    const raw = localStorage.getItem(SECRETS_KEY);
    if (!raw) {
      return { ghToken: '', telegramToken: '', aiApiKey: '' };
    }
    const parsed = JSON.parse(raw) as Partial<LocalSecrets>;
    return {
      ghToken: typeof parsed.ghToken === 'string' ? parsed.ghToken : '',
      telegramToken: typeof parsed.telegramToken === 'string' ? parsed.telegramToken : '',
      aiApiKey: typeof parsed.aiApiKey === 'string' ? parsed.aiApiKey : '',
    };
  } catch {
    return { ghToken: '', telegramToken: '', aiApiKey: '' };
  }
}

export function saveLocalSecrets(secrets: LocalSecrets): void {
  try {
    localStorage.setItem(SECRETS_KEY, JSON.stringify(secrets));
  } catch {
    // Ignore storage errors cleanly
  }
}

export function isPreviouslyConnected(): boolean {
  try {
    return localStorage.getItem(CONNECTED_KEY) === '1';
  } catch {
    return false;
  }
}

export function setConnectedFlag(connected: boolean): void {
  try {
    if (connected) {
      localStorage.setItem(CONNECTED_KEY, '1');
    } else {
      localStorage.removeItem(CONNECTED_KEY);
    }
  } catch {
    // Ignore storage errors cleanly
  }
}
