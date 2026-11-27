// The valley: rolling hills, a winding river, a flat airfield with its
// runway, and mountains rising far out. Everything is a pure function of
// (x, z), so the renderer and the flight model always agree about the ground.

import { AIRFIELD, RUNWAY, WATER_LEVEL } from './config.js';
import { fbm2, hash2, noise2 } from './random.js';

/** The river's centre line wanders east of the airfield as it runs north. */
export function riverX(z) {
  return 330 + 240 * Math.sin(z * 0.0011) + 90 * Math.sin(z * 0.00037 + 1.7);
}

/** How flat the airfield is at (x, z): 1 on the strip, 0 out in the hills. */
function airfieldBlend(x, z) {
  const dx = Math.max(0, Math.abs(x) - AIRFIELD.halfWidth);
  const dz = Math.max(0, z < AIRFIELD.zMin ? AIRFIELD.zMin - z : z > AIRFIELD.zMax ? z - AIRFIELD.zMax : 0);
  const d = Math.sqrt(dx * dx + dz * dz);
  const t = Math.min(1, d / 220);
  return 1 - t * t * (3 - 2 * t);
}

export function heightAt(x, z) {
  // Rolling hills, 8 to 46 metres, with a finer ripple on top.
  let h = 8 + 38 * fbm2(x * 0.004 + 3.1, z * 0.004 + 8.4) + 10 * noise2(x * 0.017, z * 0.017);
  // Mountains rise beyond about 1000 m from the field, then level off: a
  // backdrop, never a wall that towers over the plane.
  const r = Math.sqrt(x * x + z * z);
  if (r > 1000) {
    const m = Math.min(1, (r - 1000) / 600);
    h += m * m * 130 * (0.55 + 0.45 * fbm2(x * 0.002, z * 0.002));
  }
  // Carve the river channel down to the water.
  const distRiver = Math.abs(x - riverX(z));
  if (distRiver < 46) {
    const t = distRiver / 46;
    const carve = 1 - t * t * (3 - 2 * t);
    h = h * (1 - carve) + (WATER_LEVEL - 1.5) * carve;
  }
  // Flatten everything towards the strip height near the airfield. The strip
  // sits at 3 m, above the water line, so the field reads as grass, not river.
  const blend = airfieldBlend(x, z);
  return h * (1 - blend) + 3 * blend;
}

/** The ground's kind at (x, z): water, runway, or open field. */
export const GROUND_WATER = 0;
export const GROUND_RUNWAY = 1;
export const GROUND_FIELD = 2;

export function groundKind(x, z) {
  if (Math.abs(x) < RUNWAY.halfWidth && z >= RUNWAY.zMin && z <= RUNWAY.zMax) return GROUND_RUNWAY;
  return heightAt(x, z) < WATER_LEVEL ? GROUND_WATER : GROUND_FIELD;
}

/** True when the point is on the runway strip itself. */
export function onRunway(x, z) {
  return Math.abs(x) < RUNWAY.halfWidth && z >= RUNWAY.zMin && z <= RUNWAY.zMax;
}

/** The patchwork of the valley floor: which field colour a cell takes. */
export function fieldShade(x, z) {
  const cx = Math.floor(x / 110);
  const cz = Math.floor(z / 110);
  return hash2(cx, cz);
}

/** A distant ridge's height above the horizon for a given azimuth, 0..1. */
export function ridgeHeight(azimuth) {
  return 0.35 + 0.65 * fbm2(Math.cos(azimuth) * 2.4 + 11, Math.sin(azimuth) * 2.4 + 5);
}
