// node build.mjs dev            -> build/app, to run with a plain Electron
// node build.mjs setup        -> build/setup, the small parts the Windows installer carries (it fetches Electron itself)
// node build.mjs win|linux ...  -> build/<os>, the whole program: launcher, helper and engine/<version>/   (needs Electron's zip: --zip=path)
import esbuild from 'esbuild'; import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module'; import { createPackage } from '@electron/asar'; import { execFileSync } from 'node:child_process';
import { dress, unzip, useFs } from './src/main/engine.js';
const here = import.meta.dirname, out = p => path.join(here, 'build', p), pkg = JSON.parse(fs.readFileSync(path.join(here, 'package.json'))), arg = n => process.argv.find(a => a.startsWith(`--${n}=`))?.slice(n.length + 3), what = process.argv[2] || 'dev', version = arg('version') || pkg.version, engine = arg('engine') || pkg.engine; useFs(fs);
fs.rmSync(out('app'), { recursive: true, force: true }); fs.mkdirSync(out('app/ui'), { recursive: true });
await esbuild.build({ entryPoints: [path.join(here, 'src/main/main.js')], bundle: true, platform: 'node', target: 'node24', format: 'cjs', external: ['electron', 'original-fs'], outfile: out('app/main.js'), logLevel: 'warning', legalComments: 'none', nodePaths: [path.join(here, 'node_modules')] });
for (const f of fs.readdirSync(path.join(here, 'src/ui'))) if (!f.endsWith('.svg') && f !== 'plug.ico') fs.copyFileSync(path.join(here, 'src/ui', f), out('app/ui/' + f));
fs.copyFileSync(path.join(path.dirname(createRequire(import.meta.url).resolve('@fontsource-variable/hanken-grotesk/package.json')), 'files/hanken-grotesk-latin-wght-normal.woff2'), out('app/ui/hanken.woff2'));
fs.writeFileSync(out('app/package.json'), JSON.stringify({ name: pkg.name, productName: pkg.productName, version, main: 'main.js' }));
if (what !== 'dev') {
  const win = what !== 'linux', root = out(what), dir = path.join(root, 'engine', engine); fs.rmSync(root, { recursive: true, force: true }); await createPackage(out('app'), out('app.asar'));
  if (what === 'setup') { fs.mkdirSync(root, { recursive: true }); fs.copyFileSync(out('app.asar'), path.join(root, 'app.asar')); fs.copyFileSync(path.join(here, 'src/ui/plug.ico'), path.join(root, 'plug.ico')); } else {
  fs.mkdirSync(dir, { recursive: true }); unzip(arg('zip'), dir);
  if (win) for (const f of fs.readdirSync(path.join(dir, 'locales'))) if (!/^en-/.test(f)) fs.rmSync(path.join(dir, 'locales', f));   // the app's own words are English; pages in any language still show
  await dress(dir, { version, icon: path.join(here, 'src/ui/plug.ico'), asar: out('app.asar'), win }); fs.writeFileSync(path.join(root, 'engine', 'current'), engine); }
  const env = { ...process.env, CGO_ENABLED: '0', ...(win ? { GOOS: 'windows', GOARCH: 'amd64' } : {}) }, x = win ? '.exe' : '';
  if (win) execFileSync(process.env.GOWINRES || 'go-winres', ['make', '--arch', 'amd64', '--in', 'winres/winres.json', '--file-version', version + '.0', '--product-version', version + '.0'], { cwd: path.join(here, 'bridge/launcher'), stdio: 'inherit' });
  execFileSync('go', ['build', '-trimpath', '-ldflags', '-s -w' + (win ? ' -H windowsgui' : ''), '-o', path.join(root, win ? 'Plug Browser.exe' : 'plug-browser'), './launcher'], { cwd: path.join(here, 'bridge'), env, stdio: 'inherit' });
  execFileSync('go', ['build', '-trimpath', '-ldflags', '-s -w', '-o', path.join(root, 'plug-mcp' + x), './helper'], { cwd: path.join(here, 'bridge'), env, stdio: 'inherit' });
  if (what === 'setup') execFileSync('go', ['build', '-trimpath', '-ldflags', '-s -w', '-o', path.join(root, 'get-chromium.exe'), './setup'], { cwd: path.join(here, 'bridge'), env, stdio: 'inherit' });
}
console.log('built', what, version);
