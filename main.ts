// Kampung Strikers — entry "Make the best soccer game" (Node 22, standard library saja).
// Game-nya adalah folder game/ di direktori ini: file statis polos yang browser desktop
// muat offline (game/index.html + modul ES-nya, tanpa library, tanpa network request).
// Program ini menyerahkan game itu: menyalin game/ dan screenshots/ dari samping file
// ini ke /output lalu menulis /output/dossier.json, ringkasan yang dibaca juri, dengan
// library make.fun yang di-vendor. Sajikan lokal dengan `node serve.ts`, lalu buka
// http://localhost:8080 untuk memainkan gamenya di desktop Chrome.
// Di luar container grader, MAKEFUN_OUTPUT_DIR menggantikan /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';
import { DossierError } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });

// Batas milik scorer sendiri (reference/gate.json): hanya text_max_bytes yang membentuk
// byte dossier; sisanya menolak entry yang scorer akan tolak (lebih dari 4 screenshot
// atau satu di atas 256 KiB; lebih dari 993 file di game/ atau 48 MiB file game
// seluruhnya, atau path di bawah game/ di atas 1000 byte: game/ dihitung berdampingan
// dengan batas 1000 entri /output sendiri, screenshot-nya, dan dossier.json).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

/** Satu baris per penolakan yang ditemukan sebelum buildDossier menyerah di yang pertama. */
function listRefusals(dir: string): string[] {
  const found: string[] = [];
  const shotsDir = join(dir, 'screenshots');
  try {
    const shots = readdirSync(shotsDir, { withFileTypes: true })
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
    if (shots.length === 0) found.push('screenshots/ tidak berisi gambar (yang pertama menurut nama adalah sampul)');
    if (shots.length > 4) found.push(`screenshots/ berisi ${shots.length} file (maks 4)`);
    for (const name of shots) {
      const bytes = lstatSync(join(shotsDir, name)).size;
      if (bytes > 262144) found.push(`screenshots/${name} sebesar ${bytes} byte (maks 262144)`);
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) found.push(`screenshots/${name}: nama tidak valid`);
    }
  } catch {
    found.push('screenshots/ tidak ada atau tidak bisa dibaca');
  }
  const gameDir = join(dir, 'game');
  try {
    let entries = 0;
    let total = 0;
    const stack = [gameDir];
    while (stack.length > 0) {
      const current = stack.pop()!;
      for (const entry of readdirSync(current, { withFileTypes: true })) {
        entries += 1;
        const full = join(current, entry.name);
        if (entry.isDirectory()) stack.push(full);
        else if (entry.isFile()) total += lstatSync(full).size;
        else found.push(`game/${entry.name}: bukan file polos (symlink/file khusus tidak boleh)`);
      }
    }
    if (entries > 993) found.push(`game/ berisi ${entries} entri (maks 993)`);
    if (total > 50331648) found.push(`game/ sebesar ${total} byte (maks 50331648)`);
    if (!existsSync(join(gameDir, 'index.html'))) found.push('game/index.html hilang');
  } catch {
    found.push('game/ tidak ada atau tidak bisa dibaca');
  }
  return found;
}

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  const refusals = listRefusals(out);
  console.error('main.ts: dossier.json tidak ditulis: buildDossier menolak entry ini:');
  for (const line of refusals) console.error(`  ${line}`);
  console.error(`(buildDossier berhenti di yang pertama ditemuinya: ${err.message})`);
  process.exitCode = 1;
}
