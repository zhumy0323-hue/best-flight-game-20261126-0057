// Dawn Circuit — every tuning number and colour in one place.
// The game is a dawn flight over a river valley: take off from the strip,
// thread the golden rings, and bring the little prop plane home to land.
// The renderer draws a fixed 1280x720 logical view and scales it to the
// window, so no rule below depends on the screen size.

export const VIEW = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Field of view of the chase camera, in degrees. */
export const FOV = 68;

/** How far ahead the terrain grid reaches, in metres. */
export const VIEW_DISTANCE = 1400;

/** The airfield: a flat strip the runway sits on, centred on the origin. */
export const AIRFIELD = { halfWidth: 170, zMin: -260, zMax: 620 };
export const RUNWAY = { halfWidth: 14, zMin: 0, zMax: 480 };

/** Water sits at this height; anything lower is river or lake. */
export const WATER_LEVEL = 2;

/** The plane: a light single-prop tourer. Speeds in metres per second. */
export const PLANE = {
  maxSpeed: 92,
  cruiseSpeed: 56,
  stallSpeed: 26,
  accel: 14,
  drag: 6,
  maxPitch: 0.5,
  pitchRate: 0.9,
  maxRoll: 1.2,
  rollRate: 2.4,
  turnAuthority: 0.72,
  climbSink: 9,
  gearHeight: 1.6,
  fuel: 100,
  fuelBurn: 0.32,
};

/** The ring course: how many rings, how far apart, how high, how wide. */
export const COURSE = {
  rings: 8,
  ringRadius: 26,
  firstRingZ: 420,
  spacing: 380,
  spacingJitter: 140,
  lateralWander: 260,
  minAlt: 70,
  maxAlt: 210,
  ringPoints: 100,
  landingBonus: 250,
};

/** Points for a clean landing grow with the fuel still in the tank. */
export const FUEL_BONUS_PER_UNIT = 2;

/** Clouds drift slowly and are recycled around the plane. */
export const CLOUDS = { count: 22, minY: 230, maxY: 360, minR: 46, maxR: 95, range: 2600 };

/** Dawn palette: low sun in the east, warm haze over a green valley. */
export const PALETTE = {
  skyTop: '#2e4a7a',
  skyMid: '#7fa3c8',
  skyLow: '#f6c98a',
  sunCore: '#fff3c4',
  sunGlow: '#ffb347',
  haze: '#e8c9a0',
  ridgeFar: '#6d7ea6',
  ridgeNear: '#4c5e80',
  grassA: '#4a7a3e',
  grassB: '#678f4c',
  grassC: '#86ad58',
  fieldGold: '#b39a58',
  fieldBrown: '#8a6f4d',
  hill: '#4a7a44',
  rock: '#7d7468',
  water: '#3f7ea6',
  waterDeep: '#2c5f86',
  runway: '#3a3f46',
  runwayLine: '#e8e4d8',
  ring: '#ffc93c',
  ringGlow: '#ff9d00',
  ringDone: '#7ddc8a',
  planeBody: '#d8443c',
  planeWing: '#e8e2d4',
  planeTrim: '#2c3e50',
  hud: '#ffe9a8',
  hudGreen: '#8dff9e',
  hudRed: '#ff7a6e',
  panel: 'rgba(16, 22, 34, 0.88)',
  text: '#f2ead8',
  muted: '#b9c2cc',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'dawn-circuit.best';

/** The dawn sun sits low in the east, off the nose on takeoff. */
export const SUN_AZIMUTH = Math.PI / 2.6;
export const SUN_ELEVATION = 0.16;
