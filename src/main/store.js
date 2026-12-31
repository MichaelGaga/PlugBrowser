// Small files the app keeps for itself, each one JSON. Saved a moment after a change, and swapped in whole so a crash can't leave half a file.
import fs from 'node:fs';
import path from 'node:path';

let dir = '';
export const setDir = d => { dir = d; fs.mkdirSync(d, { recursive: true }); };
export const inDir = name => path.join(dir, name);
const waiting = new Map();
export function load(name, other) { try { return { ...other, ...JSON.parse(fs.readFileSync(inDir(name), 'utf8')) }; } catch { return structuredClone(other); } }
export function writeWhole(file, text, mode) { fs.mkdirSync(path.dirname(file), { recursive: true }); const t = file + '.new'; fs.writeFileSync(t, text, mode && { mode }); if (mode) fs.chmodSync(t, mode); fs.renameSync(t, file); }
export function save(name, value, now = false) {
  waiting.set(name, value);
  if (now) return flush();
  clearTimeout(save.timer); save.timer = setTimeout(flush, 400);
}
export function flush() { for (const [n, v] of waiting) { try { writeWhole(inDir(n), JSON.stringify(v, null, 1)); } catch (e) { console.error('save', n, e.message); } } waiting.clear(); }

/// A list that only grows: one line of JSON each. The newest are kept when it gets long.
export class Log {
  constructor(name, most = 20000) { this.file = inDir(name); this.most = most; }
  add(o) { try { fs.appendFileSync(this.file, JSON.stringify(o) + '\n'); } catch {} }
  all() { try { return fs.readFileSync(this.file, 'utf8').split('\n').filter(Boolean).flatMap(l => { try { return [JSON.parse(l)]; } catch { return []; } }); } catch { return []; } }
  trim() { const a = this.all(); if (a.length > this.most) this.replace(a.slice(-this.most * 0.8 | 0)); }
  replace(a) { writeWhole(this.file, a.map(x => JSON.stringify(x) + '\n').join('')); }
}
