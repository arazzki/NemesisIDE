import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';

export async function loadRoutes(app, ctx, dir) {
  if (!fs.existsSync(dir)) return [];
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.js') && f !== 'loader.js').sort();
  const loaded = [];
  for (const file of files) {
    try {
      const mod = await import(pathToFileURL(path.join(dir, file)).href);
      if (typeof mod.default !== 'function') continue;
      await mod.default(app, ctx);
      loaded.push(file);
    } catch (err) {
      console.error(`[routes] failed to load ${file}:`, err);
    }
  }
  return loaded;
}
