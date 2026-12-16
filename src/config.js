// Global tuning constants for the scene.

export const SUN_RADIUS = 10;

/** Scene units that represent one astronomical unit (Earth's orbit radius). */
export const AU_IN_UNITS = 35;

/** The rocket cannot fly further than this from the Sun. */
export const SYSTEM_BOUNDARY = 420;

/** Base angular speed for orbits (rad/s at 1× for a 1-year period). */
export const ORBIT_BASE_SPEED = 0.2;

export const DEFAULT_CAMERA_POSITION = [0, 85, 180];
export const DEFAULT_CAMERA_TARGET = [0, 0, 0];

export const PLANET_TEXTURE_SIZE = { width: 512, height: 256 };
export const MAX_PIXEL_RATIO = 2;
