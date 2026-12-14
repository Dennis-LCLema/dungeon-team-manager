import { mkdirSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';

// Preserve the source catalog for development, serve individual images in release builds.
const catalog = JSON.parse(readFileSync('dist/sprites.json', 'utf8'));
mkdirSync('dist/portraits', { recursive: true });
for (const group of [catalog.img, catalog.shiny || {}]) {
  for (const [id, data] of Object.entries(group)) {
    if (!data.startsWith('data:image/png;base64,')) continue;
    const bytes = Buffer.from(data.split(',')[1], 'base64');
    const path = 'portraits/' + createHash('sha256').update(bytes).digest('hex').slice(0,20) + '.png';
    writeFileSync('dist/' + path, bytes);
    group[id] = path;
  }
}
writeFileSync('dist/sprites.json', JSON.stringify(catalog));
const files = ['index.html','dex.json','sprites.json','manifest.webmanifest','icon-192.png',
  ...readdirSync('dist/assets').filter(f=>/\.(css|js)$/.test(f)).sort().map(f=>'assets/'+f)];
const hash = createHash('sha256').update(readFileSync('scripts/cache.js'));
for (const path of files) hash.update(readFileSync('dist/' + path));
const version = hash.digest('hex').slice(0,16);
writeFileSync('dist/sw.js', 'const version='+JSON.stringify(version)+', files='+JSON.stringify(files)+';\n'+readFileSync('scripts/cache.js','utf8'));
