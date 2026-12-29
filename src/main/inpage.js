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
  const cookies = n => { for (let i = 0; n && i < 7 && !/^(BODY|HTML|MAIN|FORM)$/.test(n.tagName); i++, n = n.parentElement || (n.getRootNode() || {}).host) { const t = n.innerText || ''; if (t.length > 3000) return false; if (/cookie/i.test(t)) return true; } return false; };
  // ---- for deciding whether a step is worth a question
  const SUB = 'button:not([type=button]):not([type=reset]), input[type=submit], input[type=image]', BOX = 'textarea,[contenteditable]:not([contenteditable=false]),[role=textbox],[role=searchbox],input:not([type]),input[type=text],input[type=search],input[type=email],input[type=url],input[type=tel],input[type=number],input[type=password]';
  const boxOf = n => !n.matches ? '' : n.tagName === 'TEXTAREA' || n.isContentEditable || n.matches('[role=textbox]:not(input)') ? 'many' : n.matches(BOX) ? 'one' : '';
  const tidy = s => String(s || '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_./#:?&=]+/g, ' ').replace(/\s+/g, ' ').trim();
  const labelOf = n => { const by = (n.getAttribute('aria-labelledby') || '').split(/\s+/).map(i => i && n.getRootNode().getElementById(i)).filter(Boolean).map(x => x.textContent), all = [n.getAttribute('aria-label'), n.getAttribute('placeholder'), n.getAttribute('data-placeholder'), n.getAttribute('aria-placeholder'), ...by, ...[...n.labels || []].map(l => l.innerText), n.getAttribute('title'), tidy(n.getAttribute('name')), tidy(n.id)]; return all.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim().slice(0, 160); };
  const nameFor = n => [n.getAttribute('aria-label'), n.getAttribute('placeholder'), n.getAttribute('data-placeholder'), n.getAttribute('aria-placeholder'), ...[...n.labels || []].map(l => l.innerText)].map(s => (s || '').trim()).find(Boolean) || '';
  const searches = n => !!n && (n.matches('[type=search],[role=searchbox]') || !!n.closest('search,[role=search]') || /^(q|s|query|keywords?)$/i.test(n.getAttribute('name') || '') || /\b(search|find|filter|look up|where to|postcode|zip code)\b/i.test(labelOf(n)));
  const formSearches = f => !!f && (f.matches('[role=search]') || [...f.elements].some(e => boxOf(e) && searches(e)));
  /// What a button with no words looks like: the names its drawing, picture and classes carry.
  const hint = n => [n, ...[...n.querySelectorAll('*')].slice(0, 30)].flatMap(e => ['id', 'class', 'name', 'data-icon', 'data-testid', 'data-action', 'alt', 'src', 'href', 'xlink:href'].map(k => e === n && k === 'href' ? '' : (e.getAttribute(k) || '').replace(/^data:.*/, '').slice(0, 120)).concat(e.tagName.toLowerCase() === 'title' ? e.textContent : '')).filter(Boolean).map(tidy).join(' ').slice(0, 600);
  /// Going up from a thing, the first part of the page that holds any of these besides itself. Not once a second box to type in comes into it.
  const besides = (n, sel, most) => { let p = n.parentElement; for (let i = 0; p && i < most; i++, p = p.parentElement) { if ([...p.querySelectorAll(BOX)].filter(x => shown(x) && !x.parentElement.closest(BOX)).length > 1) return []; const all = [...p.querySelectorAll(sel)].filter(x => x !== n && !n.contains(x) && shown(x)); if (all.length) return all.slice(0, 12); } return []; };
  /// The box or the few words around a Yes or an OK.
  const around = n => { const d = n.closest('dialog,[role=dialog],[role=alertdialog],[aria-modal=true],[class*="modal" i],[class*="dialog" i]'); let t = d ? d.innerText : ''; for (let p = n.parentElement, i = 0; !d && p && i < 3 && !/^(BODY|MAIN|FORM)$/.test(p.tagName); p = p.parentElement, i++) { const s = p.innerText || ''; if (s.length > 300) break; t = s; } return (t || '').replace(/\s+/g, ' ').trim().slice(0, 600); };
  const formOf = n => { const f = n.form || n.closest('form'); if (!f) return {}; const b = f.querySelector(SUB); return { submit: words(b), icon: !!b && !words(b), posts: (f.getAttribute('method') || '').toLowerCase() === 'post' }; };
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
    const edit = el.isContentEditable && upTo(el, '[contenteditable]:not([contenteditable=false])'), p = edit || upTo(el, 'a,button,input,select,textarea,summary,label,[role=button],[role=link],[role^=menuitem],[role=option],[role=tab],[role=checkbox],[role=radio],[role=switch],[role=treeitem],[role=textbox],[role=searchbox],[role=combobox],[onclick],[tabindex]:not([tabindex^="-"])') || el, link = upTo(el, 'a[href]');
    if (!p.matches) return { words: words(p) };
    const box = boxOf(p), href = link ? link.getAttribute('href').trim() : '', page = !!link && /^https?:/.test(link.href) && !/^#|^$/.test(href) && !link.matches('[role=button],[data-method],[data-confirm]'), button = p.matches('button,input[type=button],input[type=submit],input[type=image],[role=button],a:not([href])') || !!link && !page, near = button ? besides(p, BOX, 5)[0] : null;
    return { words: words(p), own: words(el), secret: secret(p.tagName === 'LABEL' ? p.control : p), file: p.tagName === 'INPUT' && p.type === 'file', tag: p.tagName.toLowerCase(), type: p.type || '', link: link ? link.href : '', page, button, sends: !!(p.matches(SUB) && p.form), cookies: cookies(p), around: around(p), hint: hint(p),
      beside: near ? { say: nameFor(near), label: labelOf(near), many: boxOf(near) === 'many', search: searches(near) } : null, box, label: box ? labelOf(p) : '', say: box ? nameFor(p) : '', searches: box ? searches(p) : p.matches(SUB) && formSearches(p.form), ...formOf(p), near: box ? besides(p, 'button,[role=button],input[type=submit]', 5).map(b => ({ words: words(b), hint: hint(b) })) : [] };
  }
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
