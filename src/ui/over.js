// Pop-ups that lie over the whole window: a question to the person, a sign-in box, and the welcome.
let step = 0, apps = [], C = null; const done = a => { const id = C.id; C = null; document.body.replaceChildren(); plug.do('popDone', id, a); };
plug.on((what, c) => { if (what !== 'card') return; if (C?.id === c.id) return; C = c; step = 0; draw(); });
addEventListener('keydown', e => { if (e.key === 'Escape' && C && !C.welcome) done(null); });
async function draw() { document.body.replaceChildren(h('div.shade', {}, C.welcome ? await welcome() : card())); document.querySelector('input, .go:not(:disabled)')?.focus(); }
function card() {
  const boxes = (C.fields || []).map(f => [f.id, h('input', { type: f.secret ? 'password' : 'text', id: f.id })]), yes = () => done(boxes.length ? Object.fromEntries(boxes.map(([k, b]) => [k, b.value])) : true);
  return h('form.pop', { onsubmit: e => { e.preventDefault(); yes(); } }, h('h1', {}, C.title), C.text && h('p', {}, C.text), boxes.map(([k, b], i) => h('label', {}, C.fields[i].label, b)), h('div.two', {}, h('button.go.big', { type: 'submit' }, C.yes), h('button.big', { type: 'button', onclick: () => done(null) }, C.no)));
}
async function welcome() {
  if (step === 1) apps = await plug.do('apps'); const here = apps.filter(a => a.found || a.on), last = () => { plug.do('welcomed'); done(null); };
  const pages = [
    () => [h('img', { src: 'icon.png', width: 84, height: 84, alt: '' }), h('h1', {}, 'This is your new browser'), h('p', {}, 'Use it like any other: type an address at the top, open tabs, save bookmarks. It runs on Chromium, the same engine Chrome is built on.'), h('button.go.big', { onclick: () => { step++; draw(); } }, 'Next: plug in an AI')],
    () => [h('h1', {}, 'Pick the AI you use'), h('p', {}, here.length ? 'Press Plug in, then open that app again.' : 'None of the AI apps I know are on this PC yet. You can plug one in later from the panel on the right.'), h('div.apps', {}, here.map(a => appRow(a, draw))), h('button.go.big', { onclick: () => { step++; draw(); } }, 'Next: how you stay in charge')],
    () => [h('h1', {}, 'You stay in charge'), h('ul.points', {}, [['eye', 'Watch it', 'Its tabs have an orange plug. The panel on the right says what it\'s doing.'], ['plug', 'It isn\'t signed in as you', 'It has its own tabs. Press "Let AI use this tab" to let it into one of yours.'], ['warn', 'It asks first', 'Before it pays, sends, deletes, or types a password.'], ['stop', 'Stop it', 'The red button on the right stops it at once.']].map(([i, b, t]) => h('li', {}, icon(i, 26), h('div', {}, h('b', {}, b), h('p.sub', {}, t))))), h('button.go.big', { id: 'start', onclick: last }, 'Start browsing')],
  ];
  return h('div.pop.welcome', {}, pages[step](), h('div.dots', {}, [0, 1, 2].map(i => h('i' + (i === step ? '.lit' : '')))));
}
