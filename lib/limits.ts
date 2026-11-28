// Caps and paths from RULES.txt, shared by capture, build and tests.
export const LIMITS = {
  shotWidth: 1280,
  shotHeight: 720,
  shotMaxBytes: 256 * 1024,      // rule 9
  shotMinBytes: 24 * 1024,       // guards against blank frames
  dossierMaxBytes: 8 * 1024 * 1024, // rule 14
  maxSourceFiles: 20,            // rule 16
  maxSourceBytes: 220 * 1024,    // rule 16
  schedule: ['cover', 'play', 'twist', 'zenith'] as const,
};

export const SHOT_NAMES = LIMITS.schedule;

export const ROOT = import.meta.dir.replace(/[\\/]lib$/, '');
export const GAME_DIR = `${ROOT}/game`;
export const SHOTS_DIR = `${ROOT}/screenshots`;
export const OUTPUT_DIR = process.env.OUT_DIR || 'C:/output';
