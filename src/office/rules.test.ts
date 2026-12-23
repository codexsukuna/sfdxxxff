import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addDatasetItem,
  applyPipelineStep,
  applyRestDay,
  applyShiftSwitch,
  applyTeamTrip,
  applyVendingPurchase,
  chooseCodespaceAction,
  computeTotalCoins,
  createInitialOfficeState,
  estimateCodespaceUsage,
  findBestAgent,
  mergeRestoredState,
  parseGitHubRepoInput,
  sanitizeLogEntry,
  serializeStateForRepo,
  shouldAutoSwitchShift,
} from './rules';
import { ALL_AGENTS, getShiftAgents, PIPELINE_SEAT_ORDER } from './agents';

test('has strictly 14 fixed agents (7 day, 7 night) and all 7 run in pipeline', () => {
  assert.equal(ALL_AGENTS.length, 14);
  assert.equal(getShiftAgents('day').length, 7);
  assert.equal(getShiftAgents('night').length, 7);
  assert.equal(PIPELINE_SEAT_ORDER.length, 7);
});

test('initial state starts on day shift with 14 initialized agents and empty dataset', () => {
  const s = createInitialOfficeState(new Date('2026-12-23T09:00:00Z'));
  assert.equal(s.shift, 'day');
  assert.equal(Object.keys(s.agents).length, 14);
  assert.equal(computeTotalCoins(s), 14 * 50);
  assert.equal(s.dataset.length, 0);
});

test('applyPipelineStep increments coins by 10, done by 1, mood +3, energy -4', () => {
  const s0 = createInitialOfficeState(new Date('2026-12-23T09:05:00Z'));
  const before = s0.agents.Meera;
  const s1 = applyPipelineStep(s0, 'Meera', 'Photos layi', new Date('2026-12-23T09:06:00Z'));
  assert.equal(s1.agents.Meera.coins, before.coins + 10);
  assert.equal(s1.agents.Meera.done, before.done + 1);
  assert.equal(s1.agents.Meera.energy, before.energy - 4);
  assert.equal(s1.agents.Meera.mood, Math.min(100, before.mood + 3));
  assert.equal(findBestAgent(s1).name, 'Meera');
});

test('vending purchase deducts coins and increases energy/mood', () => {
  const s0 = createInitialOfficeState();
  const res = applyVendingPurchase(s0, 'Kabir', 'samosa');
  assert.equal(res.ok, true);
  assert.equal(res.state.agents.Kabir.coins, 38);
  assert.equal(res.state.agents.Kabir.energy, 100);
  assert.equal(res.state.agents.Kabir.mood, 100);

  // Low balance rejection
  const broke = {
    ...s0,
    agents: { ...s0.agents, Kabir: { coins: 3, mood: 50, energy: 50, done: 0 } },
  };
  const fail = applyVendingPurchase(broke, 'Kabir', 'chai');
  assert.equal(fail.ok, false);
  assert.equal(fail.state.agents.Kabir.coins, 3);
});

test('rest day restores mood and energy to 100, team trip boosts all 14 and pins photo', () => {
  const s0 = createInitialOfficeState();
  const tired = {
    ...s0,
    agents: { ...s0.agents, Kabir: { coins: 20, mood: 30, energy: 25, done: 4 } },
  };
  const rested = applyRestDay(tired, 'Kabir');
  assert.equal(rested.agents.Kabir.energy, 100);
  assert.equal(rested.agents.Kabir.mood, 100);

  const tripped = applyTeamTrip(tired);
  assert.equal(tripped.tripPhotos.length, 1);
  for (const cfg of ALL_AGENTS) {
    assert.equal(tripped.agents[cfg.name].mood, 100);
  }
});

test('shift switch toggles day <-> night and logs handover phrase', () => {
  const s0 = createInitialOfficeState();
  const s1 = applyShiftSwitch(s0);
  assert.equal(s1.shift, 'night');
  assert.ok(s1.logs[0].includes('bacha kaam log mein hai'));
  const s2 = applyShiftSwitch(s1);
  assert.equal(s2.shift, 'day');
});

test('dataset rejects private/home labels via security rule and accepts public city labels', () => {
  const s0 = createInitialOfficeState();
  const blocked = addDatasetItem(s0, {
    file: 'secret.jpg',
    size: 1234,
    label: 'My Home Ghar Jaipur',
    details: ['sign'],
    addedAt: '2026-12-23T09:00:00Z',
    shift: 'day',
  });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.state.dataset.length, 0);

  const allowed = addDatasetItem(s0, {
    file: 'jaipur.jpg',
    size: 54321,
    label: 'Jaipur, Rajasthan',
    details: ['sign', 'plate', 'language'],
    addedAt: '2026-12-23T09:00:00Z',
    shift: 'day',
  });
  assert.equal(allowed.ok, true);
  assert.equal(allowed.state.dataset.length, 1);
});

test('parseGitHubRepoInput handles owner/repo and full URLs', () => {
  assert.deepEqual(parseGitHubRepoInput('ansh/sukuna-office-data'), {
    owner: 'ansh',
    repo: 'sukuna-office-data',
  });
  assert.deepEqual(parseGitHubRepoInput('https://github.com/ansh/sukuna-office-data.git'), {
    owner: 'ansh',
    repo: 'sukuna-office-data',
  });
  assert.equal(parseGitHubRepoInput('invalid'), null);
});

test('Codespace usage estimation triggers auto-stop when <10% remains', () => {
  const now = 1_700_000_000_000;
  const oneHourAgo = now - 3600 * 1000;
  const est = estimateCodespaceUsage(
    {
      owner: 'u',
      repo: 'r',
      used: 110,
      lastCheck: oneHourAgo,
      csName: 'cs-1',
      csState: 'Available',
      coreCount: 2,
      monthlyLimit: 120,
    },
    now
  );
  assert.equal(est.usedCoreHours, 112);
  assert.equal(est.shouldAutoStop, true);
});

test('sanitizeLogEntry and serializeStateForRepo never leak secrets', () => {
  const redacted = sanitizeLogEntry('used token ghp_1234567890abcdefghijklmnop and sk-abcdefghijklmnop');
  assert.equal(redacted.includes('ghp_'), false);
  assert.equal(redacted.includes('sk-abc'), false);

  const s0 = createInitialOfficeState();
  const sWithEvilLog = {
    ...s0,
    logs: ['check github_pat_1234567890ABCDEFGHIJKLM'],
  };
  const json = serializeStateForRepo(sWithEvilLog);
  assert.equal(json.includes('github_pat_'), false);
  const restored = mergeRestoredState(JSON.parse(json), s0);
  assert.equal(restored.shift, 'day');
  assert.equal(Object.keys(restored.agents).length, 14);
});

test('chooseCodespaceAction reuses running, starts stopped, or creates new', () => {
  assert.equal(chooseCodespaceAction([], 'u/r').action, 'create_new');

  const stopped = chooseCodespaceAction(
    [{ name: 'cs-old', state: 'Shutdown', repository: { full_name: 'u/r' } }],
    'u/r'
  );
  assert.equal(stopped.action, 'start_existing');

  const running = chooseCodespaceAction(
    [
      { name: 'cs-other', state: 'Shutdown', repository: { full_name: 'u/other' } },
      { name: 'cs-main', state: 'Available', repository: { full_name: 'u/r' } },
    ],
    'u/r'
  );
  assert.equal(running.action, 'reuse_running');
  if (running.action === 'reuse_running') {
    assert.equal(running.codespace.name, 'cs-main');
  }
});

test('shouldAutoSwitchShift triggers every 2 completed cycles and shift switch restores outgoing energy', () => {
  assert.equal(shouldAutoSwitchShift(0), false);
  assert.equal(shouldAutoSwitchShift(1), false);
  assert.equal(shouldAutoSwitchShift(2), true);
  assert.equal(shouldAutoSwitchShift(3), false);
  assert.equal(shouldAutoSwitchShift(4), true);

  const s0 = createInitialOfficeState();
  const tiredDay = {
    ...s0,
    agents: { ...s0.agents, Kabir: { coins: 70, mood: 60, energy: 40, done: 2 } },
  };
  const switched = applyShiftSwitch(tiredDay);
  assert.equal(switched.shift, 'night');
  assert.equal(switched.agents.Kabir.energy, 75);
  assert.equal(switched.agents.Kabir.mood, 75);
});
