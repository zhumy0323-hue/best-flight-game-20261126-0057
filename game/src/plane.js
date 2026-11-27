// The flight model: a light prop plane with throttle, pitch and bank, a
// stall, fuel that runs out, and the ground waiting underneath. No drawing
// and no browser in here: step() advances one fixed step and returns what
// happened as bit flags, so the caller can react without the model knowing
// about screens or sound.

import { AIRFIELD, COURSE, FUEL_BONUS_PER_UNIT, PLANE } from './config.js';
import { groundKind, heightAt } from './terrain.js';

export const EVENT_RING = 1;
export const EVENT_CRASH = 2;
export const EVENT_LANDED = 4;
export const EVENT_FUEL_EMPTY = 8;
export const EVENT_COURSE_DONE = 16;

/** The valley's edge: past this the plane is turned back. */
const EDGE_RADIUS = 3200;
/** The ring course stays inside this radius, well clear of the edge. */
const COURSE_RADIUS = 2800;

export function createPlane(random) {
  const state = {
    x: 0, y: 0, z: 0,
    heading: 0, pitch: 0, roll: 0,
    speed: 0, throttle: 0, fuel: PLANE.fuel,
    score: 0, ringsPassed: 0, ringsTotal: COURSE.rings,
    elapsed: 0, verticalSpeed: 0, onGround: true, everAirborne: false,
    landed: false, crashed: false, courseDone: false,
    rings: [],
    nextRing: 0,
    message: '',
    messageTimer: 0,
  };

  /** Lay the ring course out ahead of the strip, winding through the valley. */
  function layCourse() {
    state.rings = [];
    let x = 0;
    let z = COURSE.firstRingZ;
    let alt = 120;
    for (let i = 0; i < COURSE.rings; i += 1) {
      x += (random() - 0.5) * 2 * COURSE.lateralWander;
      x = Math.max(-420, Math.min(420, x));
      // The course stays inside the valley, well clear of its edge.
      const rr = Math.hypot(x, z);
      if (rr > COURSE_RADIUS) {
        x *= COURSE_RADIUS / rr;
        z *= COURSE_RADIUS / rr;
      }
      alt += (random() - 0.5) * 90;
      alt = Math.max(COURSE.minAlt, Math.min(COURSE.maxAlt, alt));
      // A ring must hang in open air: clear the ground below it by the
      // ring's own radius and more, or the mountain would own the course.
      alt = Math.max(alt, heightAt(x, z) + COURSE.ringRadius + 22);
      const prev = state.rings[i - 1];
      const nx = prev ? prev.x : 0;
      const nz = prev ? prev.z : 0;
      const dx = x - nx;
      const dz = z - nz;
      const len = Math.hypot(dx, dz) || 1;
      state.rings.push({ x, y: alt, z, nx: dx / len, ny: 0, nz: dz / len, passed: false });
      z += COURSE.spacing + (random() - 0.5) * 2 * COURSE.spacingJitter;
    }
    state.nextRing = 0;
  }

  function reset() {
    state.x = 0;
    state.y = heightAt(0, 40) + PLANE.gearHeight;
    state.z = 40;
    state.heading = 0;
    state.pitch = 0;
    state.roll = 0;
    state.speed = 0;
    state.throttle = 0;
    state.fuel = PLANE.fuel;
    state.score = 0;
    state.ringsPassed = 0;
    state.elapsed = 0;
    state.verticalSpeed = 0;
    state.onGround = true;
    state.everAirborne = false;
    state.landed = false;
    state.crashed = false;
    state.courseDone = false;
    state.message = '';
    state.messageTimer = 0;
    layCourse();
  }

  /**
   * One fixed step. `controls` is { pitch: -1..1 (up positive), roll: -1..1,
   * throttle: -1..1 (change), brake: boolean }. Returns event flags.
   */
  function step(dt, controls) {
    let events = 0;
    if (state.landed || state.crashed) return events;
    state.elapsed += dt;

    // Throttle: the lever moves, the engine answers, the speed follows.
    const hadFuel = state.fuel > 0;
    state.throttle = Math.max(0, Math.min(1, state.throttle + controls.throttle * dt * 0.8));
    if (state.fuel > 0) {
      state.fuel = Math.max(0, state.fuel - PLANE.fuelBurn * (0.25 + state.throttle) * dt);
      if (state.fuel === 0) {
        state.message = 'Fuel empty — gliding. Find the strip.';
        state.messageTimer = 4;
        events |= EVENT_FUEL_EMPTY;
      }
    }
    if (!hadFuel || state.fuel === 0) state.throttle = Math.min(state.throttle, 0.12);

    const targetSpeed = state.throttle * PLANE.maxSpeed;
    const rate = targetSpeed > state.speed ? PLANE.accel : PLANE.drag;
    const diff = targetSpeed - state.speed;
    state.speed += Math.max(-rate, Math.min(rate, diff)) * dt;
    if (controls.brake) state.speed = Math.max(0, state.speed - 22 * dt);

    // Pitch and roll answer the stick, easing back towards level.
    const stalled = state.speed < PLANE.stallSpeed;
    const pitchTarget = stalled ? -0.22 : controls.pitch * PLANE.maxPitch;
    state.pitch += (pitchTarget - state.pitch) * Math.min(1, PLANE.pitchRate * dt * 2.4);
    const rollTarget = controls.roll * PLANE.maxRoll;
    state.roll += (rollTarget - state.roll) * Math.min(1, PLANE.rollRate * dt * 2.2);

    // A banked wing turns the nose; a slow wing sinks.
    const turnRate = Math.sin(state.roll) * PLANE.turnAuthority * Math.min(1, state.speed / 45);
    state.heading += turnRate * dt;

    const prevX = state.x;
    const prevY = state.y;
    const prevZ = state.z;
    const climb = Math.sin(state.pitch) * state.speed - (stalled ? PLANE.climbSink : 0);
    state.verticalSpeed = climb;
    state.x += Math.sin(state.heading) * Math.cos(state.pitch) * state.speed * dt;
    state.z += Math.cos(state.heading) * Math.cos(state.pitch) * state.speed * dt;
    state.y += climb * dt;

    if (state.messageTimer > 0) state.messageTimer -= dt;

    // Rings: crossing a ring's plane inside its circle scores.
    const ring = state.rings[state.nextRing];
    if (ring && !ring.passed) {
      const before = (prevX - ring.x) * ring.nx + (prevY - ring.y) * ring.ny + (prevZ - ring.z) * ring.nz;
      const after = (state.x - ring.x) * ring.nx + (state.y - ring.y) * ring.ny + (state.z - ring.z) * ring.nz;
      if (before <= 0 && after > 0) {
        const dx = state.x - ring.x;
        const dy = state.y - ring.y;
        const dz = state.z - ring.z;
        const offPlane = dx * ring.nx + dy * ring.ny + dz * ring.nz;
        const dist = Math.sqrt(Math.max(0, dx * dx + dy * dy + dz * dz - offPlane * offPlane));
        if (dist < COURSE.ringRadius) {
          ring.passed = true;
          state.ringsPassed += 1;
          state.score += COURSE.ringPoints;
          state.message = `Ring ${state.ringsPassed} of ${state.ringsTotal} — +${COURSE.ringPoints}`;
          state.messageTimer = 2.5;
          events |= EVENT_RING;
          state.nextRing += 1;
          if (state.nextRing >= state.rings.length) {
            state.courseDone = true;
            state.message = 'Course complete — bring her home to the strip.';
            state.messageTimer = 5;
            events |= EVENT_COURSE_DONE;
          }
        } else {
          state.message = 'Missed the ring — turn back for it.';
          state.messageTimer = 2.5;
        }
      }
    }

    // The ground: rolling on it, lifting off it, or meeting it too hard.
    const ground = heightAt(state.x, state.z);
    if (state.onGround) {
      state.y = ground + PLANE.gearHeight;
      state.verticalSpeed = 0;
      if (groundKind(state.x, state.z) === 0 && state.speed > 6) {
        state.crashed = true;
        events |= EVENT_CRASH;
      } else if (state.speed > 32 && state.pitch > 0.12) {
        state.onGround = false;
        state.everAirborne = true;
        state.message = 'Airborne — chase the gold rings.';
        state.messageTimer = 3;
      } else if (state.speed < 3 && state.everAirborne && !state.landed) {
        // Rolled to a stop on the strip or the field after flying: a landing.
        const stopKind = groundKind(state.x, state.z);
        const stopStrip = stopKind === 1;
        const stopField = stopKind === 2 && Math.abs(state.x) < AIRFIELD.halfWidth && state.z >= AIRFIELD.zMin && state.z <= AIRFIELD.zMax;
        if (stopStrip || stopField) {
          state.landed = true;
          const full = COURSE.landingBonus + Math.round(state.fuel * FUEL_BONUS_PER_UNIT);
          const bonus = stopStrip ? full : Math.round(full / 2);
          state.score += bonus;
          state.message = stopStrip ? `Landed — +${bonus} bonus` : `Landed on the grass — +${bonus} bonus`;
          state.messageTimer = 6;
          events |= EVENT_LANDED;
        }
      }
    } else if (state.y <= ground + PLANE.gearHeight) {
      state.y = ground + PLANE.gearHeight;
      const kind = groundKind(state.x, state.z);
      // The strip, or the flat grass of the airfield around it: a gentle,
      // slow, lined-up touchdown on either is a landing (the strip pays
      // full, the grass half). Anywhere else at speed is a crash.
      const onStrip = kind === 1;
      const onField = kind === 2 && Math.abs(state.x) < AIRFIELD.halfWidth && state.z >= AIRFIELD.zMin && state.z <= AIRFIELD.zMax;
      const gentle = state.verticalSpeed > -3.5 && Math.abs(state.roll) < 0.35 && Math.abs(state.pitch) < 0.3;
      const slow = state.speed < 34;
      const aligned = Math.abs(Math.sin(state.heading)) < 0.5;
      if ((onStrip || onField) && gentle && slow && aligned) {
        state.landed = true;
        const full = COURSE.landingBonus + Math.round(state.fuel * FUEL_BONUS_PER_UNIT);
        const bonus = onStrip ? full : Math.round(full / 2);
        state.score += bonus;
        state.message = onStrip ? `Landed — +${bonus} bonus` : `Landed on the grass — +${bonus} bonus`;
        state.messageTimer = 6;
        events |= EVENT_LANDED;
      } else if ((onStrip || onField) && gentle && aligned) {
        // Fast but clean on the strip or the field: roll it out, bleeding speed.
        state.onGround = true;
        state.speed = Math.max(0, state.speed - 30 * dt);
      } else if (state.speed > 6 || state.verticalSpeed < -4) {
        state.crashed = true;
        events |= EVENT_CRASH;
      } else {
        state.onGround = true;
        state.speed = 0;
      }
    }

    // The valley is big, but not endless: turn the pilot back at the edge.
    const radius = Math.hypot(state.x, state.z);
    if (radius > EDGE_RADIUS) {
      state.heading += Math.PI;
      state.x = Math.max(-3100, Math.min(3100, state.x));
      state.z = Math.max(-3100, Math.min(3100, state.z));
      state.message = 'End of the valley — turning back.';
      state.messageTimer = 3;
    }
    return events;
  }

  reset();
  return { state, reset, step };
}
