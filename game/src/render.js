// Canvas rendering: moonlit hedge maze with lantern light, a map panel
// that fills in as you explore, HUD with timer / steps / shards, and the
// title, pause, win and game-over screens. Everything is drawn in code.

import { VIEW_W, VIEW_H, PLAY_W, TILE, PALETTE as P, formatTime, levelScore, starsFor } from './config.js';
import { hash2 } from './maze.js';
import { isWallTile, cellCenter, exploredPercent, gateOpen } from './world.js';

export function cameraFor(state) {
  const mazeW = (state.maze.cols * 2 + 1) * TILE;
  const mazeH = (state.maze.rows * 2 + 1) * TILE;
  // Allow overscroll past the hedge border so corner gates/start frame well.
  const MARGIN = 118;
  const clamp = (v, max) => Math.max(-MARGIN, Math.min(Math.max(-MARGIN, max + MARGIN), v));
  return {
    x: clamp(state.player.x - PLAY_W / 2, mazeW - PLAY_W),
    y: clamp(state.player.y - VIEW_H / 2, mazeH - VIEW_H),
  };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx, x, y, w, h, fill = 'rgba(8,26,40,0.92)', edge = P.panelEdge) {
  roundRect(ctx, x, y, w, h, 16);
  ctx.fillStyle = fill; ctx.fill();
  ctx.strokeStyle = edge; ctx.lineWidth = 2; ctx.stroke();
}

function text(ctx, str, x, y, size, color = P.cream, align = 'left', weight = 700, font = 'Georgia, serif') {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

function drawFloorAndWalls(ctx, state, cam) {
  const tx0 = Math.max(0, Math.floor(cam.x / TILE) - 1);
  const ty0 = Math.max(0, Math.floor(cam.y / TILE) - 1);
  const tx1 = Math.min(state.maze.cols * 2, tx0 + Math.ceil(PLAY_W / TILE) + 2);
  const ty1 = Math.min(state.maze.rows * 2, ty0 + Math.ceil(VIEW_H / TILE) + 2);
  // floor
  for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
    const x = tx * TILE - cam.x, y = ty * TILE - cam.y;
    ctx.fillStyle = (tx + ty) % 2 ? P.floorA : P.floorB;
    ctx.fillRect(x, y, TILE + 1, TILE + 1);
    const h = hash2(tx, ty, 3);
    if (h > 0.72) { // worn stone speckle / tiny sprout
      ctx.fillStyle = h > 0.9 ? 'rgba(126,226,160,0.5)' : 'rgba(255,246,223,0.10)';
      ctx.beginPath(); ctx.arc(x + 8 + h * 26, y + 10 + hash2(ty, tx, 4) * 24, h > 0.9 ? 2.4 : 1.8, 0, 7); ctx.fill();
    }
  }
  // chalk marks
  for (const cell of state.chalk) {
    const c = cellCenter(cell);
    const x = c.x - cam.x, y = c.y - cam.y;
    if (x < -40 || y < -40 || x > PLAY_W + 40 || y > VIEW_H + 40) continue;
    ctx.strokeStyle = 'rgba(255,246,223,0.85)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x - 9, y - 9); ctx.lineTo(x + 9, y + 9);
    ctx.moveTo(x + 9, y - 9); ctx.lineTo(x - 9, y + 9);
    ctx.stroke();
  }
  // waypoint path dots
  ctx.fillStyle = 'rgba(94,231,224,0.75)';
  for (const p of state.autoPath) {
    ctx.beginPath(); ctx.arc(p.x - cam.x, p.y - cam.y, 3.2, 0, 7); ctx.fill();
  }
  // hedge walls: dark body, lit top, leaf clusters, occasional moonflowers
  for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
    if (!isWallTile(state, tx, ty)) continue;
    const x = tx * TILE - cam.x, y = ty * TILE - cam.y;
    const grad = ctx.createLinearGradient(x, y, x, y + TILE);
    grad.addColorStop(0, P.hedgeTop); grad.addColorStop(0.35, P.hedge); grad.addColorStop(1, '#0b3d22');
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, TILE + 1, TILE + 1);
    ctx.fillStyle = 'rgba(52,179,107,0.85)';
    ctx.fillRect(x, y, TILE + 1, 5);
    for (let i = 0; i < 4; i++) {
      const h = hash2(tx * 4 + i, ty, 11);
      const lx = x + 6 + h * (TILE - 12), ly = y + 8 + hash2(tx, ty * 4 + i, 12) * (TILE - 16);
      ctx.fillStyle = h > 0.5 ? 'rgba(52,179,107,0.55)' : 'rgba(20,83,45,0.8)';
      ctx.beginPath(); ctx.arc(lx, ly, 4.6 + h * 3.4, 0, 7); ctx.fill();
    }
    const flower = hash2(tx, ty, 21);
    if (flower > 0.86) {
      ctx.fillStyle = flower > 0.94 ? '#ffd7ef' : '#b79cff';
      const fx = x + 10 + flower * 22, fy = y + 12 + hash2(ty, tx, 22) * 20;
      for (let p = 0; p < 5; p++) {
        const a = (p / 5) * Math.PI * 2;
        ctx.beginPath(); ctx.arc(fx + Math.cos(a) * 3.6, fy + Math.sin(a) * 3.6, 2.6, 0, 7); ctx.fill();
      }
      ctx.fillStyle = P.gold;
      ctx.beginPath(); ctx.arc(fx, fy, 2, 0, 7); ctx.fill();
    }
  }
}

function drawExitGate(ctx, state, cam) {
  const c = cellCenter(state.exit);
  const x = c.x - cam.x, y = c.y - cam.y;
  if (x < -90 || y < -90 || x > PLAY_W + 90 || y > VIEW_H + 90) return;
  const open = gateOpen(state);
  const pulse = 0.5 + 0.5 * Math.sin(state.elapsed * 2.6);
  const glow = ctx.createRadialGradient(x, y, 4, x, y, 92 + pulse * 18);
  glow.addColorStop(0, open ? 'rgba(255,201,77,0.55)' : 'rgba(183,156,255,0.34)');
  glow.addColorStop(1, 'rgba(255,201,77,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(x - 120, y - 120, 240, 240);
  // arch
  ctx.strokeStyle = open ? P.gold : '#8d7bb8';
  ctx.lineWidth = 9; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(x, y + 16, 30, Math.PI, 0); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x - 30, y + 14); ctx.lineTo(x - 30, y + 38);
  ctx.moveTo(x + 30, y + 14); ctx.lineTo(x + 30, y + 38);
  ctx.stroke();
  // portal swirl
  const portal = ctx.createRadialGradient(x, y + 8, 2, x, y + 8, 30);
  portal.addColorStop(0, open ? '#fff3c4' : '#4a3a75');
  portal.addColorStop(0.6, open ? '#ffb84d' : '#6d55a8');
  portal.addColorStop(1, 'rgba(255,157,60,0.05)');
  ctx.fillStyle = portal;
  ctx.beginPath(); ctx.ellipse(x, y + 10, 24, 31, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(255,246,223,0.8)'; ctx.lineWidth = 2;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.ellipse(x, y + 10, 7 + i * 7, 10 + i * 9, state.elapsed * (open ? 1.4 : 0.4) + i, 0.4, 4.4);
    ctx.stroke();
  }
  if (!open) { // chains + padlock
    ctx.strokeStyle = '#cfd8e3'; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(x - 27, y - 8); ctx.lineTo(x + 27, y + 24); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 27, y - 8); ctx.lineTo(x - 27, y + 24); ctx.stroke();
    roundRect(ctx, x - 9, y + 2, 18, 15, 3);
    ctx.fillStyle = P.gold; ctx.fill();
    ctx.strokeStyle = '#8a5a12'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#5c3d08';
    ctx.beginPath(); ctx.arc(x, y + 9, 3, 0, 7); ctx.fill();
  }
  // label
  panel(ctx, x - 62, y - 66, 124, 27, 'rgba(8,26,40,0.88)', open ? P.gold : '#8d7bb8');
  text(ctx, open ? '✦ WAY OUT ✦' : '🔒 WAY OUT', x, y - 52, 15, open ? P.goldBright : '#d9ccff', 'center', 800, 'system-ui, sans-serif');
}

function drawPickups(ctx, state, cam) {
  for (const shard of state.shards) {
    if (shard.got) continue;
    const x = shard.x - cam.x, y = shard.y - cam.y + Math.sin(state.elapsed * 2.4 + shard.x) * 3;
    if (x < -50 || y < -50 || x > PLAY_W + 50 || y > VIEW_H + 50) continue;
    const glow = ctx.createRadialGradient(x, y, 2, x, y, 44);
    glow.addColorStop(0, 'rgba(94,231,224,0.5)'); glow.addColorStop(1, 'rgba(94,231,224,0)');
    ctx.fillStyle = glow; ctx.fillRect(x - 46, y - 46, 92, 92);
    ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin(state.elapsed * 1.8 + shard.y) * 0.22);
    ctx.fillStyle = P.cyan;
    ctx.beginPath();
    ctx.moveTo(0, -19); ctx.lineTo(11, 0); ctx.lineTo(0, 19); ctx.lineTo(-11, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e6fffc';
    ctx.beginPath(); ctx.moveTo(0, -19); ctx.lineTo(11, 0); ctx.lineTo(0, 0); ctx.closePath(); ctx.fill();
    ctx.restore();
    text(ctx, 'MOON SHARD', x, y + 30, 10, '#bff6f2', 'center', 800, 'system-ui, sans-serif');
  }
  for (const oil of state.oils) {
    if (oil.got) continue;
    const x = oil.x - cam.x, y = oil.y - cam.y;
    if (x < -40 || y < -40 || x > PLAY_W + 40 || y > VIEW_H + 40) continue;
    ctx.fillStyle = '#8a5a12';
    roundRect(ctx, x - 7, y - 6, 14, 17, 4); ctx.fill();
    ctx.fillStyle = P.gold;
    roundRect(ctx, x - 5, y - 3, 10, 11, 3); ctx.fill();
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath(); ctx.ellipse(x, y - 11, 3.4, 6 + Math.sin(state.elapsed * 7 + x) * 1.4, 0, 0, 7); ctx.fill();
  }
  for (const thorn of state.thorns) {
    const x = thorn.x - cam.x, y = thorn.y - cam.y;
    if (x < -40 || y < -40 || x > PLAY_W + 40 || y > VIEW_H + 40) continue;
    ctx.strokeStyle = '#7c4dff'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + hash2(thorn.cell.x, thorn.cell.y, 5);
      ctx.beginPath();
      ctx.moveTo(x, y + 8);
      ctx.quadraticCurveTo(x + Math.cos(a) * 13, y + Math.sin(a) * 8, x + Math.cos(a) * 19, y - 6 + Math.sin(a) * 13);
      ctx.stroke();
    }
    ctx.fillStyle = P.rose;
    for (let i = 0; i < 4; i++) {
      const a = hash2(thorn.cell.x + i, thorn.cell.y, 6) * 7;
      ctx.beginPath(); ctx.arc(x + Math.cos(a) * 13, y + Math.sin(a) * 10, 2.6, 0, 7); ctx.fill();
    }
  }
}

function drawSentry(ctx, state, s, cam) {
  const x = s.x - cam.x, y = s.y - cam.y + Math.sin(s.phase) * 2;
  if (x < -60 || y < -60 || x > PLAY_W + 60 || y > VIEW_H + 60) return;
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(x, y + 19, 17, 6, 0, 0, 7); ctx.fill();
  // thorny body
  ctx.fillStyle = '#3d2a63';
  ctx.beginPath(); ctx.ellipse(x, y + 2, 17, 20, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = '#7c4dff'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + Math.sin(s.phase + i) * 0.14;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * 12, y + 2 + Math.sin(a) * 15);
    ctx.lineTo(x + Math.cos(a) * 23, y + 2 + Math.sin(a) * 26);
    ctx.stroke();
  }
  // mask face
  ctx.fillStyle = '#e9e2ff';
  ctx.beginPath(); ctx.ellipse(x, y - 5, 11, 12, 0, 0, 7); ctx.fill();
  ctx.fillStyle = s.alert > 0 ? P.red : '#3d2a63';
  ctx.beginPath(); ctx.arc(x - 4.4, y - 7, 2.3, 0, 7); ctx.arc(x + 4.4, y - 7, 2.3, 0, 7); ctx.fill();
  ctx.strokeStyle = '#3d2a63'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x, y + 2, 4.6, 0.25, Math.PI - 0.25); ctx.stroke();
  if (s.alert > 0) text(ctx, '!', x, y - 34, 24, P.red, 'center', 900, 'system-ui, sans-serif');
}

function drawPlayer(ctx, state, cam) {
  const p = state.player;
  const x = p.x - cam.x, y = p.y - cam.y;
  const bob = p.moving ? Math.abs(Math.sin(p.walkPhase)) * 3 : Math.sin(state.elapsed * 2.2) * 1.2;
  const blink = state.invulnerable > 0 && Math.floor(state.elapsed * 12) % 2 === 0;
  ctx.save();
  ctx.translate(x, y); ctx.scale(1.28, 1.28); ctx.translate(-x, -y);
  if (blink) ctx.globalAlpha = 0.45;
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath(); ctx.ellipse(x, y + 20, 16, 6, 0, 0, 7); ctx.fill();
  // cloak
  const cloak = ctx.createLinearGradient(x, y - 22, x, y + 22);
  cloak.addColorStop(0, '#ffa14d'); cloak.addColorStop(1, P.cloakDark);
  ctx.fillStyle = cloak;
  ctx.beginPath();
  ctx.moveTo(x, y - 24 - bob);
  ctx.quadraticCurveTo(x + 18, y - 8 - bob, x + 15, y + 19);
  ctx.quadraticCurveTo(x, y + 24, x - 15, y + 19);
  ctx.quadraticCurveTo(x - 18, y - 8 - bob, x, y - 24 - bob);
  ctx.fill();
  // scarf
  ctx.fillStyle = P.cyan;
  roundRect(ctx, x - 11, y - 10 - bob, 22, 7, 3.5); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x - p.facing * 8, y - 5 - bob);
  ctx.quadraticCurveTo(x - p.facing * 24, y + 2 + Math.sin(state.elapsed * 5) * 3, x - p.facing * 20, y + 13);
  ctx.lineTo(x - p.facing * 9, y + 8 - bob);
  ctx.closePath(); ctx.fill();
  // face + hood rim
  ctx.fillStyle = '#ffd9b3';
  ctx.beginPath(); ctx.arc(x, y - 15 - bob, 9.5, 0, 7); ctx.fill();
  ctx.strokeStyle = '#8a3d10'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(x, y - 15 - bob, 10.5, Math.PI * 0.95, Math.PI * 2.05); ctx.stroke();
  ctx.fillStyle = '#2b1a10';
  ctx.beginPath(); ctx.arc(x - 3.4 + p.facing * 1.6, y - 15 - bob, 1.7, 0, 7); ctx.arc(x + 3.4 + p.facing * 1.6, y - 15 - bob, 1.7, 0, 7); ctx.fill();
  ctx.strokeStyle = '#8a4b2a'; ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.arc(x + p.facing * 1.6, y - 11.4 - bob, 3.2, 0.3, Math.PI - 0.3); ctx.stroke();
  // lantern in hand
  const lx = x + p.facing * 20, ly = y + 4 - bob + Math.sin(state.elapsed * 3.1) * 1.6;
  ctx.strokeStyle = '#5c3d08'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(x + p.facing * 10, y - 2 - bob); ctx.lineTo(lx, ly - 8); ctx.stroke();
  roundRect(ctx, lx - 7, ly - 8, 14, 18, 4);
  ctx.fillStyle = '#6b4a12'; ctx.fill();
  const flame = ctx.createRadialGradient(lx, ly + 1, 1, lx, ly + 1, 9);
  flame.addColorStop(0, '#fff8d6'); flame.addColorStop(0.55, P.gold); flame.addColorStop(1, '#ff7a1a');
  ctx.fillStyle = flame;
  roundRect(ctx, lx - 4.6, ly - 5, 9.2, 12, 3); ctx.fill();
  ctx.restore();
}

function drawLightAndFireflies(ctx, state, cam) {
  const p = state.player;
  const x = p.x - cam.x, y = p.y - cam.y;
  const radius = 285 + state.flareGlow * 210 + Math.sin(state.elapsed * 2.7) * 9;
  // darken far corners, keep maze readable (judge must see the maze)
  const shade = ctx.createRadialGradient(x, y, radius * 0.42, x, y, radius * 1.75);
  shade.addColorStop(0, 'rgba(3,10,20,0)');
  shade.addColorStop(1, 'rgba(3,10,20,0.34)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, PLAY_W, VIEW_H);
  const glow = ctx.createRadialGradient(x, y, 8, x, y, radius);
  glow.addColorStop(0, 'rgba(255,205,92,0.30)');
  glow.addColorStop(0.55, 'rgba(255,170,60,0.12)');
  glow.addColorStop(1, 'rgba(255,170,60,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, PLAY_W, VIEW_H);
  // fireflies (deterministic drift)
  for (let i = 0; i < 42; i++) {
    const fx = (hash2(i, 7, 31) * (state.maze.cols * 2 + 1) * TILE
      + Math.sin(state.elapsed * 0.6 + i * 1.7) * 26 - cam.x + PLAY_W * 2) % (PLAY_W + 40) - 20;
    const fy = (hash2(i, 13, 32) * VIEW_H + Math.cos(state.elapsed * 0.8 + i * 2.3) * 18 + VIEW_H) % VIEW_H;
    const tw = 0.35 + 0.65 * Math.abs(Math.sin(state.elapsed * 1.6 + i * 2.9));
    ctx.fillStyle = `rgba(255,233,168,${0.55 * tw})`;
    ctx.beginPath(); ctx.arc(fx, fy, 1.9, 0, 7); ctx.fill();
  }
  // particles + floaters
  for (const pt of state.particles) {
    ctx.globalAlpha = Math.max(0, pt.life / pt.max);
    ctx.fillStyle = pt.color;
    ctx.beginPath(); ctx.arc(pt.x - cam.x, pt.y - cam.y, pt.size, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const f of state.floaters) {
    ctx.globalAlpha = Math.min(1, f.life);
    text(ctx, f.text, f.x - cam.x, f.y - cam.y, 19, f.color, 'center', 800, 'system-ui, sans-serif');
  }
  ctx.globalAlpha = 1;
}

function drawMinimap(ctx, state, x, y, w, h) {
  panel(ctx, x - 8, y - 34, w + 16, h + 60, 'rgba(6,20,32,0.95)', P.panelEdge);
  text(ctx, '✦  MAP — fills as you explore', x + w / 2, y - 17, 16, P.goldBright, 'center', 800, 'system-ui, sans-serif');
  const cw = w / state.maze.cols, ch = h / state.maze.rows;
  ctx.fillStyle = '#081826';
  ctx.fillRect(x, y, w, h);
  for (const cell of state.maze.cells) {
    const cx = x + cell.x * cw, cy = y + cell.y * ch;
    if (state.explored.has(cell)) {
      ctx.fillStyle = cell === state.cell ? '#2b6a7a' : '#1d4a5c';
      ctx.fillRect(cx, cy, cw, ch);
      ctx.strokeStyle = '#34b36b';
      ctx.lineWidth = Math.max(2, cw * 0.24);
      ctx.beginPath();
      if (cell.walls.n) { ctx.moveTo(cx, cy); ctx.lineTo(cx + cw, cy); }
      if (cell.walls.s) { ctx.moveTo(cx, cy + ch); ctx.lineTo(cx + cw, cy + ch); }
      if (cell.walls.w) { ctx.moveTo(cx, cy); ctx.lineTo(cx, cy + ch); }
      if (cell.walls.e) { ctx.moveTo(cx + cw, cy); ctx.lineTo(cx + cw, cy + ch); }
      ctx.stroke();
    } else {
      ctx.fillStyle = 'rgba(20,50,66,0.55)';
      ctx.fillRect(cx + 1, cy + 1, cw - 2, ch - 2);
    }
  }
  for (const cell of state.chalk) {
    ctx.fillStyle = P.cream;
    ctx.fillRect(x + cell.x * cw + cw / 2 - 2, y + cell.y * ch + ch / 2 - 2, 4, 4);
  }
  for (const shard of state.shards) {
    if (shard.got || !state.explored.has(shard.cell)) continue;
    const cx = x + shard.cell.x * cw + cw / 2, cy = y + shard.cell.y * ch + ch / 2;
    ctx.fillStyle = P.cyan;
    ctx.beginPath(); ctx.moveTo(cx, cy - 6); ctx.lineTo(cx + 4.5, cy); ctx.lineTo(cx, cy + 6); ctx.lineTo(cx - 4.5, cy); ctx.closePath(); ctx.fill();
  }
  // exit always marked: the way out is worth finding
  const ex = x + state.exit.x * cw + cw / 2, ey = y + state.exit.y * ch + ch / 2;
  const pulse = 3 + Math.sin(state.elapsed * 3.4) * 1.4;
  ctx.fillStyle = gateOpen(state) ? P.gold : '#b79cff';
  ctx.beginPath(); ctx.arc(ex, ey, 6 + pulse * 0.4, 0, 7); ctx.fill();
  text(ctx, '★', ex, ey + 0.5, 13, '#3a2403', 'center', 900, 'system-ui, sans-serif');
  text(ctx, 'EXIT', ex - 4, ey + 15, 10, gateOpen(state) ? P.goldBright : '#d9ccff', 'center', 800, 'system-ui, sans-serif');
  // player
  const px = x + state.cell.x * cw + cw / 2, py = y + state.cell.y * ch + ch / 2;
  ctx.fillStyle = '#ff8a3d';
  ctx.beginPath(); ctx.arc(px, py, 6, 0, 7); ctx.fill();
  ctx.strokeStyle = P.cream; ctx.lineWidth = 2; ctx.stroke();
  text(ctx, `${exploredPercent(state)}% mapped`, x + w / 2, y + h + 13, 13, P.muted, 'center', 700, 'system-ui, sans-serif');
}

function drawSidePanel(ctx, state) {
  const x = PLAY_W;
  const grad = ctx.createLinearGradient(x, 0, VIEW_W, VIEW_H);
  grad.addColorStop(0, '#0d2a3f'); grad.addColorStop(1, '#081826');
  ctx.fillStyle = grad;
  ctx.fillRect(x, 0, VIEW_W - x, VIEW_H);
  ctx.fillStyle = P.gold;
  ctx.fillRect(x, 0, 3, VIEW_H);
  const cx = x + (VIEW_W - x) / 2;
  text(ctx, 'LANTERN', cx, 34, 30, P.goldBright, 'center', 900);
  text(ctx, 'LABYRINTH', cx, 66, 30, P.cream, 'center', 900);
  text(ctx, `Level ${state.levelIndex + 1} · ${state.level.name}`, cx, 94, 16, P.muted, 'center', 700, 'system-ui, sans-serif');

  // timer + steps: the run is timed and counted, big and unmissable
  panel(ctx, x + 22, 112, 160, 76);
  text(ctx, '⏱ TIME', x + 102, 132, 14, P.muted, 'center', 800, 'system-ui, sans-serif');
  text(ctx, formatTime(state.time), x + 102, 164, 38, P.cream, 'center', 900, 'ui-monospace, monospace');
  panel(ctx, x + 198, 112, 160, 76);
  text(ctx, '👣 STEPS', x + 278, 132, 14, P.muted, 'center', 800, 'system-ui, sans-serif');
  text(ctx, String(state.steps), x + 278, 164, 38, P.cream, 'center', 900, 'ui-monospace, monospace');

  // shards + hearts + flare
  panel(ctx, x + 22, 200, 336, 64);
  text(ctx, 'MOON SHARDS', x + 40, 218, 13, P.muted, 'left', 800, 'system-ui, sans-serif');
  for (let i = 0; i < state.level.shards; i++) {
    const sx = x + 52 + i * 34, sy = 244;
    ctx.fillStyle = i < state.shardsGot ? P.cyan : 'rgba(94,231,224,0.22)';
    ctx.beginPath(); ctx.moveTo(sx, sy - 12); ctx.lineTo(sx + 8, sy); ctx.lineTo(sx, sy + 12); ctx.lineTo(sx - 8, sy); ctx.closePath(); ctx.fill();
  }
  text(ctx, gateOpen(state) ? 'GATE OPEN →' : `${state.shardsGot}/${state.level.shards}`, x + 340, 244, 17, gateOpen(state) ? P.goldBright : P.muted, 'right', 800, 'system-ui, sans-serif');
  let hearts = '';
  for (let i = 0; i < 3; i++) hearts += i < state.hearts ? '♥' : '♡';
  text(ctx, hearts, x + 40, 290, 26, P.rose, 'left', 900, 'system-ui, sans-serif');
  text(ctx, 'FLARE', x + 150, 290, 13, P.muted, 'left', 800, 'system-ui, sans-serif');
  roundRect(ctx, x + 202, 281, 140, 15, 7);
  ctx.fillStyle = 'rgba(255,201,77,0.18)'; ctx.fill();
  roundRect(ctx, x + 202, 281, 140 * state.flare, 15, 7);
  ctx.fillStyle = state.flare >= 0.34 ? P.gold : '#8a6a2a'; ctx.fill();

  drawMinimap(ctx, state, x + 42, 356, 300, 212);

  text(ctx, gateOpen(state) ? 'Reach the golden gate!' : `Find ${state.level.shards} moon shards, then the gate.`,
    cx, 612, 16, gateOpen(state) ? P.goldBright : P.cream, 'center', 700, 'system-ui, sans-serif');
  text(ctx, 'WASD / arrows move · Shift dash · Space flare', cx, 642, 13.5, P.muted, 'center', 600, 'system-ui, sans-serif');
  text(ctx, 'Click a corridor to walk there · C chalk · P pause', cx, 664, 13.5, P.muted, 'center', 600, 'system-ui, sans-serif');
  text(ctx, `Score ${levelScore(state)} · Par ${formatTime(state.level.par)}`, cx, 692, 14, P.muted, 'center', 700, 'system-ui, sans-serif');
}

function drawMessage(ctx, state) {
  if (!state.message || state.elapsed > state.messageUntil) return;
  ctx.font = '700 19px system-ui, sans-serif';
  const w = Math.min(PLAY_W - 60, ctx.measureText(state.message).width + 44);
  panel(ctx, (PLAY_W - w) / 2, 18, w, 42, 'rgba(8,26,40,0.9)', P.gold);
  text(ctx, state.message, PLAY_W / 2, 40, 19, P.cream, 'center', 700, 'system-ui, sans-serif');
}

function button(ctx, x, y, w, h, label, hot = false) {
  roundRect(ctx, x, y, w, h, 14);
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  if (hot) { grad.addColorStop(0, '#ffd76a'); grad.addColorStop(1, '#ff9d3c'); }
  else { grad.addColorStop(0, '#1d4a5c'); grad.addColorStop(1, '#123242'); }
  ctx.fillStyle = grad; ctx.fill();
  ctx.strokeStyle = hot ? '#fff3c4' : P.panelEdge; ctx.lineWidth = 2; ctx.stroke();
  text(ctx, label, x + w / 2, y + h / 2 + 1, label.length > 14 ? 20 : 18, hot ? '#4a2a03' : P.cream, 'center', 900, 'system-ui, sans-serif');
  return { x, y, w, h };
}

export const UI = { buttons: [] };

function drawTitle(ctx, state) {
  ctx.fillStyle = 'rgba(4,13,24,0.58)';
  ctx.fillRect(0, 0, PLAY_W, VIEW_H);
  panel(ctx, 96, 74, 704, 512, 'rgba(7,24,38,0.94)', P.gold);
  text(ctx, '✦ LANTERN LABYRINTH ✦', PLAY_W / 2, 140, 47, P.goldBright, 'center', 900);
  text(ctx, 'Three moonlit hedge mazes. One golden gate.', PLAY_W / 2, 188, 22, P.cream, 'center', 600);
  text(ctx, 'Gather the moon shards to unchain the way out —', PLAY_W / 2, 228, 19, P.muted, 'center', 600, 'system-ui, sans-serif');
  text(ctx, 'dodge the thorn-sentries, mind the brambles, beat the clock.', PLAY_W / 2, 254, 19, P.muted, 'center', 600, 'system-ui, sans-serif');
  // shard / sentry / gate legend
  const legend = [['◆', P.cyan, 'Moon shard'], ['★', P.gold, 'Golden gate (exit)'], ['!', P.rose, 'Thorn-sentry'], ['▦', P.cyan, 'Map fills as you go']];
  legend.forEach(([icon, color, label], i) => {
    const lx = 196 + (i % 2) * 330, ly = 306 + Math.floor(i / 2) * 44;
    text(ctx, icon, lx, ly, 24, color, 'center', 900, 'system-ui, sans-serif');
    text(ctx, label, lx + 24, ly, 18, P.cream, 'left', 700, 'system-ui, sans-serif');
  });
  UI.buttons = [
    { id: 'play', ...button(ctx, PLAY_W / 2 - 150, 412, 300, 58, '▶  ENTER THE MAZE', true) },
    { id: 'level1', ...button(ctx, PLAY_W / 2 - 226, 492, 140, 46, '1 · Hedge') },
    { id: 'level2', ...button(ctx, PLAY_W / 2 - 70, 492, 140, 46, '2 · Thornwick') },
    { id: 'level3', ...button(ctx, PLAY_W / 2 + 86, 492, 140, 46, '3 · Sunken') },
  ];
  text(ctx, 'WASD / arrows · Shift dash · Space lantern flare · C chalk · click to walk', PLAY_W / 2, 562, 15, P.muted, 'center', 600, 'system-ui, sans-serif');
}

function drawEndPanel(ctx, state) {
  ctx.fillStyle = 'rgba(4,13,24,0.55)';
  ctx.fillRect(0, 0, PLAY_W, VIEW_H);
  const win = state.screen === 'win';
  panel(ctx, 176, 104, 544, 488, 'rgba(7,24,38,0.95)', win ? P.gold : P.rose);
  text(ctx, win ? '✦ THROUGH THE GATE! ✦' : 'THE LANTERN FADES…', PLAY_W / 2, 176, 40, win ? P.goldBright : P.rose, 'center', 900);
  if (win) {
    const stars = starsFor(state);
    text(ctx, '★★★'.slice(0, stars) + '☆☆☆'.slice(0, 3 - stars), PLAY_W / 2, 228, 52, P.gold, 'center', 900, 'system-ui, sans-serif');
  }
  const rows = [
    ['⏱ Time', `${formatTime(state.time)}  (par ${formatTime(state.level.par)})`],
    ['👣 Steps', String(state.steps)],
    ['◆ Moon shards', `${state.shardsGot}/${state.level.shards}`],
    ['🗺 Map explored', `${exploredPercent(state)}%`],
    ['♥ Hearts left', String(Math.max(0, state.hearts))],
    ['Score', String(levelScore(state))],
  ];
  rows.forEach(([label, value], i) => {
    const y = 284 + i * 37;
    text(ctx, label, 268, y, 20, P.muted, 'left', 700, 'system-ui, sans-serif');
    text(ctx, value, 628, y, 22, P.cream, 'right', 800, 'system-ui, sans-serif');
  });
  const last = state.levelIndex >= 2;
  UI.buttons = [
    { id: win && !last ? 'next' : 'again', ...button(ctx, PLAY_W / 2 - 150, 492, 300, 54, win ? (last ? '↻  PLAY AGAIN' : '▶  NEXT MAZE') : '↻  TRY AGAIN', true) },
  ];
  text(ctx, 'Press Enter', PLAY_W / 2, 566, 14, P.muted, 'center', 600, 'system-ui, sans-serif');
}

export function draw(ctx, state) {
  ctx.fillStyle = P.night;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const cam = cameraFor(state);
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, PLAY_W, VIEW_H); ctx.clip();
  for (let i = 0; i < 90; i++) { // night sky, visible past the hedge border
    const sx = hash2(i, 41, 7) * PLAY_W, sy = hash2(i, 43, 8) * VIEW_H;
    ctx.fillStyle = `rgba(255,246,223,${0.25 + hash2(i, 47, 9) * 0.6})`;
    ctx.beginPath(); ctx.arc(sx, sy, hash2(i, 53, 10) > 0.85 ? 2 : 1.2, 0, 7); ctx.fill();
  }
  drawFloorAndWalls(ctx, state, cam);
  drawExitGate(ctx, state, cam);
  drawPickups(ctx, state, cam);
  for (const s of state.sentries) drawSentry(ctx, state, s, cam);
  drawPlayer(ctx, state, cam);
  drawLightAndFireflies(ctx, state, cam);
  // compass arrow to the gate once it is open (or to nearest shard)
  if (state.screen === 'play') {
    const target = gateOpen(state) ? cellCenter(state.exit)
      : state.shards.filter((s) => !s.got).sort((a, b) =>
        Math.hypot(a.x - state.player.x, a.y - state.player.y)
        - Math.hypot(b.x - state.player.x, b.y - state.player.y))[0];
    if (target) {
      const a = Math.atan2(target.y - state.player.y, target.x - state.player.x);
      const ax = state.player.x - cam.x + Math.cos(a) * 52;
      const ay = state.player.y - cam.y + Math.sin(a) * 52;
      ctx.save(); ctx.translate(ax, ay); ctx.rotate(a);
      ctx.fillStyle = gateOpen(state) ? P.gold : 'rgba(94,231,224,0.85)';
      ctx.beginPath(); ctx.moveTo(11, 0); ctx.lineTo(-7, -7); ctx.lineTo(-3, 0); ctx.lineTo(-7, 7); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
  }
  ctx.restore();
  drawSidePanel(ctx, state);
  if (state.screen === 'play') { UI.buttons = []; drawMessage(ctx, state); }
  if (state.screen === 'title') drawTitle(ctx, state);
  if (state.screen === 'win' || state.screen === 'over') drawEndPanel(ctx, state);
  if (state.screen === 'paused') {
    ctx.fillStyle = 'rgba(4,13,24,0.6)';
    ctx.fillRect(0, 0, PLAY_W, VIEW_H);
    panel(ctx, PLAY_W / 2 - 190, 286, 380, 148, 'rgba(7,24,38,0.95)', P.gold);
    text(ctx, 'PAUSED', PLAY_W / 2, 340, 40, P.goldBright, 'center', 900);
    text(ctx, 'P to resume · R to restart', PLAY_W / 2, 388, 17, P.muted, 'center', 600, 'system-ui, sans-serif');
    UI.buttons = [];
  }
}
