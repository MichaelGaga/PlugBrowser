// For the tests: talks to the app's own screens the way a mouse and keyboard would, and finds its pages.
import { execFileSync, spawn } from 'node:child_process'; import path from 'node:path';
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export async function screens(port = 9333) { return (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).filter(t => t.type === 'page' || t.type === 'webview'); }
export async function screen(match, port) {
  let t; for (let i = 0; i < 60 && !t; i++) { try { t = (await screens(port)).find(x => typeof match === 'string' ? x.url.includes(match) : match(x)); } catch {} if (!t) await sleep(250); } if (!t) throw new Error('no screen ' + match);
  const ws = new WebSocket(t.webSocketDebuggerUrl), waits = new Map(); let n = 0; await new Promise((y, no) => { ws.onopen = y; ws.onerror = no; });
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id) { const w = waits.get(d.id); waits.delete(d.id); d.error ? w[1](new Error(d.error.message)) : w[0](d.result); } };
  const send = (method, params = {}) => new Promise((y, no) => { waits.set(++n, [y, no]); ws.send(JSON.stringify({ id: n, method, params })); });
  const run = async js => { const r = await send('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
  const until = async (js, ms = 8000) => { const end = Date.now() + ms; for (;;) { let v; try { v = await run(js); } catch (e) { v = null; } if (v) return v; if (Date.now() > end) throw new Error('waited for: ' + js); await sleep(80); } };
  /// a real mouse press on the first thing that matches, or that has these words
  const press = async (sel, words) => { const s = await until(`(()=>{const e=[...document.querySelectorAll(${JSON.stringify(sel)})].find(e=>e.getClientRects().length&&!e.disabled&&(${JSON.stringify(words ?? null)}===null||e.textContent.includes(${JSON.stringify(words ?? '')})));if(!e)return null;e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`); for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: s[0], y: s[1], button: type === 'mouseMoved' ? 'none' : 'left', clickCount: type === 'mouseMoved' ? 0 : 1 }); await sleep(120); };
  const type = async text => { await send('Input.insertText', { text }); await sleep(60); };
  const key = async (k, mods = 0, code = 0) => { for (const type of ['rawKeyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: k, modifiers: mods, windowsVirtualKeyCode: code || { Enter: 13, Escape: 27 }[k] || k.toUpperCase().charCodeAt(0) }); await sleep(120); };
  return { send, run, until, press, type, key, close: () => ws.close(), url: t.url };
}
const mac = process.platform === 'darwin', real = process.platform === 'win32' && !process.env.RUN, PICS = process.env.PICS || '/tmp', x11 = () => ({ env: { ...process.env, DISPLAY: process.env.DISPLAY || ':9' } });
export const powershell = (script, ...a) => execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(import.meta.dirname, script), ...a.map(String)], { encoding: 'utf8' }).trim();
/// The same on a Mac, through what it offers people who can't use a mouse. Only the program that was started last is meant.
export const osa = (...lines) => execFileSync('osascript', lines.flatMap(l => ['-e', l]), { encoding: 'utf8', timeout: 30000 }).trim();
const macDesk = (what, a, b) => {
  const mine = (...l) => osa('tell application "System Events" to tell (first process whose name is "Plug Browser")', ...l, 'end tell'), each = l => mine('repeat with w in windows', l, 'end repeat');
  if (what === 'minimise' || what === 'small') return each('set value of attribute "AXMinimized" of w to true'); if (what === 'restore') { each('set value of attribute "AXMinimized" of w to false'); return mine('set frontmost to true'); }
  if (what === 'close') return each('click (first button of w whose subrole is "AXCloseButton")'); if (what === 'size') return each(`set size of w to {${a}, ${b}}`); if (what === 'front') return osa('tell application "System Events" to get name of first process whose frontmost is true');
  if (what === 'windows') return mine('set n to {}', 'repeat with w in windows', 'if value of attribute "AXMinimized" of w is false then set end of n to ((item 1 of (get size of w)) as text) & "x" & ((item 2 of (get size of w)) as text)', 'end repeat', 'return n').replaceAll(', ', '\n');
  if (what === 'tray') return a === 'menu' ? mine('click menu bar item 1 of menu bar 2', 'delay 0.5', 'return name of menu items of menu 1 of menu bar item 1 of menu bar 2') : mine('click menu bar item 1 of menu bar 2', 'delay 0.5', `click menu item "${a}" of menu 1 of menu bar item 1 of menu bar 2`);
  if (what === 'keys') return osa(`tell application "System Events" to keystroke "${a}" using {${b}}`); throw new Error('desk ' + what);
};
/// A picture of the whole screen.
export const shot = file => { const f = path.join(PICS, path.basename(file)); try { mac ? execFileSync('screencapture', ['-x', f]) : real ? powershell('desk.ps1', 'picture', path.resolve(f)) : execFileSync('import', ['-window', 'root', f], x11()); } catch (e) { console.log('  no picture ' + f + ': ' + String(e.message).slice(0, 200)); } };
/// What a person does to the window itself: size (across, down), minimise, close.
export const desk = (what, ...a) => { if (mac) return macDesk(what, ...a); if (real) return powershell('desk.ps1', what, ...a); if (what === 'close') return execFileSync('xdotool', ['key', 'alt+F4'], x11()); if (what === 'restore') return execFileSync('xdotool', ['search', '--name', '^Plug Browser$', 'windowmap', 'windowactivate'], x11()); return execFileSync('xdotool', ['search', '--name', 'Plug Browser', ...(what === 'size' ? ['windowsize', ...a.map(String)] : ['windowminimize'])], x11()); };
/// Starts the program with its own data folder: a plain build with run.sh, the Windows one under Wine with RUN=tests/run-wine.sh, or on Windows itself the program in APP.
export function start(data, { port = 9333, args = [], env = {} } = {}) {
  const opt = { env: { ...process.env, DBG: port, ...env, ...(real || mac ? { PLUG_DATA: path.resolve(data) } : {}) }, stdio: ['ignore', 'pipe', 'pipe'], detached: !real }, here = f => new URL('../' + f, import.meta.url).pathname;
  const p = real || mac ? spawn(process.env.APP, ['--remote-debugging-port=' + port, ...args], opt) : spawn(here(process.env.RUN || 'run.sh'), [data, ...args], opt); p.out = ''; for (const s of [p.stdout, p.stderr]) s.on('data', d => { p.out += d; });
  p.stop = () => { try { real ? execFileSync('taskkill', ['/pid', p.pid, '/T', '/F'], { stdio: 'ignore' }) : process.kill(-p.pid, 'SIGKILL'); } catch {} }; return p;
}
export const own = p => process.env.RUN ? 'Z:' + p.replaceAll('/', '\\') : path.resolve(p);   // a path as the program sees it
let good = 0, bad = 0; const said = []; if (process.env.GITHUB_ACTIONS) { const log = console.log; console.log = (...a) => { said.push(a.join(' ')); log(...a); }; process.on('exit', () => log(`::notice title=${path.basename(process.argv[1])}::` + said.join('\n').slice(0, 30000).replace(/%/g, '%25').replace(/\r/g, '').replace(/\n/g, '%0A'))); }   // so a run's results can be read on its own page
export const ok = (name, v, more = '') => { if (v) { good++; console.log('  ok  ' + name); } else { bad++; console.log('  BAD ' + name + ' ' + String(more).slice(0, 600)); } }; export const sum = () => { console.log(`${good} good, ${bad} bad`); return bad; };
