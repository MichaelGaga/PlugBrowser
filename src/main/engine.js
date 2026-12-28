// Keeps Chromium new. Electron carries Chromium inside this app; when a newer one comes out it is fetched, checked, tried out in the background, and used from the next start.
// Folders beside the app:  engine/<version>/ (one whole Chromium each), engine/current, engine/previous, engine/starting, engine/bad
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { spawn } from 'node:child_process';

let fs; export const useFs = f => { fs = f; };   // inside the app this has to be the plain file system, which doesn't open app.asar as a folder

export const parse = v => { const m = String(v).match(/^v?(\d+)\.(\d+)\.(\d+)(?:-(alpha|beta|nightly)\.(\d+))?$/); return m ? [+m[1], +m[2], +m[3], m[4] ? { nightly: 0, alpha: 1, beta: 2 }[m[4]] : 3, +(m[5] || 0)] : null; };
export const newer = (a, b) => { const x = parse(a), y = parse(b); if (!x || !y) return false; for (let i = 0; i < 5; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };
/// The newest finished one. A test version only follows its own line, and only until that line is finished.
export function pick(tags, have, bad = []) {
  const p = parse(have), test = p[3] < 3; let best = have;
  for (const v of [tags.latest, tags[`${p[0]}-x-y`], test && tags[`beta-${p[0]}-x-y`]]) if (v && parse(v) && !bad.includes(v) && newer(v, best)) best = v;
  return best === have ? null : best;
}

/// Files in a zip, read from its list at the end. Handles what Electron's own zips use: stored and deflated.
export function unzip(file, to) {
  const fd = fs.openSync(file, 'r'), size = fs.fstatSync(fd).size, read = (at, n) => { const b = Buffer.alloc(n); let g = 0; while (g < n) { const k = fs.readSync(fd, b, g, n - g, at + g); if (!k) throw new Error('short zip'); g += k; } return b; };
  try {
    const tail = read(Math.max(0, size - 66000), Math.min(size, 66000)), e = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6])); if (e < 0) throw new Error('not a zip');
    const count = tail.readUInt16LE(e + 10), list = read(tail.readUInt32LE(e + 16), tail.readUInt32LE(e + 12)); let o = 0;
    for (let i = 0; i < count; i++) {
      if (list.readUInt32LE(o) !== 0x02014b50) throw new Error('bad zip'); const how = list.readUInt16LE(o + 10), crc = list.readUInt32LE(o + 16), packed = list.readUInt32LE(o + 20), full = list.readUInt32LE(o + 24), nl = list.readUInt16LE(o + 28), xl = list.readUInt16LE(o + 30), cl = list.readUInt16LE(o + 32), attr = list.readUInt32LE(o + 38), at = list.readUInt32LE(o + 42), name = list.toString('utf8', o + 46, o + 46 + nl); o += 46 + nl + xl + cl;
      const out = path.resolve(to, name); if (out !== path.resolve(to) && !out.startsWith(path.resolve(to) + path.sep)) throw new Error('bad name in zip');
      if (name.endsWith('/')) { fs.mkdirSync(out, { recursive: true }); continue; }
      const h = read(at, 30), body = packed ? read(at + 30 + h.readUInt16LE(26) + h.readUInt16LE(28), packed) : Buffer.alloc(0), data = how === 8 ? zlib.inflateRawSync(body) : body;
      if (data.length !== full || (zlib.crc32(data) >>> 0) !== crc) throw new Error('damaged zip');
      fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, data, process.platform === 'win32' ? {} : { mode: (attr >>> 16 & 0o777) || 0o644 });
    }
  } finally { fs.closeSync(fd); }
}

export const PROGRAM = process.platform === 'win32' ? 'Plug Browser.exe' : 'plug-browser';
/// Turns a plain Electron folder into Plug Browser: our name and icon on the program, its developer back doors shut, our own code inside.
/// inside: this very Electron is doing it to its own folder, so the files it runs from stay put (the installer clears electron.exe away after).
export async function dress(dir, { version, icon, asar, inside = false, win = process.platform === 'win32' }) {
  const from = path.join(dir, win ? 'electron.exe' : 'electron'), exe = path.join(dir, win ? 'Plug Browser.exe' : 'plug-browser');
  if (win) {
    const { NtExecutable, NtExecutableResource, Resource, Data } = await import('resedit');
    const file = NtExecutable.from(fs.readFileSync(from), { ignoreCert: true }), res = NtExecutableResource.from(file);
    const ico = Data.IconFile.from(fs.readFileSync(icon)), group = Resource.IconGroupEntry.fromEntries(res.entries)[0];
    Resource.IconGroupEntry.replaceIconsForResource(res.entries, group.id, group.lang, ico.icons.map(i => i.data));
    const info = Resource.VersionInfo.fromEntries(res.entries)[0], [a, b, c] = version.split('.').map(Number), lang = info.getAllLanguagesForStringValues()[0];
    info.setFileVersion(a, b, c, 0); info.setProductVersion(a, b, c, 0);
    info.setStringValues(lang, { ProductName: 'Plug Browser', FileDescription: 'Plug Browser', CompanyName: "Mike's Modding Workshop", LegalCopyright: "Mike's Modding Workshop", OriginalFilename: 'Plug Browser.exe', InternalName: 'Plug Browser' });
    info.outputToResourceEntries(res.entries); res.outputResource(file); fs.writeFileSync(exe, Buffer.from(file.generate())); if (!inside) fs.rmSync(from);
  } else fs.renameSync(from, exe);
  const { flipFuses, FuseVersion, FuseV1Options: F } = await import('@electron/fuses');
  await flipFuses(exe, { version: FuseVersion.V1, [F.RunAsNode]: false, [F.EnableNodeOptionsEnvironmentVariable]: false, [F.EnableNodeCliInspectArguments]: false, [F.OnlyLoadAppFromAsar]: true, [F.EnableCookieEncryption]: true });
  if (!inside) { fs.rmSync(path.join(dir, 'resources', 'default_app.asar'), { force: true }); fs.copyFileSync(asar, path.join(dir, 'resources', 'app.asar')); fs.copyFileSync(icon, path.join(dir, 'resources', 'plug.ico')); }
  return exe;
}

export class Engine {
  /// get(url) gives { status, body }; fetchTo(url, file, progress) saves one. root is the folder that holds engine/, or null when run from source.
  constructor({ root, have, version, icon, get, fetchTo, changed, platform = process.platform === 'win32' ? 'win32-x64' : 'linux-x64', args = [] }) { Object.assign(this, { root, have, version, icon, get, fetchTo, changed, platform, args }); this.state = { say: '', ready: null, busy: false, part: 0, checked: 0 }; }
  at(...p) { return path.join(this.root, 'engine', ...p); }
  note(name) { try { return fs.readFileSync(this.at(name), 'utf8').trim(); } catch { return ''; } }
  put(o) { Object.assign(this.state, o); this.changed(); }
  /// The window is up, so this start counts as a good one (the launcher goes back a version after two bad ones in a row).
  up() { if (this.root) fs.rmSync(this.at('starting'), { force: true }); }
  /// This engine opened a window and stayed up, so it is good. Older ones are cleared away, except the one before.
  good() {
    if (!this.root || this.state.busy || this.state.ready) return;   // never while a new one is on its way in
    const keep = new Set([this.note('current'), this.note('previous'), this.have]);
    for (const d of fs.readdirSync(this.at(), { withFileTypes: true })) if ((d.isDirectory() && !keep.has(d.name)) || d.name.startsWith('new-')) try { fs.rmSync(this.at(d.name), { recursive: true, force: true }); } catch {}
  }
  async check() {
    if (!this.root || this.state.busy || this.state.ready) return; this.good(); this.put({ busy: true, say: 'Looking for a newer Chromium...' });
    let work = null;
    try {
      const r = await this.get('https://registry.npmjs.org/electron'); if (r.status !== 200) throw new Error('no answer'); const all = JSON.parse(r.body), v = pick(all['dist-tags'], this.have, this.note('bad').split(/\s+/));
      if (!v) return this.put({ busy: false, checked: Date.now(), say: '' });
      const name = `electron-v${v}-${this.platform}.zip`; work = this.at('new-' + v); fs.rmSync(work, { recursive: true, force: true }); fs.mkdirSync(work, { recursive: true });
      const sums = await this.get(`https://github.com/electron/electron/releases/download/v${v}/SHASUMS256.txt`), sum = sums.body.split('\n').map(l => l.trim().split(/\s+\*?/)).find(x => x[1] === name)?.[0]; if (sums.status !== 200 || !/^[0-9a-f]{64}$/.test(sum || '')) throw new Error('no list of checks');
      const zip = this.at('new-' + v + '.zip'); this.put({ say: 'Getting the new Chromium...' });
      await this.fetchTo(`https://github.com/electron/electron/releases/download/v${v}/${name}`, zip, part => this.put({ part }));
      const h = crypto.createHash('sha256'); await new Promise((y, n) => fs.createReadStream(zip).on('data', d => h.update(d)).on('end', y).on('error', n)); if (h.digest('hex') !== sum) throw new Error('the download was damaged');
      this.put({ say: 'Trying the new Chromium out...', part: 1 }); unzip(zip, work); fs.rmSync(zip, { force: true });
      await this.install(work, v); work = null;
    } catch (e) { if (work) { fs.rmSync(work, { recursive: true, force: true }); fs.rmSync(work + '.zip', { force: true }); } this.put({ busy: false, say: 'The last look for a newer Chromium didn\'t finish (' + e.message + '). It tries again by itself.' }); }
  }
  async install(work, v) {
    const exe = await dress(work, { version: this.version, icon: this.icon, asar: path.join(process.resourcesPath, 'app.asar') });
    const saw = await this.trial(exe); fs.rmSync(path.join(work, 'trial-data'), { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); if (!saw.ok) { fs.appendFileSync(this.at('bad'), v + '\n'); throw new Error('Chromium ' + (saw.chrome || v) + ' didn\'t pass its try-out, so the one you have stays'); }
    const to = this.at(v); fs.rmSync(to, { recursive: true, force: true }); for (let i = 0; ; i++) try { fs.renameSync(work, to); break; } catch (e) { if (i > 40) throw e; await new Promise(r => setTimeout(r, 500)); }   // Windows can hold on to a program for a moment
    fs.writeFileSync(this.at('previous'), this.have); fs.writeFileSync(this.at('current'), v); this.put({ busy: false, checked: Date.now(), say: '', ready: saw.chrome });
  }
  /// Opens the new one out of sight and has an AI's whole round done in it: open, read, type, click, picture.
  trial(exe) {
    const out = path.join(path.dirname(exe), 'trial.json'); fs.rmSync(out, { force: true });
    return new Promise(done => { const p = spawn(exe, ['--trial=' + out, ...this.args], { stdio: 'ignore', windowsHide: true }); const t = setTimeout(() => p.kill(), 90000); const end = () => { clearTimeout(t); try { done(JSON.parse(fs.readFileSync(out, 'utf8'))); } catch { done({ ok: false }); } fs.rmSync(out, { force: true }); }; p.on('exit', end); p.on('error', end); });
  }
}
