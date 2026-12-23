import { getAgentConfigByName, getShiftAgents, VENDING_ITEMS } from './agents';
import { BATCH_SIZE, computeTotalCoins, findBestAgent, getSelectedAgentName, getTrainingStats } from './rules';
import {
  CEO_CABIN,
  DESKS,
  HALLWAY,
  MEETING_TABLE,
  OFFICE_DOOR,
  PLANTS,
  REVENUE_BOARD,
  TRAINING_BOARD,
  TRIP_FRAME,
  VENDING_MACHINE,
  WORLD_H,
  WORLD_W,
  ZONE_LABELS,
} from './sceneLayout';
import { AgentConfig, AgentPose, OfficeState, Shift } from '../types';

interface ThemeColors {
  outerWall: string;
  innerWall: string;
  floorBase: string;
  tileLine: string;
  hallway: string;
  hallwayBorder: string;
  ceoFloor: string;
  ceoBorder: string;
  zoneText: string;
  deskWood: string;
  deskEdge: string;
  deskShadow: string;
  monitorFrame: string;
  monitorBg: string;
  boardBg: string;
  boardBorder: string;
  boardText: string;
  boardMuted: string;
  tableTop: string;
  tableEdge: string;
  chair: string;
  plantLeafA: string;
  plantLeafB: string;
  plantPot: string;
  vendingBody: string;
  vendingTrim: string;
  nameBg: string;
  nameText: string;
  nameShadow: string;
  doorBg: string;
  nightOverlay: string;
}

const DAY_THEME: ThemeColors = {
  outerWall: '#242B35',
  innerWall: '#D8CEBA',
  floorBase: '#EFE6D5',
  tileLine: '#E2D6BF',
  hallway: '#E5DDD0',
  hallwayBorder: '#D4C9B5',
  ceoFloor: '#2B3A4A',
  ceoBorder: '#1E293B',
  zoneText: '#7D7261',
  deskWood: '#AA805E',
  deskEdge: '#8A6345',
  deskShadow: 'rgba(40, 28, 16, 0.14)',
  monitorFrame: '#161D28',
  monitorBg: '#0F172A',
  boardBg: '#192231',
  boardBorder: '#334155',
  boardText: '#F8FAFC',
  boardMuted: '#94A3B8',
  tableTop: '#F6F8FA',
  tableEdge: '#CBD5E1',
  chair: '#2C333E',
  plantLeafA: '#15803D',
  plantLeafB: '#22C55E',
  plantPot: '#7C5338',
  vendingBody: '#334155',
  vendingTrim: '#1E293B',
  nameBg: '#FFFFFF',
  nameText: '#1E293B',
  nameShadow: 'rgba(15, 23, 42, 0.12)',
  doorBg: '#5A4A3A',
  nightOverlay: 'rgba(10, 18, 36, 0)',
};

const NIGHT_THEME: ThemeColors = {
  outerWall: '#0F141D',
  innerWall: '#252F3F',
  floorBase: '#202938',
  tileLine: '#2A3548',
  hallway: '#1A2230',
  hallwayBorder: '#2D3A4E',
  ceoFloor: '#172030',
  ceoBorder: '#38BDF8',
  zoneText: '#8E9DB5',
  deskWood: '#6E503C',
  deskEdge: '#523A2A',
  deskShadow: 'rgba(0, 0, 0, 0.34)',
  monitorFrame: '#0B1018',
  monitorBg: '#0D1729',
  boardBg: '#0F1724',
  boardBorder: '#334155',
  boardText: '#F1F5F9',
  boardMuted: '#94A3B8',
  tableTop: '#334155',
  tableEdge: '#475569',
  chair: '#111827',
  plantLeafA: '#166534',
  plantLeafB: '#16A34A',
  plantPot: '#5C3B28',
  vendingBody: '#1F2937',
  vendingTrim: '#0F172A',
  nameBg: '#162032',
  nameText: '#F1F5F9',
  nameShadow: 'rgba(0, 0, 0, 0.38)',
  doorBg: '#3D3229',
  nightOverlay: 'rgba(10, 16, 32, 0.12)',
};

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawPlant(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  t: ThemeColors
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  // Flat shadow
  ctx.fillStyle = t.deskShadow;
  ctx.beginPath();
  ctx.arc(2, 4, 21, 0, Math.PI * 2);
  ctx.fill();

  // Pot rim
  ctx.fillStyle = t.plantPot;
  ctx.beginPath();
  ctx.arc(0, 0, 15, 0, Math.PI * 2);
  ctx.fill();

  // 4 crisp leaves
  const angles = [0.35, 1.9, 3.5, 5.05];
  angles.forEach((a, i) => {
    ctx.save();
    ctx.rotate(a);
    ctx.fillStyle = i % 2 === 0 ? t.plantLeafA : t.plantLeafB;
    ctx.beginPath();
    ctx.ellipse(11, 0, 11, 6.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });

  // Inner leaves
  angles.forEach((a) => {
    ctx.save();
    ctx.rotate(a + 0.78);
    ctx.fillStyle = t.plantLeafB;
    ctx.beginPath();
    ctx.ellipse(7, 0, 6.8, 3.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });

  ctx.restore();
}

function drawMonitorContent(
  ctx: CanvasRenderingContext2D,
  mx: number,
  my: number,
  mw: number,
  mh: number,
  cfg: AgentConfig
): void {
  // Tiny window controls
  ctx.fillStyle = '#EF4444';
  ctx.beginPath();
  ctx.arc(mx + 8, my + 7, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#F59E0B';
  ctx.beginPath();
  ctx.arc(mx + 15, my + 7, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#22C55E';
  ctx.beginPath();
  ctx.arc(mx + 22, my + 7, 2.2, 0, Math.PI * 2);
  ctx.fill();

  // Mini task label inside monitor top bar
  ctx.fillStyle = '#E2E8F0';
  ctx.font = '600 8.5px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(cfg.taskLabel, mx + mw - 7, my + 10);

  // Colorful crisp code/UI bars tailored to software/ML role (zero video/social icons)
  const bars: Array<{ x: number; y: number; w: number; c: string }> = (() => {
    switch (cfg.screenStyle) {
      case 'ceo':
        return [
          { x: 8, y: 17, w: 38, c: '#60A5FA' },
          { x: 52, y: 17, w: 46, c: '#F59E0B' },
          { x: 8, y: 24, w: 72, c: '#475569' },
          { x: 8, y: 31, w: 54, c: '#38BDF8' },
          { x: 8, y: 37, w: 82, c: '#22C55E' },
        ];
      case 'dataset':
        return [
          { x: 8, y: 17, w: 28, c: '#2DD4BF' },
          { x: 40, y: 17, w: 28, c: '#38BDF8' },
          { x: 72, y: 17, w: 28, c: '#F59E0B' },
          { x: 8, y: 26, w: 28, c: '#818CF8' },
          { x: 40, y: 26, w: 28, c: '#22C55E' },
          { x: 72, y: 26, w: 28, c: '#64748B' },
        ];
      case 'scanner':
        return [
          { x: 8, y: 17, w: 42, c: '#F472B6' },
          { x: 56, y: 17, w: 40, c: '#38BDF8' },
          { x: 8, y: 24, w: 62, c: '#FBBF24' },
          { x: 8, y: 31, w: 48, c: '#A78BFA' },
          { x: 8, y: 37, w: 80, c: '#2DD4BF' },
        ];
      case 'training':
        return [
          { x: 8, y: 17, w: 26, c: '#FB923C' },
          { x: 38, y: 17, w: 56, c: '#64748B' },
          { x: 8, y: 25, w: 44, c: '#F59E0B' },
          { x: 56, y: 25, w: 38, c: '#334155' },
          { x: 8, y: 35, w: 86, c: '#38BDF8' },
        ];
      case 'testing':
        return [
          { x: 8, y: 17, w: 86, c: '#22C55E' },
          { x: 8, y: 24, w: 56, c: '#4ADE80' },
          { x: 8, y: 31, w: 74, c: '#38BDF8' },
          { x: 8, y: 37, w: 38, c: '#F59E0B' },
        ];
      case 'design':
        return [
          { x: 8, y: 17, w: 24, c: '#A78BFA' },
          { x: 36, y: 17, w: 60, c: '#C4B5FD' },
          { x: 8, y: 26, w: 42, c: '#38BDF8' },
          { x: 54, y: 26, w: 42, c: '#F472B6' },
          { x: 8, y: 35, w: 86, c: '#64748B' },
        ];
      default:
        return [
          { x: 8, y: 17, w: 34, c: '#818CF8' },
          { x: 46, y: 17, w: 44, c: '#38BDF8' },
          { x: 16, y: 24, w: 60, c: '#F59E0B' },
          { x: 16, y: 31, w: 48, c: '#22C55E' },
          { x: 8, y: 37, w: 74, c: '#64748B' },
        ];
    }
  })();

  for (const b of bars) {
    ctx.fillStyle = b.c;
    roundRect(ctx, mx + b.x, my + b.y, Math.min(b.w, mw - b.x - 8), b.y === 26 && cfg.screenStyle === 'dataset' ? 12 : 4, 2);
    ctx.fill();
  }
}

function drawDesk(
  ctx: CanvasRenderingContext2D,
  seatIndex: number,
  cfg: AgentConfig,
  t: ThemeColors
): void {
  const d = DESKS[seatIndex];
  if (!d) return;

  // Flat soft drop shadow
  ctx.fillStyle = t.deskShadow;
  roundRect(ctx, d.x + 3, d.y + 6, d.w, d.h, 12);
  ctx.fill();

  // Desk bevel / bottom edge
  ctx.fillStyle = t.deskEdge;
  roundRect(ctx, d.x, d.y + 4, d.w, d.h, 11);
  ctx.fill();

  // Desk wood surface
  ctx.fillStyle = t.deskWood;
  roundRect(ctx, d.x, d.y, d.w, d.h - 4, 11);
  ctx.fill();

  // White note paper angled slightly on right
  ctx.save();
  ctx.translate(d.x + d.w - 22, d.y + 44);
  ctx.rotate(0.14);
  ctx.fillStyle = '#F8FAFC';
  roundRect(ctx, -11, -13, 22, 26, 2);
  ctx.fill();
  ctx.fillStyle = '#CBD5E1';
  ctx.fillRect(-7, -7, 14, 2);
  ctx.fillRect(-7, -2, 11, 2);
  ctx.fillRect(-7, 3, 13, 2);
  ctx.restore();

  // Chai mug on left side
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(d.x + 21, d.y + 44, 7.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#B45309'; // masala chai
  ctx.beginPath();
  ctx.arc(d.x + 21, d.y + 44, 5.2, 0, Math.PI * 2);
  ctx.fill();

  // Subtle crisp desk role caption cleanly on top wood strip above monitor
  ctx.fillStyle = '#FFF8EE';
  ctx.font = '700 8.5px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(cfg.deskTitle, d.x + d.w / 2, d.y + 12);

  // Monitor outer bezel
  const mx = d.x + 34;
  const my = d.y + 20;
  const mw = 108;
  const mh = 45;
  ctx.fillStyle = t.monitorFrame;
  roundRect(ctx, mx - 3, my - 3, mw + 6, mh + 6, 7);
  ctx.fill();

  // Monitor screen
  ctx.fillStyle = t.monitorBg;
  roundRect(ctx, mx, my, mw, mh, 5);
  ctx.fill();

  drawMonitorContent(ctx, mx, my, mw, mh, cfg);

  // Keyboard strip neatly below monitor
  ctx.fillStyle = '#1E293B';
  roundRect(ctx, d.x + 56, d.y + 70, 62, 9, 2.5);
  ctx.fill();
  ctx.fillStyle = '#64748B';
  for (let kx = 0; kx < 8; kx++) {
    ctx.fillRect(d.x + 60 + kx * 7, d.y + 72.5, 5, 4);
  }
}

function drawVendingMachine(ctx: CanvasRenderingContext2D, t: ThemeColors): void {
  const v = VENDING_MACHINE;

  // Shadow
  ctx.fillStyle = t.deskShadow;
  roundRect(ctx, v.x + 4, v.y + 6, v.w, v.h, 14);
  ctx.fill();

  // Outer body
  ctx.fillStyle = t.vendingTrim;
  roundRect(ctx, v.x, v.y, v.w, v.h, 12);
  ctx.fill();

  ctx.fillStyle = t.vendingBody;
  roundRect(ctx, v.x + 4, v.y + 4, v.w - 8, v.h - 8, 9);
  ctx.fill();

  // Header strip
  ctx.fillStyle = '#0F172A';
  roundRect(ctx, v.x + 12, v.y + 12, v.w - 24, 24, 6);
  ctx.fill();
  ctx.fillStyle = '#F59E0B';
  ctx.font = '700 11px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('VENDING · SNACKS', v.x + v.w / 2, v.y + 28);

  // Glass display window with the 3 exact items
  ctx.fillStyle = '#0F172A';
  roundRect(ctx, v.x + 12, v.y + 44, v.w - 24, 88, 7);
  ctx.fill();

  const itemColors = ['#D97706', '#60A5FA', '#F97316'];
  VENDING_ITEMS.forEach((item, idx) => {
    const ry = v.y + 52 + idx * 27;
    ctx.fillStyle = '#1E293B';
    roundRect(ctx, v.x + 18, ry, v.w - 36, 22, 5);
    ctx.fill();

    // Small icon swatch
    ctx.fillStyle = itemColors[idx];
    roundRect(ctx, v.x + 23, ry + 5, 12, 12, 3);
    ctx.fill();

    // Item name
    ctx.fillStyle = '#F1F5F9';
    ctx.font = '600 10.5px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(item.label, v.x + 40, ry + 14.5);

    // Price
    ctx.fillStyle = '#FBBF24';
    ctx.font = '600 10.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`${item.cost}`, v.x + v.w - 24, ry + 14.5);
  });

  // Pickup tray
  ctx.fillStyle = '#0B1120';
  roundRect(ctx, v.x + 18, v.y + 142, v.w - 36, 20, 4);
  ctx.fill();
  ctx.fillStyle = '#475569';
  ctx.font = '600 8px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('COINS ONLY', v.x + v.w / 2, v.y + 155);
}

function drawMeetingTable(ctx: CanvasRenderingContext2D, t: ThemeColors): void {
  const m = MEETING_TABLE;

  // 6 Chairs around table (3 top, 3 bottom)
  const chairOffsetsX = [42, 123, 204];
  for (const ox of chairOffsetsX) {
    // Top chair
    ctx.fillStyle = t.chair;
    roundRect(ctx, m.x + ox - 18, m.y - 26, 36, 24, 7);
    ctx.fill();
    // Bottom chair
    ctx.fillStyle = t.chair;
    roundRect(ctx, m.x + ox - 18, m.y + m.h + 2, 36, 24, 7);
    ctx.fill();
  }

  // Table shadow
  ctx.fillStyle = t.deskShadow;
  roundRect(ctx, m.x + 4, m.y + 6, m.w, m.h, 24);
  ctx.fill();

  // Table bevel
  ctx.fillStyle = t.tableEdge;
  roundRect(ctx, m.x, m.y + 4, m.w, m.h, 24);
  ctx.fill();

  // Table top
  ctx.fillStyle = t.tableTop;
  roundRect(ctx, m.x, m.y, m.w, m.h - 4, 24);
  ctx.fill();

  // Center table puck / hub
  ctx.fillStyle = '#38BDF8';
  ctx.beginPath();
  ctx.arc(m.centerX, m.centerY - 2, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.beginPath();
  ctx.arc(m.centerX, m.centerY - 2, 5, 0, Math.PI * 2);
  ctx.fill();

  // Label below table
  ctx.fillStyle = t.zoneText;
  ctx.font = '600 10px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('HANDOVER · MEETING TABLE', m.centerX, m.y + m.h + 44);
}

function drawWallBoards(ctx: CanvasRenderingContext2D, state: OfficeState, t: ThemeColors): void {
  const totalCoins = computeTotalCoins(state);
  const best = findBestAgent(state);
  const csStateText = state.gh.csState ? state.gh.csState : 'Not created';

  // Revenue Board (Internal Points only — never real money!)
  const r = REVENUE_BOARD;
  ctx.fillStyle = t.boardBorder;
  roundRect(ctx, r.x - 2, r.y - 2, r.w + 4, r.h + 4, 10);
  ctx.fill();
  ctx.fillStyle = t.boardBg;
  roundRect(ctx, r.x, r.y, r.w, r.h, 9);
  ctx.fill();

  ctx.fillStyle = '#F59E0B';
  ctx.font = '700 10px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('REVENUE BOARD (POINTS)', r.x + 14, r.y + 19);

  ctx.fillStyle = t.boardText;
  ctx.font = '700 15px "JetBrains Mono", monospace';
  ctx.fillText(`${totalCoins} coins`, r.x + 14, r.y + 42);

  ctx.fillStyle = t.boardMuted;
  ctx.font = '600 11px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`Best: ${best.name}`, r.x + r.w - 14, r.y + 41);

  ctx.fillStyle = '#94A3B8';
  ctx.font = '400 9px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('Internal points only · real money nahi', r.x + 14, r.y + 56);

  // Training Board (honest live batch & week status — NO fake accuracy!)
  const tr = TRAINING_BOARD;
  const trStats = getTrainingStats(state);
  ctx.fillStyle = t.boardBorder;
  roundRect(ctx, tr.x - 2, tr.y - 2, tr.w + 4, tr.h + 4, 10);
  ctx.fill();
  ctx.fillStyle = t.boardBg;
  roundRect(ctx, tr.x, tr.y, tr.w, tr.h, 9);
  ctx.fill();

  ctx.fillStyle = '#38BDF8';
  ctx.font = '700 10px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('TRAINING BOARD', tr.x + 14, tr.y + 19);

  ctx.fillStyle = '#A5B4FC';
  ctx.font = '600 10px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText(`Week ${trStats.weekNumber} · Day ${trStats.dayOfWeek}/7`, tr.x + tr.w - 14, tr.y + 19);

  ctx.fillStyle = t.boardText;
  ctx.font = '700 13px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`${trStats.trainedImages} done · ${trStats.queuedImages} queued`, tr.x + 14, tr.y + 41);

  ctx.fillStyle = '#CBD5E1';
  ctx.font = '600 10.5px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`${trStats.batchCount}×${BATCH_SIZE} batch`, tr.x + tr.w - 14, tr.y + 41);

  ctx.fillStyle = state.autoRun ? '#4ADE80' : '#94A3B8';
  ctx.font = '400 9px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(
    `Codespace: ${csStateText} · Real photos: ${state.dataset.length}`,
    tr.x + 14,
    tr.y + 56
  );

  // Team Trip Photo Frame pinned on top-right wall
  const tf = TRIP_FRAME;
  ctx.fillStyle = t.boardBorder;
  roundRect(ctx, tf.x - 2, tf.y - 2, tf.w + 4, tf.h + 4, 9);
  ctx.fill();
  ctx.fillStyle = t.boardBg;
  roundRect(ctx, tf.x, tf.y, tf.w, tf.h, 8);
  ctx.fill();

  if (state.tripPhotos.length > 0) {
    const latest = state.tripPhotos[0];
    // Mini scenic sunset postcard vector inside frame
    const px = tf.x + 10;
    const py = tf.y + 10;
    roundRect(ctx, px, py, 44, 44, 5);
    ctx.fillStyle = '#1E3A5F';
    ctx.fill();
    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.arc(px + 22, py + 24, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0F766E';
    ctx.beginPath();
    ctx.moveTo(px, py + 44);
    ctx.lineTo(px + 18, py + 26);
    ctx.lineTo(px + 34, py + 34);
    ctx.lineTo(px + 44, py + 24);
    ctx.lineTo(px + 44, py + 44);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#F8FAFC';
    ctx.font = '700 10.5px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(latest.title, tf.x + 62, tf.y + 28);
    ctx.fillStyle = '#CBD5E1';
    ctx.font = '400 9.5px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('Mood 100%', tf.x + 62, tf.y + 44);
  } else {
    ctx.fillStyle = '#CBD5E1';
    ctx.font = '600 10px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('TEAM TRIP BOARD', tf.x + tf.w / 2, tf.y + 29);
    ctx.fillStyle = '#94A3B8';
    ctx.font = '400 9px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('Trip ke baad photo lagegi', tf.x + tf.w / 2, tf.y + 45);
  }
}

export function buildStaticSceneCanvas(state: OfficeState): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = WORLD_W;
  canvas.height = WORLD_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const t = state.shift === 'night' ? NIGHT_THEME : DAY_THEME;

  // Outer structural frame
  ctx.fillStyle = t.outerWall;
  roundRect(ctx, 0, 0, WORLD_W, WORLD_H, 16);
  ctx.fill();

  // Inner office room floor
  ctx.fillStyle = t.floorBase;
  roundRect(ctx, 16, 16, WORLD_W - 32, WORLD_H - 32, 12);
  ctx.fill();

  // Subtle floor tile grid (clipped cleanly inside room)
  ctx.save();
  roundRect(ctx, 16, 16, WORLD_W - 32, WORLD_H - 32, 12);
  ctx.clip();

  ctx.strokeStyle = t.tileLine;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 16; x < WORLD_W - 16; x += 48) {
    ctx.moveTo(x, 16);
    ctx.lineTo(x, WORLD_H - 16);
  }
  for (let y = 16; y < WORLD_H - 16; y += 48) {
    ctx.moveTo(16, y);
    ctx.lineTo(WORLD_W - 16, y);
  }
  ctx.stroke();

  // Horizontal hallway band between top & bottom desk rows
  ctx.fillStyle = t.hallway;
  ctx.fillRect(HALLWAY.x, HALLWAY.y, HALLWAY.w, HALLWAY.h);
  ctx.fillStyle = t.hallwayBorder;
  ctx.fillRect(HALLWAY.x, HALLWAY.y, HALLWAY.w, 1.5);
  ctx.fillRect(HALLWAY.x, HALLWAY.y + HALLWAY.h - 1.5, HALLWAY.w, 1.5);

  // Subtle center lane dots in hallway
  ctx.fillStyle = t.tileLine;
  for (let dx = 72; dx < WORLD_W - 72; dx += 36) {
    ctx.fillRect(dx, HALLWAY.centerY - 1, 12, 2);
  }

  // CEO Cabin dark slate suite rug
  ctx.fillStyle = t.ceoFloor;
  roundRect(ctx, CEO_CABIN.x, CEO_CABIN.y, CEO_CABIN.w, CEO_CABIN.h, 16);
  ctx.fill();
  ctx.strokeStyle = state.shift === 'night' ? 'rgba(56,189,248,0.45)' : 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 2;
  roundRect(ctx, CEO_CABIN.x + 2, CEO_CABIN.y + 2, CEO_CABIN.w - 4, CEO_CABIN.h - 4, 14);
  ctx.stroke();

  // Door mat + exit doorway
  ctx.fillStyle = t.doorBg;
  roundRect(ctx, OFFICE_DOOR.x, OFFICE_DOOR.y, OFFICE_DOOR.w, OFFICE_DOOR.h, 6);
  ctx.fill();
  ctx.fillStyle = '#E2E8F0';
  ctx.font = '600 9px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('EXIT / ENTRY', OFFICE_DOOR.centerX, OFFICE_DOOR.y + 18);

  ctx.restore();

  // Wall Boards
  drawWallBoards(ctx, state, t);

  // Zone Labels
  ctx.font = '700 10.5px "Plus Jakarta Sans", system-ui, sans-serif';
  ZONE_LABELS.forEach((z, idx) => {
    ctx.textAlign = z.align;
    ctx.fillStyle = idx === 0 ? 'rgba(226, 232, 240, 0.72)' : t.zoneText;
    ctx.fillText(z.text, z.x, z.y);
  });

  // Vending Machine
  drawVendingMachine(ctx, t);

  // Meeting Table
  drawMeetingTable(ctx, t);

  // 7 Desks populated with active shift's tasks
  const activeShiftAgents = getShiftAgents(state.shift);
  DESKS.forEach((_, idx) => {
    const cfg = activeShiftAgents[idx];
    if (cfg) {
      drawDesk(ctx, idx, cfg, t);
    }
  });

  // Potted Plants
  for (const p of PLANTS) {
    drawPlant(ctx, p.x, p.y, p.scale, t);
  }

  // Night shift soft dimming overlay (keeps crisp readability)
  if (state.shift === 'night') {
    ctx.fillStyle = t.nightOverlay;
    roundRect(ctx, 16, 16, WORLD_W - 32, WORLD_H - 32, 12);
    ctx.fill();
  }

  return canvas;
}

function drawAgentSprite(
  ctx: CanvasRenderingContext2D,
  pose: AgentPose,
  cfg: AgentConfig,
  energy: number,
  isSelected: boolean,
  t: ThemeColors
): void {
  // Draw subtle dotted footstep trail behind walking agent
  if (pose.trail && pose.trail.length > 1) {
    ctx.save();
    for (let i = 0; i < pose.trail.length; i++) {
      const pt = pose.trail[i];
      const alpha = ((i + 1) / pose.trail.length) * 0.55;
      ctx.fillStyle = `rgba(14, 165, 233, ${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y + 12, 2.2 + (i / pose.trail.length) * 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  const bob = pose.walking ? Math.abs(Math.sin(pose.walkPhase * 1.4)) * -3.2 : 0;
  const sway = pose.walking ? Math.sin(pose.walkPhase * 1.4) * 0.055 : 0;
  const stepStride = pose.walking ? Math.sin(pose.walkPhase * 1.4) * 5.2 : 0;
  const x = pose.x;
  const y = pose.y + bob;

  ctx.save();
  ctx.translate(x, y);

  // Soft active work / handover halo ring
  if (pose.highlightRing) {
    ctx.strokeStyle = 'rgba(14, 165, 233, 0.72)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 2, 28, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Selection highlight ring
  if (isSelected) {
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 2, 24.5, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Ground shadow (softly responds to walking bob)
  ctx.fillStyle = t.deskShadow;
  ctx.beginPath();
  ctx.ellipse(0, 18 - bob * 0.4, 16 + Math.abs(bob) * 0.35, 6.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Gentle walking tilt for lifelike motion
  ctx.rotate(sway);

  // Cute alternating shoes peeking beneath shirt when walking
  if (pose.walking) {
    ctx.fillStyle = '#1E293B';
    ctx.beginPath();
    ctx.ellipse(-7, 17 + stepStride * 0.55, 4.8, 3.2, 0, 0, Math.PI * 2);
    ctx.ellipse(7, 17 - stepStride * 0.55, 4.8, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Tiny swinging side hands when walking
  ctx.fillStyle = cfg.skinTone;
  ctx.beginPath();
  ctx.arc(-16.5, 9 - stepStride * 0.45, 3.8, 0, Math.PI * 2);
  ctx.arc(16.5, 9 + stepStride * 0.45, 3.8, 0, Math.PI * 2);
  ctx.fill();

  // Shoulders / Shirt
  ctx.fillStyle = cfg.shirtColor;
  roundRect(ctx, -16.5, -2, 33, 21, 10);
  ctx.fill();

  // Subtle shirt collar detail
  ctx.fillStyle = 'rgba(255,255,255,0.24)';
  ctx.beginPath();
  ctx.moveTo(-6, -2);
  ctx.lineTo(6, -2);
  ctx.lineTo(0, 6.5);
  ctx.closePath();
  ctx.fill();

  // Head
  ctx.fillStyle = cfg.skinTone;
  ctx.beginPath();
  ctx.arc(0, -9, 12.5, 0, Math.PI * 2);
  ctx.fill();

  // Hair cap
  ctx.fillStyle = cfg.hairColor;
  ctx.beginPath();
  ctx.arc(0, -12, 12.8, Math.PI, Math.PI * 2);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.arc(-10, -11, 3.2, 0, Math.PI * 2);
  ctx.arc(10, -11, 3.2, 0, Math.PI * 2);
  ctx.fill();

  // Subtle eyes & blush cheeks when facing down/side
  if (pose.facing !== 'up') {
    const eyeShiftX = pose.facing === 'left' ? -2.2 : pose.facing === 'right' ? 2.2 : 0;
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.arc(-4.2 + eyeShiftX, -7.5, 1.5, 0, Math.PI * 2);
    ctx.arc(4.2 + eyeShiftX, -7.5, 1.5, 0, Math.PI * 2);
    ctx.fill();

    // Soft rosy cheeks for charm
    ctx.fillStyle = 'rgba(244, 63, 94, 0.22)';
    ctx.beginPath();
    ctx.ellipse(-7.5 + eyeShiftX, -5.2, 2.2, 1.3, 0, 0, Math.PI * 2);
    ctx.ellipse(7.5 + eyeShiftX, -5.2, 2.2, 1.3, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // If agent is carrying a batch of photos (e.g. 5 images from Data Hunter -> Trainer), draw stacked photo cards!
  if (pose.carryingBatch && pose.carryingBatch > 0) {
    const bx = pose.facing === 'left' ? -28 : 16;
    const by = 0;
    // Back photo cards
    ctx.fillStyle = '#CBD5E1';
    roundRect(ctx, bx + 4, by - 4, 15, 13, 2);
    ctx.fill();
    ctx.fillStyle = '#E2E8F0';
    roundRect(ctx, bx + 2, by - 2, 15, 13, 2);
    ctx.fill();
    // Front photo card
    ctx.fillStyle = '#FFFFFF';
    roundRect(ctx, bx, by, 15, 13, 2);
    ctx.fill();
    ctx.fillStyle = '#0D9488';
    ctx.fillRect(bx + 2, by + 2, 11, 7);
    ctx.fillStyle = '#38BDF8';
    ctx.fillRect(bx + 2, by + 2, 11, 3.5);
    // Tiny count badge
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.arc(bx + 15, by + 1, 7.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2DD4BF';
    ctx.font = '700 8.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(String(pose.carryingBatch), bx + 15, by + 4);
  }

  ctx.restore();

  // Name Plate: `Naam · Role` + colored dot + thin energy bar directly beneath
  // For seated top-row agents, place cleanly BELOW the desk so monitors stay 100% unobstructed!
  const label = pose.compactLabel ? cfg.name : `${cfg.name} · ${cfg.role}`;
  ctx.font = '700 10.5px "Plus Jakarta Sans", system-ui, sans-serif';
  const textW = ctx.measureText(label).width;
  const plateW = pose.compactLabel ? Math.max(56, textW + 20) : Math.max(84, textW + 24);
  const plateH = 20;
  const desk = DESKS[cfg.seatIndex];
  const isSeatedTopRow =
    !pose.walking &&
    cfg.seatIndex < 4 &&
    desk &&
    Math.hypot(pose.x - desk.seatX, pose.y - desk.seatY) < 6;
  const px = x - plateW / 2;
  const py = isSeatedTopRow ? desk.y + desk.h + 10 : y + 22;

  ctx.fillStyle = t.nameShadow;
  roundRect(ctx, px, py + 2, plateW, plateH, 6);
  ctx.fill();

  ctx.fillStyle = t.nameBg;
  roundRect(ctx, px, py, plateW, plateH, 6);
  ctx.fill();

  // Shirt color dot
  ctx.fillStyle = cfg.shirtColor;
  ctx.beginPath();
  ctx.arc(px + 9, py + plateH / 2, 3.5, 0, Math.PI * 2);
  ctx.fill();

  // Name · Role text
  ctx.fillStyle = t.nameText;
  ctx.textAlign = 'left';
  ctx.fillText(label, px + 16, py + 13.5);

  // Energy bar directly underneath name plate
  const barX = px + 3;
  const barY = py + plateH + 3;
  const barW = plateW - 6;
  const barH = 4;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
  roundRect(ctx, barX, barY, barW, barH, 2);
  ctx.fill();

  const ratio = Math.max(0.04, Math.min(1, energy / 100));
  ctx.fillStyle = energy >= 60 ? '#22C55E' : energy >= 35 ? '#F59E0B' : '#EF4444';
  roundRect(ctx, barX, barY, barW * ratio, barH, 2);
  ctx.fill();
}

function drawSpeechBubble(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  subtext?: string
): void {
  ctx.save();
  ctx.font = '600 11px "Plus Jakarta Sans", system-ui, sans-serif';
  const w1 = ctx.measureText(text).width;
  ctx.font = '400 10px "JetBrains Mono", monospace';
  const w2 = subtext ? ctx.measureText(subtext).width : 0;

  const bw = Math.min(370, Math.max(120, Math.max(w1, w2) + 36));
  const bh = subtext ? 42 : 28;

  // Clamp bubble inside world box so it never clips!
  const bx = Math.max(20, Math.min(WORLD_W - bw - 20, x - bw / 2));
  const by = Math.max(18, y - bh - 34);

  ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
  roundRect(ctx, bx, by, bw, bh, 8);
  ctx.fill();

  // Pointer triangle
  const tipX = Math.max(bx + 12, Math.min(bx + bw - 12, x));
  ctx.beginPath();
  ctx.moveTo(tipX - 6, by + bh);
  ctx.lineTo(tipX + 6, by + bh);
  ctx.lineTo(tipX, by + bh + 7);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#F8FAFC';
  ctx.font = '600 11px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(text, bx + bw / 2, by + (subtext ? 16 : 18), bw - 20);

  if (subtext) {
    ctx.fillStyle = '#FBBF24';
    ctx.font = '400 10px "JetBrains Mono", monospace';
    ctx.fillText(subtext, bx + bw / 2, by + 32, bw - 20);
  }
  ctx.restore();
}

function drawAmbientDeskLife(
  ctx: CanvasRenderingContext2D,
  nowMs: number,
  renderShift: Shift
): void {
  const sec = nowMs / 1000;
  ctx.save();

  for (let i = 0; i < DESKS.length; i++) {
    const d = DESKS[i];
    const phase = sec * 1.35 + i * 1.1;

    // Gentle rising chai steam wisps from each desk mug
    const mugX = d.x + 21;
    const mugY = d.y + 39;
    const drift = Math.sin(phase) * 2.2;
    const steamAlpha = 0.22 + (Math.sin(phase * 1.2) + 1) * 0.1;
    ctx.strokeStyle =
      renderShift === 'night'
        ? `rgba(226, 232, 240, ${steamAlpha.toFixed(2)})`
        : `rgba(255, 255, 255, ${(steamAlpha + 0.12).toFixed(2)})`;
    ctx.lineWidth = 1.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(mugX - 1.5, mugY);
    ctx.quadraticCurveTo(mugX + drift, mugY - 5, mugX - drift * 0.6, mugY - 10);
    ctx.stroke();

    // Subtle blinking typing cursor + role-specific active monitor indicators
    const mx = d.x + 34;
    const my = d.y + 20;
    const mw = 108;
    const mh = 45;
    if (i === 1) {
      // Data Hunter: soft photo-queue tile sweep
      const tileIdx = Math.floor(sec * 1.4) % 3;
      ctx.fillStyle = 'rgba(45, 212, 191, 0.5)';
      ctx.fillRect(mx + 8 + tileIdx * 32, my + 26, 28, 12);
    } else if (i === 3) {
      // Detail Scanner / Language: smooth horizontal scan line
      const scanY = my + 16 + ((sec * 14) % 24);
      ctx.fillStyle = 'rgba(244, 114, 182, 0.72)';
      ctx.fillRect(mx + 6, scanY, mw - 12, 2);
    } else if (i === 4) {
      // Trainer: gentle queue progress bar sweep
      const progW = 14 + ((sec * 20) % 72);
      ctx.fillStyle = 'rgba(251, 146, 60, 0.85)';
      ctx.fillRect(mx + 8, my + 35, progW, 4);
    } else if (i === 6) {
      // QA / Audit: pulsing green check tick dot
      ctx.fillStyle = Math.floor(sec * 1.8) % 2 === 0 ? '#4ADE80' : '#22C55E';
      ctx.beginPath();
      ctx.arc(mx + mw - 10, my + mh - 8, 3, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // CEO / Coder / Designer / Librarian: blinking active cursor
      const cursorOn = Math.floor(sec * 2 + i * 0.7) % 2 === 0;
      if (cursorOn) {
        ctx.fillStyle = renderShift === 'night' ? '#38BDF8' : '#7DD3FC';
        ctx.fillRect(d.x + 126, d.y + 56.5, 5, 3.5);
      }
    }
  }

  // Gentle soft pulse ring on meeting table center hub
  const hubPulse = 12 + (Math.sin(sec * 2.1) + 1) * 4.5;
  const hubAlpha = 0.22 - (hubPulse - 12) * 0.02;
  ctx.strokeStyle = `rgba(56, 189, 248, ${Math.max(0.04, hubAlpha).toFixed(2)})`;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(MEETING_TABLE.centerX, MEETING_TABLE.centerY - 2, hubPulse, 0, Math.PI * 2);
  ctx.stroke();

  ctx.restore();
}

export function drawDynamicFrame(
  ctx: CanvasRenderingContext2D,
  staticCanvas: HTMLCanvasElement,
  state: OfficeState,
  poses: AgentPose[],
  renderShift: Shift,
  nowMs: number = 0,
  nightTintAlpha: number = 0
): void {
  const t = renderShift === 'night' ? NIGHT_THEME : DAY_THEME;
  ctx.drawImage(staticCanvas, 0, 0);

  // Subtle ambient life (chai steam wisps, active monitor cursor, table hub ripple)
  if (nowMs > 0) {
    drawAmbientDeskLife(ctx, nowMs, renderShift);
  }

  // Smooth night/day transition wash when switching shifts
  if (nightTintAlpha > 0.01) {
    ctx.save();
    ctx.fillStyle = `rgba(10, 18, 36, ${Math.min(0.45, nightTintAlpha).toFixed(3)})`;
    roundRect(ctx, 16, 16, WORLD_W - 32, WORLD_H - 32, 12);
    ctx.fill();
    ctx.restore();
  }

  const selectedName = getSelectedAgentName(state);

  // Depth-sort agents by Y so walking behind/front looks crisp
  const visible = poses.filter((p) => p.visible).sort((a, b) => a.y - b.y);
  for (const pose of visible) {
    const cfg = getAgentConfigByName(pose.name);
    if (!cfg) continue;
    const st = state.agents[cfg.name];
    const energy = st ? st.energy : 80;
    drawAgentSprite(ctx, pose, cfg, energy, cfg.name === selectedName, t);
  }

  // Draw speech bubbles above everyone so text is never occluded
  for (const pose of visible) {
    if (pose.bubble) {
      drawSpeechBubble(ctx, pose.x, pose.y, pose.bubble, pose.bubbleSub);
    }
  }
}
