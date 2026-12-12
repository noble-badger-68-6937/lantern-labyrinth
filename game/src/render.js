// Rendering: every sprite is drawn with canvas paths — no image assets.
// The side panel (timer, step counter, shards, hearts, flare, filling
// map) is always on screen, on the title and win screens too, so the
// state of the run reads at a glance in any single frame.

import {
  VIEW_W, VIEW_H, PLAY_W, PANEL_X, TILE, OVERSCROLL, LEVELS, PALETTE,
  formatTime, scoreFor, starsFor, clamp,
} from './config.js';
import { hash2, cellKey, parseKey } from './maze.js';
import { cellCenter, isWallTile, mazePixelSize, gateOpen, mappedPercent, nearestShard } from './world.js';

export const UI = { buttons: [] };

const SERIF = "Georgia, 'Times New Roman', serif";
const SANS = "'Trebuchet MS', Verdana, sans-serif";
const MONO = "'DejaVu Sans Mono', Consolas, monospace";

export function cameraFor(state) {
  const size = mazePixelSize(state.maze);
  const maxX = Math.max(-OVERSCROLL, size.w - PLAY_W + OVERSCROLL);
  const maxY = Math.max(-OVERSCROLL, size.h - VIEW_H + OVERSCROLL);
  return {
    x: clamp(state.player.x - PLAY_W / 2 + (state.camShiftX || 0), -OVERSCROLL, maxX),
    y: clamp(state.player.y - VIEW_H / 2 + (state.camShiftY || 0), -OVERSCROLL, maxY),
  };
}

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function text(ctx, str, x, y, { font, colour = PALETTE.cream, align = 'left', baseline = 'middle' }) {
  ctx.font = font;
  ctx.fillStyle = colour;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  ctx.fillText(str, x, y);
}

function panelBox(ctx, x, y, w, h, fill = 'rgba(8, 34, 50, 0.92)') {
  roundRect(ctx, x, y, w, h, 14);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 1.6;
  ctx.stroke();
}

function button(ctx, id, x, y, w, h, label, { primary = false, fontSize = 20 } = {}) {
  UI.buttons.push({ id, x, y, w, h });
  roundRect(ctx, x, y, w, h, 12);
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  if (primary) {
    grad.addColorStop(0, '#ffd98a');
    grad.addColorStop(1, '#e8a83e');
  } else {
    grad.addColorStop(0, 'rgba(94, 231, 224, 0.20)');
    grad.addColorStop(1, 'rgba(94, 231, 224, 0.07)');
  }
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = primary ? '#fff3d6' : 'rgba(94, 231, 224, 0.65)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  text(ctx, label, x + w / 2, y + h / 2 + 1, {
    font: `bold ${fontSize}px ${SANS}`,
    colour: primary ? '#4a2c05' : PALETTE.cream,
    align: 'center',
  });
}

function drawNightSky(ctx, cam, now) {
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  grad.addColorStop(0, '#0a2a3f');
  grad.addColorStop(0.55, PALETTE.night);
  grad.addColorStop(1, PALETTE.nightDeep);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, PLAY_W, VIEW_H);
  // Moon, top-left of the playfield, with a soft halo.
  const moonX = 86 - cam.x * 0.04;
  const moonY = 74 - cam.y * 0.04;
  const halo = ctx.createRadialGradient(moonX, moonY, 8, moonX, moonY, 130);
  halo.addColorStop(0, 'rgba(255, 243, 214, 0.35)');
  halo.addColorStop(1, 'rgba(255, 243, 214, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(moonX - 130, moonY - 130, 260, 260);
  ctx.beginPath();
  ctx.arc(moonX, moonY, 27, 0, Math.PI * 2);
  ctx.fillStyle = '#fdf6dc';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(moonX + 11, moonY - 6, 22, 0, Math.PI * 2);
  ctx.fillStyle = '#0a2a3f';
  ctx.fill();
  // Stars in world space, so they show in the overscroll past the hedge.
  const startTx = Math.floor(cam.x / TILE) - 1;
  const startTy = Math.floor(cam.y / TILE) - 1;
  for (let ty = startTy; ty < startTy + VIEW_H / TILE + 3; ty++) {
    for (let tx = startTx; tx < startTx + PLAY_W / TILE + 3; tx++) {
      const h = hash2(tx, ty, 91);
      if (h < 0.55) continue;
      const sx = tx * TILE + hash2(tx, ty, 92) * TILE - cam.x;
      const sy = ty * TILE + hash2(tx, ty, 93) * TILE - cam.y;
      const twinkle = 0.45 + 0.55 * Math.abs(Math.sin(now * 1.4 + h * 20));
      ctx.globalAlpha = twinkle * 0.9;
      ctx.fillStyle = h > 0.92 ? PALETTE.gold : '#dff6ff';
      const r = h > 0.9 ? 2.1 : 1.3;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

function drawFloorAndHedges(ctx, state, cam) {
  const maze = state.maze;
  const minTx = Math.floor(cam.x / TILE);
  const maxTx = Math.ceil((cam.x + PLAY_W) / TILE);
  const minTy = Math.floor(cam.y / TILE);
  const maxTy = Math.ceil((cam.y + VIEW_H) / TILE);

  for (let ty = minTy; ty <= maxTy; ty++) {
    for (let tx = minTx; tx <= maxTx; tx++) {
      if (isWallTile(maze, tx, ty)) continue;
      if (tx < 0 || ty < 0 || tx > 2 * maze.cols || ty > 2 * maze.rows) continue;
      const x = tx * TILE - cam.x;
      const y = ty * TILE - cam.y;
      ctx.fillStyle = (tx + ty) % 2 === 0 ? PALETTE.floorA : PALETTE.floorB;
      ctx.fillRect(x, y, TILE + 1, TILE + 1);
      ctx.strokeStyle = PALETTE.floorEdge;
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, TILE, TILE);
      // Stone speckles and the odd sprout, placed by hash.
      for (let i = 0; i < 3; i++) {
        const hx = hash2(tx * 3 + i, ty, 11);
        const hy = hash2(tx, ty * 3 + i, 12);
        ctx.fillStyle = i === 0 ? 'rgba(255,243,214,0.10)' : 'rgba(4,18,30,0.20)';
        ctx.beginPath();
        ctx.arc(x + 6 + hx * (TILE - 12), y + 6 + hy * (TILE - 12), 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
      if (hash2(tx, ty, 13) > 0.9) {
        const sx = x + 10 + hash2(tx, ty, 14) * 22;
        const sy = y + TILE - 8;
        ctx.strokeStyle = '#3fae6a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.quadraticCurveTo(sx - 5, sy - 9, sx - 8, sy - 12);
        ctx.moveTo(sx, sy);
        ctx.quadraticCurveTo(sx + 5, sy - 9, sx + 8, sy - 13);
        ctx.stroke();
      }
    }
  }

  // Chalk crosses the keeper has marked.
  for (const key of state.chalk) {
    const { x: cx, y: cy } = parseKey(key);
    const c = cellCenter(cx, cy);
    const x = c.x - cam.x;
    const y = c.y - cam.y;
    if (x < -40 || y < -40 || x > PLAY_W + 40 || y > VIEW_H + 40) continue;
    ctx.strokeStyle = 'rgba(255, 243, 214, 0.85)';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x - 11, y - 11);
    ctx.lineTo(x + 11, y + 11);
    ctx.moveTo(x + 11, y - 11);
    ctx.lineTo(x - 11, y + 11);
    ctx.stroke();
  }

  // Dotted click-to-walk trail.
  if (state.autoPath.length > 0) {
    ctx.fillStyle = 'rgba(255, 201, 77, 0.85)';
    let prev = { x: state.player.x, y: state.player.y };
    for (const point of state.autoPath) {
      const steps = Math.max(1, Math.floor(Math.hypot(point.x - prev.x, point.y - prev.y) / 26));
      for (let i = 1; i <= steps; i++) {
        const x = prev.x + ((point.x - prev.x) * i) / steps - cam.x;
        const y = prev.y + ((point.y - prev.y) * i) / steps - cam.y;
        ctx.beginPath();
        ctx.arc(x, y, 3.4, 0, Math.PI * 2);
        ctx.fill();
      }
      prev = point;
    }
    const end = state.autoPath[state.autoPath.length - 1];
    ctx.strokeStyle = PALETTE.gold;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(end.x - cam.x, end.y - cam.y, 10, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Hedge walls: gradient body, lit top edge, leaf clusters, moonflowers.
  for (let ty = minTy; ty <= maxTy; ty++) {
    for (let tx = minTx; tx <= maxTx; tx++) {
      if (!isWallTile(maze, tx, ty)) continue;
      if (tx < 0 || ty < 0 || tx > 2 * maze.cols || ty > 2 * maze.rows) continue;
      const x = tx * TILE - cam.x;
      const y = ty * TILE - cam.y;
      const grad = ctx.createLinearGradient(x, y, x, y + TILE);
      grad.addColorStop(0, PALETTE.hedgeTop);
      grad.addColorStop(0.45, PALETTE.hedgeMid);
      grad.addColorStop(1, PALETTE.hedgeDeep);
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, TILE + 1, TILE + 1);
      ctx.fillStyle = PALETTE.hedgeShadow;
      ctx.fillRect(x, y + TILE - 7, TILE + 1, 7);
      ctx.fillStyle = 'rgba(190, 255, 205, 0.5)';
      ctx.fillRect(x, y, TILE + 1, 3);
      for (let i = 0; i < 4; i++) {
        const lx = x + 7 + hash2(tx * 5 + i, ty, 21) * (TILE - 14);
        const ly = y + 7 + hash2(tx, ty * 5 + i, 22) * (TILE - 16);
        const lr = 5 + hash2(tx + i, ty - i, 23) * 5.5;
        ctx.fillStyle = i % 2 ? 'rgba(53, 196, 116, 0.75)' : 'rgba(18, 92, 48, 0.8)';
        ctx.beginPath();
        ctx.arc(lx, ly, lr, 0, Math.PI * 2);
        ctx.fill();
      }
      if (hash2(tx, ty, 24) > 0.84) {
        const fx = x + 9 + hash2(tx, ty, 25) * (TILE - 18);
        const fy = y + 9 + hash2(tx, ty, 26) * (TILE - 18);
        ctx.fillStyle = '#eafff2';
        for (let p = 0; p < 5; p++) {
          const a = (p / 5) * Math.PI * 2;
          ctx.beginPath();
          ctx.arc(fx + Math.cos(a) * 3.4, fy + Math.sin(a) * 3.4, 2.6, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = PALETTE.gold;
        ctx.beginPath();
        ctx.arc(fx, fy, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function drawGate(ctx, state, cam, now) {
  const gate = cellCenter(state.maze.exit.x, state.maze.exit.y);
  const x = gate.x - cam.x;
  const y = gate.y - cam.y;
  if (x < -160 || y < -190 || x > PLAY_W + 160 || y > VIEW_H + 160) return;
  const open = gateOpen(state);

  const glow = ctx.createRadialGradient(x, y, 6, x, y, 118);
  glow.addColorStop(0, open ? 'rgba(255, 201, 77, 0.55)' : 'rgba(255, 201, 77, 0.30)');
  glow.addColorStop(1, 'rgba(255, 201, 77, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(x - 118, y - 118, 236, 236);

  // Portal: a swirling ellipse of light inside the arch.
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(x, y + 4, 27, 40, 0, 0, Math.PI * 2);
  ctx.clip();
  const portal = ctx.createLinearGradient(x, y - 42, x, y + 46);
  portal.addColorStop(0, open ? '#fff3c4' : '#7a6a9e');
  portal.addColorStop(0.55, open ? '#ffc94d' : '#4c3f73');
  portal.addColorStop(1, open ? '#ff8b3d' : '#2c2350');
  ctx.fillStyle = portal;
  ctx.fillRect(x - 30, y - 44, 60, 92);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 3; i++) {
    const phase = now * (open ? 2.4 : 0.8) + i * 2.1;
    ctx.beginPath();
    ctx.ellipse(x, y + 4, 8 + i * 8, 13 + i * 12, Math.sin(phase) * 0.35, phase, phase + Math.PI * 1.25);
    ctx.stroke();
  }
  ctx.restore();

  // Golden arch and pillars.
  ctx.strokeStyle = PALETTE.gold;
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(x, y - 6, 36, Math.PI, 0);
  ctx.stroke();
  ctx.strokeStyle = '#ffe9a8';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(x, y - 6, 40, Math.PI, 0);
  ctx.stroke();
  for (const side of [-1, 1]) {
    const px = x + side * 36;
    const pillar = ctx.createLinearGradient(px - 7, y, px + 7, y);
    pillar.addColorStop(0, PALETTE.goldDeep);
    pillar.addColorStop(0.5, PALETTE.gold);
    pillar.addColorStop(1, PALETTE.goldDeep);
    ctx.fillStyle = pillar;
    roundRect(ctx, px - 7, y - 8, 14, 56, 5);
    ctx.fill();
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath();
    ctx.arc(px, y - 12, 7, 0, Math.PI * 2);
    ctx.fill();
  }
  // Star finial.
  text(ctx, '★', x, y - 52, { font: `26px ${SERIF}`, colour: PALETTE.gold, align: 'center' });

  if (!open) {
    // Chains and a padlock while shards are still missing.
    ctx.strokeStyle = '#d7dee8';
    ctx.lineWidth = 4;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.moveTo(x - 34, y - 22);
    ctx.lineTo(x + 34, y + 26);
    ctx.moveTo(x + 34, y - 22);
    ctx.lineTo(x - 34, y + 26);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = '#aeb9c6';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(x, y + 2, 9, Math.PI, 0);
    ctx.stroke();
    roundRect(ctx, x - 12, y + 1, 24, 20, 4);
    ctx.fillStyle = '#8d99a8';
    ctx.fill();
    ctx.fillStyle = '#2c3542';
    ctx.beginPath();
    ctx.arc(x, y + 10, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(x - 1.6, y + 10, 3.2, 6);
  }

  // The label that marks the way out, readable from across the maze.
  const label = open ? '★ WAY OUT — GATE OPEN ★' : '★ WAY OUT ★';
  ctx.font = `bold 19px ${SANS}`;
  const w = ctx.measureText(label).width + 30;
  const ly = y - 96;
  roundRect(ctx, x - w / 2, ly - 17, w, 34, 10);
  ctx.fillStyle = open ? 'rgba(94, 64, 4, 0.94)' : 'rgba(8, 34, 50, 0.94)';
  ctx.fill();
  ctx.strokeStyle = PALETTE.gold;
  ctx.lineWidth = 2;
  ctx.stroke();
  text(ctx, label, x, ly + 1, { font: `bold 19px ${SANS}`, colour: PALETTE.gold, align: 'center' });
  if (!open) {
    const sub = `locked · ${state.shardsGot}/${state.level.shards} moon shards`;
    ctx.font = `bold 13px ${SANS}`;
    const sw = ctx.measureText(sub).width + 22;
    roundRect(ctx, x - sw / 2, ly + 21, sw, 24, 8);
    ctx.fillStyle = 'rgba(8, 34, 50, 0.9)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(94, 231, 224, 0.7)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    text(ctx, sub, x, ly + 33, { font: `bold 13px ${SANS}`, colour: PALETTE.cyan, align: 'center' });
  }
}

function drawShardIcon(ctx, x, y, size, colour = PALETTE.cyan) {
  ctx.beginPath();
  ctx.moveTo(x, y - size);
  ctx.lineTo(x + size * 0.68, y);
  ctx.lineTo(x, y + size);
  ctx.lineTo(x - size * 0.68, y);
  ctx.closePath();
  ctx.fillStyle = colour;
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x, y - size);
  ctx.lineTo(x + size * 0.68, y);
  ctx.lineTo(x, y);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
  ctx.fill();
}

function drawPickups(ctx, state, cam, now) {
  for (const thorn of state.thorns) {
    const x = thorn.x - cam.x;
    const y = thorn.y - cam.y;
    if (x < -50 || y < -50 || x > PLAY_W + 50 || y > VIEW_H + 50) continue;
    ctx.strokeStyle = PALETTE.violetDeep;
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + hash2(thorn.cx, thorn.cy, 31);
      ctx.beginPath();
      ctx.moveTo(x - Math.cos(a) * 17, y - Math.sin(a) * 12 + 6);
      ctx.quadraticCurveTo(
        x + Math.cos(a + 1.2) * 10, y - 14,
        x + Math.cos(a) * 18, y - Math.sin(a) * 10 + 4,
      );
      ctx.stroke();
    }
    ctx.fillStyle = PALETTE.violet;
    for (let i = 0; i < 7; i++) {
      const a = hash2(thorn.cx * 7 + i, thorn.cy, 32) * Math.PI * 2;
      const r = 6 + hash2(thorn.cx, thorn.cy * 7 + i, 33) * 13;
      const sx = x + Math.cos(a) * r;
      const sy = y + Math.sin(a) * r * 0.7;
      ctx.beginPath();
      ctx.moveTo(sx, sy - 8);
      ctx.lineTo(sx + 3.4, sy + 3);
      ctx.lineTo(sx - 3.4, sy + 3);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = '#c4a6ff';
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(x - 10 + i * 10, y - 4 + (i % 2) * 8, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  for (const oil of state.oil) {
    if (oil.taken) continue;
    const x = oil.x - cam.x;
    const y = oil.y - cam.y + Math.sin(now * 2.6 + oil.cx) * 2.4;
    if (x < -50 || y < -50 || x > PLAY_W + 50 || y > VIEW_H + 50) continue;
    const glow = ctx.createRadialGradient(x, y, 2, x, y, 42);
    glow.addColorStop(0, 'rgba(255, 201, 77, 0.5)');
    glow.addColorStop(1, 'rgba(255, 201, 77, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x - 42, y - 42, 84, 84);
    ctx.fillStyle = '#8a5a16';
    roundRect(ctx, x - 9, y - 4, 18, 22, 6);
    ctx.fill();
    ctx.fillStyle = '#ffb03a';
    roundRect(ctx, x - 6.5, y + 2, 13, 13, 4);
    ctx.fill();
    ctx.fillStyle = '#5d3c0d';
    ctx.fillRect(x - 4, y - 12, 8, 9);
    const flame = 1 + Math.sin(now * 9 + oil.cy * 3) * 0.18;
    ctx.beginPath();
    ctx.ellipse(x, y - 19, 4.6, 8.5 * flame, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#ffd98a';
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(x, y - 17, 2.2, 4.6 * flame, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#fff6dd';
    ctx.fill();
  }

  for (const shard of state.shards) {
    if (shard.taken) continue;
    const x = shard.x - cam.x;
    const y = shard.y - cam.y + Math.sin(now * 2.2 + shard.cx * 1.7) * 3.4;
    if (x < -70 || y < -70 || x > PLAY_W + 70 || y > VIEW_H + 70) continue;
    const glow = ctx.createRadialGradient(x, y, 2, x, y, 58);
    glow.addColorStop(0, 'rgba(94, 231, 224, 0.55)');
    glow.addColorStop(1, 'rgba(94, 231, 224, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x - 58, y - 58, 116, 116);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.sin(now * 1.6 + shard.cy) * 0.16);
    drawShardIcon(ctx, 0, 0, 19);
    ctx.strokeStyle = 'rgba(234, 255, 255, 0.9)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -19);
    ctx.lineTo(13, 0);
    ctx.lineTo(0, 19);
    ctx.lineTo(-13, 0);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
    ctx.font = `bold 11px ${SANS}`;
    const label = 'MOON SHARD';
    const w = ctx.measureText(label).width + 16;
    roundRect(ctx, x - w / 2, y + 24, w, 19, 7);
    ctx.fillStyle = 'rgba(6, 40, 52, 0.88)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(94, 231, 224, 0.75)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    text(ctx, label, x, y + 34, { font: `bold 11px ${SANS}`, colour: PALETTE.cyan, align: 'center' });
  }
}

function drawSentry(ctx, sentry, cam, now) {
  const x = sentry.x - cam.x;
  const y = sentry.y - cam.y + Math.sin(sentry.phase) * 2.4;
  if (x < -70 || y < -80 || x > PLAY_W + 70 || y > VIEW_H + 70) return;
  ctx.beginPath();
  ctx.ellipse(x, y + 24, 20, 6.5, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(2, 14, 24, 0.45)';
  ctx.fill();
  // Thorny violet body.
  ctx.fillStyle = PALETTE.violetDeep;
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2 + Math.sin(sentry.phase * 0.7) * 0.14;
    const inner = 17;
    const outer = 29 + Math.sin(sentry.phase + i * 1.7) * 3;
    const spread = 0.17;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a - spread) * inner, y + Math.sin(a - spread) * inner);
    ctx.lineTo(x + Math.cos(a) * outer, y + Math.sin(a) * outer);
    ctx.lineTo(x + Math.cos(a + spread) * inner, y + Math.sin(a + spread) * inner);
    ctx.closePath();
    ctx.fill();
  }
  const body = ctx.createRadialGradient(x - 6, y - 8, 4, x, y, 25);
  body.addColorStop(0, '#a87ffb');
  body.addColorStop(1, PALETTE.violetDeep);
  ctx.beginPath();
  ctx.arc(x, y, 21, 0, Math.PI * 2);
  ctx.fillStyle = body;
  ctx.fill();
  // Pale mask with red eyes.
  ctx.beginPath();
  ctx.ellipse(x, y - 2, 12.5, 15, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#f4eedd';
  ctx.fill();
  ctx.strokeStyle = 'rgba(76, 42, 133, 0.65)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  const eyeR = sentry.alert > 0 ? 3.4 : 2.6;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(x + side * 5.2, y - 5, eyeR + 2.2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 93, 93, 0.3)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + side * 5.2, y - 5, eyeR, 0, Math.PI * 2);
    ctx.fillStyle = '#d92c2c';
    ctx.fill();
    ctx.strokeStyle = '#4c2a85';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + side * 9, y - 12.5);
    ctx.lineTo(x + side * 2.5, y - 9.5);
    ctx.stroke();
  }
  ctx.strokeStyle = '#4c2a85';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y + 7.5, 5, Math.PI * 1.12, Math.PI * 1.88);
  ctx.stroke();
  if (sentry.alert > 0) {
    const bob = Math.sin(now * 10) * 2.4;
    ctx.beginPath();
    ctx.arc(x, y - 42 + bob, 13, 0, Math.PI * 2);
    ctx.fillStyle = '#d92c2c';
    ctx.fill();
    ctx.strokeStyle = '#fff3d6';
    ctx.lineWidth = 2;
    ctx.stroke();
    text(ctx, '!', x, y - 41 + bob, { font: `bold 19px ${SANS}`, colour: '#ffffff', align: 'center' });
  }
}

function drawPlayer(ctx, state, cam, now) {
  const player = state.player;
  const x = player.x - cam.x;
  const y = player.y - cam.y;
  const blink = state.invulnerable > 0 && Math.floor(now * 12) % 2 === 0;
  ctx.save();
  if (blink) ctx.globalAlpha = 0.45;
  ctx.beginPath();
  ctx.ellipse(x, y + 25, 19, 6, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(2, 14, 24, 0.5)';
  ctx.fill();
  ctx.translate(x, y);
  ctx.scale(1.28 * player.facing, 1.28);
  const bob = player.moving ? Math.abs(Math.sin(player.walkPhase)) * 2.6 : Math.sin(now * 2.2) * 0.8;
  ctx.translate(0, -bob);
  // Boots.
  ctx.fillStyle = '#4a2c14';
  const stride = player.moving ? Math.sin(player.walkPhase) * 6 : 0;
  roundRect(ctx, -9 + stride, 15, 8, 6, 3);
  ctx.fill();
  roundRect(ctx, 2 - stride, 15, 8, 6, 3);
  ctx.fill();
  // Orange cloak.
  const cloak = ctx.createLinearGradient(0, -16, 0, 20);
  cloak.addColorStop(0, '#ff9a4d');
  cloak.addColorStop(0.55, PALETTE.cloak);
  cloak.addColorStop(1, PALETTE.cloakDeep);
  ctx.beginPath();
  ctx.moveTo(-6, -14);
  ctx.quadraticCurveTo(-17, 2, -14, 18);
  ctx.quadraticCurveTo(0, 22, 14, 18);
  ctx.quadraticCurveTo(16, 0, 7, -14);
  ctx.closePath();
  ctx.fillStyle = cloak;
  ctx.fill();
  ctx.strokeStyle = 'rgba(90, 38, 6, 0.7)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 217, 138, 0.8)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-12.5, 15.5);
  ctx.quadraticCurveTo(0, 19.5, 12.5, 15.5);
  ctx.stroke();
  // Cyan scarf with a fluttering tail.
  ctx.fillStyle = PALETTE.cyanDeep;
  ctx.beginPath();
  const flutter = Math.sin(now * 6 + player.walkPhase) * 3;
  ctx.moveTo(-8, -9);
  ctx.quadraticCurveTo(-20, -6 + flutter, -23, 3 + flutter);
  ctx.quadraticCurveTo(-15, 3, -8, -2);
  ctx.closePath();
  ctx.fill();
  roundRect(ctx, -9, -12, 18, 7, 3.5);
  ctx.fillStyle = PALETTE.cyan;
  ctx.fill();
  // Hood and face.
  ctx.beginPath();
  ctx.arc(0, -18, 11.5, 0, Math.PI * 2);
  ctx.fillStyle = '#c4520f';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(1.5, -17.5, 8.6, 0, Math.PI * 2);
  ctx.fillStyle = '#ffd9b3';
  ctx.fill();
  ctx.fillStyle = '#5d3410';
  ctx.beginPath();
  ctx.arc(1.5, -22.5, 8.2, Math.PI, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#26313d';
  ctx.beginPath();
  ctx.arc(4.8, -17, 1.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#9c5a2e';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(4.4, -13.4, 2.6, 0.15 * Math.PI, 0.75 * Math.PI);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255, 120, 110, 0.5)';
  ctx.beginPath();
  ctx.arc(7.6, -14.6, 2.4, 0, Math.PI * 2);
  ctx.fill();
  // Arm and hand lantern.
  const swing = player.moving ? Math.sin(player.walkPhase) * 3 : Math.sin(now * 2.2) * 1.4;
  ctx.strokeStyle = '#c4520f';
  ctx.lineWidth = 5.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(8, -4);
  ctx.lineTo(17, 3 + swing * 0.4);
  ctx.stroke();
  const lx = 19;
  const ly = 8 + swing * 0.5;
  const lanternGlow = ctx.createRadialGradient(lx, ly, 2, lx, ly, 34);
  lanternGlow.addColorStop(0, 'rgba(255, 217, 138, 0.85)');
  lanternGlow.addColorStop(1, 'rgba(255, 180, 60, 0)');
  ctx.fillStyle = lanternGlow;
  ctx.fillRect(lx - 34, ly - 34, 68, 68);
  ctx.strokeStyle = '#6b4a1a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(lx, ly - 9, 4.5, Math.PI, 0);
  ctx.stroke();
  roundRect(ctx, lx - 6, ly - 9, 12, 17, 3);
  ctx.fillStyle = 'rgba(255, 201, 77, 0.92)';
  ctx.fill();
  ctx.strokeStyle = '#6b4a1a';
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(lx, ly - 1, 2.8, 5, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#fff6dd';
  ctx.fill();
  ctx.restore();
}

function drawLightAndFireflies(ctx, state, cam, now) {
  const px = state.player.x - cam.x;
  const py = state.player.y - cam.y;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, PLAY_W, VIEW_H);
  ctx.clip();
  // Gentle darkness away from the lantern — the maze stays readable.
  const dark = ctx.createRadialGradient(px, py, 150, px, py, 640);
  dark.addColorStop(0, 'rgba(3, 12, 24, 0)');
  dark.addColorStop(1, 'rgba(3, 12, 24, 0.34)');
  ctx.fillStyle = dark;
  ctx.fillRect(0, 0, PLAY_W, VIEW_H);
  const warmR = 205 + state.flareGlow * 210;
  const warm = ctx.createRadialGradient(px, py, 8, px, py, warmR);
  warm.addColorStop(0, `rgba(255, 190, 90, ${0.20 + state.flareGlow * 0.22})`);
  warm.addColorStop(1, 'rgba(255, 170, 60, 0)');
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = warm;
  ctx.fillRect(px - warmR, py - warmR, warmR * 2, warmR * 2);
  ctx.globalCompositeOperation = 'source-over';
  for (let i = 0; i < 42; i++) {
    const seedX = hash2(i, 7, 41);
    const seedY = hash2(i, 13, 42);
    const fx = ((seedX * (PLAY_W + 240) + now * (6 + seedY * 9)) % (PLAY_W + 80)) - 40;
    const fy = seedY * VIEW_H + Math.sin(now * (0.7 + seedX) + i * 2.3) * 22;
    const glow = 0.35 + 0.65 * Math.abs(Math.sin(now * 1.8 + i * 1.9));
    ctx.globalAlpha = glow * 0.85;
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath();
    ctx.arc(fx, fy, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = glow * 0.22;
    ctx.beginPath();
    ctx.arc(fx, fy, 6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

function drawCompass(ctx, state, cam, now) {
  if (state.screen !== 'playing') return;
  const open = gateOpen(state);
  const target = open ? cellCenter(state.maze.exit.x, state.maze.exit.y) : nearestShard(state);
  if (!target) return;
  const px = state.player.x - cam.x;
  const py = state.player.y - cam.y;
  const angle = Math.atan2(target.y - state.player.y, target.x - state.player.x);
  const bob = Math.sin(now * 3.4) * 3;
  const ax = px + Math.cos(angle) * (52 + bob);
  const ay = py + Math.sin(angle) * (52 + bob);
  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(13, 0);
  ctx.lineTo(-8, -8.5);
  ctx.lineTo(-3.5, 0);
  ctx.lineTo(-8, 8.5);
  ctx.closePath();
  ctx.fillStyle = open ? PALETTE.gold : PALETTE.cyan;
  ctx.fill();
  ctx.strokeStyle = 'rgba(4, 18, 30, 0.75)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.restore();
  ctx.beginPath();
  ctx.arc(px, py, 52 + bob, angle - 0.5, angle + 0.5);
  ctx.strokeStyle = open ? 'rgba(255, 201, 77, 0.4)' : 'rgba(94, 231, 224, 0.4)';
  ctx.lineWidth = 2;
  ctx.stroke();
}

function drawParticlesAndFloaters(ctx, state, cam) {
  for (const p of state.particles) {
    ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
    ctx.fillStyle = p.colour;
    ctx.beginPath();
    ctx.arc(p.x - cam.x, p.y - cam.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const f of state.floaters) {
    ctx.globalAlpha = clamp(f.life / 1.5, 0, 1);
    ctx.font = `bold 17px ${SANS}`;
    const w = ctx.measureText(f.text).width + 20;
    const x = f.x - cam.x;
    const y = f.y - cam.y;
    roundRect(ctx, x - w / 2, y - 15, w, 30, 9);
    ctx.fillStyle = 'rgba(6, 28, 42, 0.88)';
    ctx.fill();
    text(ctx, f.text, x, y + 1, { font: `bold 17px ${SANS}`, colour: f.colour, align: 'center' });
  }
  ctx.globalAlpha = 1;
}

function drawMinimap(ctx, state, x, y, w, h) {
  panelBox(ctx, x, y, w, h, 'rgba(6, 28, 42, 0.96)');
  text(ctx, '✦ MAP — fills as you explore', x + 14, y + 21, {
    font: `bold 14.5px ${SANS}`, colour: PALETTE.gold,
  });
  text(ctx, `${mappedPercent(state)}% mapped`, x + w - 14, y + 21, {
    font: `bold 15.5px ${MONO}`, colour: PALETTE.cyan, align: 'right',
  });
  const maze = state.maze;
  const areaX = x + 14;
  const areaY = y + 38;
  const areaW = w - 28;
  const areaH = h - 52;
  const cell = Math.min(areaW / maze.cols, areaH / maze.rows);
  const mapW = cell * maze.cols;
  const mapH = cell * maze.rows;
  const ox = areaX + (areaW - mapW) / 2;
  const oy = areaY + (areaH - mapH) / 2;
  roundRect(ctx, ox - 5, oy - 5, mapW + 10, mapH + 10, 8);
  ctx.fillStyle = '#04121e';
  ctx.fill();
  ctx.strokeStyle = 'rgba(94, 231, 224, 0.35)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  for (let cy = 0; cy < maze.rows; cy++) {
    for (let cx = 0; cx < maze.cols; cx++) {
      const mx = ox + cx * cell;
      const my = oy + cy * cell;
      if (!state.explored.has(cellKey(cx, cy))) {
        ctx.fillStyle = 'rgba(20, 44, 62, 0.55)';
        ctx.fillRect(mx + 0.5, my + 0.5, cell - 1, cell - 1);
        continue;
      }
      ctx.fillStyle = (cx + cy) % 2 === 0 ? '#2b6a86' : '#245a73';
      ctx.fillRect(mx, my, cell, cell);
      const walls = maze.cells[cy][cx].walls;
      ctx.strokeStyle = '#2fae62';
      ctx.lineWidth = Math.max(2, cell * 0.24);
      ctx.lineCap = 'round';
      ctx.beginPath();
      if (walls.n) { ctx.moveTo(mx, my); ctx.lineTo(mx + cell, my); }
      if (walls.s) { ctx.moveTo(mx, my + cell); ctx.lineTo(mx + cell, my + cell); }
      if (walls.w) { ctx.moveTo(mx, my); ctx.lineTo(mx, my + cell); }
      if (walls.e) { ctx.moveTo(mx + cell, my); ctx.lineTo(mx + cell, my + cell); }
      ctx.stroke();
    }
  }

  for (const key of state.chalk) {
    const { x: cx, y: cy } = parseKey(key);
    text(ctx, '✕', ox + (cx + 0.5) * cell, oy + (cy + 0.5) * cell, {
      font: `bold ${Math.max(9, cell * 0.8)}px ${SANS}`, colour: '#ffffff', align: 'center',
    });
  }
  for (const shard of state.shards) {
    if (shard.taken || !state.explored.has(cellKey(shard.cx, shard.cy))) continue;
    drawShardIcon(ctx, ox + (shard.cx + 0.5) * cell, oy + (shard.cy + 0.5) * cell, Math.max(4.5, cell * 0.34));
  }
  for (const sentry of state.sentries) {
    if (!state.explored.has(cellKey(sentry.cx, sentry.cy))) continue;
    ctx.beginPath();
    ctx.arc(ox + (sentry.cx + 0.5) * cell, oy + (sentry.cy + 0.5) * cell, Math.max(3, cell * 0.22), 0, Math.PI * 2);
    ctx.fillStyle = sentry.alert > 0 ? PALETTE.danger : PALETTE.violet;
    ctx.fill();
  }
  // The exit is always marked, explored or not: the way out is never secret.
  const ex = ox + (maze.exit.x + 0.5) * cell;
  const ey = oy + (maze.exit.y + 0.5) * cell;
  ctx.beginPath();
  ctx.arc(ex, ey, Math.max(8, cell * 0.62), 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 201, 77, 0.28)';
  ctx.fill();
  text(ctx, '★', ex, ey + 1, {
    font: `${Math.max(13, cell * 1.05)}px ${SERIF}`, colour: PALETTE.gold, align: 'center',
  });
  ctx.font = `bold 11px ${SANS}`;
  const exitW = ctx.measureText('EXIT').width + 12;
  roundRect(ctx, ex - exitW / 2, ey + Math.max(9, cell * 0.66), exitW, 17, 6);
  ctx.fillStyle = 'rgba(94, 64, 4, 0.95)';
  ctx.fill();
  text(ctx, 'EXIT', ex, ey + Math.max(9, cell * 0.66) + 9, {
    font: `bold 11px ${SANS}`, colour: PALETTE.gold, align: 'center',
  });
  // Keeper dot.
  const px = ox + (state.player.x / TILE / 2) * cell;
  const py = oy + (state.player.y / TILE / 2) * cell;
  ctx.beginPath();
  ctx.arc(px, py, Math.max(4.5, cell * 0.34), 0, Math.PI * 2);
  ctx.fillStyle = PALETTE.orange;
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.8;
  ctx.stroke();
}

function drawPanel(ctx, state, best) {
  const grad = ctx.createLinearGradient(PANEL_X, 0, VIEW_W, VIEW_H);
  grad.addColorStop(0, '#0d2c40');
  grad.addColorStop(1, '#071e2e');
  ctx.fillStyle = grad;
  ctx.fillRect(PANEL_X, 0, VIEW_W - PANEL_X, VIEW_H);
  ctx.fillStyle = PALETTE.gold;
  ctx.fillRect(PANEL_X, 0, 3, VIEW_H);
  ctx.fillStyle = 'rgba(255, 201, 77, 0.25)';
  ctx.fillRect(PANEL_X + 3, 0, 2, VIEW_H);

  const cx = PANEL_X + (VIEW_W - PANEL_X) / 2;
  text(ctx, '✦ LANTERN LABYRINTH ✦', cx, 30, {
    font: `bold 23px ${SERIF}`, colour: PALETTE.gold, align: 'center',
  });
  text(ctx, `Maze ${state.levelIndex + 1} · ${state.level.name}`, cx, 57, {
    font: `italic 17px ${SERIF}`, colour: PALETTE.creamDim, align: 'center',
  });

  // Big timer and step counter — the run is timed and counted, always.
  const boxY = 72;
  const boxW = 164;
  const boxH = 70;
  for (const [i, label, value] of [
    [0, '⏱ TIME', formatTime(state.time)],
    [1, '👣 STEPS', String(state.steps)],
  ]) {
    const bx = PANEL_X + 20 + i * (boxW + 16);
    panelBox(ctx, bx, boxY, boxW, boxH, 'rgba(6, 28, 42, 0.96)');
    text(ctx, label, bx + boxW / 2, boxY + 17, {
      font: `bold 14px ${SANS}`, colour: PALETTE.cyan, align: 'center',
    });
    text(ctx, value, bx + boxW / 2, boxY + 47, {
      font: `bold 37px ${MONO}`, colour: '#ffffff', align: 'center',
    });
  }

  // Moon shards and gate state.
  const shardY = 166;
  text(ctx, 'MOON SHARDS', PANEL_X + 20, shardY, {
    font: `bold 14px ${SANS}`, colour: PALETTE.creamDim,
  });
  for (let i = 0; i < state.level.shards; i++) {
    const sx = PANEL_X + 150 + i * 30;
    if (i < state.shardsGot) drawShardIcon(ctx, sx, shardY, 12);
    else {
      ctx.strokeStyle = 'rgba(94, 231, 224, 0.45)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(sx, shardY - 12);
      ctx.lineTo(sx + 8, shardY);
      ctx.lineTo(sx, shardY + 12);
      ctx.lineTo(sx - 8, shardY);
      ctx.closePath();
      ctx.stroke();
    }
  }
  text(
    ctx,
    gateOpen(state) ? 'GATE OPEN →' : `${state.shardsGot}/${state.level.shards}`,
    VIEW_W - 20, shardY,
    {
      font: `bold 17px ${SANS}`,
      colour: gateOpen(state) ? PALETTE.gold : PALETTE.cyan,
      align: 'right',
    },
  );

  // Hearts and flare meter.
  const heartY = 200;
  text(ctx, 'HEARTS', PANEL_X + 20, heartY, { font: `bold 14px ${SANS}`, colour: PALETTE.creamDim });
  let hearts = '';
  for (let i = 0; i < 3; i++) hearts += i < state.hearts ? '♥' : '♡';
  text(ctx, hearts, PANEL_X + 108, heartY + 1, {
    font: `26px ${SERIF}`, colour: state.hearts > 0 ? '#ff6b7a' : 'rgba(255,255,255,0.35)',
  });
  text(ctx, 'FLARE', PANEL_X + 212, heartY, { font: `bold 14px ${SANS}`, colour: PALETTE.creamDim });
  const barX = PANEL_X + 272;
  const barW = 92;
  roundRect(ctx, barX, heartY - 9, barW, 18, 9);
  ctx.fillStyle = 'rgba(255, 243, 214, 0.14)';
  ctx.fill();
  if (state.flare > 0.01) {
    roundRect(ctx, barX + 2, heartY - 7, (barW - 4) * clamp(state.flare, 0, 1), 14, 7);
    const flareGrad = ctx.createLinearGradient(barX, 0, barX + barW, 0);
    flareGrad.addColorStop(0, '#ff8b3d');
    flareGrad.addColorStop(1, PALETTE.gold);
    ctx.fillStyle = flareGrad;
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(255, 201, 77, 0.6)';
  ctx.lineWidth = 1.4;
  roundRect(ctx, barX, heartY - 9, barW, 18, 9);
  ctx.stroke();

  drawMinimap(ctx, state, PANEL_X + 18, 228, VIEW_W - PANEL_X - 36, 292);

  const objective = gateOpen(state)
    ? 'Gate open — follow the gold arrow out!'
    : `Gather ${state.level.shards} moon shards to unchain the gate.`;
  text(ctx, objective, cx, 542, {
    font: `bold 15px ${SANS}`,
    colour: gateOpen(state) ? PALETTE.gold : PALETTE.cream,
    align: 'center',
  });
  const controls = [
    'WASD / arrows move · Shift dash · click a corridor to walk',
    'Space flare · C chalk mark · P pause · R restart · M mute',
  ];
  controls.forEach((line, i) => {
    text(ctx, line, cx, 570 + i * 21, {
      font: `13.5px ${SANS}`, colour: PALETTE.creamDim, align: 'center',
    });
  });

  const parLine = best
    ? `Score ${scoreFor(state)} · par ${formatTime(state.level.par)} · best ${formatTime(best)}`
    : `Score ${scoreFor(state)} · par ${formatTime(state.level.par)}`;
  panelBox(ctx, PANEL_X + 20, 622, VIEW_W - PANEL_X - 40, 44, 'rgba(6, 28, 42, 0.9)');
  text(ctx, parLine, cx, 645, {
    font: `bold 17px ${MONO}`, colour: PALETTE.cream, align: 'center',
  });
  text(ctx, 'Dodge the violet thorn-sentries — they hurry when they see you!', cx, 692, {
    font: `italic 13.5px ${SERIF}`, colour: 'rgba(196, 166, 255, 0.9)', align: 'center',
  });
}

function drawBanner(ctx, state) {
  if (!state.message || state.messageT <= 0) return;
  ctx.font = `bold 19px ${SANS}`;
  const w = Math.min(PLAY_W - 60, ctx.measureText(state.message).width + 44);
  const x = PLAY_W / 2 - w / 2;
  roundRect(ctx, x, 18, w, 44, 12);
  ctx.fillStyle = 'rgba(6, 28, 42, 0.93)';
  ctx.fill();
  ctx.strokeStyle = PALETTE.gold;
  ctx.lineWidth = 1.8;
  ctx.stroke();
  text(ctx, state.message, PLAY_W / 2, 41, {
    font: `bold 19px ${SANS}`, colour: PALETTE.cream, align: 'center',
  });
}

function legendRow(ctx, x, y, drawIcon, label) {
  drawIcon(x + 16, y);
  text(ctx, label, x + 44, y + 1, { font: `16.5px ${SANS}`, colour: PALETTE.cream });
}

function drawTitle(ctx, state) {
  ctx.fillStyle = 'rgba(4, 18, 30, 0.46)';
  ctx.fillRect(0, 0, PLAY_W, VIEW_H);
  const w = 604;
  const h = 452;
  const x = PLAY_W / 2 - w / 2 + 64;
  const y = VIEW_H / 2 - h / 2;
  const centre = x + w / 2;
  panelBox(ctx, x, y, w, h, 'rgba(7, 30, 46, 0.94)');
  text(ctx, '✦ LANTERN LABYRINTH ✦', centre, y + 52, {
    font: `bold 47px ${SERIF}`, colour: PALETTE.gold, align: 'center',
  });
  text(ctx, 'A moonlit hedge maze — gather the moon shards,', centre, y + 94, {
    font: `italic 19px ${SERIF}`, colour: PALETTE.cream, align: 'center',
  });
  text(ctx, 'unchain the golden gate, and slip out the WAY OUT.', centre, y + 120, {
    font: `italic 19px ${SERIF}`, colour: PALETTE.cream, align: 'center',
  });

  const lx = x + 74;
  legendRow(ctx, lx, y + 162, (ix, iy) => drawShardIcon(ctx, ix, iy, 13),
    `Moon shards ×${state.level.shards} unchain the gate`);
  legendRow(ctx, lx, y + 196, (ix, iy) => {
    ctx.strokeStyle = PALETTE.gold;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(ix, iy + 4, 13, Math.PI, 0);
    ctx.stroke();
    ctx.fillStyle = PALETTE.gold;
    ctx.fillRect(ix - 15, iy + 2, 5, 14);
    ctx.fillRect(ix + 10, iy + 2, 5, 14);
  }, 'The golden WAY OUT gate waits in the far corner');
  legendRow(ctx, lx, y + 230, (ix, iy) => {
    ctx.beginPath();
    ctx.arc(ix, iy, 13, 0, Math.PI * 2);
    ctx.fillStyle = PALETTE.violetDeep;
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(ix, iy, 7.5, 9.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#f4eedd';
    ctx.fill();
    ctx.fillStyle = '#d92c2c';
    ctx.beginPath();
    ctx.arc(ix - 3, iy - 2, 1.9, 0, Math.PI * 2);
    ctx.arc(ix + 3, iy - 2, 1.9, 0, Math.PI * 2);
    ctx.fill();
  }, 'Thorn-sentries patrol — they hurry when they see you');
  legendRow(ctx, lx, y + 264, (ix, iy) => {
    ctx.fillStyle = '#2b6a86';
    ctx.fillRect(ix - 14, iy - 12, 13, 11);
    ctx.fillRect(ix + 1, iy - 12, 13, 11);
    ctx.fillStyle = 'rgba(20, 44, 62, 0.8)';
    ctx.fillRect(ix - 14, iy + 1, 13, 11);
    ctx.fillStyle = '#2b6a86';
    ctx.fillRect(ix + 1, iy + 1, 13, 11);
    ctx.strokeStyle = '#2fae62';
    ctx.lineWidth = 2.4;
    ctx.strokeRect(ix - 14, iy - 12, 28, 24);
    text(ctx, '★', ix + 7.5, iy - 5.5, { font: `11px ${SERIF}`, colour: PALETTE.gold, align: 'center' });
  }, 'Your map fills in as you explore — every run is timed');

  button(ctx, 'enter', centre - 150, y + 296, 300, 54, '▶  ENTER THE MAZE', { primary: true, fontSize: 22 });
  const labels = LEVELS.map((level, i) => `${i + 1} · ${level.short}`);
  labels.forEach((label, i) => {
    button(ctx, `level${i}`, centre - 246 + i * 168, y + 364, 156, 42, label, { fontSize: 16.5 });
  });
  text(ctx, 'WASD / arrows · Shift dash · Space flare · C chalk · click to walk', centre, y + 430, {
    font: `14px ${SANS}`, colour: PALETTE.creamDim, align: 'center',
  });
}

function drawEndPanel(ctx, state) {
  const won = state.screen === 'win';
  ctx.fillStyle = won ? 'rgba(30, 22, 4, 0.34)' : 'rgba(20, 6, 18, 0.5)';
  ctx.fillRect(0, 0, PLAY_W, VIEW_H);
  const w = 540;
  const h = 446;
  const x = 408 - w / 2;
  const y = VIEW_H / 2 - h / 2;
  panelBox(ctx, x, y, w, h, 'rgba(7, 30, 46, 0.95)');
  text(ctx, won ? '★ THROUGH THE GATE! ★' : 'THE LANTERN FADES…', x + w / 2, y + 50, {
    font: `bold 38px ${SERIF}`,
    colour: won ? PALETTE.gold : '#c4a6ff',
    align: 'center',
  });
  text(
    ctx,
    won ? `${state.level.name} is behind you, keeper.` : 'The hedges close over the dark. Try again.',
    x + w / 2, y + 86,
    { font: `italic 17px ${SERIF}`, colour: PALETTE.creamDim, align: 'center' },
  );
  if (won) {
    const stars = starsFor(state);
    let row = '';
    for (let i = 0; i < 3; i++) row += i < stars ? '★ ' : '☆ ';
    text(ctx, row.trim(), x + w / 2, y + 130, {
      font: `52px ${SERIF}`, colour: PALETTE.gold, align: 'center',
    });
  }
  const rows = [
    ['⏱ Time', `${formatTime(state.time)}  (par ${formatTime(state.level.par)})`],
    ['👣 Steps', String(state.steps)],
    ['◆ Moon shards', `${state.shardsGot}/${state.level.shards}`],
    ['✦ Map explored', `${mappedPercent(state)}% mapped`],
    ['♥ Hearts left', String(Math.max(0, state.hearts))],
    ['Score', String(scoreFor(state))],
  ];
  rows.forEach(([label, value], i) => {
    const ry = y + (won ? 182 : 140) + i * 36;
    if (i % 2 === 0) {
      roundRect(ctx, x + 44, ry - 16, w - 88, 32, 8);
      ctx.fillStyle = PALETTE.panelSoft;
      ctx.fill();
    }
    text(ctx, label, x + 66, ry + 1, { font: `bold 17px ${SANS}`, colour: PALETTE.creamDim });
    text(ctx, value, x + w - 66, ry + 1, {
      font: `bold 19px ${MONO}`, colour: '#ffffff', align: 'right',
    });
  });
  const lastLevel = state.levelIndex >= LEVELS.length - 1;
  const label = won ? (lastLevel ? '▶  PLAY AGAIN' : '▶  NEXT MAZE') : '▶  TRY AGAIN';
  button(ctx, 'next', x + w / 2 - 140, y + h - 86, 280, 52, label, { primary: true, fontSize: 21 });
  text(ctx, 'Press Enter', x + w / 2, y + h - 18, {
    font: `14px ${SANS}`, colour: PALETTE.creamDim, align: 'center',
  });
}

function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(4, 18, 30, 0.55)';
  ctx.fillRect(0, 0, PLAY_W, VIEW_H);
  const w = 380;
  const h = 190;
  const x = PLAY_W / 2 - w / 2;
  const y = VIEW_H / 2 - h / 2;
  panelBox(ctx, x, y, w, h, 'rgba(7, 30, 46, 0.95)');
  text(ctx, '❚❚ PAUSED', PLAY_W / 2, y + 56, {
    font: `bold 36px ${SERIF}`, colour: PALETTE.gold, align: 'center',
  });
  text(ctx, 'The lantern waits. Press P or Esc to go on.', PLAY_W / 2, y + 102, {
    font: `16px ${SANS}`, colour: PALETTE.cream, align: 'center',
  });
  button(ctx, 'resume', PLAY_W / 2 - 110, y + 124, 220, 44, '▶  RESUME', { primary: true, fontSize: 18 });
}

export function draw(ctx, state, now, best = null) {
  UI.buttons = [];
  const cam = cameraFor(state);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, PLAY_W, VIEW_H);
  ctx.clip();
  drawNightSky(ctx, cam, now);
  drawFloorAndHedges(ctx, state, cam);
  drawGate(ctx, state, cam, now);
  drawPickups(ctx, state, cam, now);
  for (const sentry of state.sentries) drawSentry(ctx, sentry, cam, now);
  drawPlayer(ctx, state, cam, now);
  drawLightAndFireflies(ctx, state, cam, now);
  drawCompass(ctx, state, cam, now);
  drawParticlesAndFloaters(ctx, state, cam);
  ctx.restore();

  drawPanel(ctx, state, best);
  if (state.screen === 'playing' || state.screen === 'paused') drawBanner(ctx, state);
  if (state.screen === 'title') drawTitle(ctx, state);
  else if (state.screen === 'win' || state.screen === 'over') drawEndPanel(ctx, state);
  else if (state.screen === 'paused') drawPaused(ctx);
}
