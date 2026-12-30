# Plug Browser

A Windows browser on the newest Chromium that you and any AI can both use. AIs plug in through MCP.

- **Use it like any browser**: tabs, bookmarks, history (with a switch to not save it), downloads.
- **Plug in an AI**: Claude Desktop, ChatGPT and Codex, Cursor, VS Code, LM Studio, Hermes Agent and OpenCode with one press. Anything else that takes an MCP server gets a link to paste.
- **You stay in charge**: each AI gets its own tabs, not signed in as you, unless you share one. You see every step it takes, and Stop ends it at once. It asks before it pays, sends, deletes, types a password or uploads a file.
- **Close it to the clock**: closing the window leaves it on by the clock, so AIs can go on. Right-click its icon to close it for real, or switch this off in Settings.
- **Light mode**: a switch that leaves out pictures, video and web fonts and puts idle tabs to sleep, to use less memory and data. For the AI's tabs only, or for all of them.
- **Close unused tabs**: a switch that closes tabs nobody has used for the seconds you set. For tabs an AI opened, or for all of them.
- **It remembers how sites work**: menus, buttons and what leads where, so the next AI doesn't start from scratch. That stays on your PC, and Settings has a switch for it.

**[Download Plug-Browser-Setup.exe](https://github.com/MichaelGaga/PlugBrowser/releases/tag/latest)** from the Latest release. Windows 10 or 11.
**[AGENTS.md](AGENTS.md)** is the guide for AIs: every way to plug in, every tool, common jobs, and what to do when something goes wrong. A plugged-in AI can read it from inside the browser.

It looks for a newer version when it opens, and puts it in when you press **Update now**. Chromium keeps itself new.

## Good to know

- It asks by the words on a button, so an odd one can get past it. Keep an eye on an AI that is doing something that matters.
- AI websites such as claude.ai run on the internet, so they can't reach a browser on your PC. Their desktop apps can.
- Bookmarks, history and what AIs learned are in `%APPDATA%\Plug Browser`.

## How it is built

Electron (which carries Chromium) with plain JavaScript screens, and small Go programs around it.

| Folder | What it is |
| --- | --- |
| `src/main` | main.js (start-up, what the buttons do), browser.js (window, tabs), page.js and inpage.js (reading and working a page), tools.js (what an AI can do), guard.js (keys, Stop, questions, log), risk.js (which steps ask first), memory.js (what AIs learned about sites), mcp.js (the socket), connect.js (writes AI apps' settings), engine.js (newer Chromium), update.js (newer Plug Browser), corner.js (the icon by the clock), trial.js |
| `src/ui` | The app's own screens |
| `bridge` | Go: `launcher` is Plug Browser.exe, `helper` is plug-mcp.exe (what AI apps start), `setup` is get-chromium.exe (used once by the installer) |
| `installer` | Makes `Plug-Browser-Setup.exe` |
| `tests` | Drives the whole app, the installer and an update, on Linux and on Windows |

`npm ci`, then `node build.mjs dev` and `ELECTRON=<path> ./run.sh /tmp/data` runs it on Linux. `installer/make.sh` makes the installer (Node 24+, Go, go-winres and NSIS).

**Safety**: it listens on 127.0.0.1 only, with one key for each AI, and refuses web pages. AI tabs have their own cookies, and a shared tab is for that one site only. `run_script` is off unless switched on.

**Questions to the person**: risk.js decides which steps ask first, from what inpage.js says about the thing being pressed: its words, whether it is a real link, what the box around it is about, and for a button with no words its classes, drawing and the text box beside it. tests/asks.mjs lists what must ask and what must not. The words are English. `no_asking` in the settings switches every question off, and the side panel shows it in red for as long as it is on.

**Notifications and notes**: when an AI asks something and the person is in another program, `tell` in corner.js sends a Windows notification (the `notify` setting), and pressing it opens the window on the right tab. Windows shows it under the app's id, which the installer writes down with a name and a picture. `tell_person` shows an AI's words in a small view over the page (`sayFor` in browser.js, `ai_notes`).

**Other apps**: `bridge/desk` is plug-desk.exe, which reads and works other programs through Windows' UI Automation. `desk.js` starts it when `desktop` is on, decides what is off limits, asks before each app and holds the tools. `bar` in browser.js shows the bar with Stop over the other apps. tests/fake-desk.mjs stands in for it on Linux.

**Closing to the clock**: with `tray` on, closing only hides the window, and sound and video in the person's tabs stop. Windows doesn't draw a hidden or minimised window, so for `take_picture` the page goes for a moment to a see-through window of its own (`peek` in browser.js). A second start, a press on the icon or on its notification brings it up. `--quit`, updates and the icon's menu close it for real.

**Light mode**: `light` in the settings is `off`, `ai` or `all`. main.js turns away pictures, video and fonts for those tabs, and browser.js puts tabs nobody has used for 5 minutes to sleep (`sleep`, `wake`), never one with something typed in it. `show_pictures` and the Show pictures button load one tab in full.

**Closing unused tabs**: `close_idle`, `close_after` (seconds, 5 to 86400) and `close_which` (`ai` or `all`) in the settings. browser.js looks once a second (`idle`, `due`) and never takes the tab the person is looking at, or one with sound, a download, an open question or something the person typed. `dropped` remembers the ones that went, so an AI is told instead of landing in another tab.

**Site memory**: one small file for each site, in the app's `sites` folder. It learns from each page an AI reads and each step that works: menus with addresses, kinds of page (`/item/*`), their buttons and boxes, what leads where, the search address, a cookie notice, and tips AIs leave. The next AI gets it with the first page it opens there, menus it already knows are left out of what it reads, and parts that are new or gone are pointed out and put right. It never keeps typed text, page words or long numbers. People's names are kept out by simple rules, so one on a button can slip through. What was learned in the person's own tabs is kept apart and never told to an AI in its own tabs.

## Releasing

Change `version` in `package.json` (and `engine` for a newer Electron), run `node build.mjs guide` if a tool has changed, write what is new in `release-notes.md`, and push to `main`.
GitHub builds it, tests it on a real Windows PC and puts it on Latest. Installed copies then offer the update. An update leaves the Chromium that is installed alone, so new code has to work on the ones people have.
A push that leaves the version alone is tested but not released.
