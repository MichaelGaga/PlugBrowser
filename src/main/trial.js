// The try-out a new Chromium has to pass before it is used: a small page, worked the way an AI works one.
import { app, BaseWindow, WebContentsView } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { Page } from './page.js';

const HTML = `<title>Trial</title><h1>Trial</h1><label>Name <input id=n></label><select aria-label=Fruit><option>Apple<option>Pear</select><button onclick="document.querySelector('p').textContent='Hello '+n.value+' '+document.querySelector('select').value">Greet</button><p>Nothing yet</p>`;
export async function runTrial(out) {
  const r = { ok: false, chrome: process.versions.chrome, steps: [] }; let v;
  setTimeout(() => finish('took too long'), 60000);
  const finish = why => { if (why) r.why = why; try { fs.writeFileSync(out, JSON.stringify(r)); } catch {} try { fs.rmSync(path.join(path.dirname(out), 'trial-data'), { recursive: true, force: true }); } catch {} app.exit(0); };
  try {
    const w = new BaseWindow({ width: 900, height: 600, show: false }); v = new WebContentsView({ webPreferences: { partition: 'trial', sandbox: true, backgroundThrottling: false } }); w.contentView.addChildView(v); v.setBounds({ x: 0, y: 0, width: 900, height: 600 });
    const p = new Page(v.webContents); await p.attach(); await v.webContents.loadURL('data:text/html,' + encodeURIComponent(HTML)); await p.settle();
    let t = await p.read(); r.steps.push('read'); const ref = want => { const m = t.match(new RegExp(want + '[^\\n]*\\[(e\\d+)\\]')); if (!m) throw new Error('no ' + want); return m[1]; };
    await p.type(ref('"Name"'), 'Robin'); r.steps.push('type'); await p.choose(ref('"Fruit"'), ['Pear']); r.steps.push('choose');
    const s = await p.spot(ref('"Greet"')); await p.click(s.x, s.y); await p.settle(); t = await p.read(); if (!t.includes('Hello Robin Pear')) throw new Error('the click didn\'t land'); r.steps.push('click');
    r.ok = true; finish();
  } catch (e) { finish(String(e.message || e)); }
}
