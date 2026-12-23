import { AgentPose } from '../types';

// Fixed logical world size (spec rule #2: 1280x720 fitted via min(w/1280, h/720))
export const WORLD_W = 1280;
export const WORLD_H = 720;

export interface DeskRect {
  seatIndex: number;
  x: number;
  y: number;
  w: number;
  h: number;
  seatX: number;
  seatY: number;
  visitX: number;
  visitY: number;
  facing: 'down' | 'up';
}

export const DESK_W = 176;
export const DESK_H = 88;

// 7 desks STRICTLY: 4 on top row, 3 on bottom row
export const DESKS: DeskRect[] = [
  // Top row (4 desks) — Desk 0 inside CEO Cabin
  {
    seatIndex: 0,
    x: 84,
    y: 176,
    w: DESK_W,
    h: DESK_H,
    seatX: 172,
    seatY: 148,
    visitX: 172,
    visitY: 310,
    facing: 'down',
  },
  {
    seatIndex: 1,
    x: 376,
    y: 176,
    w: DESK_W,
    h: DESK_H,
    seatX: 464,
    seatY: 148,
    visitX: 464,
    visitY: 310,
    facing: 'down',
  },
  {
    seatIndex: 2,
    x: 642,
    y: 176,
    w: DESK_W,
    h: DESK_H,
    seatX: 730,
    seatY: 148,
    visitX: 730,
    visitY: 310,
    facing: 'down',
  },
  {
    seatIndex: 3,
    x: 908,
    y: 176,
    w: DESK_W,
    h: DESK_H,
    seatX: 996,
    seatY: 148,
    visitX: 996,
    visitY: 310,
    facing: 'down',
  },

  // Bottom row (3 desks)
  {
    seatIndex: 4,
    x: 248,
    y: 416,
    w: DESK_W,
    h: DESK_H,
    seatX: 336,
    seatY: 534,
    visitX: 336,
    visitY: 376,
    facing: 'up',
  },
  {
    seatIndex: 5,
    x: 500,
    y: 416,
    w: DESK_W,
    h: DESK_H,
    seatX: 588,
    seatY: 534,
    visitX: 588,
    visitY: 376,
    facing: 'up',
  },
  {
    seatIndex: 6,
    x: 752,
    y: 416,
    w: DESK_W,
    h: DESK_H,
    seatX: 840,
    seatY: 534,
    visitX: 840,
    visitY: 376,
    facing: 'up',
  },
];

// CEO Cabin dark slate zone
export const CEO_CABIN = {
  x: 42,
  y: 94,
  w: 266,
  h: 224,
};

// Horizontal hallway strip between top row and bottom row
export const HALLWAY = {
  x: 24,
  y: 332,
  w: WORLD_W - 48,
  h: 52,
  centerY: 358,
};

// Wall Boards (top wall right + bottom wall right)
export const REVENUE_BOARD = {
  x: 344,
  y: 26,
  w: 296,
  h: 64,
};

export const TRAINING_BOARD = {
  x: 668,
  y: 26,
  w: 320,
  h: 64,
};

// Center/bottom-right Meeting Table
export const MEETING_TABLE = {
  x: 968,
  y: 432,
  w: 246,
  h: 112,
  centerX: 1091,
  centerY: 488,
};

// Meeting spots for shift handover (7 positions around the table)
export const MEETING_SPOTS: Array<{ x: number; y: number }> = [
  { x: 1012, y: 404 },
  { x: 1091, y: 404 },
  { x: 1170, y: 404 },
  { x: 1012, y: 572 },
  { x: 1091, y: 572 },
  { x: 1170, y: 572 },
  { x: 944, y: 488 },
];

// Bottom-left Vending Machine (Chai 5, Biscuit 8, Samosa 12)
export const VENDING_MACHINE = {
  x: 46,
  y: 468,
  w: 132,
  h: 176,
  standX: 196,
  standY: 544,
};

// Office Exit Door (bottom center-right doorway used for shift change walk-in/out)
export const OFFICE_DOOR = {
  x: 1140,
  y: 676,
  w: 96,
  h: 28,
  centerX: 1188,
  centerY: 664,
};

// Corner & accent potted plants
export const PLANTS: Array<{ x: number; y: number; scale: number }> = [
  { x: 60, y: 56, scale: 1.05 },
  { x: 1216, y: 58, scale: 1.1 },
  { x: 1218, y: 310, scale: 0.9 },
  { x: 66, y: 368, scale: 0.85 },
  { x: 242, y: 656, scale: 0.95 },
  { x: 904, y: 656, scale: 0.92 },
];

// Zone labels per spec
export const ZONE_LABELS: Array<{ text: string; x: number; y: number; align: CanvasTextAlign }> = [
  { text: 'CEO CABIN', x: 175, y: 112, align: 'center' },
  { text: 'DATA · DETAIL LAB', x: 464, y: 112, align: 'center' },
  { text: 'MODEL · TRAINING', x: 730, y: 112, align: 'center' },
  { text: 'DESIGN STUDIO', x: 588, y: 398, align: 'center' },
  { text: 'TESTING · QUALITY', x: 840, y: 398, align: 'center' },
];

// Team Trip Photo Frame pinned on right wall
export const TRIP_FRAME = {
  x: 1020,
  y: 26,
  w: 162,
  h: 64,
};

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 3;

export interface WorldTransform {
  scale: number;
  offsetX: number;
  offsetY: number;
  drawW: number;
  drawH: number;
}

export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return MIN_ZOOM;
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number(zoom.toFixed(2))));
}

export function clampPan(
  panX: number,
  panY: number,
  viewW: number,
  viewH: number,
  zoom: number
): { panX: number; panY: number } {
  const safeZoom = clampZoom(zoom);
  if (safeZoom <= 1.001) {
    return { panX: 0, panY: 0 };
  }
  const baseScale = Math.min(Math.max(1, viewW) / WORLD_W, Math.max(1, viewH) / WORLD_H);
  const drawW = WORLD_W * baseScale * safeZoom;
  const drawH = WORLD_H * baseScale * safeZoom;
  const maxOffsetX = Math.max(0, (drawW - viewW) / 2 + 40);
  const maxOffsetY = Math.max(0, (drawH - viewH) / 2 + 40);
  return {
    panX: Math.max(-maxOffsetX, Math.min(maxOffsetX, panX)),
    panY: Math.max(-maxOffsetY, Math.min(maxOffsetY, panY)),
  };
}

export function fitWorldTransform(
  viewW: number,
  viewH: number,
  zoom: number = 1,
  panX: number = 0,
  panY: number = 0
): WorldTransform {
  const safeW = Math.max(1, viewW);
  const safeH = Math.max(1, viewH);
  const safeZoom = clampZoom(zoom);
  const baseScale = Math.min(safeW / WORLD_W, safeH / WORLD_H);
  const scale = baseScale * safeZoom;
  const drawW = WORLD_W * scale;
  const drawH = WORLD_H * scale;
  const clamped = clampPan(panX, panY, safeW, safeH, safeZoom);
  const offsetX = (safeW - drawW) / 2 + clamped.panX;
  const offsetY = (safeH - drawH) / 2 + clamped.panY;
  return { scale, offsetX, offsetY, drawW, drawH };
}

export function clientToWorld(
  clientX: number,
  clientY: number,
  rect: DOMRect,
  transform: WorldTransform
): { x: number; y: number } {
  return {
    x: (clientX - rect.left - transform.offsetX) / transform.scale,
    y: (clientY - rect.top - transform.offsetY) / transform.scale,
  };
}

export function hitTestAgent(
  worldX: number,
  worldY: number,
  poses: AgentPose[]
): string | null {
  // Check characters & nameplates generously for easy phone tapping
  for (let i = poses.length - 1; i >= 0; i--) {
    const p = poses[i];
    if (!p.visible) continue;
    const dx = worldX - p.x;
    const dy = worldY - p.y;
    if (Math.hypot(dx, dy) <= 40) {
      return p.name;
    }
  }
  // Also allow tapping on any desk area to select that seat's agent
  for (const d of DESKS) {
    if (
      worldX >= d.x - 10 &&
      worldX <= d.x + d.w + 10 &&
      worldY >= d.y - 46 &&
      worldY <= d.y + d.h + 76
    ) {
      const seated = poses[d.seatIndex];
      if (seated && seated.visible) return seated.name;
    }
  }
  return null;
}
