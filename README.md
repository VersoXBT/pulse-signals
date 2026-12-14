# Pulse Signals for Axiom

Vibed by [@0xVerso](https://x.com/0xVerso)

See buys and sells from wallets you follow directly on Axiom Pulse cards. Choose a different effect and sound for each side. Works with Solana and Base in Brave and Chrome. Independent project, unaffiliated with Axiom.

**[Try the interactive demo](https://versoxbt.github.io/pulse-signals/)** · **[Download the extension](https://github.com/VersoXBT/pulse-signals/releases/latest)** · [Privacy & security](PRIVACY.md)

The demo cycles through fictional launches and trades. Watch a blue **N** turn into a gold star when a second token appears with the same post. The red sword marks the repeat, and the icons beside it show how the quote asset changed. Pause the feed to inspect a card or select a card to try an alert. No extension, Axiom account or wallet is needed.

Choose **Buy** or **Sell**, then press **Play** to replay the selected effect with a new sample trader on the highlighted card. The button shows the ticker and progress. When reduced motion is enabled, the feed starts paused and each press of Play runs a single animation. Enable **Sound** to hear previews.

[![Simulated Pulse feed with launch markers and a Soft echo buy alert](https://versoxbt.github.io/pulse-signals/demo/preview.png)](https://versoxbt.github.io/pulse-signals/)

## Install

1. Open [Releases](https://github.com/VersoXBT/pulse-signals/releases/latest). Choose the asset named `axiom-pulse-signals-public-<version>.zip`. GitHub’s automatic source archives also contain the demo and development files.
2. Extract the asset to a permanent folder. In `brave://extensions/` or `chrome://extensions/` turn on **Developer mode**, choose **Load unpacked** and select the folder containing `manifest.json`.
3. Sign in on [Axiom](https://axiom.trade/) as usual. Open [Trackers](https://axiom.trade/trackers), then [Pulse](https://axiom.trade/pulse) on the same chain. Refresh existing tabs. The extension never asks you to connect a wallet, provide a key or sign anything.
4. Pin Pulse Signals and select **Trades → Buy → Test on Pulse**. Switch to Sell and repeat. The test shows sample signals on up to three visible cards per column. A test checks the visuals and sound. A live alert also needs an active stream and a visible matching card.
5. The panel button keeps settings open beside Pulse. Select **EN** to change the interface to French, German or Russian. Open **Help** for privacy, update settings and troubleshooting.

## Update in place

An arrow on the toolbar icon and a notice in the menu signal a newer release. **Help → Updates** offers a manual check and an opt-out from automatic checks. This feature starts with v1.12.0. Earlier installations need a manual update first.

Download the new public ZIP, inspect the changes, and replace the files **in the same folder**. Reload Pulse Signals from the extensions page, then refresh Pulse. Keep the existing installation and folder to preserve preferences and audio. No code is installed automatically.

## Controls

- Buys start with **Soft echo** and sells with **Bear slam**. Your saved choices take priority. Each side has its own effect, duration from 0 to 3 seconds, and sound. Zero hides the visual. Choose whether to show the wallet emoji, name and trade amount. Live alerts respect reduced motion unless you opt into full animation.
- In the preview, drag the alert or the four-way arrow to move it. Drag the diagonal arrow to scale the alert and its animation together from 50% to 175%. The − and + buttons adjust the scale in 5% steps. Press Esc to cancel a drag. **Reset** above **Test on Pulse** restores the original position and 100% scale for the selected side only.
- Position follows the space available on each card. Short rows limit magnification to keep the wallet label visible. At high zoom, parts of the artwork can extend past the edges and get clipped.
- **Wallet List** shows the wallets tracked on the active Pulse chains. Keep Pulse open with alerts enabled. Search by name or address and uncheck a wallet to mute its buy and sell effects and sounds. This leaves your Axiom tracker unchanged. New wallets start enabled. **Enable all** restores all wallets on the displayed chains, including those hidden by search. Tests and migration alerts are independent of these checkboxes.
- **All alert sounds** starts muted. Sound previews in the open picker and the play button work independently of this setting. You can upload a local file up to 24 MB and save a clip up to five seconds long. The public edition includes 17 audio files and a default chime. Its English fantasy callouts were synthesized offline with [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M).
- Choose from 28 trade effects. Find **Bull rush**, **Bear slam**, **Rocket cat**, **UFO heist**, **Triple seven** and **Black hole** under **Trades → Animation → Pulse picks**. Each effect works on either side.
- **Pulse feed → Group trades** is on by default. Keep the group panel open with Activity enabled on Pulse. New buys and sells use the same Buy and Sell settings, including sounds. The 👥 icon marks a group member. The member need not be in Wallet List. If the row contains a muted public address, it stays muted. A transaction signature shared with Wallet Tracker triggers only one alert for that token and side. Historical rows and ordinary messages do not trigger alerts. Trades outside the mounted activity list, including while scrolling through older entries, can be missed.
- **Launch markers** compare different addresses on the same chain. Links to the same X post match even when the ticker, name or quote changes. If neither token links to a post, both ticker and name must match, ignoring case and extra spaces. A profile or community link alone does not count as a post. If only one token has a post or the posts differ, the cards stay separate. Markers update as links load. A blue **N** means no match yet. The earliest launch gets a yellow star and later ones get red swords. The N flips into the star once over two seconds. A card restored with a star skips the flip. The same address in two columns counts once.
- Pulse compares mounted cards and those seen within the last five minutes, even if the launch dates differ by hours. The order uses token creation time when available, followed by the original pair date, the displayed age and finally observation order. In Migrated, the timer may refer to pool creation. Labels can change as more data arrives. Filters affect coverage and a star cannot establish authenticity.
- **Ticker and name changes** highlights changed fields on repeat cards in amber. Hover for the original value where Axiom has no native title. Case and extra spaces are ignored. This option is independent of quote icons.
- **Show quote changes** puts two icons in a single row to the right of the sword when both quote currencies are known and differ. The arrow points from the original quote to the new one. Pulse Signals reuses images already loaded by Axiom and includes local symbols for common currencies. An unavailable image appears as a neutral coin. The icon cache stays in this tab and makes no network requests.
- **Migration glow** highlights Final Stretch cards above $21,000 market cap. A new migration can play a chime and light up the card for ten seconds. Opening a feed of already migrated tokens is silent.

## Inspect and test

The public release ships readable HTML, CSS and JavaScript. No build step is required. From the repository you can load the `extension` folder directly. To run the demo locally, use `python -m http.server 8000 --bind 127.0.0.1` from the repository root and visit `http://127.0.0.1:8000/`. To package the extension, run `python tools/package.py` with Python 3.10+.

[Report a bug](https://github.com/VersoXBT/pulse-signals/issues) with your browser, extension version, chain and steps to reproduce. Use fictional examples. Leave out addresses, balances, session data and raw logs. For security concerns, see [SECURITY.md](https://github.com/VersoXBT/pulse-signals/blob/main/SECURITY.md).
