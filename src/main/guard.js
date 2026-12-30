// Who may do what: the AIs that are plugged in, the Stop button, the questions put to the person, and the list of everything an AI did.
import crypto from 'node:crypto';
import { load, save, Log } from './store.js';

export const STOPPED = 'The person pressed Stop in Plug Browser, so nothing more will be done. Don\'t try again. Tell them what you had finished, and wait until they say to carry on.';
const newKey = () => 'plug_' + crypto.randomBytes(24).toString('hex');

export class Guard {
  constructor(changed) {
    this.changed = changed; this.ais = load('ais.json', { list: [] }).list; this.live = new Map(); this.asks = []; this.yes = new Map();
    this.stopped = false; this.stops = new Set(); this.log = new Log('activity.jsonl'); this.log.trim(); this.feed = this.log.all().slice(-40).reverse(); this.n = 0;
  }
  keep() { save('ais.json', { list: this.ais }, true); this.changed(); }

  // ---- the AIs
  plug(id, name) { let a = this.ais.find(x => x.id === id); if (!a) { a = { id, name, key: newKey(), since: Date.now() }; this.ais.push(a); } else a.name = name; this.keep(); return a; }
  unplug(id) { this.ais = this.ais.filter(a => a.id !== id); this.live.delete(id); this.asks.filter(q => q.ai === id).forEach(q => this.reply(q.id, false)); for (const s of this.stops) if (s.ai === id) s.stop('This AI was unplugged from Plug Browser.'); this.keep(); }
  byKey(key) {
    if (typeof key !== 'string' || key.length > 200) return null;
    const h = crypto.createHash('sha256').update(key).digest();
    return this.ais.find(a => crypto.timingSafeEqual(crypto.createHash('sha256').update(a.key).digest(), h)) || null;
  }
  seen(ai, extra = {}) { const l = this.live.get(ai.id) || {}; this.live.set(ai.id, { ...l, ...extra, at: Date.now() }); if (!ai.used || Date.now() - ai.used > 60000) { ai.used = Date.now(); this.keep(); } else this.changed(); }

  // ---- Stop
  stop() { this.stopped = true; this.onStop?.(); for (const s of [...this.stops]) s.stop(STOPPED); this.asks.slice().forEach(q => this.reply(q.id, false)); this.yes.clear(); this.changed(); }
  go() { this.stopped = false; this.changed(); }
  /// Runs a piece of work that Stop, unplugging or the AI hanging up can cut short.
  async within(ai, signal, work) {
    if (this.stopped) throw new Error(STOPPED);
    let s, off; const cut = new Promise((_r, no) => { s = { ai: ai.id, stop: why => { s.over = true; no(new Error(why)); } }; this.stops.add(s); if (signal) { off = () => s.stop('The AI cancelled this.'); signal.addEventListener('abort', off); } });
    cut.catch(() => {});
    try { return await Promise.race([work(() => { if (s.over) throw new Error(STOPPED); }), cut]); } finally { this.stops.delete(s); signal?.removeEventListener('abort', off); }
  }

  // ---- asking the person
  /// Puts a card in the side panel and waits a while. AI apps give up on a slow answer, so after 40 seconds the AI is told to ask again; a yes given meanwhile is kept for it.
  async ask(ai, sign, card, wait = 40000) {
    const had = this.yes.get(sign); if (had && Date.now() - had.at < 10 * 60000) { this.yes.delete(sign); return had.ok ? 'yes' : 'no'; }
    let q = this.asks.find(x => x.sign === sign);
    if (!q) { q = { id: ++this.n, ai: ai.id, name: ai.name, sign, at: Date.now(), ...card, waits: [] }; this.asks.push(q); this.changed(); this.onAsk?.(q); }
    return new Promise(done => {
      const t = setTimeout(() => { q.waits = q.waits.filter(w => w !== f); done('wait'); }, wait);
      const f = ok => { clearTimeout(t); done(ok ? 'yes' : 'no'); }; q.waits.push(f);
    });
  }
  reply(id, ok) {
    const q = this.asks.find(x => x.id === id); if (!q) return;
    this.asks = this.asks.filter(x => x !== q);
    if (q.waits.length) q.waits.forEach(f => f(ok)); else if (!this.stopped) this.yes.set(q.sign, { ok, at: Date.now() });
    this.changed();
  }

  // ---- what was done
  did(ai, what, site, ok = true, tab = null) {
    const e = { at: Date.now(), ai: ai.name, what, site, ok, tab }; const last = this.feed[0];
    this.log.add(e); this.feed.unshift(e); this.feed.length = Math.min(this.feed.length, 40); this.changed(); return last;
  }
}
