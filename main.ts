// Build the submission: copy game/ and screenshots/ to the output folder,
// then compile dossier.json with the bounty's canonical dossier builder.
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DOSSIER_MAX_BYTES } from './vendor/makefun-game.ts';
import { jpegInfo } from './lib/jpeg.ts';

const ROOT = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(process.env.MAKEFUN_OUTPUT_DIR || '/output');
const SHOT_MAX = 256 * 1024;

// RULES.txt caps handed to the dossier builder.
const CAPS = {
  text_max_bytes: 120 * 1024,
  screenshots: { max: 4, max_bytes: SHOT_MAX },
  game_max_files: 40,
  game_max_bytes: 2 * 1024 * 1024,
  game_path_max_bytes: 1000,
};

function copyInto(name: string) {
  const src = join(ROOT, name);
  const dst = join(OUT, name);
  if (!existsSync(src)) throw new Error(`missing ${name}/ in the repository`);
  rmSync(dst, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  cpSync(src, dst, { recursive: true });
  return dst;
}

function checkShots(dir: string) {
  const names = ['cover.jpg', 'play.jpg', 'twist.jpg', 'zenith.jpg'];
  for (const name of names) {
    const path = join(dir, name);
    if (!existsSync(path)) throw new Error(`missing screenshot ${name}`);
    const bytes = readFileSync(path);
    if (bytes.length > SHOT_MAX) throw new Error(`${name} is ${bytes.length} bytes, over ${SHOT_MAX}`);
    const info = jpegInfo(bytes);
    if (!info) throw new Error(`${name} is not a JPEG`);
    if (info.width !== 1280 || info.height !== 720) throw new Error(`${name} is ${info.width}x${info.height}, not 1280x720`);
    console.log(`  screenshot ${name.padEnd(11)} 1280x720  ${(bytes.length / 1024).toFixed(1)} KiB`);
  }
}

mkdirSync(OUT, { recursive: true });
copyInto('game');
const shotsDir = copyInto('screenshots');
checkShots(shotsDir);

let dossier: Uint8Array;
try {
  dossier = buildDossier(OUT, CAPS);
} catch (err) {
  console.error(`dossier build failed: ${(err as Error).message}`);
  process.exit(1);
}
if (dossier.length > DOSSIER_MAX_BYTES) throw new Error(`dossier is ${dossier.length} bytes, over ${DOSSIER_MAX_BYTES}`);
writeFileSync(join(OUT, 'dossier.json'), dossier);

const parsed = JSON.parse(new TextDecoder().decode(dossier));
console.log(`output: ${OUT}`);
console.log(`dossier.json: ${parsed.images.length} images, schema ${parsed.schema}, cover index ${parsed.cover}, ${(dossier.length / 1024).toFixed(1)} KiB`);
console.log(`text: ${(Buffer.byteLength(parsed.text, 'utf8') / 1024).toFixed(1)} KiB`);
