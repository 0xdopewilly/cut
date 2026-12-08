// Builds the Custom UI bundle into ui/build (index.html, main.js, main.css, fonts, icon).
import { build } from 'esbuild';
import { mkdirSync, copyFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'ui/src'), out = join(root, 'ui/build');
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'fonts'), { recursive: true });

await build({
  entryPoints: [join(src, 'main.js')], outfile: join(out, 'main.js'), bundle: true, format: 'iife',
  target: ['chrome110', 'edge110', 'firefox115', 'safari16'], minify: process.argv.includes('--dev') ? false : true, sourcemap: false, legalComments: 'none', logLevel: 'warning',
});
copyFileSync(join(src, 'styles.css'), join(out, 'main.css'));
for (const f of readdirSync(join(src, 'fonts'))) copyFileSync(join(src, 'fonts', f), join(out, 'fonts', f));
copyFileSync(join(src, 'icon.svg'), join(out, 'icon.svg'));
writeFileSync(join(out, 'index.html'), `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Cut</title>
<link rel="preload" href="./fonts/schibsted-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="./main.css">
</head>
<body>
<div id="root"></div>
<script src="./main.js"></script>
</body>
</html>
`);
console.log('ui built →', out);
