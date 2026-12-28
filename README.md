# Plug Browser

A Windows browser on the newest Chromium that you and any AI can both use. AIs plug in through MCP.

- **Use it like any browser**: tabs, bookmarks, history, downloads.
- **Plug in an AI**: Claude Desktop, ChatGPT and Codex, Cursor, VS Code and LM Studio with one press. Anything else that takes an MCP server gets a link to paste.
- **You stay in charge**: each AI gets its own tabs, not signed in as you, unless you share one. You see every step it takes, and Stop ends it at once. It asks before it pays, sends, deletes, types a password or uploads a file.
- **It remembers how sites work**: menus, buttons and what leads where, so the next AI doesn't start from scratch. That stays on your PC, and Settings has a switch for it.

**[Download Plug-Browser-Setup.exe](https://github.com/MichaelGaga/PlugBrowser/releases/tag/latest)** from the Latest release. Windows 10 or 11.
It looks for a newer version when it opens, and puts it in when you press **Update now**. Chromium keeps itself new.

## Good to know

- It asks by the words on a button, so an odd one can get past it. Keep an eye on an AI that is doing something that matters.
- AI websites such as claude.ai run on the internet, so they can't reach a browser on your PC. Their desktop apps can.
- Bookmarks, history and what AIs learned are in `%APPDATA%\Plug Browser`.

## How it is built

Electron (which carries Chromium) with plain JavaScript screens, and small Go programs around it.

| Folder | What it is |
| --- | --- |
| `src/main` | main.js (start-up, what the buttons do), browser.js (window, tabs), page.js and inpage.js (reading and working a page), tools.js (what an AI can do), guard.js (keys, Stop, questions, log), memory.js (what AIs learned about sites), mcp.js (the socket), connect.js (writes AI apps' settings), engine.js (newer Chromium), update.js (newer Plug Browser), trial.js |
| `src/ui` | The app's own screens |
| `bridge` | Go: `launcher` is Plug Browser.exe, `helper` is plug-mcp.exe (what AI apps start), `setup` is get-chromium.exe (used once by the installer) |
| `installer` | Makes `Plug-Browser-Setup.exe` |
| `tests` | Drives the whole app, the installer and an update, on Linux and on Windows |

`npm ci`, then `node build.mjs dev` and `ELECTRON=<path> ./run.sh /tmp/data` runs it on Linux. `installer/make.sh` makes the installer (Node 24+, Go, go-winres and NSIS).

**Safety**: it listens on 127.0.0.1 only, with one key for each AI, and refuses web pages. AI tabs have their own cookies, and a shared tab is for that one site only. `run_script` is off unless switched on.

**Site memory**: one small file for each site, in the app's `sites` folder. It learns from each page an AI reads and each step that works: menus with addresses, kinds of page (`/item/*`), their buttons and boxes, what leads where, the search address, a cookie notice, and tips AIs leave. The next AI gets it with the first page it opens there, menus it already knows are left out of what it reads, and parts that are new or gone are pointed out and put right. It never keeps typed text, page words or long numbers. People's names are kept out by simple rules, so one on a button can slip through. What was learned in the person's own tabs is kept apart and never told to an AI in its own tabs.

## Releasing

Change `version` in `package.json` (and `engine` for a newer Electron), write what is new in `release-notes.md`, and push to `main`.
GitHub builds it, tests it on a real Windows PC and puts it on Latest. Installed copies then offer the update. An update leaves the Chromium that is installed alone, so new code has to work on the ones people have.
A push that leaves the version alone is tested but not released.
