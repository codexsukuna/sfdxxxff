import React, { useEffect, useRef } from 'react';
import { getShiftAgents, PIPELINE_SEAT_ORDER, VENDING_ITEMS } from '../office/agents';
import { buildStaticSceneCanvas, drawDynamicFrame } from '../office/canvasRenderer';
import {
  clientToWorld,
  DESKS,
  fitWorldTransform,
  HALLWAY,
  hitTestAgent,
  MEETING_SPOTS,
  OFFICE_DOOR,
  VENDING_MACHINE,
  WORLD_H,
  WORLD_W,
  WorldTransform,
} from '../office/sceneLayout';
import { AgentPose, OfficeState, Shift, VendingItemId } from '../types';

export interface OfficeActionCommand {
  id: number;
  type: 'pipeline' | 'shift' | 'vending';
  agentName?: string;
  itemId?: VendingItemId;
}

interface OfficeCanvasProps {
  state: OfficeState;
  command: OfficeActionCommand | null;
  onSelectAgent: (seatIndex: number) => void;
  onPipelineStepComplete: (agentName: string, line: string) => void;
  onPipelineCycleComplete: () => void;
  onShiftHandoverCommit: () => void;
  onVendingCommit: (agentName: string, itemId: VendingItemId) => boolean;
  onBusyChange: (busy: boolean) => void;
}

interface Point {
  x: number;
  y: number;
}

interface ActiveAnim {
  kind: 'pipeline' | 'shift' | 'vending';
  step: number;
  phase: 'to_target' | 'hold' | 'to_home' | 'to_meeting' | 'handover' | 'exit' | 'enter';
  startedAt: number;
  duration: number;
  waypoints: Point[];
  activeAgent: string;
  renderShift: Shift;
  outgoingNames: string[];
  incomingNames: string[];
  itemId?: VendingItemId;
  bubbleText?: string;
  bubbleSub?: string;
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
  onPipelineCycleComplete,
  onShiftHandoverCommit,
  onVendingCommit,
  onBusyChange,
}) => {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const staticCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const staticKeyRef = useRef<string>('');
  const transformRef = useRef<WorldTransform>(fitWorldTransform(1280, 720));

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
    onPipelineCycleComplete,
    onShiftHandoverCommit,
    onVendingCommit,
    onBusyChange,
  });
  callbacksRef.current = {
    onSelectAgent,
    onPipelineStepComplete,
    onPipelineCycleComplete,
    onShiftHandoverCommit,
    onVendingCommit,
    onBusyChange,
  };

  stateRef.current = state;

  const ensureStaticCache = (targetShift: Shift) => {
    const s = stateRef.current;
    const totalCoins = Object.values(s.agents).reduce((sum, a) => sum + a.coins, 0);
    const doneTotal = Object.values(s.agents).reduce((sum, a) => sum + a.done, 0);
    const tripId = s.tripPhotos[0]?.id ?? '';
    const key = `${targetShift}|${totalCoins}|${doneTotal}|${s.dataset.length}|${s.gh.csState}|${tripId}|${s.autoRun ? 1 : 0}|${s.cycleCount ?? 0}`;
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

    const transform = fitWorldTransform(rect.width, rect.height);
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
            }
            posesRef.current = base;
            if (rawT >= 1) {
              anim.phase = 'hold';
              anim.startedAt = nowMs;
              anim.duration = 2000;
              if (!anim.committedStep) {
                anim.committedStep = true;
                callbacksRef.current.onPipelineStepComplete(curCfg.name, curCfg.pipelineLine);
              }
            }
          } else if (anim.phase === 'hold') {
            const target = base.find((p) => p.name === curCfg.name);
            if (target) {
              const dest = anim.waypoints[anim.waypoints.length - 1];
              target.x = dest.x;
              target.y = dest.y;
              target.walking = false;
              target.facing = 'down';
              target.bubble = curCfg.pipelineLine;
              target.bubbleSub = '+10 coins · Energy -4%';
              target.highlightRing = true;
              target.trail = anim.trail;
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
              const nextPath = nextIsLast
                ? [{ x: DESKS[upcomingSeat].seatX, y: DESKS[upcomingSeat].seatY }]
                : buildDeskToDeskPath(upcomingSeat, PIPELINE_SEAT_ORDER[nextStep + 1]);

              anim.step = nextStep;
              anim.phase = nextIsLast ? 'hold' : 'to_target';
              anim.startedAt = nowMs;
              anim.duration = nextIsLast ? 2200 : calcWalkDuration(nextPath, WALK_SPEED_PIPELINE);
              anim.committedStep = false;
              anim.activeAgent = upcomingCfg.name;
              anim.waypoints = nextPath;
              anim.trail = [];
              anim.lastTrailAt = nowMs;

              if (nextIsLast) {
                anim.committedStep = true;
                callbacksRef.current.onPipelineStepComplete(upcomingCfg.name, upcomingCfg.pipelineLine);
              }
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
      const firstSeat = PIPELINE_SEAT_ORDER[0];
      const nextSeat = PIPELINE_SEAT_ORDER[1];
      const firstCfg = shiftAgents[firstSeat];
      const path = buildDeskToDeskPath(firstSeat, nextSeat);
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

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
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

    callbacksRef.current.onSelectAgent(cfg.seatIndex);
    const st = stateRef.current.agents[cfg.name] ?? { coins: 50, mood: 80, energy: 85, done: 0 };
    ambientThoughtAtRef.current = performance.now();
    tapBubbleRef.current = {
      agentName: cfg.name,
      text: `${cfg.name} · ${cfg.role}`,
      sub: `Energy ${st.energy}% · Mood ${st.mood}% · ${st.coins}c`,
      expiresAt: performance.now() + 3400,
    };
    renderFrameNow(performance.now());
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
        onPointerDown={handlePointerDown}
        className="w-full h-full block touch-none cursor-pointer"
      />
    </div>
  );
};
