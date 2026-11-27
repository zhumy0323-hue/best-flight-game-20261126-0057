// Staged scenes for screenshots: each one sets the plane and the course to a
// fixed, repeatable moment, paints it twice and sets window.__shotReady so a
// screenshot tool knows the frame is settled. The scenes run the game's own
// code — the same world, renderer and HUD a player sees.

import { STEP } from './config.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

/**
 * Stage a scene. `plane` is the flight model, `best` the saved best score.
 * Returns { screen, best } for the renderer.
 */
export function stageShot(name, plane, best) {
  const state = plane.state;
  if (name === 'start') {
    // On the strip at dawn, engine off, the valley ahead.
    plane.reset();
    return { screen: SCREEN_TITLE, best };
  }
  if (name === 'play') {
    // Mid-course: airborne, throttle up, the next ring glowing ahead.
    plane.reset();
    state.onGround = false;
    state.x = 30;
    state.y = 150;
    state.z = 850;
    state.heading = 0.12;
    state.pitch = 0.04;
    state.roll = 0.12;
    state.speed = 58;
    state.throttle = 0.72;
    state.fuel = 82;
    state.score = 200;
    state.ringsPassed = 2;
    state.nextRing = 2;
    state.rings[0].passed = true;
    state.rings[1].passed = true;
    // A couple of seconds of flight so the nose, the bank and the world settle.
    for (let i = 0; i < 120; i += 1) plane.step(STEP, { pitch: 0.05, roll: 0.1, throttle: 0, brake: false });
    state.message = 'Ring 3 of 8 — +100';
    state.messageTimer = 10;
    return { screen: SCREEN_PLAY, best };
  }
  if (name === 'approach') {
    // On final, offset east of the strip so the runway shows clear of the
    // plane: low over the fields, the strip dead ahead to the left.
    plane.reset();
    state.onGround = false;
    state.x = 60;
    state.y = 30;
    state.z = -260;
    state.heading = 0.03;
    state.heading = 0.02;
    state.pitch = -0.05;
    state.roll = -0.03;
    state.speed = 44;
    state.throttle = 0.38;
    state.fuel = 61;
    state.score = 800;
    state.ringsPassed = 8;
    state.nextRing = 8;
    for (const ring of state.rings) ring.passed = true;
    state.courseDone = true;
    for (let i = 0; i < 60; i += 1) plane.step(STEP, { pitch: -0.04, roll: 0, throttle: 0, brake: false });
    state.message = 'Course complete — bring her home to the strip.';
    state.messageTimer = 10;
    return { screen: SCREEN_PLAY, best };
  }
  // 'end': landed safe after the full course, the mission panel up.
  plane.reset();
  state.x = 2;
  state.y = 4.6;
  state.z = 320;
  state.heading = 0;
  state.speed = 0;
  state.throttle = 0;
  state.fuel = 57;
  state.score = 1050;
  state.ringsPassed = 8;
  state.nextRing = 8;
  for (const ring of state.rings) ring.passed = true;
  state.courseDone = true;
  state.landed = true;
  state.onGround = true;
  return { screen: SCREEN_OVER, best: Math.max(best, 1050) };
}
