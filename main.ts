// Granite & Ice entry point (Node 22, standard library only).
// Copies the static game/ and screenshots/ beside this file into the output
// directory and writes dossier.json with the vendored make.fun library, so
// the judge reads the same summary every game entry hands in. Idempotent:
// running it twice produces identical output. It only creates directories
// and writes files; it never deletes the output directory.
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const rawOut = process.env.MAKEFUN_OUTPUT_DIR;
const out = rawOut && rawOut.trim() !== '' ? rawOut : '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};
writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
console.log('Granite & Ice: game, screenshots and dossier.json written to ' + out);
