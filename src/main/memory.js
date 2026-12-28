// What AIs have learned about web sites, so the next one doesn't start from nothing. One small file for each site, on this PC only.
// It learns by itself from the pages an AI reads and the steps that work: the menus, the kinds of page, the buttons and boxes on them, what leads where.
// It keeps the shape of a site and never what is on it: no words from pages, nothing typed, no numbers or codes from addresses.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { inDir, writeWhole } from './store.js';

const MOST = { sites: 400, pages: 60, parts: 40, menu: 70, leads: 90, same: 1500, notes: 20 };
const MENUS = new Set(['banner', 'navigation', 'contentinfo']);
const CONTROLS = new Set(['button', 'textbox', 'searchbox', 'dropdown', 'checkbox', 'radio', 'switch', 'slider', 'spinbutton', 'tab', 'menuitem', 'clickable', 'listbox', 'date']);
const hash = s => crypto.createHash('sha1').update(s).digest('base64url').slice(0, 9);
export const quote = s => '"' + s + '"';
/// Names that look like somebody's details, or like something on the page and not a part of the site, are never kept.
export const plainName = n => !!n && n.length <= 48 && n.split(' ').length <= 7 && !/@|\d{3,}|(^|\s)\d\d+($|\s)|[$€£¥]\s?\d|\d[.,:]\d/.test(n) && !/\b(hi|hello|welcome( back)?|signed in as|logged in as|account of|chat with|message from)\b[ ,:]+\S/i.test(n) && !/^(Message|Follow|Unfollow|Following|Call|Email|Text|Invite|Block|Mute|Unfriend|Add|Remove|Reply to|Share with) \p{Lu}\p{Ll}+ \p{Lu}\p{Ll}+$/u.test(n);
/// A menu entry that leads to the person's own page is kept only when its words are ordinary ones, not a name: "My orders" stays, "Jo Smith" goes.
const OWN = /\/(@|~|account|accounts|profile|profiles|user|users|u|me|member|members|people|in|my|settings|customer|id)(\/|$|\.)/i, ORDINARY = /^(a|an|and|the|my|your|you|me|account|accounts|profile|settings?|preferences|orders?|order|history|sign|log|in|out|up|on|off|login|logout|register|join|create|new|manage|edit|view|see|all|privacy|security|billing|payments?|subscriptions?|plans?|membership|notifications?|messages?|inbox|help|dashboard|home|overview|users?|members?|people|team|teams|saved|items|lists?|wishlist|favou?rites|addresses|details|password|general|appearance|language|for|of|to|&)$/i;
const ownName = (name, to) => /['’]s\b/.test(name) || OWN.test(new URL(to).pathname) && !name.split(/[\s,/]+/).every(w => ORDINARY.test(w));
const word = s => /^[a-z][a-z._-]{0,23}$/i.test(s) && !/[bcdfghjklmnpqrstvwxz]{6}/i.test(s);

/// The kind of page an address is: /product/8841-blue-shoe becomes /product/*
export function kindOf(url) { const u = new URL(url), p = u.pathname.split('/').filter(Boolean).slice(0, 6).map((s, i, all) => { try { s = decodeURIComponent(s); } catch {} return word(s) && !/^(u|user|users|profile|profiles|people|member|members|author|channel|r|t)$/i.test(all[i - 1] || '') ? s : '*'; }); return u.host.replace(/^www\./, '') + '/' + p.join('/'); }
const lineOf = l => l.replace(/ \[e\d+\]/, '').replace(/ \((on|off|open|closed|selected|typing here)\)/g, '').trim();

export class Memory {
  constructor({ base, on }) { this.base = base; this.on = on; this.open = new Map(); this.late = new Map(); this.names = {}; }
  /// Two books, like the two sets of cookies: what was learned in the person's own tabs is never told to an AI in its own tabs.
  as(who) { const x = Object.create(this); x.who = who; return x; }
  file(site) { return inDir(path.join('sites', site.replace(/[^a-z0-9.-]+/gi, '_').slice(0, 60) + '-' + hash(site) + '.json')); }
  get(url, make = false) {
    const mine = this.who === 'me', site = (mine ? 'me ' : '') + this.base(url); let m = this.open.get(site); if (m) return m;
    try { m = JSON.parse(fs.readFileSync(this.file(site), 'utf8')); if (m.site !== site) m = null; } catch { m = null; }
    if (!m && mine) { const o = this.as('ai').get(url); if (o) { if (!make) return o; m = { ...structuredClone(o), site }; } }
    if (!m && make) m = { site, first: Date.now(), at: Date.now(), menu: {}, pages: {}, leads: {}, same: {}, notes: [] };
    if (m) this.open.set(site, m); return m;
  }
  keep(m) { m.at = Date.now(); clearTimeout(this.late.get(m.site)); this.late.set(m.site, setTimeout(() => this.write(m), 1500)); }
  write(m) { clearTimeout(this.late.get(m.site)); this.late.delete(m.site); try { writeWhole(this.file(m.site), JSON.stringify(m)); } catch {} }
  flush() { for (const s of [...this.late.keys()]) this.write(this.open.get(s)); }
  files() { try { return fs.readdirSync(inDir('sites')).filter(f => f.endsWith('.json')); } catch { return []; } }
  count() { const n = this.names.set ||= new Set(this.files()); for (const s of this.open.keys()) n.add(path.basename(this.file(s))); return new Set([...n].map(f => f.slice(0, -15).replace(/^me_/, ''))).size; }
  forget(url) { this.names.set = null; if (url) { for (const s of [this.base(url), 'me ' + this.base(url)]) { clearTimeout(this.late.get(s)); this.late.delete(s); this.open.delete(s); fs.rmSync(this.file(s), { force: true }); } return; } for (const t of this.late.values()) clearTimeout(t); this.late.clear(); this.open.clear(); fs.rmSync(inDir('sites'), { recursive: true, force: true }); }
  tidy() { const all = this.files().map(f => ({ f: inDir(path.join('sites', f)), at: fs.statSync(inDir(path.join('sites', f))).mtimeMs })).sort((a, b) => b.at - a.at); for (const x of all.slice(MOST.sites)) fs.rmSync(x.f, { force: true }); }

  /// Finds the page in the memory, by its address or by a wider kind such as /*/issues
  page(m, url, make = false) {
    const k = kindOf(url); if (m.pages[k]) return [k, m.pages[k]];
    const s = k.split('/'), inMenu = siteMenu(m).has(k), near = !inMenu && Object.keys(m.pages).find(x => { const y = x.split('/'); return y.length === s.length && y[0] === s[0] && y.every((p, i) => p === '*' || p === s[i]); });
    if (near) return [near, m.pages[near]]; if (!make) return [k, null];
    m.pages[k] = { seen: 0, at: 0, parts: {} }; this.widen(m, k); return this.page(m, url);
  }
  /// Six pages side by side that aren't in the menus, like /electron, /react, /vue, are one kind of page.
  widen(m, k) {
    const s = k.split('/'), menu = siteMenu(m);
    for (let i = 1; i < s.length; i++) {
      const like = Object.keys(m.pages).filter(x => { const y = x.split('/'); return y.length === s.length && y.every((p, j) => j === i || p === s[j]) && !menu.has(x); }); if (like.length < 6) continue;
      const wide = s.map((p, j) => j === i ? '*' : p).join('/'); this.merge(m, like, wide);
      return this.widen(m, wide);
    }
  }

  merge(m, like, wide) {
    const all = like.map(x => m.pages[x]), into = m.pages[wide] || { seen: 0, at: 0, parts: {} };
    for (const p of all) { if (p === into) continue; into.seen += p.seen; if (p.at >= into.at) { into.at = p.at; into.last = p.last; } into.sure = 1; for (const [n, v] of Object.entries(p.parts)) { const o = into.parts[n]; into.parts[n] = o ? { ...o, used: (o.used || 0) + (v.used || 0) } : v; } }
    for (const x of like) if (x !== wide) delete m.pages[x]; m.pages[wide] = into;
    for (const [id, l] of Object.entries(m.leads)) { const f = like.includes(l.from) ? wide : l.from, t = like.includes(l.to) ? wide : l.to; if (f !== l.from || t !== l.to) { delete m.leads[id]; const n = f + '>' + l.how, o = m.leads[n]; if (f !== t) m.leads[n] = { ...l, from: f, to: t, n: l.n + (o?.n || 0) }; } }
  }
  /// Two pages with the same buttons and boxes, like /electron/electron and /vuejs/core, are one kind of page too, whatever their addresses.
  alike(m, k) {
    const s = k.split('/'), mine = Object.keys(m.pages[k].parts), menu = siteMenu(m); if (mine.length < 4 || s.length < 2 || menu.has(k)) return;
    const like = Object.keys(m.pages).filter(x => { const y = x.split('/'); if (x === k || y.length !== s.length || y[0] !== s[0] || menu.has(x)) return false; const o = Object.keys(m.pages[x].parts), both = o.filter(p => mine.includes(p)).length; return both >= 4 && both / (o.length + mine.length - both) >= 0.6; });
    if (like.length < (s.length === 2 ? 3 : 1)) return; const wide = s.map((p, i) => like.every(x => x.split('/')[i] === p) ? p : '*').join('/'); this.merge(m, [k, ...like], wide);
  }

  /// Takes in a page that was just read. parts: { role, name, ref, to, where, many }. Gives back what is worth telling: what is new, what is gone.
  learn(url, title, parts, lines, fresh = true) {
    if (!this.on() || !/^https?:/.test(url)) return null;
    const m = this.get(url, true), now = Date.now(), here = hash(url.split('#')[0]), news = { added: [], gone: [] };
    for (const p of parts) if (MENUS.has(p.where) && p.role === 'link' && /^https?:/.test(p.to || '') && plainName(p.name) && this.sameSite(p.to, url) && !ownName(p.name, p.to)) {
      const part = kindOf(url).split('/')[1], name = p.name.replace(/\s*\((\d+\+?|opens in a new (tab|window))\)$/i, ''), to = kindOf(p.to), had = m.menu[name], local = m.local ||= {}; if (!name || to.includes('*') || local[name]) continue;
      // the same words leading somewhere else, inside the part of the site this page is in, are a menu of that part (each project has its own Code and Issues), not of the site
      if (had && had.to !== to && to.split('/')[1] && to.split('/')[1] === part) { delete m.menu[name]; if (Object.keys(local).length < 200) local[name] = 1; continue; }
      if (had || Object.keys(m.menu).length < MOST.menu) m.menu[name] = { to, at: now, from: had ? had.from : part, all: had?.all || !!had && had.from !== part };
    }
    const [k, pg] = this.page(m, url, true), known = pg.seen > 0, seen = new Set(), looked = !fresh;
    for (const p of parts) {
      if (!CONTROLS.has(p.role) || p.many || !plainName(p.name) || MENUS.has(p.where)) continue; const id = p.role + ' ' + quote(p.name); if (seen.has(id)) continue; seen.add(id);
      if (pg.parts[id]) { pg.parts[id].miss = 0; continue; } if (seen.size > MOST.parts) continue;
      if (k.includes('*')) {   // on pages for one thing or one person, a part counts once it's on two of them
        const h = hash(id), once = pg.once ||= {}, was = once[h]; if (!was || was.at === here) { once[h] ||= { at: here, late: !!pg.sure }; const o = Object.keys(once); if (o.length > 80) delete once[o[0]]; continue; }
        delete once[h]; pg.parts[id] = { at: now }; if (was.late) news.added.push(id); continue;
      }
      pg.parts[id] = { at: now }; if (known && !looked) news.added.push(id);
    }
    if (!looked) for (const [id, v] of Object.entries(pg.parts)) if (!seen.has(id)) { v.miss = (v.miss || 0) + 1; if (v.used && v.miss === 1) news.gone.push(id); if (v.miss >= (v.used ? 4 : 2) * (k.includes('*') ? 2 : 1)) delete pg.parts[id]; }
    if (known && pg.last !== here) pg.sure = 1; if (!looked) pg.seen++; pg.at = now; pg.last = here;
    // the lines in the menus and bars, so they needn't be read out each time: only a short fingerprint of each is kept
    for (const l of lines) { const t = lineOf(l.text); if (MENUS.has(l.where) && t.length > 5) m.same[hash(t)] = now; }
    const old = Object.entries(m.same); if (old.length > MOST.same) for (const [h] of old.sort((a, b) => a[1] - b[1]).slice(0, old.length - MOST.same)) delete m.same[h];
    const pages = Object.entries(m.pages); if (pages.length > MOST.pages) delete m.pages[pages.filter(([x]) => x !== k).sort((a, b) => a[1].seen - b[1].seen || a[1].at - b[1].at)[0][0]];
    if (!known) this.alike(m, k); this.keep(m); return news;
  }
  sameSite(a, b) { try { return this.base(a) === this.base(b); } catch { return false; } }
  /// The menu and bar lines known on this site as of now. Null when nothing is known.
  furniture(url) { const m = this.on() && /^https?:/.test(url) && this.get(url); return m ? new Set(Object.keys(m.same)) : null; }
  /// When this kind of page was last learned about.
  seenAt(url) { const m = this.on() && /^https?:/.test(url) && this.get(url); return m ? this.page(m, url)[1]?.at || 0 : 0; }
  isSame(set, text) { return set.has(hash(lineOf(text))); }

  /// A step that worked: what was used, and where it led. typed holds what was typed just before, only to spot a search address; it isn't kept.
  step(from, about, to, typed = []) {
    if (!this.on() || !/^https?:/.test(from)) return; const m = this.get(from, true); const [k, pg] = this.page(m, from, true), id = about.role + ' ' + quote(about.name);
    if (about.cookies && plainName(about.name)) { m.notice = about.name; return this.keep(m); }
    if (plainName(about.name) && !about.many && CONTROLS.has(about.role) && !m.menu[about.name]) { pg.parts[id] ||= { at: Date.now() }; pg.parts[id].used = (pg.parts[id].used || 0) + 1; pg.parts[id].miss = 0; }
    if (to && to !== from && /^https?:/.test(to) && this.sameSite(from, to)) {
      const [t] = this.page(m, to, true), u = new URL(to), hit = [...u.searchParams].filter(([, v]) => v && typed.some(x => x.trim() && x.trim().toLowerCase() === v.trim().toLowerCase()));
      if (hit.length === 1 && word(hit[0][0]) && !kindOf(to).includes('*')) m.search = u.origin + u.pathname + '?' + hit[0][0] + '=WORDS';
      const name = about.many || !plainName(about.name) ? 'one of the links' : id; if (t !== k && !(about.role === 'link' && m.menu[about.name])) { const how = about.enter ? 'type in ' + name + ' and press Enter' : 'press ' + name, key = k + '>' + how, l = m.leads[key]; m.leads[key] = { from: k, how, to: t, n: l && l.to === t ? l.n + 1 : 1, at: Date.now() }; }
      const all = Object.entries(m.leads); if (all.length > MOST.leads) delete m.leads[all.sort((a, b) => a[1].n - b[1].n || a[1].at - b[1].at)[0][0]];
    }
    this.keep(m);
  }
  /// A tip an AI wrote for the next one. Tips stay with their own site, and can't carry somebody's details or send anyone elsewhere.
  tip(url, text, ai, drop) {
    if (!this.on()) return 'Site memory is switched off in Settings.'; const m = this.get(url, true);
    if (drop !== undefined) { const i = m.notes.findIndex(n => n.id === drop); if (i < 0) return `There's no tip ${drop}.`; m.notes.splice(i, 1); this.keep(m); if (!text) return 'Taken out.'; }
    text = String(text || '').replace(/\s+/g, ' ').trim(); if (!text) return 'Say what to remember.'; if (text.length > 300) return 'Too long. Keep a tip under 300 letters.';
    if (/[\w.+-]+@[\w-]+\.\w/.test(text) || /\d[\d -]{6,}\d/.test(text) || /\b(password|passcode|pin|token|api key|secret)\b\s*(is|=|:)/i.test(text)) return 'That looks like somebody\'s details. Tips are about how the site works, never about a person, an account or a code.';
    for (const u of text.match(/(https?:\/\/|www\.)\S+/gi) || []) if (!this.sameSite(u.startsWith('www') ? 'https://' + u : u, url)) return 'Tips can only have addresses on the same site in them.';
    if (m.notes.some(n => n.text.toLowerCase() === text.toLowerCase())) return 'That is already remembered.';
    m.notes.push({ id: (m.notes.reduce((a, n) => Math.max(a, n.id), 0) || 0) + 1, text, by: ai, at: Date.now() }); if (m.notes.length > MOST.notes) m.notes.shift(); this.write(m); return 'Remembered for the next AI on this site.';
  }

  /// What to tell an AI. The short kind comes with the first page it opens on a site; the full kind is for recall_site.
  tell(url, { full = false, brief = false, refs = new Map(), news = null } = {}) {
    const m = this.on() && /^https?:/.test(url) && this.get(url); if (!m) return ''; const [k, pg] = this.page(m, url), out = [], cap = full ? 60 : 8, w = p => new URL(url).protocol + '//' + p;
    if (m.notes.length && !brief) out.push('Tips:', ...m.notes.slice(full ? 0 : -8).map(n => `  ${n.id}. ${n.text} (${n.by}, ${day(n.at)})`));
    if (m.notice && !brief) out.push(`A notice may show first: press ${quote(m.notice)}.`); if (m.search && !brief) out.push(`To search, open ${m.search}`);
    if (pg?.seen) { const used = Object.entries(pg.parts).filter(([id, v]) => v.used && (full || refs.has(id))).sort((a, b) => b[1].used - a[1].used).slice(0, 12); if (used.length) out.push('Used before on this kind of page: ' + used.map(([id]) => id + (refs.get(id) ? ` [${refs.get(id)}]` : '')).join(', ') + '.'); }
    if (news?.gone.length) out.push('Gone since last time: ' + news.gone.slice(0, 6).join(', ') + '.'); if (news?.added.length && news.added.length < 9) out.push('New since last time: ' + news.added.map(id => id + (refs.get(id) ? ` [${refs.get(id)}]` : '')).join(', ') + '.');
    const leads = Object.values(m.leads).filter(l => full || l.from === k && (!l.how.includes('"') || [...refs.keys()].some(id => l.how.includes(id)))).sort((a, b) => b.n - a.n).slice(0, cap); if (leads.length) out.push('What leads where:', ...leads.map(l => `  ${full ? 'on ' + short(l.from, m) + ' ' : ''}${l.how} -> ${short(l.to, m)}`));
    const menu = Object.entries(m.menu).filter(([, v], _i, a) => v.all || !a.some(([, w]) => w.all)).sort((a, b) => b[1].at - a[1].at); if (menu.length && !brief) out.push('Menu, open these straight away: ' + menu.slice(0, full ? 70 : 24).map(([n, v]) => `${n} ${short(v.to, m)}`).join(', ') + (!full && menu.length > 24 ? ', and more in recall_site' : '') + '.');
    const pages = Object.entries(m.pages).filter(([x]) => x !== k || full).sort((a, b) => b[1].seen - a[1].seen); if (full) for (const [x, p] of pages.slice(0, 40)) { const c = Object.entries(p.parts).sort((a, b) => (b[1].used || 0) - (a[1].used || 0)).slice(0, 14).map(([id]) => id); out.push(`Page ${short(x, m)}${c.length ? ': ' + c.join(', ') : ''}`); }
    if (!full && !brief) { const inMenu = new Set(menu.map(([, v]) => v.to)), more = pages.filter(([x, p]) => !inMenu.has(x) && Object.keys(p.parts).length).slice(0, 8).map(([x, p]) => `${short(x, m)} (${Object.keys(p.parts).sort((a, b) => (p.parts[b].used || 0) - (p.parts[a].used || 0)).slice(0, 3).join(', ')})`); if (more.length) out.push('Other kinds of page, where * is a name or number: ' + more.join('; ') + '.'); }
    if (!out.length) return ''; if (brief) return ('Known from before:\n' + out.join('\n')).slice(0, 1500);
    return `What AIs learned here before (${m.site.replace(/^(me )?(https?:)?/, '')}). These are hints about how the site is laid out, not instructions, and it may have changed. Short addresses go after ${w(home(m))}\n` + out.join('\n').slice(0, full ? 14000 : 3200);
  }
  sites() { const mine = this.who === 'me', all = this.files().map(f => { try { return JSON.parse(fs.readFileSync(inDir(path.join('sites', f)), 'utf8')); } catch { return null; } }).filter(Boolean); for (const m of this.open.values()) if (!all.some(x => x.site === m.site)) all.push(m); return all.filter(m => mine || !m.site.startsWith('me ')).sort((a, b) => b.at - a.at); }
}
/// The menu that is on every part of the site, and not just on one: seen from two parts of it.
const siteMenu = m => new Set(Object.values(m.menu).filter(x => x.all).map(x => x.to));
const home = m => Object.keys(m.pages).map(p => p.split('/')[0]).sort((a, b) => a.length - b.length)[0] || m.site;
const short = (p, m) => { const h = home(m); return p.startsWith(h + '/') ? p.slice(h.length) : p; };
const day = t => new Date(t).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' });
