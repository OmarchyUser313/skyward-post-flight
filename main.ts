// Skyward Post — entry program for the make.fun bounty best-flight-game-20261220-1200.
//
// The game is the plain static site in ./game (game/index.html plus its ES modules; no build
// step, no library, no network request). This program copies game/ and screenshots/ beside it
// into the output directory (/output, or $MAKEFUN_OUTPUT_DIR when run outside the grader) and
// writes dossier.json there with the vendored make.fun library.
//
// Local check:
//   MAKEFUN_OUTPUT_DIR=out node main.ts
//
// Node 22+ runs this .ts file directly (type stripping); nothing here is outside the standard library.

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DossierError,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const rootDir = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Caps the scorer's gate applies (reference/gate.json). buildDossier refuses an entry that
// breaks any of them, and this program prints every reason it can find for a refusal.
const CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyTree(from: string, to: string): void {
  if (!existsSync(from)) return;
  cpSync(from, to, { recursive: true });
}

mkdirSync(outputDir, { recursive: true });
copyTree(join(rootDir, 'game'), join(outputDir, 'game'));
mkdirSync(join(outputDir, 'screenshots'), { recursive: true });
copyTree(join(rootDir, 'screenshots'), join(outputDir, 'screenshots'));

try {
  const dossier = buildDossier(outputDir, CAPS);
  const dossierPath = join(outputDir, 'dossier.json');
  writeFileSync(dossierPath, dossier);
  const bytes = statSync(dossierPath).size;
  console.log(`main.ts: wrote ${dossierPath} (${bytes} bytes)`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error('main.ts: no dossier.json written — the entry breaks the kit caps:');
  for (const line of describeRefusals(outputDir)) console.error(`  - ${line}`);
  console.error(`buildDossier's own words: ${err.message}`);
  process.exitCode = 1;
}

/**
 * Lists the cap breaches in outputDir in the same order buildDossier reads the tree, so a
 * refusal names every offending file rather than only the first one it met.
 */
function describeRefusals(dir: string): string[] {
  const out: string[] = [];
  const gameDir = join(dir, 'game');
  if (existsSync(gameDir)) {
    const total = treeStats(gameDir);
    if (total.files + total.dirs > CAPS.game_max_files!) {
      out.push(`game/ holds ${total.files + total.dirs} files and directories (max ${CAPS.game_max_files})`);
    }
    if (total.bytes > CAPS.game_max_bytes!) {
      out.push(`game/'s files total ${total.bytes} bytes (max ${CAPS.game_max_bytes})`);
    }
  }
  const shotsDir = join(dir, 'screenshots');
  if (existsSync(shotsDir)) {
    const shots = treeStats(shotsDir).largest;
    if (shots.length > CAPS.screenshots!.max!) {
      out.push(`screenshots/ holds ${shots.length} files (max ${CAPS.screenshots!.max}), largest ${shots[0]}`);
    }
    for (const [name, size] of shots) {
      if (size > CAPS.screenshots!.max_bytes!) out.push(`screenshots/${name} is ${size} bytes (max ${CAPS.screenshots!.max_bytes})`);
    }
  }
  return out.length > 0 ? out : ['(no cap breach found walking the tree; see buildDossier below)'];
}

function treeStats(dir: string): { files: number; dirs: number; bytes: number; largest: [string, number][] } {
  const stack = [dir];
  const sizes: [string, number][] = [];
  let dirs = 0;
  let bytes = 0;
  while (stack.length > 0) {
    const here = stack.pop()!;
    for (const entry of readdirSafe(here)) {
      const path = join(here, entry.name);
      if (entry.isDirectory()) {
        dirs++;
        stack.push(path);
      } else if (entry.isFile()) {
        const size = statSync(path).size;
        bytes += size;
        sizes.push([path.slice(dir.length + 1), size]);
      }
    }
  }
  sizes.sort((a, b) => b[1] - a[1]);
  return { files: sizes.length, dirs, bytes, largest: sizes };
}

function readdirSafe(path: string): { name: string; isDirectory(): boolean; isFile(): boolean }[] {
  try {
    return readdirSync(path, { withFileTypes: true });
  } catch {
    return [];
  }
}
