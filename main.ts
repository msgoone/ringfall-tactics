// RINGFALL — 12x12 arena sheds a ring every 2 turns, 5 heroes, 4 classes,
// 14 enemies, 3 maps, 1 falling edge.
// Entry program (Node 22+, standard library only, no build step).
// Copies game/ and screenshots/ beside this file into /output and writes
// /output/dossier.json with the kit's vendored buildDossier, unchanged.
// Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output.
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}
try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log('RINGFALL: arena, heroes and dossier handed in at', out);
} catch (err) {
  if (err instanceof DossierError) {
    console.error('dossier refused:', err.message);
    process.exit(1);
  }
  throw err;
}
