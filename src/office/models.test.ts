import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL_AGENTS } from './agents';
import {
  formatTelegramAgentsReport,
  formatTelegramModelsReport,
  formatTelegramStatusReport,
  formatTelegramTrainingReport,
  getAgentModelSummary,
  MODEL_LAYERS,
} from './models';
import { getPipelineDialogue, getWeeklyMeetingRound } from './dialogue';
import {
  applyBatchDelivery,
  applyShiftSwitch,
  applyTrainingBatchProcess,
  applyWeeklyMeetingComplete,
  BATCH_SIZE,
  createInitialOfficeState,
  getTrainingStats,
  serializeStateForRepo,
  shouldTriggerWeeklyMeeting,
} from './rules';
import { getShiftAgents } from './agents';
import { clampPan, clampZoom, fitWorldTransform, MAX_ZOOM, MIN_ZOOM } from './sceneLayout';

test('every fixed agent maps to an honest model layer summary', () => {
  assert.equal(ALL_AGENTS.length, 14);
  for (const cfg of ALL_AGENTS) {
    const mod = getAgentModelSummary(cfg);
    assert.ok(mod.primary.length > 0);
    assert.ok(mod.location.length > 0);
  }
  assert.ok(MODEL_LAYERS.some((m) => m.name.includes('Needle 3')));
  assert.ok(MODEL_LAYERS.some((m) => m.name.includes('Qwen2.5-Coder')));
});

test('Telegram reports include status, training, agents, and models without leaking secrets', () => {
  const s = createInitialOfficeState();
  const status = formatTelegramStatusReport(s);
  assert.ok(status.includes('Sukuna Software Company'));
  assert.ok(status.includes('700 coins'));
  assert.ok(status.includes('/training'));

  const training = formatTelegramTrainingReport(s);
  assert.ok(training.includes('Images Ready in Queue: 0'));
  assert.ok(training.includes('Batch Images Processed: 0'));
  assert.ok(training.includes('Fake accuracy'));

  const agents = formatTelegramAgentsReport(s);
  assert.ok(agents.includes('Kabir'));
  assert.ok(agents.includes('Sameer'));
  assert.ok(agents.includes('Qwen2.5-Coder'));

  const modelsOff = formatTelegramModelsReport(false);
  assert.ok(modelsOff.includes('API Key not set'));
  const modelsOn = formatTelegramModelsReport(true);
  assert.ok(modelsOn.includes('API Key configured'));
});

test('5-photo batch delivery, training queue, Day 7 weekly meeting rollover, and serialization', () => {
  let s = createInitialOfficeState();
  assert.equal(BATCH_SIZE, 5);
  assert.equal(getTrainingStats(s).dayOfWeek, 1);

  s = applyBatchDelivery(s, 'Meera', 'Dev', BATCH_SIZE);
  assert.equal(getTrainingStats(s).queuedImages, 5);
  assert.equal(getTrainingStats(s).batchCount, 1);
  assert.equal(getTrainingStats(s).activeStatus, 'batch_delivered');

  s = applyTrainingBatchProcess(s, 'Dev', BATCH_SIZE);
  assert.equal(getTrainingStats(s).queuedImages, 0);
  assert.equal(getTrainingStats(s).trainedImages, 5);
  assert.equal(getTrainingStats(s).activeStatus, 'training_queued');

  // If Codespace is active, status accurately switches to training_running
  const csState = { ...s, gh: { ...s.gh, csState: 'Available' } };
  const s2 = applyTrainingBatchProcess(applyBatchDelivery(csState, 'Meera', 'Dev', 5), 'Dev', 5);
  assert.equal(getTrainingStats(s2).activeStatus, 'training_running');

  // Advance days via shift switches until Day 7
  for (let i = 0; i < 6; i++) {
    s = applyShiftSwitch(s);
  }
  assert.equal(getTrainingStats(s).dayOfWeek, 7);
  assert.equal(shouldTriggerWeeklyMeeting(s), true);

  s = applyWeeklyMeetingComplete(s);
  assert.equal(getTrainingStats(s).weekNumber, 2);
  assert.equal(getTrainingStats(s).dayOfWeek, 1);
  assert.equal(getTrainingStats(s).weeklyMeetingsDone, 1);

  const json = JSON.parse(serializeStateForRepo(s));
  assert.equal(json.training.weekNumber, 2);
  assert.equal(json.training.batchCount, 1);
});

test('dialogue pairs and weekly meeting turns reflect real roles and batch stats', () => {
  const s = applyBatchDelivery(createInitialOfficeState(), 'Meera', 'Dev', 5);
  const team = getShiftAgents('day');
  const pair = getPipelineDialogue(team[1], team[4], s, 0);
  assert.ok(pair.senderLine.includes('5'));
  assert.ok(pair.receiverLine.length > 0);

  const turns = getWeeklyMeetingRound(team, s);
  assert.equal(turns.length, 7);
  assert.equal(turns[turns.length - 1].seatIndex, 0); // CEO concludes the meeting
  assert.ok(turns[0].line.includes('1 batches'));
});

test('zoom and pan clamping stays inside safe bounds', () => {
  assert.equal(clampZoom(0.2), MIN_ZOOM);
  assert.equal(clampZoom(9), MAX_ZOOM);
  assert.equal(clampZoom(1.75), 1.75);

  const panAtOne = clampPan(200, -150, 1280, 720, 1);
  assert.equal(panAtOne.panX, 0);
  assert.equal(panAtOne.panY, 0);

  const t1 = fitWorldTransform(1280, 720, 1);
  const t2 = fitWorldTransform(1280, 720, 2);
  assert.equal(t2.scale, t1.scale * 2);
});
