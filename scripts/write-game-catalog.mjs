import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { unzipSync } from 'fflate';

const definitions = JSON.parse(await readFile(new URL('../wow-packages/catalog.json', import.meta.url), 'utf8'));

function safeExt(entryPath) {
  const ext = path.extname(entryPath || '').toLowerCase();
  return /^\.(png|svg|jpg|jpeg|webp)$/.test(ext) ? ext : '.png';
}

export async function writeGameCatalog(directory, publicRelease = false) {
  await mkdir(directory, { recursive: true });
  const iconsDir = new URL('icons/', directory);
  await rm(iconsDir, { recursive: true, force: true });
  await mkdir(iconsDir, { recursive: true });

  const available = new Set(await readdir(directory));
  const games = definitions
    .filter(game => available.has(game.id + '.wow') && !(publicRelease && game.localOnly))
    .map(game => ({ ...game }));

  for (const game of games) {
    const archive = await readFile(new URL(game.id + '.wow', directory));
    game.sha256 = createHash('sha256').update(archive).digest('hex');
    game.sizeBytes = archive.byteLength;

    try {
      const wantCover = game.coverEntry;
      const bytes = new Uint8Array(archive.buffer, archive.byteOffset, archive.byteLength);
      const manifestOnly = unzipSync(bytes, { filter: info => info.name === 'manifest.json' });
      const manifest = manifestOnly['manifest.json']
        ? JSON.parse(new TextDecoder().decode(manifestOnly['manifest.json']))
        : {};
      if (manifest.version) game.version = String(manifest.version);
      if (manifest.requiresIsolation) game.requiresIsolation = true;

      const iconTarget = game.iconEntry || manifest.icon;
      const wanted = new Set();
      if (iconTarget) wanted.add(iconTarget);
      if (wantCover) wanted.add(wantCover);

      if (wanted.size > 0) {
        const assets = unzipSync(bytes, { filter: info => wanted.has(info.name) });
        if (iconTarget && assets[iconTarget]) {
          const fileName = `${game.id}${safeExt(iconTarget)}`;
          await writeFile(new URL(fileName, iconsDir), assets[iconTarget]);
          game.iconUrl = `/packages/icons/${fileName}`;
        }
        if (wantCover && assets[wantCover]) {
          const coverName = `${game.id}-cover${safeExt(wantCover)}`;
          await writeFile(new URL(coverName, iconsDir), assets[wantCover]);
          game.coverUrl = `/packages/icons/${coverName}`;
        }
      }
    } catch {
      // Fallback gracefully if an archive lacks readable metadata or icon assets.
    }
    delete game.coverEntry;
    delete game.iconEntry;
  }

  await writeFile(new URL('catalog.json', directory), JSON.stringify(games, null, 2) + '\n');
  return games;
}

export const publicPackages = new URL('../public/packages/', import.meta.url);
if (import.meta.main) await writeGameCatalog(publicPackages);
