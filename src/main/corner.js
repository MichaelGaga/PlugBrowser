// The icon by the clock. While it is there, closing the window only hides it.
import { Tray, Menu, nativeImage } from 'electron';

export class Corner {
  constructor({ browser, on, guard, icon, back, quit }) { Object.assign(this, { browser, on, guard, pic: icon, back, quit }); this.can = process.platform === 'win32' || !!process.env.PLUG_TRAY; this.icon = null; this.was = ''; this.draw(); }
  hidden() { return !!this.icon && this.browser.away(); }
  /// Puts the icon up or takes it away, and keeps its words right. If Windows won't take it, closing the window closes Plug Browser as before.
  draw() {
    const want = this.can && this.on(); if (!want) { this.icon?.destroy(); this.icon = null; this.was = ''; return; }
    if (!this.icon) try {
      let p = nativeImage.createFromPath(this.pic); if (p.isEmpty()) p = nativeImage.createFromPath(this.back); this.icon = new Tray(/\.ico$/.test(this.pic) && !p.isEmpty() ? this.pic : p.resize({ width: 32, height: 32 }));
      for (const e of ['click', 'balloon-click']) this.icon.on(e, () => this.browser.open());
    } catch (e) { console.error('icon', e.message); this.can = false; this.icon = null; return; }
    const g = this.guard, busy = g.ais.filter(a => g.live.get(a.id)?.working).map(a => a.name), say = 'Plug Browser' + (g.asks.length ? ': an AI is waiting for you' : g.stopped ? ': AI is stopped' : busy.length ? `: ${busy[0]} is working` : ''), key = say + g.stopped; if (key === this.was) return; this.was = key;
    this.icon.setToolTip(say.slice(0, 120));
    this.icon.setContextMenu(Menu.buildFromTemplate([{ label: 'Open Plug Browser', click: () => this.browser.open() }, g.stopped ? { label: 'Let AI carry on', click: () => g.go() } : { label: 'Stop the AI', click: () => g.stop() }, { type: 'separator' }, { label: 'Close Plug Browser', click: () => this.quit() }]));
  }
  /// A Windows notification from the icon. Pressing it opens the window.
  tell(title, content) { try { this.icon?.displayBalloon?.({ title: title.slice(0, 63), content: content.slice(0, 250), icon: nativeImage.createFromPath(this.back), largeIcon: true }); } catch {} }
}
