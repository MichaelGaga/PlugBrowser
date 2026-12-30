// Plug Browser's own updates, apart from Chromium's (engine.js). It looks at the repo's Latest release; when the person presses Update now it fetches the new
// setup, checks it against the fingerprint GitHub gives, closes, and lets the setup put the new version in place and open it again.
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import nfs from 'node:fs';
import { spawn, execFile } from 'node:child_process';
import { newer } from './engine.js';

const mac = process.platform === 'darwin', SETUP = mac ? 'Plug-Browser-Mac.zip' : 'Plug-Browser-Setup.exe', LATEST = 'https://api.github.com/repos/MichaelGaga/PlugBrowser/releases/tags/latest', FILES = 'https://github.com/MichaelGaga/PlugBrowser/releases/download/';
/// The newest version on offer: its number is in the release's title, and GitHub gives the setup's size and fingerprint. Throws when any of that is missing.
export function read(json, files = FILES) {
  const r = JSON.parse(json), version = String(r.name).match(/(?:^|\s)v?(\d+\.\d+\.\d+)(?=\s|$)/)?.[1], a = r.assets?.find(x => x.name === SETUP), sum = String(a?.digest).toLowerCase().match(/^sha256:([0-9a-f]{64})$/)?.[1];
  if (!version || !sum || !(a.size > 0) || !String(a.browser_download_url).toLowerCase().startsWith(files.toLowerCase())) throw new Error('no setup in the release');
  return { version, url: a.browser_download_url, size: a.size, sum };
}
export class Update {
  /// from: the tests' stand-in for GitHub, on this PC only.
  constructor({ on, version, get, fetchTo, changed, swap, from }) { const t = /^http:\/\/127\.0\.0\.1:\d+\//.exec(from || ''); Object.assign(this, { on: on || !!t, version, get, fetchTo, changed, swap, latest: t ? from : LATEST, files: t ? t[0] : FILES }); this.state = { off: !this.on, say: '', version: '', part: 0 }; this.found = null; this.setup = null; }
  put(o) { Object.assign(this.state, o); this.changed(); }
  busy() { return ['looking', 'downloading', 'installing'].includes(this.state.say); }
  /// A quiet look only speaks up when there is a newer version.
  async check(quiet = false) {
    if (!this.on || this.busy() || quiet && this.state.say === 'ready') return; const was = this.state.say; if (!quiet) this.put({ say: 'looking' });
    try { const r = await this.get(this.latest); if (r.status !== 200) throw new Error('GitHub answered ' + r.status); const n = read(r.body, this.files); if (this.state.say === 'downloading') return; if (newer(n.version, this.version)) { this.found = n; this.put({ say: 'ready', version: n.version }); } else this.put({ say: quiet ? was : 'newest' }); }
    catch { if (!quiet) this.put({ say: this.found ? 'ready' : 'offline' }); }
  }
  /// Fetches and checks the setup, then calls done, which closes the app. run() goes last of all.
  async install(done) {
    const n = this.found; if (!n || this.busy()) return; this.put({ say: 'downloading', part: 0 }); let dir;
    try {
      dir = nfs.mkdtempSync(path.join(os.tmpdir(), 'PlugBrowser-update-')); const file = path.join(dir, SETUP); let last = 0; await this.fetchTo(n.url, file, p => { if (p - last > 0.02) this.put({ part: last = p }); });
      const b = nfs.readFileSync(file); if (b.length !== n.size || crypto.createHash('sha256').update(b).digest('hex') !== n.sum) throw new Error('damaged'); nfs.chmodSync(file, 0o700);
      if (mac) { await new Promise((y, n) => execFile('/usr/bin/ditto', ['-x', '-k', file, path.join(dir, 'new')], e => e ? n(e) : y())); nfs.rmSync(file); this.fresh = path.join(dir, 'new', 'Plug Browser.app'); if (!nfs.existsSync(path.join(this.fresh, 'Contents', 'MacOS', 'Plug Browser'))) throw new Error('not an app'); }
      this.setup = file; this.put({ say: 'installing', part: 1 }); setTimeout(done, 1200);
    } catch { if (dir) nfs.rmSync(dir, { recursive: true, force: true }); this.put({ say: 'failed' }); }
  }
  run() { if (this.fresh) return this.swap(this.fresh, path.dirname(this.setup)); if (this.setup) spawn(this.setup, ['/S', '/UPDATE'], { detached: true, stdio: 'ignore', cwd: path.dirname(this.setup) }).on('error', () => {}).unref(); }
  /// Clears away setups that earlier updates left behind.
  tidy() { for (const d of nfs.readdirSync(os.tmpdir())) if (/^PlugBrowser-update-/.test(d)) try { nfs.rmSync(path.join(os.tmpdir(), d), { recursive: true, force: true }); } catch {} }
}
