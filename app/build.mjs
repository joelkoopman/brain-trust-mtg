import * as esbuild from 'esbuild';
import fs from 'fs';
const V = Date.now().toString(36);
fs.rmSync('dist', { recursive: true, force: true }); fs.mkdirSync('dist');
const fbExternal = { name: 'fb', setup(b) { b.onResolve({ filter: /^firebase\/(app|auth|database)$/ }, a => ({ path: 'https://www.gstatic.com/firebasejs/11.10.0/firebase-' + a.path.split('/')[1] + '.js', external: true })); } };
await esbuild.build({ plugins: [fbExternal], entryPoints: ['src/main.js'], bundle: true, format: 'esm', minify: process.argv.includes('--min'), sourcemap: false, outfile: 'dist/app.js', target: ['es2020'], logLevel: 'warning' });
for (const f of fs.readdirSync('public')) { let s = fs.readFileSync('public/' + f, 'utf8'); s = s.replaceAll('__V__', V); fs.writeFileSync('dist/' + f, s); }
fs.copyFileSync('../carddb.json', 'dist/carddb.json');
console.log('built', V, fs.readdirSync('dist').map(f => f + ':' + fs.statSync('dist/' + f).size).join(' '));
