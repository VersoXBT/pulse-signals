# Publishing a release

Vibed by [@0xVerso](https://x.com/0xVerso)

The extension reads the latest stable GitHub release. A push to the default branch alone does not trigger an update notice.

1. Choose a higher three-part numeric version. Set it in `extension/manifest.json` and `extension/settings.js`. Review the changes, permissions, network destinations, assets and privacy text. Use fictional data in all examples and previews.
2. Run `node --test tests/bridge.test.cjs tests/settings.test.cjs tests/updates.test.cjs` and `python tools/package.py` with Node 20+ and Python 3.10+. The packager checks the file list, reviewed quote addresses, permissions and asset catalogue. Review the diff and run a secret scanner before pushing. Check both the repository and the contents of the archive.
3. Load the extracted ZIP in a fresh Brave or Chrome profile. Check the preview, Help, language switcher, update settings and offline behavior. With the local server from the [README](README.md#inspect-and-test) running, run `python tests/demo.py` in a development environment with Playwright and Chromium. It checks repeat clicks, animation playback and mobile visibility.
4. Commit the reviewed files to `main`. Create a draft release for that exact commit with tag `vX.Y.Z`. Attach `dist/axiom-pulse-signals-public-X.Y.Z.zip` and `dist/SHA256SUMS.txt` from the same build. Check the downloaded bytes before publishing the draft as the latest stable release.
5. Check the [latest release endpoint](https://api.github.com/repos/VersoXBT/pulse-signals/releases/latest) and the [demo download](https://versoxbt.github.io/pulse-signals/). In the previous public version, use **Help → Updates → Check now** and confirm the notice. In the current build confirm **Up to date**.

Automatic checks can take a day while the browser is in use. Users install updates manually. Publish a higher version for corrections. Avoid replacing a published ZIP in place.

## Demo assets

The site uses small, silent VP9 clips with transparency. The extension ZIP contains the original sprite sheets. If the illustrations change, run `python tools/demo_media.py` with FFmpeg and libvpx available, then check the sample frames in `demo/motion.js`. Keep the original sheets available as a fallback for browsers without compatible video decoding. Test a slow first download and confirm that a manual preview stays on its card until the selected effect plays.
