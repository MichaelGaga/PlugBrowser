// Plugs AI apps in: finds the ones on this PC and adds Plug Browser to their own list of MCP servers, leaving everything else in the file as it was.
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { writeWhole } from './store.js';

const NAME = 'plug-browser';
const env = process.env, home = () => env.PLUG_HOME || env.USERPROFILE || env.HOME, roaming = () => env.APPDATA || path.join(home(), 'AppData', 'Roaming'), local = () => env.LOCALAPPDATA || path.join(home(), 'AppData', 'Local');
const there = p => fs.existsSync(p);
const under = (dir, want) => { try { return fs.readdirSync(dir).filter(n => want.test(n)).map(n => path.join(dir, n)); } catch { return []; } };

// Claude Desktop keeps its file in a different place when it came from the Store or its newer installer, so every place that exists gets it
const claudeDirs = () => [path.join(roaming(), 'Claude'), ...under(path.join(local(), 'Packages'), /^(Claude|AnthropicPBC\.Claude)_/).map(d => path.join(d, 'LocalCache', 'Roaming', 'Claude')), ...under(path.join(local(), 'Claude-Data'), /Claude_/), path.join(local(), 'Claude-3p')];
export const APPS = [
  { id: 'claude-desktop', name: 'Claude Desktop', files: () => claudeDirs().filter(there).map(d => path.join(d, 'claude_desktop_config.json')), found: () => claudeDirs().some(there) || under(path.join(local(), 'Packages'), /^(Claude|AnthropicPBC\.Claude)_/).length > 0 || there(path.join(local(), 'AnthropicClaude')), then: 'Quit Claude from its icon by the clock, then open it again.' },
  { id: 'claude-code', name: 'Claude Code', files: () => [path.join(home(), '.claude.json')], found: () => there(path.join(home(), '.claude.json')) || there(path.join(home(), '.claude')), cli: 'claude', then: 'Start a new Claude Code session.' },
  { id: 'chatgpt', name: 'ChatGPT app and Codex', files: () => [path.join(home(), '.codex', 'config.toml')], kind: 'toml', found: () => there(path.join(home(), '.codex')), then: 'Close the ChatGPT app or Codex and open it again.' },
  { id: 'cursor', name: 'Cursor', files: () => [path.join(home(), '.cursor', 'mcp.json')], found: () => there(path.join(home(), '.cursor')), then: 'Open Cursor again.' },
  { id: 'vscode', name: 'VS Code (Copilot)', files: () => [path.join(roaming(), 'Code', 'User', 'mcp.json')], root: 'servers', type: 'stdio', found: () => there(path.join(roaming(), 'Code', 'User')), then: 'Open Copilot chat in Agent mode and allow it when VS Code asks.' },
  { id: 'lm-studio', name: 'LM Studio (local models)', files: () => [path.join(home(), '.lmstudio', 'mcp.json')], found: () => there(path.join(home(), '.lmstudio')), then: 'In LM Studio, switch plug-browser on beside the chat.' },
  { id: 'antigravity', name: 'Google Antigravity', files: () => [path.join(home(), '.gemini', 'config', 'mcp_config.json')], found: () => there(path.join(home(), '.gemini', 'config')) || there(path.join(home(), '.antigravity')), then: 'Open Antigravity again.' },
  { id: 'gemini', name: 'Gemini CLI', files: () => [path.join(home(), '.gemini', 'settings.json')], found: () => there(path.join(home(), '.gemini', 'settings.json')), then: 'Start Gemini CLI again.' },
  { id: 'windsurf', name: 'Windsurf', files: () => [path.join(home(), '.codeium', 'windsurf', 'mcp_config.json')], found: () => there(path.join(home(), '.codeium', 'windsurf')), then: 'Open Windsurf again.' },
];

/// These files may hold comments and spare commas, which plain JSON doesn't take.
export function loose(text) {
  const t = text.replace(/^\ufeff/, ''); if (!t.trim()) return { value: {}, plain: true };
  try { return { value: JSON.parse(t), plain: true }; } catch {}
  let out = '', i = 0;
  while (i < t.length) {
    if (t[i] === '"') { let j = i + 1; while (j < t.length && t[j] !== '"') j += t[j] === '\\' ? 2 : 1; out += t.slice(i, j + 1); i = j + 1; }
    else if (t.startsWith('//', i)) { while (i < t.length && t[i] !== '\n') i++; } else if (t.startsWith('/*', i)) { const e = t.indexOf('*/', i); i = e < 0 ? t.length : e + 2; }
    else out += t[i++];
  }
  return { value: JSON.parse(out.replace(/("(?:\\.|[^"\\])*")|,(\s*[}\]])/g, (_m, s, end) => s ?? end)), plain: false };
}
const isMap = v => v && typeof v === 'object' && !Array.isArray(v);
const own = l => { const m = l.match(/^\s*\[\s*mcp_servers\s*\.\s*(?:"([^"]*)"|'([^']*)'|([\w-]+))\s*(?:\.[^\]]*)?\]\s*(#.*)?$/); return m ? m[1] ?? m[2] ?? m[3] : null; };
export function tomlWithout(text) { const out = []; let skip = false; for (const l of text.split(/\r?\n/)) { if (/^\s*\[/.test(l)) skip = own(l) === NAME; if (!skip) out.push(l); } return out.join('\n').replace(/\n{3,}$/, '\n'); }
const tq = s => s.includes("'") ? JSON.stringify(s) : `'${s}'`;

export class Connect {
  constructor({ guard, helper, changed }) { Object.assign(this, { guard, helper, changed }); }
  entry(id, app = {}) { return { ...(app.type ? { type: app.type } : {}), command: this.helper(), args: ['--ai', id] }; }
  has(app, file) { try { const t = fs.readFileSync(file, 'utf8'); if (app.kind === 'toml') return t.split(/\r?\n/).some(l => own(l) === NAME); return isMap(loose(t).value[app.root || 'mcpServers']?.[NAME]); } catch { return false; } }
  list() { return APPS.map(a => { const ai = this.guard.ais.find(x => x.id === a.id); return { id: a.id, name: a.name, found: a.found(), on: !!ai && a.files().some(f => this.has(a, f)), used: ai?.used || 0, since: ai?.since || 0, then: a.then }; }); }
  put(app, file, on) {
    let text = ''; try { text = fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    if (!text && !on) return;
    let next;
    if (app.kind === 'toml') { next = tomlWithout(text).trimEnd(); if (on) { const e = this.entry(app.id); next += `${next ? '\n\n' : ''}[mcp_servers.${NAME}]\ncommand = ${tq(e.command)}\nargs = [${e.args.map(tq).join(', ')}]\ntool_timeout_sec = 120\n`; } else next += '\n'; }
    else {
      let o; try { o = loose(text); } catch { throw new Error(`${file} has a mistake in it, so it was left alone. Fix that file first, or use the link under Any other AI.`); }
      if (!isMap(o.value)) throw new Error(`${file} isn't laid out the usual way, so it was left alone.`);
      const root = app.root || 'mcpServers'; if (o.value[root] !== undefined && !isMap(o.value[root])) throw new Error(`${file} isn't laid out the usual way, so it was left alone.`);
      if (on) { o.value[root] = { ...o.value[root], [NAME]: this.entry(app.id, app) }; } else { if (!o.value[root]?.[NAME]) return; delete o.value[root][NAME]; }
      next = JSON.stringify(o.value, null, 2) + '\n';
    }
    if (next === text) return;
    if (text) fs.writeFileSync(file + '.before-plug-browser', text);   // the file as it was, just in case
    writeWhole(file, next);
  }
  cli(app, on) {   // Claude Code rewrites its own file while it runs, so its own command is the safe way in
    const exe = [path.join(home(), '.local', 'bin', process.platform === 'win32' ? 'claude.exe' : 'claude'), ...(env.PATH || '').split(path.delimiter).map(d => path.join(d, process.platform === 'win32' ? 'claude.exe' : 'claude'))].find(there);
    if (!exe) return Promise.resolve(false);
    const run = args => new Promise(r => execFile(exe, args, { timeout: 20000, windowsHide: true, env: { ...env, HOME: home() } }, e => r(!e)));
    return run(['mcp', 'remove', '--scope', 'user', NAME]).then(gone => on ? run(['mcp', 'add', '--scope', 'user', NAME, '--', this.helper(), '--ai', app.id]) : gone);
  }
  async plug(id) {
    const app = APPS.find(a => a.id === id); if (!app) throw new Error('?');
    const files = app.files(); if (!files.length) throw new Error(`Open ${app.name} once first, so it makes its settings, then press this again.`);
    if (!(app.cli && await this.cli(app, true) && files.some(f => this.has(app, f)))) for (const f of files) this.put(app, f, true);
    this.guard.plug(app.id, app.name);
  }
  async unplug(id) { const app = APPS.find(a => a.id === id); this.guard.unplug(id); if (app) { if (app.cli) await this.cli(app, false); for (const f of app.files()) try { this.put(app, f, false); } catch {} } this.changed(); }
}
