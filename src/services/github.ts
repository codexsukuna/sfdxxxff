import {
  DEFAULT_CORE_COUNT,
  DEFAULT_MONTHLY_LIMIT_CORE_HOURS,
  isValidRepoName,
  mergeRestoredState,
  serializeStateForRepo,
} from '../office/rules';
import { OfficeState } from '../types';

const GH_API = 'https://api.github.com';

export interface GitHubCodespace {
  name: string;
  state: string;
  repository?: {
    full_name?: string;
    name?: string;
  };
  machine?: {
    cpus?: number;
    display_name?: string;
  };
  idle_timeout_minutes?: number;
}

function buildHeaders(token?: string): HeadersInit {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (token && token.trim()) {
    headers.Authorization = `Bearer ${token.trim()}`;
  }
  return headers;
}

function encodeBase64Utf8(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function decodeBase64Utf8(b64: string): string {
  const clean = b64.replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

async function readErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const data = (await res.json()) as { message?: string };
    if (data?.message) return `${fallback}: ${data.message}`;
  } catch {
    // Ignore parse error
  }
  return `${fallback} (HTTP ${res.status})`;
}

export async function getAuthenticatedUser(token: string): Promise<{ login: string }> {
  const trimmed = token.trim();
  if (!trimmed) {
    throw new Error('GitHub token khali hai.');
  }
  const res = await fetch(`${GH_API}/user`, {
    headers: buildHeaders(trimmed),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Token sahi nahi hai'));
  }
  const data = (await res.json()) as { login?: string };
  if (!data.login) {
    throw new Error('GitHub username nahi mila.');
  }
  return { login: data.login };
}

export async function ensureRepo(
  token: string,
  owner: string,
  repoName: string,
  isPublic: boolean
): Promise<{ created: boolean; isPublic: boolean }> {
  const cleanRepo = repoName.trim();
  if (!isValidRepoName(cleanRepo)) {
    throw new Error('Repo ka naam sahi nahi hai (sirf letters, numbers, -, _, .).');
  }

  const checkRes = await fetch(`${GH_API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(cleanRepo)}`, {
    headers: buildHeaders(token),
  });

  if (checkRes.ok) {
    const info = (await checkRes.json()) as { private?: boolean };
    return { created: false, isPublic: !info.private };
  }

  if (checkRes.status !== 404) {
    throw new Error(await readErrorMessage(checkRes, 'Repo check fail hua'));
  }

  const createRes = await fetch(`${GH_API}/user/repos`, {
    method: 'POST',
    headers: {
      ...buildHeaders(token),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: cleanRepo,
      description: 'Sukuna Software Company — office state and dataset metadata',
      private: !isPublic,
      auto_init: true,
    }),
  });

  if (!createRes.ok) {
    throw new Error(await readErrorMessage(createRes, 'Repo banane mein error'));
  }

  return { created: true, isPublic };
}

export async function saveStateToRepo(
  token: string,
  owner: string,
  repo: string,
  state: OfficeState
): Promise<void> {
  if (!token.trim() || !owner.trim() || !repo.trim()) {
    throw new Error('GitHub connected nahi hai.');
  }

  const url = `${GH_API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/state.json`;
  let existingSha: string | undefined;

  const getRes = await fetch(url, { headers: buildHeaders(token) });
  if (getRes.ok) {
    const info = (await getRes.json()) as { sha?: string };
    existingSha = info.sha;
  } else if (getRes.status !== 404) {
    throw new Error(await readErrorMessage(getRes, 'state.json read fail hua'));
  }

  // Always serialize via strict allow-list so no tokens/API keys can ever leak
  const jsonText = serializeStateForRepo(state);
  const putBody: Record<string, unknown> = {
    message: 'Update Sukuna office state.json',
    content: encodeBase64Utf8(jsonText),
  };
  if (existingSha) {
    putBody.sha = existingSha;
  }

  const putRes = await fetch(url, {
    method: 'PUT',
    headers: {
      ...buildHeaders(token),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(putBody),
  });

  if (!putRes.ok) {
    throw new Error(await readErrorMessage(putRes, 'Repo mein save fail hua'));
  }
}

export async function restoreStateFromRepo(
  owner: string,
  repo: string,
  fallback: OfficeState,
  token?: string
): Promise<OfficeState> {
  const url = `${GH_API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/state.json`;
  const res = await fetch(url, { headers: buildHeaders(token) });

  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Repo se state.json nahi mila'));
  }

  const data = (await res.json()) as { content?: string; encoding?: string };
  if (!data.content) {
    throw new Error('state.json khali hai.');
  }

  const rawText = decodeBase64Utf8(data.content);
  const parsed = JSON.parse(rawText);
  const merged = mergeRestoredState(parsed, fallback);

  return {
    ...merged,
    gh: {
      ...merged.gh,
      owner,
      repo,
    },
  };
}

export async function connectAndEnsureRepo(
  token: string,
  repoName: string,
  isPublic: boolean,
  currentState: OfficeState
): Promise<{ owner: string; repo: string; created: boolean; isPublic: boolean; state: OfficeState }> {
  const { login } = await getAuthenticatedUser(token);
  const { created, isPublic: actualPublic } = await ensureRepo(token, login, repoName, isPublic);

  const nextState: OfficeState = {
    ...currentState,
    gh: {
      ...currentState.gh,
      owner: login,
      repo: repoName.trim(),
      isPublic: actualPublic,
      coreCount: currentState.gh.coreCount || DEFAULT_CORE_COUNT,
      monthlyLimit: currentState.gh.monthlyLimit || DEFAULT_MONTHLY_LIMIT_CORE_HOURS,
    },
  };

  if (created) {
    await saveStateToRepo(token, login, repoName.trim(), nextState);
    return { owner: login, repo: repoName.trim(), created, isPublic: actualPublic, state: nextState };
  }

  // Try restoring existing state.json first; if missing, initialize it
  try {
    const restored = await restoreStateFromRepo(login, repoName.trim(), nextState, token);
    return {
      owner: login,
      repo: repoName.trim(),
      created,
      isPublic: actualPublic,
      state: {
        ...restored,
        gh: {
          ...restored.gh,
          owner: login,
          repo: repoName.trim(),
          isPublic: actualPublic,
        },
      },
    };
  } catch {
    await saveStateToRepo(token, login, repoName.trim(), nextState);
    return { owner: login, repo: repoName.trim(), created, isPublic: actualPublic, state: nextState };
  }
}

export async function listCodespaces(token: string): Promise<GitHubCodespace[]> {
  const res = await fetch(`${GH_API}/user/codespaces`, {
    headers: buildHeaders(token),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Codespaces check fail hua'));
  }
  const data = (await res.json()) as { codespaces?: GitHubCodespace[] };
  return Array.isArray(data.codespaces) ? data.codespaces : [];
}

export async function createCodespace(
  token: string,
  owner: string,
  repo: string
): Promise<GitHubCodespace> {
  const res = await fetch(
    `${GH_API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/codespaces`,
    {
      method: 'POST',
      headers: {
        ...buildHeaders(token),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        idle_timeout_minutes: 30,
      }),
    }
  );
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Codespace banane mein error'));
  }
  return (await res.json()) as GitHubCodespace;
}

export async function startCodespace(token: string, name: string): Promise<GitHubCodespace> {
  const res = await fetch(`${GH_API}/user/codespaces/${encodeURIComponent(name)}/start`, {
    method: 'POST',
    headers: buildHeaders(token),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Codespace start fail hua'));
  }
  return (await res.json()) as GitHubCodespace;
}

export async function stopCodespace(token: string, name: string): Promise<GitHubCodespace> {
  const res = await fetch(`${GH_API}/user/codespaces/${encodeURIComponent(name)}/stop`, {
    method: 'POST',
    headers: buildHeaders(token),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Codespace stop fail hua'));
  }
  return (await res.json()) as GitHubCodespace;
}

/**
 * Checks existing Codespaces first; reuses running one, starts stopped one,
 * or creates a new one (idle timeout 30 min) if none exists.
 */
export async function ensureAutoCodespace(
  token: string,
  owner: string,
  repo: string
): Promise<{
  mode: 'reused' | 'started' | 'created';
  codespace: GitHubCodespace;
}> {
  const list = await listCodespaces(token);
  const targetFullName = `${owner}/${repo}`.toLowerCase();
  const preferred =
    list.find((c) => c.repository?.full_name?.toLowerCase() === targetFullName) ?? list[0];

  if (preferred) {
    const st = (preferred.state || '').toLowerCase();
    if (st === 'available' || st === 'running' || st === 'starting' || st === 'rebuilding') {
      return { mode: 'reused', codespace: preferred };
    }
    const started = await startCodespace(token, preferred.name);
    return { mode: 'started', codespace: started };
  }

  const created = await createCodespace(token, owner, repo);
  return { mode: 'created', codespace: created };
}
