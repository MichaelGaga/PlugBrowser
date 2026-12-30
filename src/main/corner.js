// The icon by the clock, and Windows notifications. While the icon is there, closing the window only hides it.
import { Tray, Menu, Notification, nativeImage } from 'electron';

export class Corner {
  constructor({ browser, on, guard, icon, back, quit }) { Object.assign(this, { browser, on, guard, pic: icon, back, quit }); this.can = process.platform === 'win32' || process.platform === 'darwin' || !!process.env.PLUG_TRAY; this.icon = null; this.was = ''; this.draw(); }
  hidden() { return !!this.icon && this.browser.away(); }
  /// Puts the icon up or takes it away, and keeps its words right. If Windows won't take it, closing the window closes Plug Browser as before.
  draw() {
    if (this.notice?.ask && !this.guard.asks.includes(this.notice.ask)) this.hush();   // it has been answered
    const want = this.can && this.on(); if (!want) { this.icon?.destroy(); this.icon = null; this.was = ''; return; }
    if (!this.icon) try {
      let p = nativeImage.createFromPath(this.pic); if (p.isEmpty()) p = nativeImage.createFromPath(this.back); this.icon = new Tray(/\.ico$/.test(this.pic) && !p.isEmpty() ? this.pic : /Template/.test(this.pic) ? p : p.resize({ width: 32, height: 32 }));
      if (process.platform !== 'darwin') this.icon.on('click', () => this.browser.open());   // there a press opens its menu
    } catch (e) { console.error('icon', e.message); this.can = false; this.icon = null; return; }
    const g = this.guard, busy = g.ais.filter(a => g.live.get(a.id)?.working).map(a => a.name), say = 'Plug Browser' + (g.asks.length ? ': an AI is waiting for you' : g.stopped ? ': AI is stopped' : busy.length ? `: ${busy[0]} is working` : ''), key = say + g.stopped; if (key === this.was) return; this.was = key;
    this.icon.setToolTip(say.slice(0, 120));
    this.icon.setContextMenu(Menu.buildFromTemplate([{ label: 'Open Plug Browser', click: () => this.browser.open() }, g.stopped ? { label: 'Let AI carry on', click: () => g.go() } : { label: 'Stop the AI', click: () => g.stop() }, { type: 'separator' }, { label: 'Close Plug Browser', click: () => this.quit() }]));
  }
  /// A Windows notification. Pressing it opens the window. One about a question stays until that is answered or the person closes it.
  tell(title, body, { ask, go } = {}) {
    this.hush(); if (!this.can) return; const n = this.notice = { title, body, ask }, press = () => { n.pressed = true; this.browser.open(); go?.(); }; if (!['win32', 'darwin'].includes(process.platform)) return;
    try { n.box = new Notification({ title: title.slice(0, 120), body: body.slice(0, 300), icon: this.back, timeoutType: ask ? 'never' : 'default' }); n.box.on('click', press); n.box.on('show', () => { n.shown = true; }); n.box.on('failed', (_e, why) => console.error('notification', why)); n.box.show(); } catch (e) { console.error('notification', e.message); }
  }
  hush() { try { this.notice?.box?.close(); } catch {} this.notice = null; }
}
