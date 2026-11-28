import { describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { jpegInfo } from '../lib/jpeg';
import { LIMITS, ROOT } from '../lib/limits';
import { DOSSIER_MAX_BYTES, DOSSIER_SCHEMA, buildDossier, readGameTree } from '../vendor/makefun-game';

const OUT = process.env.MAKEFUN_OUTPUT_DIR ? join(ROOT, process.env.MAKEFUN_OUTPUT_DIR) : join(ROOT, 'out');
const REPO_SHOTS = join(ROOT, 'screenshots');
const NAMES = ['cover.jpg', 'play.jpg', 'twist.jpg', 'zenith.jpg'];

function sha256(bytes: Uint8Array) {
  return createHash('sha256').update(bytes).digest('hex');
}

describe('screenshots', () => {
  for (const name of NAMES) {
    test(`${name} is a 1280x720 JPEG under 256 KiB`, () => {
      const path = join(REPO_SHOTS, name);
      expect(existsSync(path)).toBe(true);
      const bytes = readFileSync(path);
      expect(bytes.length).toBeLessThanOrEqual(LIMITS.shotMaxBytes);
      expect(bytes.length).toBeGreaterThan(LIMITS.shotMinBytes);
      const info = jpegInfo(bytes);
      expect(info).not.toBeNull();
      expect(info!.width).toBe(LIMITS.shotWidth);
      expect(info!.height).toBe(LIMITS.shotHeight);
    });
  }
  test('the four screenshots are distinct renders', () => {
    const hashes = NAMES.map((n) => sha256(readFileSync(join(REPO_SHOTS, n))));
    expect(new Set(hashes).size).toBe(4);
    const sizes = NAMES.map((n) => statSync(join(REPO_SHOTS, n)).size);
    expect(Math.max(...sizes) / Math.min(...sizes)).toBeLessThan(8);
  });
});

describe('game source', () => {
  test('game/index.html exists and loads the vendored Three.js plus main.js', () => {
    const html = readFileSync(join(ROOT, 'game/index.html'), 'utf8');
    expect(html).toContain('vendor/three.min.js');
    expect(html).toContain('src/main.js');
  });

  test('first-party source stays inside the authorship caps', () => {
    // readGameTree caps count the vendored Three.js too, so list the tree and
    // apply the authorship caps to first-party source only (RULES.txt 15/16).
    const tree = readGameTree(join(ROOT, 'game'));
    expect(tree.files.length).toBeGreaterThan(0);
    const firstParty = tree.files.filter((f) => f.cls === 'source');
    expect(firstParty.length).toBeLessThanOrEqual(LIMITS.maxSourceFiles);
    expect(firstParty.reduce((s, f) => s + f.bytes, 0)).toBeLessThanOrEqual(LIMITS.maxSourceBytes);
  });

  test('runtime makes no external network requests', () => {
    const files = ['index.html', ...readdirSync(join(ROOT, 'game/src')).map((f) => `src/${f}`)];
    for (const f of files) {
      const text = readFileSync(join(ROOT, 'game', f), 'utf8');
      const stripped = text
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/^\s*\/\/.*$/gm, '')
        .replace(/https?:\/\/www\.w3\.org\/[^"']*/g, '');
      expect(stripped, `${f} references a remote URL`).not.toMatch(/https?:\/\//);
      expect(stripped, `${f} opens a socket`).not.toMatch(/\b(fetch|XMLHttpRequest|WebSocket|EventSource)\s*\(/);
    }
  });
});

describe('dossier', () => {
  test('output/dossier.json parses and satisfies makefun/dossier/v1', () => {
    const path = join(OUT, 'dossier.json');
    expect(existsSync(path)).toBe(true);
    const bytes = readFileSync(path);
    expect(bytes.length).toBeLessThanOrEqual(DOSSIER_MAX_BYTES);
    const doc = JSON.parse(bytes.toString('utf8'));
    expect(doc.schema).toBe(DOSSIER_SCHEMA);
    expect(doc.cover).toBe(0);
    expect(Array.isArray(doc.images)).toBe(true);
    expect(doc.images.length).toBe(4);
    expect(doc.images.map((i: any) => i.name)).toEqual([...NAMES].sort());
    expect(doc.images[0].name).toBe('cover.jpg');
    expect(typeof doc.text).toBe('string');

    for (const img of doc.images) {
      expect(img.media_type).toBe('image/jpeg');
      expect(img.name).toMatch(/^[A-Za-z0-9._-]{1,128}$/);
      const decoded = Buffer.from(img.base64, 'base64');
      expect(decoded.length).toBeLessThanOrEqual(LIMITS.shotMaxBytes);
      expect(sha256(decoded)).toBe(img.sha256);
      const source = readFileSync(join(REPO_SHOTS, img.name));
      expect(sha256(source)).toBe(img.sha256);
      expect(decoded.equals(source)).toBe(true);
      const info = jpegInfo(decoded);
      expect(info!.width).toBe(LIMITS.shotWidth);
      expect(info!.height).toBe(LIMITS.shotHeight);
    }
    expect(Buffer.byteLength(doc.text, 'utf8')).toBeLessThanOrEqual(120 * 1024);
  });

  test('the dossier text holds every first-party source whole, with nothing cut', () => {
    const text: string = JSON.parse(readFileSync(join(OUT, 'dossier.json'), 'utf8')).text;
    // buildDossier signals truncation two ways: a trailing "[Cut at ...]" line when it
    // drops files, and a "[N of this file's M lines not shown.]" note when it files one
    // of them only partly.
    expect(text).not.toContain('[Cut at');
    expect(text).not.toContain('lines not shown.]');

    const sections = [...text.matchAll(/^### game\/(\S+) \((\d+) lines?, (\d+) bytes\)$/gm)].map((m, i, all) => ({
      path: m[1]!,
      lines: Number(m[2]),
      bytes: Number(m[3]),
      body: text.slice(m.index! + m[0].length, i + 1 < all.length ? all[i + 1]!.index! : text.length),
    }));

    // Every first-party source gets its own section, so none was dropped, and the count
    // matches the section count, so nothing else crept into the text either.
    const sources = readGameTree(join(ROOT, 'game')).files.filter((f) => f.cls === 'source');
    expect(sources.length).toBe(13);
    expect(sections.map((s) => s.path).sort()).toEqual(sources.map((s) => s.path).sort());

    for (const section of sections) {
      const raw = readFileSync(join(ROOT, 'game', section.path), 'utf8');
      const lines = section.body.split('\n');
      // The opening fence line carries the language; the closing one is the bare token.
      const fence = /^`+/.exec(lines[2]!)?.[0] ?? '';
      const end = lines.lastIndexOf(fence);
      expect(fence.length, `### ${section.path} is not fenced`).toBeGreaterThanOrEqual(3);
      expect(end, `### ${section.path} has no closing fence`).toBeGreaterThan(2);
      // The fenced body is the file verbatim, so the section is whole rather than a head.
      expect(lines.slice(3, end).join('\n'), `### ${section.path} is not whole`).toBe(raw.replace(/\n$/, ''));
      expect(section.lines).toBe(raw.split('\n').length - (raw.endsWith('\n') ? 1 : 0));
      expect(section.bytes).toBe(Buffer.byteLength(raw, 'utf8'));
    }
  });

  test('output iterates the same dossier as a fresh build', () => {
    const fresh = buildDossier(OUT, {
      text_max_bytes: 120 * 1024,
      screenshots: { max: 4, max_bytes: LIMITS.shotMaxBytes },
      game_max_files: 40,
      game_max_bytes: 2 * 1024 * 1024,
      game_path_max_bytes: 1000,
    });
    const onDisk = readFileSync(join(OUT, 'dossier.json'));
    expect(Buffer.compare(Buffer.from(fresh), onDisk)).toBe(0);
  });

  test('game/ was copied into the output folder', () => {
    expect(existsSync(join(OUT, 'game/index.html'))).toBe(true);
    expect(existsSync(join(OUT, 'game/vendor/three.min.js'))).toBe(true);
    expect(existsSync(join(OUT, 'screenshots/cover.jpg'))).toBe(true);
  });
});
