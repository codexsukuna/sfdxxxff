import React, { useEffect, useRef, useState } from 'react';
import { getShiftAgents, PIPELINE_SEAT_ORDER, VENDING_ITEMS } from '../office/agents';
import { buildStaticSceneCanvas, drawDynamicFrame } from '../office/canvasRenderer';
import { ConversationPair, getPipelineDialogue, getWeeklyMeetingRound, MeetingTurn } from '../office/dialogue';
import { getAgentModelSummary } from '../office/models';
import { BATCH_SIZE, getTrainingStats } from '../office/rules';
import {
  clampPan,
  clampZoom,
  clientToWorld,
  DESKS,
  fitWorldTransform,
  HALLWAY,
  hitTestAgent,
  MAX_ZOOM,
  MEETING_SPOTS,
  MIN_ZOOM,
  OFFICE_DOOR,
  VENDING_MACHINE,
  WORLD_H,
  WORLD_W,
  WorldTransform,
} from '../office/sceneLayout';
import { AgentPose, OfficeState, Shift, VendingItemId } from '../types';

export interface OfficeActionCommand {
  id: number;
  type: 'pipeline' | 'shift' | 'vending' | 'meeting';
  agentName?: string;
  itemId?: VendingItemId;
}

interface OfficeCanvasProps {
  state: OfficeState;
  command: OfficeActionCommand | null;
  onSelectAgent: (seatIndex: number) => void;
  onPipelineStepComplete: (agentName: string, line: string) => void;
  onBatchDeliver: (senderName: string, receiverName: string) => void;
  onTrainingProcess: (trainerName: string) => void;
  onPipelineCycleComplete: () => void;
  onShiftHandoverCommit: () => void;
  onMeetingComplete: () => void;
  onVendingCommit: (agentName: string, itemId: VendingItemId) => boolean;
  onBusyChange: (busy: boolean) => void;
}

interface Point {
  x: number;
  y: number;
}

interface ActiveAnim {
  kind: 'pipeline' | 'shift' | 'vending' | 'meeting';
  step: number;
  phase: 'to_target' | 'hold' | 'to_home' | 'to_meeting' | 'handover' | 'exit' | 'enter' | 'discuss' | 'return';
  startedAt: number;
  duration: number;
  waypoints: Point[];
  activeAgent: string;
  receiverName?: string;
  renderShift: Shift;
  outgoingNames: string[];
  incomingNames: string[];
  itemId?: VendingItemId;
  bubbleText?: string;
  bubbleSub?: string;
  carryingBatch?: number;
  dialogue?: ConversationPair;
  meetingTurns?: MeetingTurn[];
  meetingTurnIdx?: number;
  committedStep: boolean;
  trail: Point[];
  lastTrailAt: number;
  nightTintAlpha: number;
}

const WALK_SPEED_PIPELINE = 115; // calm, graceful world px/sec
const WALK_SPEED_VENDING = 105;
const SHIFT_WALK_DURATION = 2400; // unhurried staggered walk to meeting table
const SHIFT_HANDOVER_HOLD = 2500;
const SHIFT_EXIT_DURATION = 2100;
const SHIFT_ENTER_DURATION = 2400;
const MEETING_TURN_HOLD = 2200; // readable conversational turn around conference table

function easeInOutSine(t: number): number {
  return -(Math.cos(Math.PI * t) - 1) / 2;
}

function measurePathLength(points: Point[]): number {
  let total = 0;
  for (let i = 0; i < points.length - 1; i++) {
    total += Math.hypot(points[i + 1].x - points[i].x, points[i + 1].y - points[i].y);
  }
  return total;
}

function calcWalkDuration(points: Point[], speedPxPerSec: number): number {
  const dist = measurePathLength(points);
  // Keep every walk comfortably readable (min 1.2s, proportional to actual distance)
  return Math.max(1200, Math.round((dist / speedPxPerSec) * 1000));
}

function makeHomePoses(shift: Shift): AgentPose[] {
  const list = getShiftAgents(shift);
  return list.map((cfg) => {
    const desk = DESKS[cfg.seatIndex];
    return {
      name: cfg.name,
      x: desk.seatX,
      y: desk.seatY,
      facing: desk.facing,
      walking: false,
      walkPhase: 0,
      visible: true,
    };
  });
}

function interpolatePath(points: Point[], t: number): { x: number; y: number; dx: number; dy: number } {
  if (points.length <= 1) {
    const p = points[0] ?? { x: 0, y: 0 };
    return { x: p.x, y: p.y, dx: 0, dy: 0 };
  }
  const segLengths: number[] = [];
  let total = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const len = Math.hypot(points[i + 1].x - points[i].x, points[i + 1].y - points[i].y);
    segLengths.push(len);
    total += len;
  }
  if (total <= 0.01) {
    return { x: points[0].x, y: points[0].y, dx: 0, dy: 0 };
  }

  const clamped = Math.max(0, Math.min(1, t));
  let dist = clamped * total;
  for (let i = 0; i < segLengths.length; i++) {
    const seg = segLengths[i];
    if (dist <= seg || i === segLengths.length - 1) {
      const local = seg > 0 ? dist / seg : 0;
      const a = points[i];
      const b = points[i + 1];
      return {
        x: a.x + (b.x - a.x) * local,
        y: a.y + (b.y - a.y) * local,
        dx: b.x - a.x,
        dy: b.y - a.y,
      };
    }
    dist -= seg;
  }
  const last = points[points.length - 1];
  return { x: last.x, y: last.y, dx: 0, dy: 0 };
}

function facingFromDelta(dx: number, dy: number): AgentPose['facing'] {
  if (Math.abs(dx) > Math.abs(dy)) {
    return dx < 0 ? 'left' : 'right';
  }
  return dy < 0 ? 'up' : 'down';
}

function buildDeskToPointPath(fromSeat: number, toX: number, toY: number): Point[] {
  const startDesk = DESKS[fromSeat];
  const exitHallY = HALLWAY.centerY;
  const startPt = { x: startDesk.seatX, y: startDesk.seatY };
  const startGate = { x: startDesk.visitX, y: exitHallY };
  const endGate = { x: toX, y: exitHallY };
  return [startPt, startGate, endGate, { x: toX, y: toY }];
}

function buildDeskToDeskPath(fromSeat: number, toSeat: number): Point[] {
  const dest = DESKS[toSeat];
  return buildDeskToPointPath(fromSeat, dest.visitX, dest.visitY);
}

function buildHallwayPath(fromX: number, fromY: number, toX: number, toY: number): Point[] {
  const midY = HALLWAY.centerY;
  return [
    { x: fromX, y: fromY },
    { x: fromX, y: midY },
    { x: toX, y: midY },
    { x: toX, y: toY },
  ];
}

function staggeredProgress(globalT: number, idx: number, spread: number = 0.24): number {
  const start = (idx / 6) * spread;
  const span = 1 - spread;
  const local = Math.max(0, Math.min(1, (globalT - start) / span));
  return easeInOutSine(local);
}

export const OfficeCanvas: React.FC<OfficeCanvasProps> = ({
  state,
  command,
  onSelectAgent,
  onPipelineStepComplete,
  onBatchDeliver,
  onTrainingProcess,
  onPipelineCycleComplete,
  onShiftHandoverCommit,
  onMeetingComplete,
  onVendingCommit,
  onBusyChange,
}) => {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const staticCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const staticKeyRef = useRef<string>('');
  const transformRef = useRef<WorldTransform>(fitWorldTransform(1280, 720));
  const [zoom, setZoom] = useState<number>(1);
  const zoomRef = useRef<number>(1);
  const panRef = useRef<{ panX: number; panY: number }>({ panX: 0, panY: 0 });
  const dragRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    origPanX: number;
    origPanY: number;
    moved: boolean;
  }>({ active: false, pointerId: -1, startX: 0, startY: 0, origPanX: 0, origPanY: 0, moved: false });
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{ initialDist: number; initialZoom: number } | null>(null);
  const lastTapRef = useRef<{ time: number; name: string }>({ time: 0, name: '' });

  const stateRef = useRef<OfficeState>(state);
  const posesRef = useRef<AgentPose[]>(makeHomePoses(state.shift));
  const renderShiftRef = useRef<Shift>(state.shift);
  const animRef = useRef<ActiveAnim | null>(null);
  const tapBubbleRef = useRef<{ agentName: string; text: string; sub?: string; expiresAt: number } | null>(null);
  const rafRef = useRef<number | null>(null);
  const ambientTimerRef = useRef<number | null>(null);
  const ambientThoughtAtRef = useRef<number>(0);
  const ambientThoughtIdxRef = useRef<number>(0);
  const lastCommandIdRef = useRef<number>(0);

  const callbacksRef = useRef({
    onSelectAgent,
    onPipelineStepComplete,
    onBatchDeliver,
    onTrainingProcess,
    onPipelineCycleComplete,
    onShiftHandoverCommit,
    onMeetingComplete,
    onVendingCommit,
    onBusyChange,
  });
  callbacksRef.current = {
    onSelectAgent,
    onPipelineStepComplete,
    onBatchDeliver,
    onTrainingProcess,
    onPipelineCycleComplete,
    onShiftHandoverCommit,
    onMeetingComplete,
    onVendingCommit,
    onBusyChange,
  };

  stateRef.current = state;

  const ensureStaticCache = (targetShift: Shift) => {
    const s = stateRef.current;
    const tr = getTrainingStats(s);
    const totalCoins = Object.values(s.agents).reduce((sum, a) => sum + a.coins, 0);
    const doneTotal = Object.values(s.agents).reduce((sum, a) => sum + a.done, 0);
    const tripId = s.tripPhotos[0]?.id ?? '';
    const key = `${targetShift}|${totalCoins}|${doneTotal}|${s.dataset.length}|${s.gh.csState}|${tripId}|${s.autoRun ? 1 : 0}|${s.cycleCount ?? 0}|${tr.batchCount}|${tr.queuedImages}|${tr.trainedImages}|${tr.weekNumber}|${tr.dayOfWeek}`;
    if (staticCanvasRef.current && staticKeyRef.current === key) {
      return staticCanvasRef.current;
    }
    const off = buildStaticSceneCanvas({ ...s, shift: targetShift });
    staticCanvasRef.current = off;
    staticKeyRef.current = key;
    return off;
  };

  const renderFrameNow = (nowMs: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const targetW = Math.max(1, Math.round(rect.width * dpr));
    const targetH = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const transform = fitWorldTransform(
      rect.width,
      rect.height,
      zoomRef.current,
      panRef.current.panX,
      panRef.current.panY
    );
    transformRef.current = transform;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#11161d';
    ctx.fillRect(0, 0, rect.width, rect.height);

    ctx.save();
    ctx.translate(transform.offsetX, transform.offsetY);
    ctx.scale(transform.scale, transform.scale);

    const staticCanvas = ensureStaticCache(renderShiftRef.current);

    // Apply transient tap / ambient bubble if unexpired
    const poses = posesRef.current.map((p) => {
      if (
        tapBubbleRef.current &&
        tapBubbleRef.current.agentName === p.name &&
        nowMs < tapBubbleRef.current.expiresAt &&
        !p.bubble
      ) {
        return {
          ...p,
          bubble: tapBubbleRef.current.text,
          bubbleSub: tapBubbleRef.current.sub,
          highlightRing: !animRef.current,
        };
      }
      return p;
    });

    const tint = animRef.current?.nightTintAlpha ?? 0;
    drawDynamicFrame(ctx, staticCanvas, stateRef.current, poses, renderShiftRef.current, nowMs, tint);
    ctx.restore();
  };

  const scheduleLoop = () => {
    if (rafRef.current !== null) return;
    const tick = (nowMs: number) => {
      rafRef.current = null;
      const anim = animRef.current;
      let keepGoing = false;

      if (anim) {
        keepGoing = true;
        const rawT = Math.min(1, (nowMs - anim.startedAt) / Math.max(1, anim.duration));
        const easedT = easeInOutSine(rawT);

        if (anim.kind === 'pipeline') {
          const shiftAgents = getShiftAgents(anim.renderShift);
          const curSeat = PIPELINE_SEAT_ORDER[anim.step];
          const curCfg = shiftAgents[curSeat];
          const isLast = anim.step === PIPELINE_SEAT_ORDER.length - 1;
          const destSeat = anim.step === 0 ? 4 : PIPELINE_SEAT_ORDER[anim.step + 1];
          const receiverCfg = isLast ? undefined : shiftAgents[destSeat];
          const base = makeHomePoses(anim.renderShift);

          if (anim.phase === 'to_target') {
            const pos = interpolatePath(anim.waypoints, easedT);
            if (nowMs - anim.lastTrailAt > 95) {
              anim.lastTrailAt = nowMs;
              anim.trail = [...anim.trail.slice(-11), { x: pos.x, y: pos.y }];
            }
            const target = base.find((p) => p.name === curCfg.name);
            if (target) {
              target.x = pos.x;
              target.y = pos.y;
              target.walking = true;
              target.walkPhase = nowMs / 150;
              target.facing = facingFromDelta(pos.dx, pos.dy);
              target.trail = anim.trail;
              target.highlightRing = true;
              target.carryingBatch = anim.carryingBatch;
              if (anim.carryingBatch && rawT > 0.2 && rawT < 0.92) {
                target.bubble = `${anim.carryingBatch} photos leke aa rahi hoon`;
              }
            }
            posesRef.current = base;
            if (rawT >= 1) {
              const pair = getPipelineDialogue(curCfg, receiverCfg, stateRef.current, anim.step);
              anim.dialogue = pair;
              anim.receiverName = receiverCfg?.name;
              anim.phase = 'hold';
              anim.startedAt = nowMs;
              anim.duration = 2600;
              if (!anim.committedStep) {
                anim.committedStep = true;
                callbacksRef.current.onPipelineStepComplete(curCfg.name, pair.senderLine);
                if (anim.step === 0 && receiverCfg) {
                  callbacksRef.current.onBatchDeliver(curCfg.name, receiverCfg.name);
                }
                if (curCfg.seatIndex === 4) {
                  callbacksRef.current.onTrainingProcess(curCfg.name);
                }
              }
            }
          } else if (anim.phase === 'hold') {
            const pair = anim.dialogue ?? getPipelineDialogue(curCfg, receiverCfg, stateRef.current, anim.step);
            const target = base.find((p) => p.name === curCfg.name);
            if (target) {
              const dest = anim.waypoints[anim.waypoints.length - 1];
              target.x = dest.x;
              target.y = dest.y;
              target.walking = false;
              target.facing = 'down';
              target.bubble = pair.senderLine;
              target.bubbleSub = pair.senderSub ?? '+10 coins · Energy -4%';
              target.highlightRing = true;
              target.trail = anim.trail;
              target.carryingBatch = anim.carryingBatch;
            }
            // Show authentic receiver reply slightly after sender arrives so it feels like a real conversation
            if (receiverCfg && pair.receiverLine && rawT >= 0.34) {
              const recPose = base.find((p) => p.name === receiverCfg.name);
              if (recPose) {
                recPose.bubble = pair.receiverLine;
                recPose.bubbleSub = pair.receiverSub;
                recPose.highlightRing = true;
              }
            }
            posesRef.current = base;
            if (rawT >= 1) {
              if (isLast) {
                animRef.current = null;
                posesRef.current = makeHomePoses(anim.renderShift);
                callbacksRef.current.onBusyChange(false);
                callbacksRef.current.onPipelineCycleComplete();
              } else {
                const backPath = [...anim.waypoints].reverse();
                anim.phase = 'to_home';
                anim.startedAt = nowMs;
                anim.duration = calcWalkDuration(backPath, WALK_SPEED_PIPELINE);
                anim.waypoints = backPath;
                anim.carryingBatch = undefined; // handed over!
                anim.trail = [];
                anim.lastTrailAt = nowMs;
              }
            }
          } else if (anim.phase === 'to_home') {
            const pos = interpolatePath(anim.waypoints, easedT);
            if (nowMs - anim.lastTrailAt > 95) {
              anim.lastTrailAt = nowMs;
              anim.trail = [...anim.trail.slice(-11), { x: pos.x, y: pos.y }];
            }
            const target = base.find((p) => p.name === curCfg.name);
            if (target) {
              target.x = pos.x;
              target.y = pos.y;
              target.walking = true;
              target.walkPhase = nowMs / 150;
              target.facing = facingFromDelta(pos.dx, pos.dy);
              target.trail = anim.trail;
            }
            posesRef.current = base;
            if (rawT >= 1) {
              const nextStep = anim.step + 1;
              const upcomingSeat = PIPELINE_SEAT_ORDER[nextStep];
              const upcomingCfg = shiftAgents[upcomingSeat];
              const nextIsLast = nextStep === PIPELINE_SEAT_ORDER.length - 1;
              const nextTargetSeat = nextStep === 0 ? 4 : PIPELINE_SEAT_ORDER[nextStep + 1];
              const nextPath = nextIsLast
                ? [{ x: DESKS[upcomingSeat].seatX, y: DESKS[upcomingSeat].seatY }]
                : buildDeskToDeskPath(upcomingSeat, nextTargetSeat);

              anim.step = nextStep;
              anim.phase = nextIsLast ? 'hold' : 'to_target';
              anim.startedAt = nowMs;
              anim.duration = nextIsLast ? 2400 : calcWalkDuration(nextPath, WALK_SPEED_PIPELINE);
              anim.committedStep = false;
              anim.activeAgent = upcomingCfg.name;
              anim.waypoints = nextPath;
              anim.carryingBatch = upcomingSeat === 1 ? BATCH_SIZE : undefined;
              anim.dialogue = nextIsLast
                ? getPipelineDialogue(upcomingCfg, undefined, stateRef.current, nextStep)
                : undefined;
              anim.trail = [];
              anim.lastTrailAt = nowMs;

              if (nextIsLast) {
                anim.committedStep = true;
                const line = anim.dialogue?.senderLine ?? upcomingCfg.pipelineLine;
                callbacksRef.current.onPipelineStepComplete(upcomingCfg.name, line);
              }
            }
          }
        } else if (anim.kind === 'meeting') {
          const team = getShiftAgents(anim.renderShift);
          const tableFacing = (idx: number): AgentPose['facing'] =>
            idx < 3 ? 'down' : idx < 6 ? 'up' : 'right';

          if (anim.phase === 'to_meeting') {
            posesRef.current = team.map((cfg, idx) => {
              const desk = DESKS[idx];
              const spot = MEETING_SPOTS[idx];
              const st = staggeredProgress(rawT, idx, 0.25);
              const path = buildHallwayPath(desk.seatX, desk.seatY, spot.x, spot.y);
              const pos = interpolatePath(path, st);
              return {
                name: cfg.name,
                x: pos.x,
                y: pos.y,
                facing: st > 0.96 ? tableFacing(idx) : facingFromDelta(pos.dx, pos.dy),
                walking: st > 0.01 && st < 0.98,
                walkPhase: nowMs / 160 + idx * 0.7,
                visible: true,
              };
            });
            if (rawT >= 1) {
              anim.phase = 'discuss';
              anim.meetingTurns = getWeeklyMeetingRound(team, stateRef.current);
              anim.meetingTurnIdx = 0;
              anim.startedAt = nowMs;
              anim.duration = MEETING_TURN_HOLD;
            }
          } else if (anim.phase === 'discuss') {
            const turns = anim.meetingTurns ?? [];
            const turnIdx = anim.meetingTurnIdx ?? 0;
            const curTurn = turns[turnIdx];
            posesRef.current = team.map((cfg, idx) => {
              const spot = MEETING_SPOTS[idx];
              const speaking = curTurn && curTurn.agentName === cfg.name;
              return {
                name: cfg.name,
                x: spot.x,
                y: spot.y,
                facing: tableFacing(idx),
                walking: false,
                walkPhase: 0,
                visible: true,
                highlightRing: Boolean(speaking),
                bubble: speaking ? curTurn.line : undefined,
                bubbleSub: speaking ? curTurn.sub : undefined,
                compactLabel: true,
              };
            });
            if (rawT >= 1) {
              if (turnIdx + 1 < turns.length) {
                anim.meetingTurnIdx = turnIdx + 1;
                anim.startedAt = nowMs;
                anim.duration = MEETING_TURN_HOLD;
              } else {
                if (!anim.committedStep) {
                  anim.committedStep = true;
                  callbacksRef.current.onMeetingComplete();
                }
                anim.phase = 'return';
                anim.startedAt = nowMs;
                anim.duration = SHIFT_WALK_DURATION;
              }
            }
          } else if (anim.phase === 'return') {
            posesRef.current = team.map((cfg, idx) => {
              const desk = DESKS[idx];
              const spot = MEETING_SPOTS[idx];
              const st = staggeredProgress(rawT, idx, 0.25);
              const path = buildHallwayPath(spot.x, spot.y, desk.seatX, desk.seatY);
              const pos = interpolatePath(path, st);
              return {
                name: cfg.name,
                x: pos.x,
                y: pos.y,
                facing: st > 0.96 ? desk.facing : facingFromDelta(pos.dx, pos.dy),
                walking: st > 0.01 && st < 0.98,
                walkPhase: nowMs / 160 + idx * 0.7,
                visible: true,
              };
            });
            if (rawT >= 1) {
              animRef.current = null;
              posesRef.current = makeHomePoses(anim.renderShift);
              callbacksRef.current.onBusyChange(false);
            }
          }
        } else if (anim.kind === 'vending') {
          const base = makeHomePoses(anim.renderShift);
          const target = base.find((p) => p.name === anim.activeAgent);
          if (anim.phase === 'to_target') {
            const pos = interpolatePath(anim.waypoints, easedT);
            if (nowMs - anim.lastTrailAt > 95) {
              anim.lastTrailAt = nowMs;
              anim.trail = [...anim.trail.slice(-11), { x: pos.x, y: pos.y }];
            }
            if (target) {
              target.x = pos.x;
              target.y = pos.y;
              target.walking = true;
              target.walkPhase = nowMs / 150;
              target.facing = facingFromDelta(pos.dx, pos.dy);
              target.trail = anim.trail;
              target.highlightRing = true;
            }
            posesRef.current = base;
            if (rawT >= 1) {
              anim.phase = 'hold';
              anim.startedAt = nowMs;
              anim.duration = 2100;
              if (!anim.committedStep && anim.itemId) {
                anim.committedStep = true;
                const ok = callbacksRef.current.onVendingCommit(anim.activeAgent, anim.itemId);
                const item = VENDING_ITEMS.find((v) => v.id === anim.itemId);
                anim.bubbleText =
                  ok && item ? `${item.label} liya (-${item.cost} coins)` : 'Coins kam hain!';
                anim.bubbleSub = ok && item ? `Energy +${item.energyGain}% · Mood +${item.moodGain}%` : undefined;
              }
            }
          } else if (anim.phase === 'hold') {
            if (target) {
              target.x = VENDING_MACHINE.standX;
              target.y = VENDING_MACHINE.standY;
              target.facing = 'left';
              target.bubble = anim.bubbleText;
              target.bubbleSub = anim.bubbleSub;
              target.highlightRing = true;
              target.trail = anim.trail;
            }
            posesRef.current = base;
            if (rawT >= 1) {
              const backPath = [...anim.waypoints].reverse();
              anim.phase = 'to_home';
              anim.startedAt = nowMs;
              anim.duration = calcWalkDuration(backPath, WALK_SPEED_VENDING);
              anim.waypoints = backPath;
              anim.trail = [];
              anim.lastTrailAt = nowMs;
            }
          } else if (anim.phase === 'to_home') {
            const pos = interpolatePath(anim.waypoints, easedT);
            if (nowMs - anim.lastTrailAt > 95) {
              anim.lastTrailAt = nowMs;
              anim.trail = [...anim.trail.slice(-11), { x: pos.x, y: pos.y }];
            }
            if (target) {
              target.x = pos.x;
              target.y = pos.y;
              target.walking = true;
              target.walkPhase = nowMs / 150;
              target.facing = facingFromDelta(pos.dx, pos.dy);
              target.trail = anim.trail;
            }
            posesRef.current = base;
            if (rawT >= 1) {
              animRef.current = null;
              posesRef.current = makeHomePoses(anim.renderShift);
              callbacksRef.current.onBusyChange(false);
            }
          }
        } else if (anim.kind === 'shift') {
          const outAgents = getShiftAgents(anim.renderShift);
          const nextShift: Shift = anim.renderShift === 'day' ? 'night' : 'day';
          const inAgents = getShiftAgents(nextShift);

          if (anim.phase === 'to_meeting') {
            posesRef.current = outAgents.map((cfg, idx) => {
              const desk = DESKS[idx];
              const spot = MEETING_SPOTS[idx];
              const st = staggeredProgress(rawT, idx, 0.25);
              const path = buildHallwayPath(desk.seatX, desk.seatY, spot.x, spot.y);
              const pos = interpolatePath(path, st);
              return {
                name: cfg.name,
                x: pos.x,
                y: pos.y,
                facing: st > 0.96 ? 'down' : facingFromDelta(pos.dx, pos.dy),
                walking: st > 0.01 && st < 0.98,
                walkPhase: nowMs / 160 + idx * 0.8,
                visible: true,
              };
            });
            if (rawT >= 1) {
              anim.phase = 'handover';
              anim.startedAt = nowMs;
              anim.duration = SHIFT_HANDOVER_HOLD;
            }
          } else if (anim.phase === 'handover') {
            posesRef.current = outAgents.map((cfg, idx) => {
              const spot = MEETING_SPOTS[idx];
              return {
                name: cfg.name,
                x: spot.x,
                y: spot.y,
                facing: 'down',
                walking: false,
                walkPhase: 0,
                visible: true,
                highlightRing: idx === 0,
                bubble: idx === 0 ? 'Bacha kaam log mein hai!' : undefined,
                bubbleSub: idx === 0 ? 'Handover complete' : undefined,
                compactLabel: true,
              };
            });
            if (rawT >= 1) {
              anim.phase = 'exit';
              anim.startedAt = nowMs;
              anim.duration = SHIFT_EXIT_DURATION;
            }
          } else if (anim.phase === 'exit') {
            // Smooth dimming tint into next shift transition
            anim.nightTintAlpha = nextShift === 'night' ? easedT * 0.34 : 0;
            posesRef.current = outAgents.map((cfg, idx) => {
              const spot = MEETING_SPOTS[idx];
              const st = staggeredProgress(rawT, idx, 0.28);
              const x = spot.x + (OFFICE_DOOR.centerX - spot.x) * st;
              const y = spot.y + (OFFICE_DOOR.centerY - spot.y) * st;
              return {
                name: cfg.name,
                x,
                y,
                facing: facingFromDelta(OFFICE_DOOR.centerX - spot.x, OFFICE_DOOR.centerY - spot.y),
                walking: st < 0.97,
                walkPhase: nowMs / 160 + idx * 0.7,
                visible: st < 0.95,
              };
            });
            if (rawT >= 1) {
              renderShiftRef.current = nextShift;
              if (!anim.committedStep) {
                anim.committedStep = true;
                callbacksRef.current.onShiftHandoverCommit();
              }
              anim.phase = 'enter';
              anim.startedAt = nowMs;
              anim.duration = SHIFT_ENTER_DURATION;
              anim.nightTintAlpha = nextShift === 'night' ? 0.2 : 0;
            }
          } else if (anim.phase === 'enter') {
            anim.nightTintAlpha = nextShift === 'night' ? (1 - easedT) * 0.2 : 0;
            posesRef.current = inAgents.map((cfg, idx) => {
              const desk = DESKS[idx];
              const st = staggeredProgress(rawT, idx, 0.26);
              const path = buildHallwayPath(OFFICE_DOOR.centerX, OFFICE_DOOR.centerY, desk.seatX, desk.seatY);
              const pos = interpolatePath(path, st);
              return {
                name: cfg.name,
                x: pos.x,
                y: pos.y,
                facing: st > 0.96 ? desk.facing : facingFromDelta(pos.dx, pos.dy),
                walking: st > 0.01 && st < 0.98,
                walkPhase: nowMs / 160 + idx * 0.75,
                visible: st > 0.02,
                bubble: idx === 0 && st > 0.85 ? `${nextShift === 'night' ? 'Raat' : 'Din'} shift ready!` : undefined,
              };
            });
            if (rawT >= 1) {
              anim.renderShift = nextShift;
              animRef.current = null;
              posesRef.current = makeHomePoses(nextShift);
              callbacksRef.current.onBusyChange(false);
            }
          }
        }
      }

      // Clear expired tap/ambient bubble cleanly
      if (tapBubbleRef.current && nowMs >= tapBubbleRef.current.expiresAt) {
        tapBubbleRef.current = null;
      }

      renderFrameNow(nowMs);

      if (keepGoing) {
        rafRef.current = requestAnimationFrame(tick);
      }
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  // Gentle ambient office life loop (~6 fps when idle — super light on Snapdragon 665!)
  useEffect(() => {
    const tickAmbient = () => {
      if (animRef.current) return; // active 60fps animation already running
      const nowMs = performance.now();

      // Occasionally show a calm, natural working thought on one seated agent
      if (!tapBubbleRef.current && nowMs - ambientThoughtAtRef.current > 6500) {
        ambientThoughtAtRef.current = nowMs;
        const shiftAgents = getShiftAgents(renderShiftRef.current);
        const cfg = shiftAgents[ambientThoughtIdxRef.current % shiftAgents.length];
        ambientThoughtIdxRef.current += 1;
        if (cfg) {
          tapBubbleRef.current = {
            agentName: cfg.name,
            text: `${cfg.taskLabel}...`,
            expiresAt: nowMs + 2800,
          };
        }
      }

      renderFrameNow(nowMs);
    };

    ambientThoughtAtRef.current = performance.now() - 3200;
    ambientTimerRef.current = window.setInterval(tickAmbient, 160);
    return () => {
      if (ambientTimerRef.current !== null) {
        window.clearInterval(ambientTimerRef.current);
        ambientTimerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Handle commands dispatched from TopBar / SettingsDrawer
  useEffect(() => {
    if (!command || command.id === lastCommandIdRef.current) return;
    lastCommandIdRef.current = command.id;
    tapBubbleRef.current = null;

    if (command.type === 'pipeline') {
      const shiftAgents = getShiftAgents(stateRef.current.shift);
      const firstSeat = PIPELINE_SEAT_ORDER[0]; // Data Hunter (seat 1)
      const firstCfg = shiftAgents[firstSeat];
      const path = buildDeskToDeskPath(firstSeat, 4); // Walks straight to Trainer (seat 4) carrying 5-photo batch!
      renderShiftRef.current = stateRef.current.shift;
      callbacksRef.current.onBusyChange(true);
      animRef.current = {
        kind: 'pipeline',
        step: 0,
        phase: 'to_target',
        startedAt: performance.now(),
        duration: calcWalkDuration(path, WALK_SPEED_PIPELINE),
        waypoints: path,
        activeAgent: firstCfg.name,
        carryingBatch: BATCH_SIZE,
        renderShift: stateRef.current.shift,
        outgoingNames: [],
        incomingNames: [],
        committedStep: false,
        trail: [],
        lastTrailAt: performance.now(),
        nightTintAlpha: 0,
      };
      scheduleLoop();
    } else if (command.type === 'meeting') {
      renderShiftRef.current = stateRef.current.shift;
      callbacksRef.current.onBusyChange(true);
      animRef.current = {
        kind: 'meeting',
        step: 0,
        phase: 'to_meeting',
        startedAt: performance.now(),
        duration: SHIFT_WALK_DURATION,
        waypoints: [],
        activeAgent: '',
        renderShift: stateRef.current.shift,
        outgoingNames: [],
        incomingNames: [],
        committedStep: false,
        trail: [],
        lastTrailAt: performance.now(),
        nightTintAlpha: 0,
      };
      scheduleLoop();
    } else if (command.type === 'shift') {
      const outgoing = getShiftAgents(stateRef.current.shift).map((a) => a.name);
      const nextShift: Shift = stateRef.current.shift === 'day' ? 'night' : 'day';
      const incoming = getShiftAgents(nextShift).map((a) => a.name);
      renderShiftRef.current = stateRef.current.shift;
      callbacksRef.current.onBusyChange(true);
      animRef.current = {
        kind: 'shift',
        step: 0,
        phase: 'to_meeting',
        startedAt: performance.now(),
        duration: SHIFT_WALK_DURATION,
        waypoints: [],
        activeAgent: '',
        renderShift: stateRef.current.shift,
        outgoingNames: outgoing,
        incomingNames: incoming,
        committedStep: false,
        trail: [],
        lastTrailAt: performance.now(),
        nightTintAlpha: 0,
      };
      scheduleLoop();
    } else if (command.type === 'vending' && command.agentName && command.itemId) {
      const shiftAgents = getShiftAgents(stateRef.current.shift);
      const cfg = shiftAgents.find((a) => a.name === command.agentName);
      if (!cfg) return;
      const path = buildDeskToPointPath(cfg.seatIndex, VENDING_MACHINE.standX, VENDING_MACHINE.standY);
      renderShiftRef.current = stateRef.current.shift;
      callbacksRef.current.onBusyChange(true);
      animRef.current = {
        kind: 'vending',
        step: 0,
        phase: 'to_target',
        startedAt: performance.now(),
        duration: calcWalkDuration(path, WALK_SPEED_VENDING),
        waypoints: path,
        activeAgent: cfg.name,
        renderShift: stateRef.current.shift,
        outgoingNames: [],
        incomingNames: [],
        itemId: command.itemId,
        committedStep: false,
        trail: [],
        lastTrailAt: performance.now(),
        nightTintAlpha: 0,
      };
      scheduleLoop();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [command]);

  // Re-render statically whenever state updates and no animation is active
  useEffect(() => {
    if (!animRef.current) {
      renderShiftRef.current = state.shift;
      posesRef.current = makeHomePoses(state.shift);
      renderFrameNow(performance.now());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  // Resize observer so canvas always fits crisply inside landscape/portrait screens
  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      renderFrameNow(performance.now());
    });
    ro.observe(el);
    renderFrameNow(performance.now());

    return () => {
      ro.disconnect();
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const applyZoom = (nextZoom: number, nextPan?: { panX: number; panY: number }) => {
    const canvas = canvasRef.current;
    const rect = canvas?.getBoundingClientRect();
    const clampedZ = clampZoom(nextZoom);
    zoomRef.current = clampedZ;
    if (rect) {
      panRef.current =
        clampedZ <= 1.001
          ? { panX: 0, panY: 0 }
          : clampPan(
              nextPan ? nextPan.panX : panRef.current.panX,
              nextPan ? nextPan.panY : panRef.current.panY,
              rect.width,
              rect.height,
              clampedZ
            );
    } else if (clampedZ <= 1.001) {
      panRef.current = { panX: 0, panY: 0 };
    }
    setZoom(clampedZ);
    document.body.dataset.zoom = String(clampedZ);
    renderFrameNow(performance.now());
  };

  useEffect(() => {
    document.body.dataset.zoom = '1';
  }, []);

  const focusAgentAtZoom = (worldX: number, worldY: number, targetZoom: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const baseScale = Math.min(Math.max(1, rect.width) / WORLD_W, Math.max(1, rect.height) / WORLD_H);
    const nextScale = baseScale * clampZoom(targetZoom);
    const panX = (WORLD_W / 2 - worldX) * nextScale;
    const panY = (WORLD_H / 2 - worldY) * nextScale;
    applyZoom(targetZoom, { panX, panY });
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.25 : -0.25;
    applyZoom(zoomRef.current + delta);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // Start two-finger pinch zoom if 2 pointers are down
    if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      pinchRef.current = { initialDist: Math.max(1, dist), initialZoom: zoomRef.current };
      dragRef.current.active = false;
      return;
    }

    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origPanX: panRef.current.panX,
      origPanY: panRef.current.panY,
      moved: false,
    };
    canvas.setPointerCapture?.(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // Two-finger pinch zoom
    if (pointersRef.current.size === 2 && pinchRef.current) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const ratio = dist / pinchRef.current.initialDist;
      applyZoom(pinchRef.current.initialZoom * ratio);
      return;
    }

    // Drag pan when zoomed in
    if (dragRef.current.active && dragRef.current.pointerId === e.pointerId) {
      const dx = e.clientX - dragRef.current.startX;
      const dy = e.clientY - dragRef.current.startY;
      if (Math.hypot(dx, dy) > 6) {
        dragRef.current.moved = true;
      }
      if (zoomRef.current > 1.01 && dragRef.current.moved) {
        const rect = canvasRef.current?.getBoundingClientRect();
        if (rect) {
          panRef.current = clampPan(
            dragRef.current.origPanX + dx,
            dragRef.current.origPanY + dy,
            rect.width,
            rect.height,
            zoomRef.current
          );
          renderFrameNow(performance.now());
        }
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const wasMoved = dragRef.current.moved;
    const wasSingleTap = pointersRef.current.size === 1 && !wasMoved;
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) {
      pinchRef.current = null;
    }
    if (dragRef.current.pointerId === e.pointerId) {
      dragRef.current.active = false;
      dragRef.current.moved = false;
    }

    if (!wasSingleTap) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const world = clientToWorld(e.clientX, e.clientY, rect, transformRef.current);
    if (world.x < 0 || world.y < 0 || world.x > WORLD_W || world.y > WORLD_H) return;

    const hitName = hitTestAgent(world.x, world.y, posesRef.current);
    if (!hitName) return;

    const shiftAgents = getShiftAgents(renderShiftRef.current);
    const cfg = shiftAgents.find((a) => a.name === hitName);
    if (!cfg) return;

    // Double-tap on an agent zooms smoothly in/out to inspect them up close
    const now = performance.now();
    if (lastTapRef.current.name === cfg.name && now - lastTapRef.current.time < 340) {
      lastTapRef.current = { time: 0, name: '' };
      if (zoomRef.current > 1.3) {
        applyZoom(MIN_ZOOM);
      } else {
        const pose = posesRef.current.find((p) => p.name === cfg.name);
        focusAgentAtZoom(pose?.x ?? world.x, pose?.y ?? world.y, 2.1);
      }
      return;
    }
    lastTapRef.current = { time: now, name: cfg.name };

    callbacksRef.current.onSelectAgent(cfg.seatIndex);
    const st = stateRef.current.agents[cfg.name] ?? { coins: 50, mood: 80, energy: 85, done: 0 };
    const mod = getAgentModelSummary(cfg);
    ambientThoughtAtRef.current = now;
    tapBubbleRef.current = {
      agentName: cfg.name,
      text: `${cfg.name} · ${cfg.role} (E:${st.energy}% · ${st.coins}c)`,
      sub: `${mod.primary} · ${mod.location}`,
      expiresAt: now + 3800,
    };
    renderFrameNow(now);
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLCanvasElement>) => {
    pointersRef.current.delete(e.pointerId);
    pinchRef.current = null;
    dragRef.current.active = false;
  };

  return (
    <div
      ref={wrapperRef}
      className="flex-1 w-full min-h-0 bg-[#11161d] relative overflow-hidden"
    >
      <canvas
        ref={canvasRef}
        data-testid="office-canvas"
        aria-label="Sukuna Software Company interactive office map"
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        className={`w-full h-full block touch-none ${zoom > 1.01 ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'}`}
      />

      {/* Compact unobtrusive zoom controls in bottom-left margin */}
      <div
        className="absolute bottom-2.5 left-2.5 z-10 flex items-center gap-1 rounded-lg bg-[#141b26]/90 border border-slate-700/80 p-1 shadow-lg"
        role="group"
        aria-label="Zoom controls"
      >
        <button
          type="button"
          aria-label="Zoom out"
          onClick={() => applyZoom(zoom - 0.35)}
          disabled={zoom <= MIN_ZOOM}
          className="h-7 w-7 rounded-md bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-100 text-sm font-bold leading-none flex items-center justify-center"
        >
          −
        </button>
        <button
          type="button"
          aria-label="Reset zoom"
          onClick={() => applyZoom(MIN_ZOOM)}
          className="h-7 px-2 rounded-md bg-slate-900/70 hover:bg-slate-800 text-slate-200 text-[11px] font-mono tabular-nums font-semibold whitespace-nowrap"
        >
          {zoom.toFixed(1)}×
        </button>
        <button
          type="button"
          aria-label="Zoom in"
          onClick={() => applyZoom(zoom + 0.35)}
          disabled={zoom >= MAX_ZOOM}
          className="h-7 w-7 rounded-md bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-100 text-sm font-bold leading-none flex items-center justify-center"
        >
          +
        </button>
      </div>
    </div>
  );
};
