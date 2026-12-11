#!/usr/bin/env node
/**
 * Bundle size report: Metro release bundle -> Hermes bytecode -> per-package breakdown.
 * Usage: npm run bundle:size [-- --platform ios|android]
 * Output: docs/bundle-report.json (+ printed table). Numbers are pasted into docs/PERFORMANCE.md.
 */
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const platform = process.argv.includes('ios') ? 'ios' : 'android';
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'bundle-'));
const bundle = path.join(out, `index.${platform}.bundle`);
const map = `${bundle}.map`;
const run = (cmd, args) => execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'inherit'], shell: process.platform === 'win32' }).toString();
const kb = n => `${(n / 1024).toFixed(0)} KB`;

run('npx', ['react-native', 'bundle', '--platform', platform, '--dev', 'false', '--minify', 'true',
  '--entry-file', 'index.js', '--bundle-output', bundle, '--sourcemap-output', map]);

const jsBytes = fs.statSync(bundle).size;
const hermesc = path.join('node_modules', 'hermes-compiler', 'hermesc',
  process.platform === 'darwin' ? 'osx-bin' : process.platform === 'win32' ? 'win64-bin' : 'linux64-bin',
  process.platform === 'win32' ? 'hermesc.exe' : 'hermesc');
let hbcBytes = null;
if (fs.existsSync(hermesc)) {
  const hbc = `${bundle}.hbc`;
  execFileSync(hermesc, ['-emit-binary', '-O', '-out', hbc, bundle], { stdio: 'ignore' });
  hbcBytes = fs.statSync(hbc).size;
}

const explored = JSON.parse(run('npx', ['source-map-explorer', bundle, map, '--json', '--no-border-checks']));
const files = explored.results[0].files;
const byPkg = {};
for (const [file, info] of Object.entries(files)) {
  const norm = file.replace(/\\/g, '/');
  const m = norm.match(/node_modules\/((?:@[^/]+\/)?[^/]+)/);
  const key = m ? m[1] : norm.startsWith('src') || norm.includes('/src/') ? 'app code (src/)' : norm.startsWith('[') ? norm : 'other';
  byPkg[key] = (byPkg[key] || 0) + info.size;
}
const rows = Object.entries(byPkg).sort((a, b) => b[1] - a[1]).slice(0, 15);

console.log(`\nPlatform:              ${platform}`);
console.log(`Minified JS bundle:    ${kb(jsBytes)}`);
if (hbcBytes) console.log(`Hermes bytecode (.hbc): ${kb(hbcBytes)}  <- what ships in the app`);
console.log('\nTop contributors (minified JS):');
rows.forEach(([k, v]) => console.log(`  ${k.padEnd(42)} ${kb(v).padStart(8)}  ${((v / jsBytes) * 100).toFixed(1)}%`));

fs.writeFileSync(path.join('docs', 'bundle-report.json'),
  JSON.stringify({ platform, jsBytes, hbcBytes, top: rows.map(([name, bytes]) => ({ name, bytes })) }, null, 2) + '\n');
