// Prepara la copia per l'anteprima Claude (dist-anteprima/): solo i file del gioco,
// librerie dal CDN consentito e font da Google Fonts. Lì la webcam è bloccata: si gioca con mouse e tastiera.
import { mkdir, readFile, writeFile, readdir, rm } from 'node:fs/promises';
const OUT = new URL('../dist-anteprima/', import.meta.url), WEB = new URL('../web/', import.meta.url);
await rm(OUT, { recursive: true, force: true }); await mkdir(new URL('js/', OUT), { recursive: true });
let html = await readFile(new URL('index.html', WEB), 'utf8');
const T = 'https://cdn.jsdelivr.net/npm/three@0.187.0/';
html = html.replace(/<script type="importmap">.*?<\/script>/s, `<script type="importmap">{"imports":{"three":"${T}build/three.module.js","three/addons/":"${T}examples/jsm/"}}</script>`)
  .replace(/<link rel="preload"[^>]*>\n/, '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Oxanium:wght@200..800&display=swap">\n')
  .replace(/@font-face\{[^}]*\}\n/, '');
await writeFile(new URL('index.html', OUT), html);
for (const f of await readdir(new URL('js/', WEB))) await writeFile(new URL('js/' + f, OUT), await readFile(new URL('js/' + f, WEB)));
await writeFile(new URL('icon.svg', OUT), await readFile(new URL('icon.svg', WEB)));
console.log('dist-anteprima pronta');
