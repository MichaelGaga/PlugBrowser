// The Mac version, made on a Mac from Electron's two downloads: one Plug Browser.app that runs on Intel and on Apple silicon, and Plug-Browser-Mac.zip with it inside.
//   node build.mjs mac --arm=<electron-…-darwin-arm64.zip> --x64=<electron-…-darwin-x64.zip> [--version=…]
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
const run = (cmd, ...a) => execFileSync(cmd, a, { stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8', maxBuffer: 1 << 26 }), ID = 'com.mikesmoddingworkshop.plugbrowser';

/// The app's own words name Windows things. For a Mac these are swapped when it is built. Each file has to still have the words, so none is forgotten when a text changes.
const WORDS = {
  'src/main/main.js': [['click its icon by the clock (it may be under the ^ arrow). Right-click the icon to close it.', 'click it in the Dock, or its plug at the top of the screen. To close it for good, press Command+Q.'], ['open Windows Settings > System > Notifications, turn them on and switch off Do not disturb.', 'open System Settings > Notifications > Plug Browser, allow them, and switch off Do Not Disturb.'], ['because Windows wouldn\\\'t give', 'because the Mac wouldn\\\'t give']],
  'src/main/connect.js': [['Quit Claude from its icon by the clock, then open it again.', 'Quit Claude with Command+Q, then open it again.']],
  'src/main/tools.js': [['ArrowDown or Ctrl+A.', 'ArrowDown or Cmd+A. This is a Mac, so shortcuts use Cmd.'], ['The key, such as Enter or Ctrl+A.', 'The key, such as Enter or Cmd+A.'], [/C:(\\\\)Users\1me\1Pictures\1photo\.jpg/, '/Users/me/Pictures/photo.jpg']],
  'src/ui/index.html': [['(Ctrl+T)', '(Command+T)'], ['<body>', '<body class="mac">']],
  'src/ui/ui.js': [['a Windows notification', 'a notification'], ['Ctrl+', 'Command+'], ['It stays on by the clock, so AIs can still use it. Click its icon there to open it again, or right-click it to close it.', 'It stays on in the Dock and at the top of the screen, so AIs can still use it. Command+Q closes it for good.'], ['This copy doesn\\\'t update its Chromium by itself.', 'A newer Chromium comes with Plug Browser\\\'s own updates.'], ['Show in folder', 'Show in Finder']],
  'AGENTS.md': [['on a person\'s Windows PC or Mac', 'on a person\'s Mac'], ['Ctrl+A', 'Cmd+A'], [/C:(\\+)Users\1me\1Pictures\1photo\.jpg/, '/Users/me/Pictures/photo.jpg'], [/C:(\\+)(Users\1<name>\1AppData\1Local\1Programs\1Plug Browser|\.\.\.)\1plug-mcp\.exe/, '/Applications/Plug Browser.app/Contents/MacOS/plug-mcp']],
};
export function words(file, text) {
  for (const [a, b] of WORDS[file.replaceAll('\\', '/')] || []) { if (text.search(a.source ? a : a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) < 0) throw new Error(`${file} no longer says "${a}". Put the new words in installer/mac.mjs`); text = text.replaceAll(a.source ? new RegExp(a, 'g') : a, () => b); }
  return /\.(js|html|md)$/.test(file) ? text.replace(/\bPC(s?)\b/g, 'Mac$1') : text;
}

const machO = f => { const fd = fs.openSync(f), b = Buffer.alloc(4); fs.readSync(fd, b, 0, 4, 0); fs.closeSync(fd); return b.readUInt32LE() === 0xfeedfacf; };
const all = (dir, at = '') => fs.readdirSync(path.join(dir, at), { withFileTypes: true }).flatMap(e => e.isDirectory() ? all(dir, path.join(at, e.name)) : e.isFile() ? [path.join(at, e.name)] : []);
export async function macApp({ here, out, asar, version, arm, x64 }) {
  const root = out('mac'), app = path.join(root, 'Plug Browser.app'), C = p => path.join(app, 'Contents', p), F = p => C('Frameworks/' + p); fs.rmSync(root, { recursive: true, force: true });
  for (const [n, zip] of [['arm', arm], ['x64', x64]]) run('ditto', '-x', '-k', zip, path.join(root, n)); fs.renameSync(path.join(root, 'arm/Electron.app'), app); const other = path.join(root, 'x64/Electron.app');
  for (const f of all(other)) {   // programs get both kinds side by side, everything else is the same in both
    const a = path.join(app, f), b = path.join(other, f); if (!fs.existsSync(a)) fs.copyFileSync(b, a); else if (!fs.readFileSync(a).equals(fs.readFileSync(b))) { if (!machO(a) || !machO(b)) throw new Error('not the same in both: ' + f); run('lipo', '-create', a, b, '-output', a); }
  }
  for (const d of [C('Resources'), F('Electron Framework.framework/Versions/A/Resources')]) for (const f of fs.readdirSync(d)) if (/\.lproj$/.test(f) && !/^en/.test(f)) fs.rmSync(path.join(d, f), { recursive: true });
  const plist = (file, o) => { for (const [k, v] of Object.entries(o)) run('plutil', '-replace', k, typeof v === 'string' ? '-string' : '-json', typeof v === 'string' ? v : JSON.stringify(v), file); };
  for (const k of ['', ' (GPU)', ' (Plugin)', ' (Renderer)']) {
    const was = `Electron Helper${k}`, now = `Plug Browser Helper${k}`; fs.renameSync(F(`${was}.app`), F(`${now}.app`)); fs.renameSync(F(`${now}.app/Contents/MacOS/${was}`), F(`${now}.app/Contents/MacOS/${now}`));
    plist(F(`${now}.app/Contents/Info.plist`), { CFBundleExecutable: now, CFBundleName: now, CFBundleDisplayName: now, CFBundleIdentifier: `${ID}.helper${k.replace(/\W/g, '') && '.' + k.replace(/\W/g, '')}` });
  }
  fs.renameSync(C('MacOS/Electron'), C('MacOS/Plug Browser')); for (const f of ['default_app.asar', 'electron.icns']) fs.rmSync(C('Resources/' + f)); fs.copyFileSync(asar, C('Resources/app.asar')); fs.copyFileSync(path.join(here, 'src/ui/plug.icns'), C('Resources/plug.icns'));
  const why = 'A web site you opened asked for this.'; run('plutil', '-remove', 'ElectronAsarIntegrity', C('Info.plist'));
  plist(C('Info.plist'), { CFBundleExecutable: 'Plug Browser', CFBundleName: 'Plug Browser', CFBundleDisplayName: 'Plug Browser', CFBundleIdentifier: ID, CFBundleIconFile: 'plug.icns', CFBundleShortVersionString: version, CFBundleVersion: version, NSHumanReadableCopyright: 'Mike\'s Modding Workshop',
    NSCameraUsageDescription: why, NSMicrophoneUsageDescription: why, NSAudioCaptureUsageDescription: why, NSBluetoothAlwaysUsageDescription: why, NSLocationUsageDescription: why, NSLocalNetworkUsageDescription: 'So you can open sites on your own network, such as your router\'s page.', NSDownloadsFolderUsageDescription: 'Your downloads are saved there.' });
  // Cookies stay out of the Keychain: without a paid Apple certificate a Mac would ask for the person's password after every update. They are in a folder only this person's programs can read.
  const { flipFuses, FuseVersion, FuseV1Options: X } = await import('@electron/fuses'); await flipFuses(app, { version: FuseVersion.V1, [X.RunAsNode]: false, [X.EnableNodeOptionsEnvironmentVariable]: false, [X.EnableNodeCliInspectArguments]: false, [X.OnlyLoadAppFromAsar]: true, [X.EnableCookieEncryption]: false });
  for (const a of ['arm64', 'amd64']) execFileSync('go', ['build', '-trimpath', '-ldflags', '-s -w', '-o', path.join(root, 'mcp-' + a), './helper'], { cwd: path.join(here, 'bridge'), env: { ...process.env, CGO_ENABLED: '0', GOOS: 'darwin', GOARCH: a }, stdio: 'inherit' });
  run('lipo', '-create', path.join(root, 'mcp-arm64'), path.join(root, 'mcp-amd64'), '-output', C('MacOS/plug-mcp'));
  // There is no paid Apple certificate, so it is signed without one, from the inside out. The line about the identifier lets a Mac see a new version as the same app, so what was allowed stays allowed.
  const sign = (f, ...a) => run('codesign', '--force', '--sign', '-', ...a, f); for (const f of all(app)) if (/\/(Libraries|Helpers|MacOS)\/|ShipIt$/.test(f) && f !== 'Contents/MacOS/Plug Browser' && !/\.app\//.test(f) && !/\.json$/.test(f)) sign(path.join(app, f));
  for (const f of fs.readdirSync(F(''))) sign(F(f)); sign(app, '--identifier', ID, '--requirements', `=designated => identifier "${ID}"`); run('codesign', '--verify', '--deep', '--strict', app);
  fs.rmSync(path.join(root, 'arm'), { recursive: true }); fs.rmSync(path.join(root, 'x64'), { recursive: true }); for (const a of ['arm64', 'amd64']) fs.rmSync(path.join(root, 'mcp-' + a));
  run('ditto', '-c', '-k', '--keepParent', app, path.join(root, 'Plug-Browser-Mac.zip'));
}
