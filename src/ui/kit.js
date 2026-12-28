// Small helpers shared by the app's own screens.
/// h('button.big', { onclick }, 'Words', child) makes an element. Words are always put in as words, never as code.
function h(tag, props, ...kids) {
  const [name, ...cls] = tag.split('.'), el = document.createElement(name || 'div'); if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(props || {})) { if (v === undefined || v === null || v === false) continue; if (k.startsWith('on')) el[k] = v; else if (k === 'class') el.className += ' ' + v; else if (k === 'value' || k === 'checked' || k === 'disabled') el[k] = v; else if (k === 'style') el.style.cssText = v; else el.setAttribute(k, v === true ? '' : v); }
  el.append(...kids.flat(9).filter(x => x !== null && x !== undefined && x !== false)); return el;
}
const PATHS = {
  back: 'M15 5l-7 7 7 7', forward: 'M9 5l7 7-7 7', reload: 'M19 12a7 7 0 1 1-2.1-5M19 4v4h-4', halt: 'M6 6l12 12M18 6L6 18', close: 'M7 7l10 10M17 7L7 17', plus: 'M12 5v14M5 12h14', home: 'M4 11.5L12 5l8 6.5M6.5 10v9h11v-9',
  star: 'M12 4.5l2.3 4.8 5.2.7-3.8 3.6.9 5.2L12 16.3l-4.6 2.5.9-5.2L4.500 10l5.200-.7z', find: 'M10.500 17a6.500 6.500 0 1 0 0-13 6.500 6.500 0 0 0 0 13zM15.500 15.500L20 20', down: 'M12 4v11M7 11l5 5 5-5M5 20h14', up: 'M12 20V5M6 11l6-6 6 6', clock: 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 8v4.500l3 2', gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 9.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM9 19.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z',
  plug: 'M9 3v5M15 3v5M6.500 8h11v3.500a5.500 5.500 0 0 1-11 0zM12 17v4', eye: 'M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', lock: 'M7 11V8a5 5 0 0 1 10 0v3M5.500 11h13v9h-13z', warn: 'M12 4l9 16H3zM12 10v4.500M12 17v.500', stop: 'M8 3.500h8l4.500 4.500v8L16 20.500H8L3.500 16V8z', play: 'M8 5l11 7-11 7z', globe: 'M12 20.500a8.500 8.500 0 1 0 0-17 8.500 8.500 0 0 0 0 17zM3.500 12h17M12 3.500c5 5.500 5 11.500 0 17M12 3.500c-5 5.500-5 11.500 0 17', list: 'M8 6h12M8 12h12M8 18h12M4 6h.100M4 12h.100M4 18h.100', tick: 'M5 12.500l4.500 4.500L19 7.500', copy: 'M9 9h11v11H9zM5 15H4V4h11v1', panel: 'M4 5h16v14H4zM14.500 5v14', hand: 'M6 3l12 9-5.500 1L10 19z',
};
function icon(name, size = 20) { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(s.namespaceURI, 'path'); for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) s.setAttribute(k, v); p.setAttribute('d', PATHS[name]); s.append(p); return s; }
const clock = t => new Date(t).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' }).toUpperCase();
const day = t => { const d = new Date(t), n = new Date(), y = new Date(Date.now() - 864e5), same = x => x.toDateString() === d.toDateString(); return same(n) ? 'Today' : same(y) ? 'Yesterday' : d.toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); };
const size = n => n > 1e9 ? (n / 1e9).toFixed(1) + ' GB' : n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB';
/// One row for each AI app, with its button. Used on the Plug in page and in the welcome.
function appRow(a, again) {
  const msg = h('p.sub', {}, a.on ? (a.used > a.since ? 'Plugged in. Last used ' + (day(a.used) === 'Today' ? 'today' : day(a.used)) + ' at ' + clock(a.used) + '.' : a.then) : a.found ? 'On this PC, ready to plug in.' : 'Not found on this PC.');
  const go = async (what, btn) => { btn.disabled = true; const r = await plug.do(what, a.id); if (r?.bad) { msg.textContent = r.bad; msg.className = 'sub bad'; btn.disabled = false; } else again(); };
  return h('div.app' + (a.on ? '.on' : ''), { 'data-app': a.id }, h('span.dot', {}, icon(a.on ? 'tick' : 'plug')), h('div.grow', {}, h('b', {}, a.name), msg),
    a.on ? h('button', { onclick: e => go('unplug', e.currentTarget) }, 'Unplug') : h('button.go', { disabled: !a.found, onclick: e => go('plug', e.currentTarget) }, 'Plug in'));
}
