// Builds the site into dist/: one bundle (the real film engine included), styles, fonts, page.
import { createRequire } from 'node:module';
import { mkdirSync, copyFileSync, readdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
// one esbuild for the repo: the app's
const { build } = createRequire(join(root, '../app/package.json'))('esbuild');
const src = join(root, 'src'), out = join(root, 'dist');
// clear the last build, but keep the Vercel link
mkdirSync(out, { recursive: true });
for (const f of readdirSync(out)) if (f !== '.vercel') rmSync(join(out, f), { recursive: true, force: true });
mkdirSync(join(out, 'fonts'), { recursive: true });
await build({ entryPoints: [join(src, 'main.js')], outfile: join(out, 'app.js'), bundle: true, format: 'iife', minify: !process.argv.includes('--dev'),
  target: ['chrome110', 'edge110', 'firefox115', 'safari16'], loader: { '.json': 'json' }, legalComments: 'none', logLevel: 'warning' });
for (const f of ['index.html', 'styles.css', 'icon.svg', 'legal.css', 'privacy.html', 'terms.html', 'support.html']) copyFileSync(join(src, f), join(out, f));
for (const f of readdirSync(join(src, 'fonts'))) copyFileSync(join(src, 'fonts', f), join(out, 'fonts', f));
copyFileSync(join(src, 'og.jpg'), join(out, 'og.jpg'));
writeFileSync(join(out, 'vercel.json'), JSON.stringify({ cleanUrls: true, headers: [
  { source: '/fonts/(.*)', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] },
  { source: '/(.*)', headers: [{ key: 'X-Content-Type-Options', value: 'nosniff' }, { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' }] },
] }, null, 1));
console.log('site built →', out, Math.round(readFileSync(join(out, 'app.js')).length / 1024) + ' KB js');
