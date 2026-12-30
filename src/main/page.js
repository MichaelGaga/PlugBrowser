// Drives one web page for an AI: reads it, clicks, types, takes pictures. Uses Chromium's own DevTools protocol, inside this program only.
import { inPage } from './inpage.js';

export class Trouble extends Error {}   // a message meant for the AI to read

const sleep = ms => new Promise(r => setTimeout(r, ms));
const PRESSABLE = new Set(['button', 'link', 'textbox', 'searchbox', 'combobox', 'checkbox', 'radio', 'switch', 'slider', 'spinbutton', 'menuitem', 'menuitemcheckbox', 'menuitemradio',
  'tab', 'option', 'treeitem', 'listbox', 'textarea', 'textfield', 'popupbutton', 'togglebutton', 'disclosuretriangle', 'colorwell', 'date', 'datetime', 'inputtime', 'menulistoption', 'menulistpopup']);
const PLAIN = new Set(['generic', 'none', 'presentation', 'rootwebarea', 'webarea', 'inlinetextbox', 'linebreak', 'layouttable', 'layouttablerow', 'layouttablecell', 'ignored', 'listmarker', 'sectionfooter', 'sectionheader', 'iframepresentational', 'labeltext', 'legend', 'caption', 'section', 'paragraph', 'listitem', 'strong', 'emphasis', 'term', 'definition', 'time', 'mark', 'superscript', 'subscript']);
const BREAKS = new Set(['paragraph', 'listitem', 'section', 'term', 'definition', 'sectionheader', 'sectionfooter']);
const ALSO = { textfield: 'textbox', popupbutton: 'dropdown', combobox: 'dropdown', togglebutton: 'button', menulistpopup: 'listbox', menulistoption: 'option', disclosuretriangle: 'button', image: 'picture', img: 'picture', textarea: 'textbox' };
const KEYS = { enter: ['Enter', 'Enter', 13, '\r'], return: ['Enter', 'Enter', 13, '\r'], tab: ['Tab', 'Tab', 9], escape: ['Escape', 'Escape', 27], esc: ['Escape', 'Escape', 27], backspace: ['Backspace', 'Backspace', 8], delete: ['Delete', 'Delete', 46],
  space: [' ', 'Space', 32, ' '], ' ': [' ', 'Space', 32, ' '], arrowup: ['ArrowUp', 'ArrowUp', 38], arrowdown: ['ArrowDown', 'ArrowDown', 40], arrowleft: ['ArrowLeft', 'ArrowLeft', 37], arrowright: ['ArrowRight', 'ArrowRight', 39],
  up: ['ArrowUp', 'ArrowUp', 38], down: ['ArrowDown', 'ArrowDown', 40], left: ['ArrowLeft', 'ArrowLeft', 37], right: ['ArrowRight', 'ArrowRight', 39],
  home: ['Home', 'Home', 36], end: ['End', 'End', 35], pageup: ['PageUp', 'PageUp', 33], pagedown: ['PageDown', 'PageDown', 34], insert: ['Insert', 'Insert', 45] };
for (let i = 1; i <= 12; i++) KEYS['f' + i] = ['F' + i, 'F' + i, 111 + i];
const MODS = { alt: 1, control: 2, ctrl: 2, meta: 4, cmd: 4, command: 4, win: 4, option: 1, shift: 8 };

export class Page {
  constructor(wc) {
    this.wc = wc; this.dbg = wc.debugger; this.on = false;
    this.refs = new Map(); this.byNode = new Map(); this.next = 1;
    this.frames = new Map();     // frame id -> session, for frames that live in another process
    this.worlds = new Map(); this.dialog = null; this.moved = () => {}; this.lend = work => work();   // browser.js puts the page where frames can be reached, when the window is minimised or closed to the clock
    this.heard = (_e, method, p, session) => this.hear(method, p, session);
    this.gone = () => { this.on = false; this.frames.clear(); this.worlds.clear(); };
  }
  async attach() {
    if (this.on) return;
    for (let i = 0; this.born && !this.wc.getURL() && i < 40; i++) await sleep(75);   // a tab a page opened is on its way somewhere
    if (!this.wc.getURL()) await this.wc.loadURL('about:blank').catch(() => {});   // a brand new tab has nothing to talk to yet
    if (!this.dbg.isAttached()) this.dbg.attach('1.3');
    this.dbg.removeListener('message', this.heard); this.dbg.on('message', this.heard);
    this.dbg.removeListener('detach', this.gone); this.dbg.on('detach', this.gone);
    this.on = true;
    await this.wire('');
  }
  async wire(session) {
    await Promise.all([this.cdp('Page.enable', {}, session), this.cdp('DOM.enable', {}, session), this.cdp('Accessibility.enable', {}, session),
      this.cdp('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true }, session)]);
    if (!session) await this.cdp('Emulation.setFocusEmulationEnabled', { enabled: true });
  }
  detach() { this.on = false; try { this.dbg.removeListener('message', this.heard); if (this.dbg.isAttached()) this.dbg.detach(); } catch {} this.frames.clear(); this.worlds.clear(); this.refs.clear(); this.byNode.clear(); }
  /// Every step has an end, so a page that hangs can't hold an AI up for good.
  cdp(method, params = {}, session = '', most = 30000, why = 'The page isn\'t answering. Reload it with history_step, or open another.') {
    let t; const late = new Promise((_y, no) => { t = setTimeout(() => no(new Trouble(why)), most); });
    return Promise.race([this.dbg.sendCommand(method, params, session || undefined), late]).finally(() => clearTimeout(t));
  }
  hear(method, p, session) {
    if (method === 'Target.attachedToTarget') {
      if (p.targetInfo.type === 'iframe') { this.frames.set(p.targetInfo.targetId, p.sessionId); this.wire(p.sessionId).catch(() => {}); }
    } else if (method === 'Target.detachedFromTarget') { for (const [f, s] of this.frames) if (s === p.sessionId) this.frames.delete(f); }
    else if (method === 'Page.javascriptDialogOpening') this.dialog = { kind: p.type, says: p.message, session };
    else if (method === 'Page.javascriptDialogClosed') this.dialog = null;
    else if (method === 'Page.frameNavigated') this.worlds.delete(p.frame.id);
  }

  // ---- running our own small helper beside the page, where the page can't see or change it
  async world(frame, session) {
    let id = this.worlds.get(frame);
    if (!id) { id = (await this.cdp('Page.createIsolatedWorld', { frameId: frame, worldName: 'plug' }, session)).executionContextId; this.worlds.set(frame, id); }
    return id;
  }
  async mainFrame() { return (await this.cdp('Page.getFrameTree')).frameTree.frame.id; }
  async run(what, args = {}, at = null) {   // at: { session, node } runs it with that element as "it"
    for (let go = 0; ; go++) {
      const session = at?.session || '', frame = at?.frame || await this.mainFrame();
      try {
        const ctx = await this.world(frame, session);
        const fn = `function(what, args){ return (${inPage})(what, args, this === globalThis ? null : this); }`;
        let objectId;
        if (at?.node) objectId = (await this.cdp('DOM.resolveNode', { backendNodeId: at.node, executionContextId: ctx }, session)).object.objectId;
        const r = await this.cdp('Runtime.callFunctionOn', { functionDeclaration: fn, arguments: [{ value: what }, { value: args }], returnByValue: true, awaitPromise: true, ...(objectId ? { objectId } : { executionContextId: ctx }) }, session);
        if (r.exceptionDetails) throw new Trouble(String(r.exceptionDetails.exception?.description || r.exceptionDetails.text).split('\n')[0].replace(/^Error: /, ''));
        return r.result.value;
      } catch (e) {
        if (e instanceof Trouble) throw e;
        this.worlds.delete(frame);
        if (/node|object/i.test(e.message) && at && go) throw new Trouble('That part of the page is gone. Read the page again to get fresh refs.');
        if (go >= 2) throw e;
        await sleep(150);
      }
    }
  }

  // ---- reading
  ref(session, frame, node) {
    const k = (session || '') + ':' + node; let r = this.byNode.get(k);
    if (!r) { r = 'e' + this.next++; this.byNode.set(k, r); this.refs.set(r, { session, frame, node }); }
    return r;
  }
  at(ref) {
    const t = this.refs.get(String(ref || '').trim().replace(/^\[|\]$/g, ''));
    if (!t) throw new Trouble(`There's no ${ref} on this page. Read the page again to get fresh refs.`);
    return t;
  }
  async read() {
    const out = [], budget = { nodes: 60000 }; this.parts = []; this.where = [];
    await this.readFrame(await this.mainFrame(), '', 0, out, budget, true);
    return out.join('\n');
  }
  async readFrame(frame, session, depth, out, budget, main = false) {
    const [ax, snap] = await Promise.all([
      this.cdp('Accessibility.getFullAXTree', { frameId: frame }, session),
      this.cdp('DOMSnapshot.captureSnapshot', { computedStyles: [] }, session).catch(() => null)]);
    const press = new Set();
    if (snap) for (const d of snap.documents) { const c = new Set(d.nodes.isClickable?.index || []); d.nodes.backendNodeId.forEach((b, i) => { if (c.has(i) && !['BODY', 'HTML', '#document', 'LABEL'].includes(snap.strings[d.nodes.nodeName[i]])) press.add(b); }); }
    const by = new Map(ax.nodes.map(n => [n.nodeId, n])), kids = n => (n.childIds || []).map(i => by.get(i)).filter(Boolean);
    const role = n => n.ignored ? 'ignored' : String(n.role?.value || '').toLowerCase();
    const has = new Map();   // does anything inside take a press?
    const holds = n => { let v = has.get(n.nodeId); if (v === undefined) { has.set(n.nodeId, false); v = kids(n).some(k => PRESSABLE.has(role(k)) || (press.has(k.backendDOMNodeId) && PLAIN.has(role(k)) && textOf(k)) || holds(k)); has.set(n.nodeId, v); } return v; };
    const textOf = n => { let s = '', stack = [n], left = 400; while (stack.length && left--) { const x = stack.shift(); if (role(x) === 'statictext') s += (x.name?.value || '') + ' '; else stack.unshift(...kids(x)); } return tidy(s); };
    const frames = [];
    // for the site memory: which menu or bar each part sits in, and whether it is one of many (a row, a card, a result)
    const part = (r, name, node, to) => { if (main && name) this.parts.push({ role: r, name, ref: this.ref(session, frame, node), to, where, many }); };
    let where = '', many = false;
    const walk = (n, d) => {
      const w = where, y = many, r = role(n); if (['banner', 'navigation', 'contentinfo'].includes(r)) where = r; else if (['row', 'article', 'feed', 'gridcell', 'treeitem', 'log'].includes(r) || (r === 'listitem' && !where)) many = true;
      const from = out.length; step(n, d); if (main) { this.where.length = Math.min(this.where.length, out.length); for (let i = from; i < out.length; i++) this.where[i] ||= where; } where = w; many = y;
    };
    const step = (n, d) => {
      if (budget.nodes-- <= 0) return;
      const r = role(n), pad = '  '.repeat(Math.min(d, 12)), name = tidy(n.name?.value || '');
      if (r === 'statictext') { words(pad, n.name?.value || ''); return; }
      if (r === 'inlinetextbox' || r === 'linebreak') return;
      if (r === 'iframe') { const at = out.push(`${pad}- frame "${short(name, 80)}"`); frames.push({ at, node: n.backendDOMNodeId, d: d + 1 }); return; }
      if (PLAIN.has(r) || !r) {
        if (n.backendDOMNodeId && press.has(n.backendDOMNodeId) && !holds(n)) { const t = name || textOf(n); if (t) { part('clickable', t, n.backendDOMNodeId); out.push(`${pad}- clickable "${short(t, 200)}" [${this.ref(session, frame, n.backendDOMNodeId)}]`); return; } }
        if (BREAKS.has(r)) apart = true;
        for (const k of kids(n)) walk(k, d);
        if (BREAKS.has(r)) apart = true;
        return;
      }
      const p = Object.fromEntries((n.properties || []).map(x => [x.name, x.value?.value])), can = PRESSABLE.has(r) || (n.backendDOMNodeId && press.has(n.backendDOMNodeId) && !holds(n));
      let line = `${pad}- ${ALSO[r] || r}`;
      if (name) line += ` "${short(name, 300)}"`;
      if (can && n.backendDOMNodeId) part(ALSO[r] || r, name, n.backendDOMNodeId, p.url);
      if (can && n.backendDOMNodeId) line += ` [${this.ref(session, frame, n.backendDOMNodeId)}]`;
      if (p.level && r === 'heading') line += ` level ${p.level}`;
      if (n.value?.value !== undefined && n.value.value !== '' && r !== 'link' && String(n.value.value) !== name) line += ` value "${short(tidy(String(n.value.value)), 200)}"`;
      if (p.checked === 'true' || p.checked === true || p.pressed === 'true') line += ' (on)'; else if (['checkbox', 'switch', 'radio'].includes(r)) line += ' (off)';
      if (p.selected === true) line += ' (selected)';
      if (p.expanded === true) line += ' (open)'; else if (p.expanded === false) line += ' (closed)';
      if (p.disabled) line += ' (greyed out)'; if (p.required) line += ' (required)'; if (p.invalid && p.invalid !== 'false') line += ' (not accepted)'; if (p.focused) line += ' (typing here)';
      if (n.description?.value && tidy(n.description.value) !== name) line += ` (${short(tidy(n.description.value), 120)})`;
      if (p.url && r === 'link') line += ` -> ${short(p.url, 160)}`;
      const inside = kids(n), start = out.push(line);
      if (r === 'combobox' && !p.editable) { const o = inside.flatMap(function f(k) { return ['option', 'menulistoption'].includes(role(k)) ? [k] : kids(k).flatMap(f); }); if (o.length) { out[start - 1] += ' choices: ' + short(o.map(k => tidy(k.name?.value || '')).join(' | '), 600); return; } }
      if (['textfield', 'textbox', 'searchbox'].includes(r)) return;
      for (const k of inside) walk(k, d + 1);
      if (out.length > start && name) { const same = out.slice(start); if (same.length === 1 && same[0].trim() === '- text: ' + name.trim()) out.length = start; }   // the words were already in the name
    };
    let apart = true, raw = '', line = -1;   // words that run on from each other are put back into one line, spaces and all
    const words = (pad, t) => {
      if (!apart && line === out.length - 1 && raw.length < 1500 && out[line].startsWith(pad + '- text: ')) { raw += t; out[line] = pad + '- text: ' + tidy(raw); return; }
      if (!tidy(t)) return; raw = t; line = out.push(pad + '- text: ' + tidy(t)) - 1; apart = false;
    };
    const roots = ax.nodes.filter(n => !n.parentId || !by.has(n.parentId)); for (const n of roots) walk(n, depth);
    for (const f of frames.reverse()) {   // last first, so the places stay right
      try {
        const id = (await this.cdp('DOM.describeNode', { backendNodeId: f.node }, session)).node.frameId; if (!id) continue;
        const inner = []; await this.readFrame(id, this.frames.get(id) || session, f.d, inner, budget);
        if (inner.length) { out.splice(f.at, 0, ...inner); if (main) this.where.splice(f.at, 0, ...inner.map(() => '')); }
      } catch {}
    }
  }

  // ---- finding a spot on the screen
  async spot(ref) {
    const t = this.at(ref);
    const r = await this.run('spot', {}, t);
    if (r.no) throw new Trouble(r.no);
    let { x, y } = r;
    // a frame's own corner has to be added, frame by frame, up to the page
    let session = t.session, frame = t.frame, main = await this.mainFrame();
    for (let i = 0; frame !== main && i < 8; i++) {
      const up = await this.parent(frame, session);
      if (!up) break;
      const o = await this.run('corner', {}, up); x += o.x; y += o.y; session = up.session; frame = up.frame;
    }
    return { x, y, t };
  }
  async spotNow(ref) { const t = this.at(ref); if (t.frame !== await this.mainFrame()) return null; return this.run('where', {}, t); }   // without scrolling to it
  async checked(ref) { return (await this.run('checked', {}, this.at(ref))); }
  async parent(frame, session) {
    for (const s of new Set([session, '', ...this.frames.values()])) {
      if (this.frames.get(frame) === s) continue;   // its owner lives in another process
      try { const o = await this.cdp('DOM.getFrameOwner', { frameId: frame }, s); const d = (await this.cdp('DOM.describeNode', { backendNodeId: o.backendNodeId }, s)).node; if (d) return { session: s, node: o.backendNodeId, frame: await this.frameOf(frame, s) }; } catch {}
    }
    return null;
  }
  async frameOf(child, session) {   // which frame holds this one
    const look = t => { for (const c of t.childFrames || []) { if (c.frame.id === child) return t.frame.id; const r = look(c); if (r) return r; } return null; };
    const tree = (await this.cdp('Page.getFrameTree', {}, session)).frameTree;
    if (look(tree)) return look(tree);
    // frames in another process aren't in the tree: the owner is whichever frame can turn its <iframe> into an object
    return tree.frame.id;
  }
  /// What sits at a ref or a spot, so the person can be asked about it: its words, and whether it takes a secret.
  async about(ref) { return this.tell(this.at(ref)); }
  async nameOf(t) { try { return tidy((await this.cdp('Accessibility.getPartialAXTree', { backendNodeId: t.node, fetchRelatives: false }, t.session)).nodes[0]?.name?.value || ''); } catch { return ''; } }
  async aboutSpot(x, y) {
    try {
      let session = '', frame = await this.mainFrame();
      for (let deep = 0; deep < 8; deep++) {
        const s = await this.run('scroll', {}, { session, frame }), n = await this.cdp('DOM.getNodeForLocation', { x: Math.round(x + s.x), y: Math.round(y + s.y), includeUserAgentShadowDOM: false }, session), t = { session, frame: n.frameId, node: n.backendNodeId };
        const d = (await this.cdp('DOM.describeNode', { backendNodeId: t.node }, session)).node, inside = /^I?FRAME$/.test(d.nodeName) && this.frames.get(d.frameId); if (!inside) return await this.tell(t);
        const c = await this.run('corner', {}, t); x -= c.x; y -= c.y; session = inside; frame = d.frameId;   // a frame from another site: go on looking in there
      }
    } catch {} return { words: '' };
  }
  async tell(t) { return { ...(await this.run('about', {}, t)), name: await this.nameOf(t) }; }
  /// What the keys go to, also when that is in a frame.
  async aboutFocus() {
    try {
      let session = '', frame = await this.mainFrame(), root = null;
      const find = 'function() { let a = (this === globalThis ? document : this).activeElement; while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement; return a; }';
      for (let deep = 0; deep < 12; deep++) {
        const executionContextId = await this.world(frame, session), objectId = root && (await this.cdp('DOM.resolveNode', { backendNodeId: root, executionContextId }, session)).object.objectId;
        const o = (await this.cdp('Runtime.callFunctionOn', { functionDeclaration: find, ...(objectId ? { objectId } : { executionContextId }) }, session)).result.objectId; if (!o) break;
        const d = (await this.cdp('DOM.describeNode', { objectId: o }, session)).node, shut = d.shadowRoots?.find(r => r.shadowRootType === 'closed'); if (d.nodeName === 'BODY') break;
        if (shut && shut.backendNodeId !== root) { root = shut.backendNodeId; continue; } root = null;
        if (!/^I?FRAME$/.test(d.nodeName)) return await this.tell({ session, frame, node: d.backendNodeId });
        frame = d.frameId; session = this.frames.get(frame) ?? session;
      }
    } catch {} return { words: '' };
  }

  // ---- hands
  async mouse(type, x, y, more = {}) { await this.cdp('Input.dispatchMouseEvent', { type, x, y, pointerType: 'mouse', ...more }); }
  async click(x, y, { button = 'left', times = 1, held = 0 } = {}) { return this.lend(async () => {
    this.moved(x, y); await this.mouse('mouseMoved', x, y);
    const bit = { left: 1, right: 2, middle: 4 }[button] || 1;
    for (let i = 1; i <= times; i++) {
      await this.free(this.mouse('mousePressed', x, y, { button, buttons: bit, clickCount: i, modifiers: held }));
      await this.free(this.mouse('mouseReleased', x, y, { button, buttons: 0, clickCount: i, modifiers: held }));
    }
  }); }
  /// A page's own pop-up box holds up the click that opened it, so stop waiting once one shows.
  free(promise) { promise.catch(() => {}); return Promise.race([promise, (async () => { for (let i = 0; i < 60; i++) { await sleep(50); if (this.dialog) return; } })()]); }
  async hover(x, y) { return this.lend(async () => { this.moved(x, y); await this.mouse('mouseMoved', x, y); }); }
  async drag(a, b) { return this.lend(async () => {
    this.moved(a.x, a.y); await this.cdp('Input.setInterceptDrags', { enabled: true });
    let data = null; const got = (_e, m, p) => { if (m === 'Input.dragIntercepted') data = p.data; }; this.dbg.on('message', got);
    try {
      await this.mouse('mouseMoved', a.x, a.y); await this.mouse('mousePressed', a.x, a.y, { button: 'left', buttons: 1, clickCount: 1 });
      for (let i = 1; i <= 10; i++) { const x = a.x + (b.x - a.x) * i / 10, y = a.y + (b.y - a.y) * i / 10; this.moved(x, y); await this.free(this.mouse('mouseMoved', x, y, { button: 'left', buttons: 1 })); if (data) break; await sleep(16); }
      if (data) { this.moved(b.x, b.y); for (const type of ['dragEnter', 'dragOver', 'drop']) await this.cdp('Input.dispatchDragEvent', { type, x: b.x, y: b.y, data }); }
      await this.mouse('mouseReleased', b.x, b.y, { button: 'left', buttons: 0, clickCount: 1 });
    } finally { this.dbg.removeListener('message', got); await this.cdp('Input.setInterceptDrags', { enabled: false }).catch(() => {}); }
  }); }
  async wheel(x, y, dx, dy) { return this.lend(async () => { this.moved(x, y); await this.free(this.mouse('mouseWheel', x, y, { deltaX: dx, deltaY: dy })); await sleep(250); }); }
  async type(ref, text, { clear = true } = {}) {
    const t = this.at(ref), r = await this.run('ready', { clear, text }, t);
    if (r.no) throw new Trouble(r.no);
    if (r.done) return;   // a date, colour or slider box: set straight
    const s = await this.spot(ref).catch(() => null); if (s) this.moved(s.x, s.y);
    if (clear && !text) { if (r.had) await this.press('Backspace'); return; }
    await this.insert(text);
  }
  async insert(text) {
    const parts = String(text).split(/(\r?\n|\t)/);
    for (const p of parts) { if (/^\r?\n$/.test(p)) await this.press('Shift+Enter'); else if (p === '\t') await this.press('Tab'); else if (p) await this.cdp('Input.insertText', { text: p }, await this.focusSession()); }
  }
  async focusSession() { return ''; }
  async press(combo) {
    let parts = String(combo).split('+'); if (combo === '+' || combo.endsWith('++')) parts = [...parts.slice(0, -2).filter(Boolean), '+'];
    const last = parts.pop(); let mods = 0;
    for (const m of parts) { const v = MODS[m.trim().toLowerCase()]; if (!v) throw new Trouble(`"${m}" isn't a key to hold. Use Ctrl, Shift, Alt or Meta.`); mods |= v; }
    let k = KEYS[last.toLowerCase()];
    if (!k) {
      if ([...last].length !== 1) throw new Trouble(`"${last}" isn't a key I know. Use one letter, or a name like Enter, Tab, Escape, ArrowDown, PageDown, F5.`);
      const up = last.toUpperCase(), code = /[A-Z]/.test(up) ? 'Key' + up : /[0-9]/.test(last) ? 'Digit' + last : '', shown = mods & 8 ? up : last;
      k = [shown, code, /[A-Z0-9]/.test(up) ? up.charCodeAt(0) : 0, mods & 7 ? undefined : shown];
    }
    const [key, code, n, text] = k, e = { key, code, windowsVirtualKeyCode: n, modifiers: mods };
    const commands = mods === 2 || mods === 4 ? { a: ['selectAll'], c: ['copy'], x: ['cut'], v: ['paste'], z: ['undo'] }[key.toLowerCase()] : undefined;
    await this.free(this.cdp('Input.dispatchKeyEvent', { type: text && !(mods & 7) ? 'keyDown' : 'rawKeyDown', ...e, ...(text && !(mods & 7) ? { text, unmodifiedText: text } : {}), ...(commands ? { commands } : {}) }));
    await this.free(this.cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...e }));
  }
  async choose(ref, options) { const r = await this.run('choose', { options }, this.at(ref)); if (r.no) throw new Trouble(r.no); return r.chose; }
  async files(ref, paths) { const t = this.at(ref); const a = await this.run('about', {}, t); if (!a.file) throw new Trouble('That isn\'t a "choose file" box.'); await this.cdp('DOM.setFileInputFiles', { files: paths, backendNodeId: t.node }, t.session); }
  async answer(accept, text) {
    if (!this.dialog) throw new Trouble('There is no pop-up box open on this page.');
    const d = this.dialog; await this.cdp('Page.handleJavaScriptDialog', { accept, ...(text !== undefined ? { promptText: String(text) } : {}) }, d.session); this.dialog = null;
  }
  async picture({ full = false, ref = null, stage = null } = {}) {
    const m = await this.cdp('Page.getLayoutMetrics'), v = m.cssVisualViewport || m.cssLayoutViewport, all = m.cssContentSize;
    let clip = { x: v.pageX, y: v.pageY, width: v.clientWidth, height: v.clientHeight };
    if (full) clip = { x: 0, y: 0, width: all.width, height: Math.min(all.height, 12000) };
    if (ref) { const t = this.at(ref), s = await this.spot(ref), b = await this.run('box', {}, t); clip = { x: Math.max(0, v.pageX + s.x - b.width / 2 - 8), y: Math.max(0, v.pageY + s.y - b.height / 2 - 8), width: b.width + 16, height: b.height + 16 }; }
    const scale = Math.min(1, 1568 / Math.max(clip.width, full ? 1 : clip.height), full ? 8000 / clip.height : 1);
    const done = data => ({ data, scale, width: Math.round(clip.width * scale), height: Math.round(clip.height * scale), cut: full && all.height > 12000 });
    const fits = !full && clip.x >= v.pageX - 1 && clip.y >= v.pageY - 1 && clip.x + clip.width <= v.pageX + v.clientWidth + 1 && clip.y + clip.height <= v.pageY + v.clientHeight + 1;
    if (stage || fits) {   // copying what is drawn is quick, and away from the real window it is the only way that works
      const z = this.wc.getZoomFactor(); let from = v; if (!fits) { await stage.tall(Math.ceil(Math.min(all.height, 12000) * z)); const n = await this.cdp('Page.getLayoutMetrics'); from = n.cssVisualViewport || n.cssLayoutViewport; }
      const p = await Promise.race([this.wc.capturePage({ x: Math.max(0, Math.round((clip.x - from.pageX) * z)), y: Math.max(0, Math.round((clip.y - from.pageY) * z)), width: Math.round(clip.width * z), height: Math.round(clip.height * z) }), sleep(5000)]).catch(() => null);
      if (p && !p.isEmpty()) { const r = done(''); r.data = p.resize({ width: r.width, height: r.height, quality: 'best' }).toJPEG(80).toString('base64'); return r; }
    }
    const take = most => this.cdp('Page.captureScreenshot', { format: 'jpeg', quality: 80, clip: { ...clip, scale }, captureBeyondViewport: full || !!ref }, '', most, 'The picture didn\'t come. Try once more. read_page and everything else still work.');
    const r = await take(full ? 4000 : 2000).catch(() => { this.wc.invalidate(); return take(10000); });   // a still page in the background now and then waits for something to draw, so have it drawn afresh
    return done(r.data);
  }
  /// Waits for the page to stop loading and settle, but never for long.
  async settle(most = 8000) {
    const end = Date.now() + most; await sleep(120); let quiet = 0;
    while (Date.now() < end && quiet < 2 && !this.dialog) { if (this.wc.isLoadingMainFrame()) quiet = 0; else quiet++; await sleep(120); }
  }
}
const tidy = s => String(s).replace(/[\s\u200b\ufeff]+/g, ' ').trim();
const short = (s, n) => s.length > n ? s.slice(0, n) + '…' : s;
