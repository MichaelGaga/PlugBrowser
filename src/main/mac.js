// What only a Mac needs: its menu, a place in Applications, and a script that puts a new version in. On Windows none of this runs.
import { app, Menu, dialog } from 'electron';
import path from 'node:path';
import { spawn } from 'node:child_process';

export const mac = process.platform === 'darwin';
/// Where Plug Browser.app is.
export const bundle = () => path.resolve(path.dirname(process.execPath), '..', '..');
/// For `open`, which starts an app the way the Dock does. The tests' settings go along when there are any.
const opens = at => [...['PLUG_DATA', 'PLUG_ARGS', 'PLUG_UPDATE_FROM'].flatMap(k => process.env[k] ? ['--env', `${k}=${process.env[k]}`] : []), at, ...(process.env.PLUG_ARGS ? ['--args', ...process.env.PLUG_ARGS.split(' ')] : [])];

/// It has to be in Applications before anything is written down: from anywhere else a Mac runs a new app out of a hidden folder that changes each time, so AI apps couldn't find it and updates couldn't go in. Says whether to go on.
export async function settled() {
  if (!app.isPackaged || process.env.PLUG_DATA || app.isInApplicationsFolder()) return true;
  const { response } = await dialog.showMessageBox({ message: 'Move Plug Browser to your Applications folder?', detail: 'It has to be there so AIs can find it and it can keep itself up to date.', buttons: ['Move it', 'Quit'], defaultId: 0, cancelId: 1 });
  if (response === 0) try { if (app.moveToApplicationsFolder({ conflictHandler: () => true })) return false; throw new Error('macOS didn\'t allow it.'); } catch (e) { dialog.showErrorBox('It couldn\'t be moved', `${e.message}\n\nDrag Plug Browser to your Applications folder yourself, then open it there.`); }
  app.quit(); return false;
}

/// Without a menu a Mac app has no copy and paste. Most of these keys are taken earlier, in main.js.
export function menu(actions) {
  const item = (label, accelerator, click) => ({ label, accelerator, click }), line = { type: 'separator' };
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Plug Browser', submenu: [{ role: 'about' }, item('Settings...', 'Cmd+,', () => actions.inner('settings')), item('Look for an Update', undefined, () => { actions.inner('settings'); actions.lookUpdate(); }), line, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, line, { role: 'quit' }] },
    { label: 'File', submenu: [item('New Tab', 'Cmd+T', () => actions.tab()), item('Reopen Closed Tab', 'Cmd+Shift+T', () => actions.reopen()), item('Close Tab', 'Cmd+W', () => actions.close()), line, item('Save Page...', 'Cmd+S', () => actions.save()), item('Print...', 'Cmd+P', () => actions.print())] },
    { role: 'editMenu' },
    { label: 'View', submenu: [item('Reload', 'Cmd+R', () => actions.reload()), line, item('Bigger', 'Cmd+=', () => actions.zoom(1)), item('Smaller', 'Cmd+-', () => actions.zoom(-1)), item('Normal Size', 'Cmd+0', () => actions.zoom(0)), line, { role: 'togglefullscreen' }] },
    { label: 'AI', submenu: [item('Stop the AI', 'Cmd+Shift+X', () => actions.stop()), item('Let AI Carry On', undefined, () => actions.carryOn()), line, item('Plug in an AI', undefined, () => actions.inner('connect'))] },
    { label: 'Window', submenu: [{ role: 'minimize' }, { role: 'zoom' }, line, { role: 'front' }] },
  ]));
}

/// Waits for this copy to close, swaps the new one in, and opens it. If the new one can't go in, the old one goes back.
export function swap(fresh, dir) {
  const go = 'pid=$1; new=$2; at=$3; dir=$4; shift 4; i=0; while kill -0 "$pid" 2>/dev/null && [ $i -lt 150 ]; do sleep 0.2; i=$((i+1)); done; if mv "$at" "$dir/old"; then mv "$new" "$at" || { rm -rf "$at"; mv "$dir/old" "$at"; }; fi; open "$@"; rm -rf "$dir"';
  spawn('/bin/sh', ['-c', go, 'sh', String(process.pid), fresh, bundle(), dir, ...opens(bundle())], { detached: true, stdio: 'ignore', cwd: '/' }).on('error', () => {}).unref();
}
