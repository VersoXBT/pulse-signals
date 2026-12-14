# Privacy & security

Vibed by [@0xVerso](https://x.com/0xVerso)

Pulse Signals is an independent extension for Axiom. You can [try the simulator](https://versoxbt.github.io/pulse-signals/) without installing it or signing in. The demo uses fictional tokens, wallet names and trade amounts. It does not run the tracker, connect to Axiom, read your extension storage or ask to connect a wallet. GitHub Pages serves the page and its assets.

## What the extension can see

Scripts load on `https://axiom.trade/*` at page start so that they can follow navigation into Pulse without reloading. This is access to the site, including pages where you may be signed in. Review the code before installing and check the source again when updating. There is no separate login, backend or analytics service.

- The extension does not request or extract private keys, recovery phrases, wallet balances, passwords, cookie values or site storage. It never uses a wallet provider, signs a message or submits a trade. Stop if a supposed update asks for these.
- With alerts enabled, the active Pulse tab matches public addresses, nicknames and emoji from the tracker to trades. It filters the site's existing worker and WebSocket traffic. The page bridge also watches for tracker changes. If needed, it repeats a read-only `GET /tracked-wallets` on Axiom’s Solana or Base API using your existing Axiom session. The browser handles authentication. There is no separate group API call.
- Group alerts use trade rows shown in the open Activity panel, including the displayed member name. You can switch these alerts off in **Pulse feed**. The extension does not save group chat history.
- Alerts are displayed on the page. A person looking at your screen, a screen recording or another script on the page could see displayed names and trade amounts. Hide fields under **Trades** before streaming. Avoid sharing raw screenshots, logs and network captures.

## What stays in your browser

| Data | Retention and controls |
| --- | --- |
| Tracker directory and matching trades | In memory while alerts are active. Wallet List gets a temporary copy. Pausing alerts clears the active list. |
| Preferences, uploaded sound clips and filenames | Local extension storage. Change a setting or remove the custom sound in Trades. |
| Muted wallets | Only the network and public address. They apply across Axiom accounts in this browser profile. Unmute to remove an entry. |
| Public token metadata | Session cache shared by Pulse tabs, capped at 3,500 addresses. Includes launch timing, post ID, name, ticker and quote. Entries unseen for ten minutes expire on the next batch. A browser restart or extension reload clears the session cache. No requests to X. |
| Update preferences and check status | Local extension storage holds your switch, check time, latest valid version and failure flag. |

Removing the extension clears its browser storage. The files you downloaded and any copies or backups remain on disk.

## Updates and outbound requests

Automatic checks are on by default. Switch them off under **Help → Updates**. On browser startup, when Pulse is active or when you open the menu or panel, the extension can check the [latest public release](https://api.github.com/repos/VersoXBT/pulse-signals/releases/latest) at most once per 24 hours. **Check now** requests a fresh check even if automatic checks are off. The alerts switch controls trading alerts independently.

This is a fixed HTTPS GET with credentials omitted, no referrer and no query string. GitHub receives ordinary network metadata such as your IP address and browser headers. The extension sends no account information, wallet list, trades, settings or installed version. It reads a release number and checks for a matching published ZIP. It does not fetch or execute remote code. A notice opens the official release page only when clicked. You decide whether to download, inspect and install the files. Offline checks never block alerts.

## Browser permissions

- **storage** saves the local settings and temporary card history described above.
- **offscreen** lets Chromium play short sounds when the menu is closed.
- **sidePanel** lets you open the optional settings panel next to Pulse.

The extension does not request access to all sites, browser history, cookies or wallet extensions. The runtime art and audio are bundled. Opening a link to GitHub, Axiom or the author's X profile is normal browser navigation. The author credit is a plain link. No social widgets or tracking scripts load with it.

## Inspect the implementation

The files can be read directly in the ZIP or in the repository’s [extension directory](https://github.com/VersoXBT/pulse-signals/tree/main/extension). Start with `manifest.json`, `bridge.js` (tracker), `group-feed.js` (activity), `card-meta.js`, `card-history.js` (markers), `updates.js` (version checks) and `background.js` (audio). This description covers the supplied code. It is not a third-party security audit.
