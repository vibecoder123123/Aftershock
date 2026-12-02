import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const r = await build({ entryPoints: ['src/game.js'], bundle: true, minify: true, format: 'iife', target: 'es2020', write: false, legalComments: 'none' });
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const html = readFileSync('src/page.html', 'utf8').replace('/*BUNDLE*/', () => js);
mkdirSync('dist', { recursive: true });
writeFileSync('dist/index.html', html);
writeFileSync('../aftershock/game/game.html', html);
console.log('dist/index.html', (html.length / 1024).toFixed(0) + ' KB');

const L = await build({ entryPoints: ['src/login.js'], bundle: true, minify: true, format: 'iife', target: 'es2020', write: false, legalComments: 'none' });
const lj = L.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
writeFileSync('../aftershock/public/index.html', readFileSync('src/login.html', 'utf8').replace('/*LOGIN*/', () => lj));
console.log('sign-in page', (lj.length / 1024).toFixed(0) + ' KB');
