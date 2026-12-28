// Runs beside the page, out of the page's reach. "it" is the element being worked on. Kept as one plain function because it is sent over as text.
export const inPage = (function (what, args, it) {
  const view = el => (el.ownerDocument || el).defaultView;
  const shown = el => { const r = el.getBoundingClientRect(), s = view(el).getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const el = it && it.nodeType === 3 ? it.parentElement : it;
  const upTo = (n, sel) => { while (n) { if (n.nodeType === 1 && n.matches(sel)) return n; n = n.parentNode || n.host; } return null; };
  const words = n => { if (!n) return ''; const a = n.getAttribute && (n.getAttribute('aria-label') || n.getAttribute('title')); return ((n.tagName === 'INPUT' ? n.value : '') || n.innerText || a || '').replace(/\s+/g, ' ').trim().slice(0, 120); };
  const secret = n => { if (!n || !n.matches) return ''; const ac = (n.getAttribute('autocomplete') || '').toLowerCase(), id = [n.name, n.id, n.placeholder, n.getAttribute('aria-label')].join(' ').toLowerCase();
    if (n.type === 'password' || /password|one-time-code/.test(ac)) return 'password';
    if (/cc-(number|csc|exp)/.test(ac) || /card.?number|cardnum|cc.?num|\bcvv\b|\bcvc\b|security code/.test(id)) return 'card'; return ''; };
  const cookies = n => { for (let i = 0; n && i < 7; i++, n = n.parentElement || (n.getRootNode() || {}).host) { const t = n.innerText || ''; if (t.length > 3000) return false; if (/cookie/i.test(t)) return true; } return false; };
  const sender = n => { const f = n && n.form; if (!f) return ''; const b = f.querySelector('button:not([type=button]):not([type=reset]), input[type=submit], input[type=image]'); return words(b); };
  if (what === 'scroll') return { x: scrollX, y: scrollY };
  if (what === 'corner') { const r = el.getBoundingClientRect(), s = view(el).getComputedStyle(el); return { x: r.left + el.clientLeft + parseFloat(s.paddingLeft), y: r.top + el.clientTop + parseFloat(s.paddingTop) }; }
  if (what === 'where') { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
  if (what === 'checked') return !!(el.control || el).checked;
  if (what === 'box') { const r = el.getBoundingClientRect(); return { width: r.width, height: r.height }; }
  if (what === 'spot') {
    if (!el.isConnected) return { no: 'That part of the page is gone. Read the page again to get fresh refs.' };
    let t = el; if (t.tagName === 'OPTION') t = t.closest('select') || t;
    if (!shown(t)) { const l = t.labels && [...t.labels].find(shown); if (l) t = l; else { const k = [...t.querySelectorAll('*')].find(shown); if (k) t = k; else return { no: 'That part of the page is hidden right now, so it can\'t be pressed. Something else may need to be opened first.' }; } }
    t.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    const rs = [...t.getClientRects()].filter(r => r.width > 1 && r.height > 1), root = t.getRootNode(), W = innerWidth, H = innerHeight;
    const good = (x, y) => { let h = root.elementFromPoint ? root.elementFromPoint(x, y) : document.elementFromPoint(x, y); return h && (h === t || t.contains(h) || h.contains(t) && h.tagName === 'LABEL' || (h.shadowRoot && h.shadowRoot.contains(t))); };
    let first = null, cover = null;
    for (const r of rs) for (const [fx, fy] of [[.5, .5], [.25, .5], [.75, .5], [.5, .2], [.5, .8]]) {
      const x = Math.min(Math.max(r.left + r.width * fx, 1), W - 1), y = Math.min(Math.max(r.top + r.height * fy, 1), H - 1);
      if (!first) { first = { x, y }; cover = document.elementFromPoint(x, y); }
      if (good(x, y)) return { x, y };
    }
    if (!first) { const r = t.getBoundingClientRect(); first = { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
    if (args.any) return first;
    return { no: 'Something is lying over that part of the page' + (cover ? ' (' + (words(cover) || cover.tagName.toLowerCase()).slice(0, 80) + ')' : '') + ', so it can\'t be pressed. Close or accept that first.' };
  }
  if (what === 'about') {
    const p = upTo(el, 'a,button,input,select,textarea,summary,label,[role],[onclick],[tabindex]') || el, link = upTo(el, 'a[href]');
    const sub = p.matches && p.matches('button:not([type=button]):not([type=reset]), input[type=submit], input[type=image]');
    return { words: words(p), secret: secret(p.tagName === 'LABEL' ? p.control : p), file: p.tagName === 'INPUT' && p.type === 'file', tag: p.tagName.toLowerCase(), type: p.type || '', sends: !!(sub && p.form), link: link ? link.href : '', submit: p.matches && p.matches('input,select') ? sender(p) : '', cookies: cookies(p) };
  }
  if (what === 'focus') { let a = document.activeElement; while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement; if (!a) return { words: '' };
    return { words: words(a), secret: secret(a), tag: a.tagName.toLowerCase(), type: a.type || '', submit: a.tagName === 'INPUT' ? sender(a) : '', frame: a.tagName === 'IFRAME' }; }
  if (what === 'ready') {
    let t = el; if (!t.matches('input,textarea,select,[contenteditable]')) t = t.control || t.querySelector('input,textarea,[contenteditable]:not([contenteditable=false])') || (t.isContentEditable ? t : null);
    if (!t) return { no: 'That isn\'t something to type in.' };
    if (t.disabled) return { no: 'That box is greyed out.' }; if (t.readOnly) return { no: 'That box can only be read, not typed in.' };
    if (t.tagName === 'SELECT') return { no: 'That\'s a list to choose from. Use choose_option.' };
    if (/^(checkbox|radio|button|submit|reset|image)$/.test(t.type)) return { no: 'That isn\'t a box to type in. Click it instead.' };
    if (t.type === 'file') return { no: 'That\'s a "choose file" box. Use upload_file.' };
    t.scrollIntoView({ block: 'center', behavior: 'instant' }); t.focus({ preventScroll: true });
    if (/^(date|time|datetime-local|month|week|color|range)$/.test(t.type)) {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(t, args.text);
      if (t.value !== args.text && t.type !== 'range' && args.text) return { no: 'The box didn\'t take that. It wants ' + ({ date: '2026-12-31', time: '18:30', 'datetime-local': '2026-12-31T18:30', month: '2026-12', week: '2026-W52', color: '#ff8800' }[t.type]) + ' as the shape.' };
      t.dispatchEvent(new Event('input', { bubbles: true, composed: true })); t.dispatchEvent(new Event('change', { bubbles: true })); return { done: true };
    }
    const had = 'value' in t ? t.value : t.textContent;
    if ('value' in t) { if (args.clear) t.select(); else try { t.setSelectionRange(t.value.length, t.value.length); } catch (e) {} }
    else { const s = getSelection(), r = document.createRange(); r.selectNodeContents(t); if (!args.clear) r.collapse(false); s.removeAllRanges(); s.addRange(r); }
    return { had: !!had };
  }
  if (what === 'choose') {
    const t = el.tagName === 'SELECT' ? el : el.tagName === 'OPTION' ? el.closest('select') : el.control && el.control.tagName === 'SELECT' ? el.control : null;
    if (!t) return { no: 'That isn\'t a plain list. Click it to open it, read the page, then click the choice.' };
    if (t.disabled) return { no: 'That list is greyed out.' };
    const clean = s => String(s).replace(/\s+/g, ' ').trim().toLowerCase(), want = args.options.map(clean), all = [...t.options];
    const pick = want.map(w => all.find(o => clean(o.label) === w || clean(o.value) === w) || all.find(o => clean(o.label).includes(w)));
    const bad = pick.findIndex(p => !p); if (bad >= 0) return { no: 'There\'s no "' + args.options[bad] + '" in that list. It has: ' + all.map(o => o.label.trim()).slice(0, 60).join(' | ') };
    if (pick.some(o => o.disabled)) return { no: 'That choice is greyed out.' };
    if (t.multiple) all.forEach(o => { o.selected = pick.includes(o); }); else pick[0].selected = true;
    t.dispatchEvent(new Event('input', { bubbles: true, composed: true })); t.dispatchEvent(new Event('change', { bubbles: true }));
    return { chose: pick.map(o => o.label.trim()) };
  }
  if (what === 'has') { const t = (document.body ? document.body.innerText : '').replace(/\s+/g, ' ').toLowerCase(); return t.includes(args.text.replace(/\s+/g, ' ').toLowerCase()); }
  throw new Error('?');
}).toString();
