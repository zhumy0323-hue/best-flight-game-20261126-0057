// Drawing only: the plane's state and the current screen in, pixels out.
// A chase camera sits behind the plane and looks along its nose; the valley
// below is a projected grid of ground cells, the sky is a dawn gradient with
// a low sun and two ridge lines, and the plane itself is drawn in screen
// space at its projected place, banking with the roll. Text that holds a
// number is rebuilt only when the number changes, so a frame allocates nothing.

import {
  CLOUDS, COURSE, FOV, PALETTE, RUNWAY, SUN_AZIMUTH, SUN_ELEVATION,
  VIEW, VIEW_DISTANCE, WATER_LEVEL,
} from './config.js';
import { createRandom, noise2 } from './random.js';
import { fieldShade, heightAt, ridgeHeight } from './terrain.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const ROWS = 120;
const COLS = 48;
const HORIZON_Y = VIEW.height * 0.52;
const FOCAL = (VIEW.height / 2) / Math.tan((FOV / 2) * Math.PI / 180);
const HALF_HFOV = Math.atan(Math.tan((FOV / 2) * Math.PI / 180) * (VIEW.width / VIEW.height));

const rgbCache = new Map();
function rgb(hex) {
  let c = rgbCache.get(hex);
  if (!c) {
    // Colours come back from mixHex as `rgb(r,g,b)` strings as well as `#rrggbb`
    // hex, and a mix of a mix must still parse: handle both spellings.
    if (hex.startsWith('rgb(')) {
      c = hex.slice(4, -1).split(',').map(Number);
    } else {
      c = [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
    }
    rgbCache.set(hex, c);
  }
  return c;
}
function mixHex(a, b, t) {
  const ca = rgb(a);
  const cb = rgb(b);
  const r = Math.round(ca[0] + (cb[0] - ca[0]) * t);
  const g = Math.round(ca[1] + (cb[1] - ca[1]) * t);
  const bl = Math.round(ca[2] + (cb[2] - ca[2]) * t);
  return `rgb(${r},${g},${bl})`;
}

function cachedLabel(prefix) {
  let value = null;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const altLabel = cachedLabel('ALT ');
  const spdLabel = cachedLabel('SPD ');
  const hdgLabel = cachedLabel('HDG ');
  const scoreLabel = cachedLabel('SCORE ');
  const ringLabel = cachedLabel('RINGS ');
  const fuelLabel = cachedLabel('FUEL ');

  // Clouds live in world space around the plane and are recycled ahead.
  const cloudRandom = createRandom(20261127);
  const clouds = [];
  for (let i = 0; i < CLOUDS.count; i += 1) {
    clouds.push({
      x: (cloudRandom() - 0.5) * 2 * CLOUDS.range,
      y: CLOUDS.minY + cloudRandom() * (CLOUDS.maxY - CLOUDS.minY),
      z: (cloudRandom() - 0.5) * 2 * CLOUDS.range,
      r: CLOUDS.minR + cloudRandom() * (CLOUDS.maxR - CLOUDS.minR),
      puffs: 3 + Math.floor(cloudRandom() * 3),
      seed: cloudRandom() * 100,
    });
  }

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / VIEW.width, height / VIEW.height);
    view.x = (width - VIEW.width * view.scale) / 2;
    view.y = (height - VIEW.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align, glow) {
    if (!fonts.has(size)) fonts.set(size, `600 ${size}px ${'system-ui, -apple-system, "Segoe UI", sans-serif'}`);
    context.font = fonts.get(size);
    context.fillStyle = color;
    context.textAlign = align;
    if (glow) {
      context.shadowColor = color;
      context.shadowBlur = 10;
    }
    context.fillText(value, x, y);
    context.shadowBlur = 0;
  }

  /** Camera basis from the plane: forward, right and up unit vectors. */
  function cameraBasis(state) {
    const h = state.heading;
    const p = state.pitch;
    const cp = Math.cos(p);
    const fwd = { x: Math.sin(h) * cp, y: Math.sin(p), z: Math.cos(h) * cp };
    const right = { x: Math.cos(h), y: 0, z: -Math.sin(h) };
    const up = { x: -Math.sin(h) * Math.sin(p), y: cp, z: -Math.cos(h) * Math.sin(p) };
    return { fwd, right, up };
  }

  /** Project a world point into logical screen space; null when behind the camera. */
  function project(cam, basis, px, py, pz) {
    const dx = px - cam.x;
    const dy = py - cam.y;
    const dz = pz - cam.z;
    const cz = dx * basis.fwd.x + dy * basis.fwd.y + dz * basis.fwd.z;
    if (cz < 0.5) return null;
    const cx = dx * basis.right.x + dy * basis.right.y + dz * basis.right.z;
    const cy = dx * basis.up.x + dy * basis.up.y + dz * basis.up.z;
    return { x: VIEW.width / 2 + (cx / cz) * FOCAL, y: HORIZON_Y - (cy / cz) * FOCAL, d: cz };
  }

  function drawSky(state, basis) {
    // The gradient hangs off the horizon, so it follows the nose up and down.
    const horizonScreen = HORIZON_Y + Math.tan(state.pitch) * FOCAL;
    const grad = context.createLinearGradient(0, horizonScreen - 420, 0, horizonScreen + 360);
    grad.addColorStop(0, PALETTE.skyTop);
    grad.addColorStop(0.55, PALETTE.skyMid);
    grad.addColorStop(0.75, PALETTE.skyLow);
    grad.addColorStop(0.86, PALETTE.haze);
    grad.addColorStop(1, PALETTE.haze);
    context.fillStyle = grad;
    context.fillRect(0, 0, VIEW.width, VIEW.height);
    // The low eastern sun, glowing through the haze.
    const el = SUN_ELEVATION;
    const sunDir = {
      x: Math.sin(SUN_AZIMUTH) * Math.cos(el),
      y: Math.sin(el),
      z: Math.cos(SUN_AZIMUTH) * Math.cos(el),
    };
    const cz = sunDir.x * basis.fwd.x + sunDir.y * basis.fwd.y + sunDir.z * basis.fwd.z;
    if (cz > 0.05) {
      const cx = sunDir.x * basis.right.x + sunDir.y * basis.right.y + sunDir.z * basis.right.z;
      const cy = sunDir.x * basis.up.x + sunDir.y * basis.up.y + sunDir.z * basis.up.z;
      const sx = VIEW.width / 2 + (cx / cz) * FOCAL;
      const sy = HORIZON_Y - (cy / cz) * FOCAL;
      const glow = context.createRadialGradient(sx, sy, 4, sx, sy, 180);
      glow.addColorStop(0, 'rgba(255, 236, 180, 0.95)');
      glow.addColorStop(0.25, 'rgba(255, 179, 71, 0.55)');
      glow.addColorStop(1, 'rgba(255, 179, 71, 0)');
      context.fillStyle = glow;
      context.beginPath();
      context.arc(sx, sy, 180, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = PALETTE.sunCore;
      context.beginPath();
      context.arc(sx, sy, 26, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawRidge(state, color, heightScale, yScale) {
    // A ridge sits at the horizon, so it rides up and down with the pitch.
    const horizonScreen = HORIZON_Y + Math.tan(state.pitch) * FOCAL;
    context.fillStyle = color;
    context.beginPath();
    context.moveTo(0, horizonScreen + 2);
    for (let sx = 0; sx <= VIEW.width; sx += 16) {
      const az = state.heading + ((sx / VIEW.width) - 0.5) * 2 * HALF_HFOV;
      const h = ridgeHeight(az) * heightScale * yScale;
      context.lineTo(sx, horizonScreen - h);
    }
    context.lineTo(VIEW.width, horizonScreen + 2);
    context.closePath();
    context.fill();
  }

  /** The colour of one ground cell, hazed with distance. The runway is not
   * a cell colour: it is drawn later as one smooth strip, so its edges never
   * stair-step with the grid. */
  function cellColor(x, z, h, dist) {
    let color;
    if (h < WATER_LEVEL) {
      color = mixHex(PALETTE.waterDeep, PALETTE.water, Math.min(1, (WATER_LEVEL - h) / 3));
    } else {
      const shade = fieldShade(x, z);
      if (shade < 0.42) color = PALETTE.grassA;
      else if (shade < 0.68) color = PALETTE.grassB;
      else if (shade < 0.90) color = PALETTE.grassC;
      else if (shade < 0.97) color = PALETTE.fieldGold;
      else color = PALETTE.fieldBrown;
      // Fine-scale mottling, so a single big field cell never reads as one flat sheet.
      const mottle = (noise2(x * 0.045 + 9, z * 0.045 + 4) - 0.5) * 0.5;
      color = mottle >= 0 ? mixHex(color, '#ffffff', mottle * 0.5) : mixHex(color, '#1c2b12', -mottle * 0.8);
      // High ground is one solid colour per height: patchwork up there
      // reads as a wireframe, not a hillside.
      if (h > 30) color = mixHex(PALETTE.hill, PALETTE.rock, Math.min(1, (h - 30) / 80));
      if (h > 60) color = mixHex(color, PALETTE.ridgeNear, Math.min(0.7, (h - 60) / 70));
    }
    const haze = Math.min(0.35, dist / 1700);
    return mixHex(color, PALETTE.haze, haze);
  }

  function drawTerrain(state, cam, basis) {
    // Rows of constant camera depth. The screen position of a ground point
    // accounts for the camera pitch: its depth grows when the ground drops
    // away ahead of a climbing nose. Rows are painted far to near, so a
    // near hill never loses to a far one drawn over it.
    const spread = Math.tan(HALF_HFOV) * 1.12;
    const sinP = Math.sin(state.pitch);
    const cosP = Math.cos(state.pitch);
    // The level forward (heading only): rows are level lines at horizontal
    // distance d, and the pitch enters only through the projection below.
    const sh = Math.sin(state.heading);
    const ch = Math.cos(state.heading);
    const rows = [];
    for (let row = 0; row < ROWS; row += 1) {
      const d = 2 * Math.pow(1.058, row);
      if (d > VIEW_DISTANCE) break;
      const w = d * spread;
      const pts = [];
      for (let col = 0; col <= COLS; col += 1) {
        const cx = -w + (2 * w * col) / COLS;
        const wx = cam.x + basis.right.x * cx + sh * d;
        const wz = cam.z + basis.right.z * cx + ch * d;
        const wy = heightAt(wx, wz);
        const dy = wy - cam.y;
        // The rows are level lines at horizontal distance d; the pitch turns
        // them into camera depth and height this way, so the horizon drops
        // when the nose rises, as a real camera's does.
        const cz = d * cosP + dy * sinP;
        const cy = -d * sinP + dy * cosP;
        const sx = VIEW.width / 2 + (cx / Math.max(1, cz)) * FOCAL;
        const sy = HORIZON_Y - (cy / Math.max(1, cz)) * FOCAL;
        pts.push({ sx, sy, x: wx, z: wz, h: wy, d });
      }
      rows.push(pts);
    }
    for (let row = rows.length - 1; row > 0; row -= 1) {
      const prevRow = rows[row - 1];
      const pts = rows[row];
      const d = pts[0].d;
      for (let col = 0; col < COLS; col += 1) {
        const a = prevRow[col];
        const b = prevRow[col + 1];
        const c = pts[col + 1];
        const e = pts[col];
        const midX = (a.x + b.x + c.x + e.x) / 4;
        const midZ = (a.z + b.z + c.z + e.z) / 4;
        const midH = (a.h + b.h + c.h + e.h) / 4;
        context.fillStyle = cellColor(midX, midZ, midH, d);
        context.beginPath();
        context.moveTo(a.sx, a.sy);
        context.lineTo(b.sx, b.sy);
        context.lineTo(c.sx, c.sy);
        context.lineTo(e.sx, e.sy);
        context.closePath();
        context.fill();
      }
    }
  }

  /** The runway as one smooth strip: sampled every 10 m along its length
   * and projected, so its edges are straight lines instead of the grid's
   * staircase, with dashed centreline. The grid underneath stays grass. */
  function drawRunway(cam, basis) {
    const zStart = Math.max(0, Math.floor((cam.z - 60) / 10) * 10);
    let prev = null;
    for (let z = zStart; z <= RUNWAY.zMax; z += 10) {
      const left = project(cam, basis, -RUNWAY.halfWidth, 3, z);
      const right = project(cam, basis, RUNWAY.halfWidth, 3, z);
      if (!left || !right) {
        prev = null;
        continue;
      }
      if (prev) {
        const haze = Math.min(0.35, left.d / 1700);
        context.fillStyle = mixHex(PALETTE.runway, PALETTE.haze, haze);
        context.beginPath();
        context.moveTo(prev.left.x, prev.left.y);
        context.lineTo(prev.right.x, prev.right.y);
        context.lineTo(right.x, right.y);
        context.lineTo(left.x, left.y);
        context.closePath();
        context.fill();
        // A dashed centreline: 13 m of paint, 13 m of asphalt, repeating.
        // Dashes nearer than 40 m would fill the screen, so they start there.
        if (Math.floor(z / 26) % 2 === 0 && left.d > 40) {
          const cl = project(cam, basis, -1.2, 3.05, z);
          const cr = project(cam, basis, 1.2, 3.05, z);
          const pl = project(cam, basis, -1.2, 3.05, prev.z);
          const pr = project(cam, basis, 1.2, 3.05, prev.z);
          if (cl && cr && pl && pr) {
            context.fillStyle = mixHex(PALETTE.runwayLine, PALETTE.haze, haze);
            context.beginPath();
            context.moveTo(pl.x, pl.y);
            context.lineTo(pr.x, pr.y);
            context.lineTo(cr.x, cr.y);
            context.lineTo(cl.x, cl.y);
            context.closePath();
            context.fill();
          }
        }
      }
      prev = { left, right, z };
    }
  }

  function drawClouds(state, cam, basis) {
    // Recycle clouds that fell behind the plane to somewhere well ahead,
    // never close enough to fill the screen.
    for (const cloud of clouds) {
      const dx = cloud.x - state.x;
      const dz = cloud.z - state.z;
      const dist2 = dx * dx + dz * dz;
      if (dist2 > CLOUDS.range * CLOUDS.range || dist2 < 600 * 600) {
        const angle = Math.atan2(dx, dz) + (cloudRandom() - 0.5) * 1.2;
        const dist = 900 + cloudRandom() * 1500;
        cloud.x = state.x + Math.sin(angle) * dist;
        cloud.z = state.z + Math.cos(angle) * dist;
        cloud.y = CLOUDS.minY + cloudRandom() * (CLOUDS.maxY - CLOUDS.minY);
      }
    }
    const sorted = clouds.slice().sort((a, b) => {
      const da = (a.x - cam.x) ** 2 + (a.z - cam.z) ** 2;
      const db = (b.x - cam.x) ** 2 + (b.z - cam.z) ** 2;
      return db - da;
    });
    for (const cloud of sorted) {
      const p = project(cam, basis, cloud.x, cloud.y, cloud.z);
      if (!p || p.d > 2600) continue;
      const radius = Math.min(120, (cloud.r / p.d) * FOCAL);
      if (radius < 2 || p.y + radius < -40) continue;
      const alpha = Math.max(0.15, Math.min(0.6, 1 - p.d / 2800));
      context.fillStyle = `rgba(255, 248, 238, ${alpha})`;
      for (let i = 0; i < cloud.puffs; i += 1) {
        const ox = Math.sin(cloud.seed + i * 2.4) * radius * 0.9;
        const oy = Math.cos(cloud.seed + i * 1.7) * radius * 0.28;
        const pr = radius * (0.45 + 0.16 * Math.sin(cloud.seed + i * 3.1));
        context.beginPath();
        context.ellipse(p.x + ox, p.y + oy, pr, pr * 0.55, 0, 0, Math.PI * 2);
        context.fill();
      }
    }
  }

  function drawRings(state, cam, basis) {
    const rings = state.rings;
    for (let i = rings.length - 1; i >= 0; i -= 1) {
      const ring = rings[i];
      if (ring.passed) continue;
      const p = project(cam, basis, ring.x, ring.y, ring.z);
      if (!p || p.d > 1600) continue;
      const isNext = i === state.nextRing;
      const radiusPx = (COURSE.ringRadius / p.d) * FOCAL;
      if (radiusPx < 3) continue;
      // The ring's circle, tilted by its course direction, sampled in 3D.
      const ux = -ring.nz;
      const uz = ring.nx;
      const vy = 1;
      context.beginPath();
      for (let s = 0; s <= 26; s += 1) {
        const a = (s / 26) * Math.PI * 2;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const wx = ring.x + (ux * ca) * COURSE.ringRadius;
        const wy = ring.y + vy * sa * COURSE.ringRadius;
        const wz = ring.z + (uz * ca) * COURSE.ringRadius;
        const q = project(cam, basis, wx, wy, wz);
        if (!q) continue;
        if (s === 0) context.moveTo(q.x, q.y);
        else context.lineTo(q.x, q.y);
      }
      context.closePath();
      const pulse = isNext ? 0.75 + 0.25 * Math.sin(performance.now() / 280) : 0.55;
      context.strokeStyle = isNext ? PALETTE.ring : PALETTE.ringGlow;
      context.globalAlpha = pulse;
      context.lineWidth = Math.max(2, radiusPx * 0.09);
      context.shadowColor = PALETTE.ringGlow;
      context.shadowBlur = 18;
      context.stroke();
      context.shadowBlur = 0;
      context.globalAlpha = 0.1;
      context.fillStyle = PALETTE.ring;
      context.fill();
      context.globalAlpha = 1;
      // A small tag on the next ring so the pilot can read the course.
      if (isNext) {
        text(`${i + 1}`, p.x, p.y - radiusPx - 12, 26, PALETTE.hud, 'center', true);
      }
    }
  }

  /** The plane itself, drawn in screen space at its projected place, banking with the roll. */
  function drawPlane(state, cam, basis, time) {
    const p = project(cam, basis, state.x, state.y, state.z);
    if (!p) return;
    const dist = Math.hypot(state.x - cam.x, state.y - cam.y, state.z - cam.z);
    const scale = FOCAL / Math.max(1, dist);
    const span = 11 * scale;
    const u = span / 240;
    context.save();
    context.translate(p.x, p.y + 6 * u);
    context.rotate(state.roll * 0.85);
    context.scale(u, u);
    // Main wings: broad cream wings with red tips, set just ahead of centre.
    context.fillStyle = PALETTE.planeWing;
    context.beginPath();
    context.moveTo(-120, -2);
    context.lineTo(-104, -24);
    context.lineTo(-20, -18);
    context.lineTo(-20, 8);
    context.lineTo(-104, 16);
    context.closePath();
    context.fill();
    context.beginPath();
    context.moveTo(120, -2);
    context.lineTo(104, -24);
    context.lineTo(20, -18);
    context.lineTo(20, 8);
    context.lineTo(104, 16);
    context.closePath();
    context.fill();
    // Red wingtips.
    context.fillStyle = PALETTE.planeBody;
    context.beginPath();
    context.moveTo(-120, -2);
    context.lineTo(-104, -24);
    context.lineTo(-94, -21);
    context.lineTo(-106, 0);
    context.closePath();
    context.fill();
    context.beginPath();
    context.moveTo(120, -2);
    context.lineTo(104, -24);
    context.lineTo(94, -21);
    context.lineTo(106, 0);
    context.closePath();
    context.fill();
    // Fuselage: short and sturdy, wide at the middle, tapering to the nose.
    const body = context.createLinearGradient(-20, 0, 20, 0);
    body.addColorStop(0, '#a32e28');
    body.addColorStop(0.5, PALETTE.planeBody);
    body.addColorStop(1, '#ef6a5e');
    context.fillStyle = body;
    context.beginPath();
    context.moveTo(-15, 62);
    context.quadraticCurveTo(-21, 8, -14, -40);
    context.quadraticCurveTo(-10, -52, 0, -52);
    context.quadraticCurveTo(10, -52, 14, -40);
    context.quadraticCurveTo(21, 8, 15, 62);
    context.quadraticCurveTo(0, 70, -15, 62);
    context.closePath();
    context.fill();
    // Sunlit spine and the little canopy.
    context.fillStyle = 'rgba(255, 240, 210, 0.5)';
    context.beginPath();
    context.ellipse(0, -18, 4.5, 18, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#33465a';
    context.beginPath();
    context.ellipse(0, -36, 6, 9, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = 'rgba(255, 255, 255, 0.5)';
    context.beginPath();
    context.ellipse(-2, -39, 2, 4, 0, 0, Math.PI * 2);
    context.fill();
    // Horizontal stabiliser and the tail fin with its dawn stripe.
    context.fillStyle = PALETTE.planeWing;
    context.beginPath();
    context.moveTo(-48, 52);
    context.lineTo(-40, 40);
    context.lineTo(-8, 44);
    context.lineTo(-8, 58);
    context.lineTo(-40, 60);
    context.closePath();
    context.fill();
    context.beginPath();
    context.moveTo(48, 52);
    context.lineTo(40, 40);
    context.lineTo(8, 44);
    context.lineTo(8, 58);
    context.lineTo(40, 60);
    context.closePath();
    context.fill();
    context.fillStyle = PALETTE.planeBody;
    context.beginPath();
    context.moveTo(-6, 66);
    context.lineTo(-8, 30);
    context.lineTo(0, 20);
    context.lineTo(8, 30);
    context.lineTo(6, 66);
    context.closePath();
    context.fill();
    context.fillStyle = '#f2ead8';
    context.fillRect(-2, 34, 4, 20);
    // Navigation lights: red left, green right, a blinking white strobe at the tail.
    context.fillStyle = '#ff4d4d';
    context.beginPath();
    context.arc(-118, -4, 3.4, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#54ff7a';
    context.beginPath();
    context.arc(118, -4, 3.4, 0, Math.PI * 2);
    context.fill();
    if (Math.floor(time / 500) % 2 === 0) {
      context.fillStyle = '#ffffff';
      context.shadowColor = '#ffffff';
      context.shadowBlur = 12;
      context.beginPath();
      context.arc(0, 68, 3, 0, Math.PI * 2);
      context.fill();
      context.shadowBlur = 0;
    }
    context.restore();
  }

  function drawArtificialHorizon(state) {
    const cx = 78;
    const cy = VIEW.height - 98;
    const r = 46;
    context.save();
    context.beginPath();
    context.arc(cx, cy, r, 0, Math.PI * 2);
    context.clip();
    context.translate(cx, cy);
    context.rotate(-state.roll);
    const pitchOffset = state.pitch * 90;
    context.fillStyle = '#7fa3c8';
    context.fillRect(-r, -r + pitchOffset - r, r * 2, r * 2);
    context.fillStyle = '#6b4f35';
    context.fillRect(-r, pitchOffset, r * 2, r * 2);
    context.fillStyle = '#f2ead8';
    context.fillRect(-r, pitchOffset - 1.5, r * 2, 3);
    context.restore();
    context.strokeStyle = PALETTE.hud;
    context.lineWidth = 2;
    context.beginPath();
    context.arc(cx, cy, r, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = PALETTE.hud;
    context.beginPath();
    context.arc(cx, cy, 3, 0, Math.PI * 2);
    context.fill();
    text('ATT', cx, cy + r + 20, 15, PALETTE.muted, 'center');
  }

  function drawThrottleBar(state) {
    const x = VIEW.width - 64;
    const y0 = VIEW.height - 212;
    const h = 120;
    context.fillStyle = 'rgba(10, 14, 22, 0.55)';
    context.fillRect(x - 14, y0 - 10, 28, h + 30);
    context.fillStyle = '#22303e';
    context.fillRect(x - 5, y0, 10, h);
    const fillH = h * state.throttle;
    context.fillStyle = state.throttle > 0.85 ? PALETTE.hudRed : PALETTE.hudGreen;
    context.fillRect(x - 5, y0 + h - fillH, 10, fillH);
    context.fillStyle = PALETTE.hud;
    context.fillRect(x - 9, y0 + h - fillH - 2, 18, 4);
    text('THR', x, y0 + h + 22, 15, PALETTE.muted, 'center');
    text(`${Math.round(state.throttle * 100)}%`, x, y0 - 18, 15, PALETTE.hud, 'center');
  }

  function drawNextRingPointer(state, time) {
    const ring = state.rings[state.nextRing];
    if (!ring) return;
    const dx = ring.x - state.x;
    const dz = ring.z - state.z;
    const dist = Math.round(Math.hypot(dx, ring.y - state.y, dz));
    let bearing = Math.atan2(dx, dz) - state.heading;
    while (bearing > Math.PI) bearing -= Math.PI * 2;
    while (bearing < -Math.PI) bearing += Math.PI * 2;
    const cx = VIEW.width / 2;
    const label = `RING ${state.nextRing + 1} · ${dist}m`;
    context.textBaseline = 'top';
    text(label, cx, 18, 22, PALETTE.hud, 'center', true);
    const arrowY = 52;
    context.fillStyle = PALETTE.hud;
    context.beginPath();
    if (bearing > 0.12) {
      context.moveTo(cx + 130, arrowY);
      context.lineTo(cx + 106, arrowY - 9);
      context.lineTo(cx + 106, arrowY + 9);
    } else if (bearing < -0.12) {
      context.moveTo(cx - 130, arrowY);
      context.lineTo(cx - 106, arrowY - 9);
      context.lineTo(cx - 106, arrowY + 9);
    } else {
      context.moveTo(cx, arrowY - 12);
      context.lineTo(cx - 9, arrowY + 6);
      context.lineTo(cx + 9, arrowY + 6);
    }
    context.closePath();
    context.fill();
    void time;
  }

  function drawHud(state, muted) {
    const feet = Math.round(state.y * 3.281);
    const knots = Math.round(state.speed * 1.944);
    const heading = Math.round(((state.heading * 180) / Math.PI % 360 + 360) % 360);
    const vsi = Math.round(state.verticalSpeed * 196.85);
    context.textBaseline = 'top';
    text(altLabel(`${feet.toLocaleString('en-US')} FT`), 24, 16, 26, PALETTE.hud, 'left', true);
    text(spdLabel(`${knots} KT`), 24, 48, 26, PALETTE.hud, 'left', true);
    text(hdgLabel(`${String(heading).padStart(3, '0')}°`), 24, 80, 26, PALETTE.hud, 'left', true);
    text(`VSI ${vsi >= 0 ? '+' : ''}${vsi} FPM`, 24, 112, 17, PALETTE.muted, 'left');
    text(scoreLabel(state.score), VIEW.width - 24, 16, 26, PALETTE.hud, 'right', true);
    text(ringLabel(`${state.ringsPassed}/${state.ringsTotal}`), VIEW.width - 24, 48, 26, PALETTE.hud, 'right', true);
    const fuelPct = Math.round(state.fuel);
    const fuelColor = state.fuel > 35 ? PALETTE.hudGreen : state.fuel > 15 ? PALETTE.hud : PALETTE.hudRed;
    text(fuelLabel(`${fuelPct}%`), VIEW.width - 24, 80, 22, fuelColor, 'right', true);
    context.fillStyle = '#22303e';
    context.fillRect(VIEW.width - 184, 108, 160, 10);
    context.fillStyle = fuelColor;
    context.fillRect(VIEW.width - 184, 108, 160 * (state.fuel / 100), 10);
    drawArtificialHorizon(state);
    drawThrottleBar(state);
    if (state.courseDone && !state.landed) {
      text('COURSE COMPLETE — LAND ON THE STRIP', VIEW.width / 2, VIEW.height - 40, 20, PALETTE.hudGreen, 'center', true);
    }
    if (state.fuel < 20 && !state.landed && !state.crashed) {
      const blink = Math.floor(performance.now() / 400) % 2 === 0;
      if (blink) text('LOW FUEL', VIEW.width / 2, 120, 24, PALETTE.hudRed, 'center', true);
    }
    if (!state.onGround && state.speed < 26 && !state.landed && !state.crashed) {
      const blink = Math.floor(performance.now() / 300) % 2 === 0;
      if (blink) text('STALL — NOSE DOWN, ADD POWER', VIEW.width / 2, 150, 24, PALETTE.hudRed, 'center', true);
    }
    if (state.messageTimer > 0 && state.message) {
      context.textBaseline = 'alphabetic';
      text(state.message, VIEW.width / 2, VIEW.height - 76, 24, PALETTE.hud, 'center', true);
    }
    if (muted) text('MUTED (M)', VIEW.width - 24, VIEW.height - 30, 15, PALETTE.muted, 'right');
  }

  function drawPanel(title, lines, prompt) {
    const width = 660;
    const lineHeight = 30;
    const height = 104 + lines.length * lineHeight + 52;
    const x = (VIEW.width - width) / 2;
    const y = 64;
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, width, height);
    context.strokeStyle = 'rgba(255, 201, 60, 0.5)';
    context.lineWidth = 2;
    context.strokeRect(x, y, width, height);
    context.textBaseline = 'alphabetic';
    text(title, VIEW.width / 2, y + 64, 46, PALETTE.hud, 'center', true);
    for (let i = 0; i < lines.length; i += 1) {
      text(lines[i], VIEW.width / 2, y + 112 + i * lineHeight, 21, PALETTE.text, 'center');
    }
    text(prompt, VIEW.width / 2, y + height - 26, 23, PALETTE.ring, 'center', true);
  }

  const TITLE_LINES = [
    'A dawn flight over the river valley.',
    'Thread all 8 golden rings, then bring her home.',
    'Bank with ← → or A D · pitch with ↑ ↓ or W S',
    'Shift adds power · Q eases off · B brakes · M mutes',
    'Hold the mouse and drag to steer. Land slow, level, lined up.',
  ];

  /** Paint one frame: the world, then the HUD or a panel for the screen. */
  function draw(state, screen, best, muted, time) {
    const basis = cameraBasis(state);
    const cam = {
      x: state.x - basis.fwd.x * 19,
      y: state.y - basis.fwd.y * 19 + 4.5,
      z: state.z - basis.fwd.z * 19,
    };
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = '#141c2c';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawSky(state, basis);
    drawRidge(state, PALETTE.ridgeFar, 118, 1);
    drawRidge(state, PALETTE.ridgeNear, 74, 0.8);
    // The ground under the camera: the nearest terrain row starts a couple
    // of metres ahead, and the hairline cracks between cells, so the whole
    // lower half gets a hazed field green first and the rows paint over it.
    // It starts at the horizon, which rides with the pitch.
    const horizonScreen = HORIZON_Y + Math.tan(state.pitch) * FOCAL;
    context.fillStyle = mixHex(PALETTE.grassB, PALETTE.haze, 0.4);
    context.fillRect(0, horizonScreen, VIEW.width, VIEW.height - horizonScreen);
    drawTerrain(state, cam, basis);
    drawRunway(cam, basis);
    drawClouds(state, cam, basis);
    drawRings(state, cam, basis);
    drawPlane(state, cam, basis, time);
    if (screen === SCREEN_TITLE) {
      drawPanel('DAWN CIRCUIT', TITLE_LINES, best > 0 ? `Best ${best} — press Space or click to fly` : 'Press Space or click to fly');
    } else if (screen === SCREEN_PLAY) {
      context.beginPath();
      context.arc(VIEW.width / 2, VIEW.height / 2, 7, 0, Math.PI * 2);
      context.strokeStyle = 'rgba(255, 233, 168, 0.8)';
      context.lineWidth = 2;
      context.stroke();
      context.fillStyle = 'rgba(255, 233, 168, 0.9)';
      context.beginPath();
      context.arc(VIEW.width / 2, VIEW.height / 2, 2, 0, Math.PI * 2);
      context.fill();
      drawNextRingPointer(state, time);
      drawHud(state, muted);
    } else if (screen === SCREEN_PAUSED) {
      drawHud(state, muted);
      drawPanel('PAUSED', ['The valley will wait.'], 'P or Space to keep flying');
    } else if (screen === SCREEN_OVER) {
      drawHud(state, muted);
      if (state.crashed) {
        drawPanel('DOWN IN THE VALLEY', [`Score ${state.score} · rings ${state.ringsPassed}/${state.ringsTotal}`, `Best ${best}`], 'Press Space to fly again');
      } else if (state.courseDone) {
        drawPanel('MISSION COMPLETE', [`Score ${state.score} · all ${state.ringsTotal} rings · landed safe`, `Best ${best}`], 'Press Space to fly again');
      } else {
        drawPanel('LANDED SAFE', [`Score ${state.score} · rings ${state.ringsPassed}/${state.ringsTotal}`, `Best ${best}`], 'Press Space to fly again');
      }
    }
  }

  window.addEventListener('resize', resize);
  resize();

  return { draw, resize };
}
