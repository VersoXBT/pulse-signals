# Security

Vibed by [@0xVerso](https://x.com/0xVerso)

Use the [latest public release](https://github.com/VersoXBT/pulse-signals/releases/latest). Earlier builds may lack update notices. Check the [privacy policy](PRIVACY.md) for what runs on Axiom, what stays in your browser and when GitHub is contacted.

## Before you install

- Download the named public ZIP and compare its SHA-256 with the checksum on the same release. This helps detect a damaged download. Anyone controlling the release could replace both files.
- Review the [permissions](extension/manifest.json), [page bridge](extension/bridge.js) and [version checker](extension/updates.js). To compare the ZIP with a tagged source checkout, run `python tools/package.py` from that checkout and compare the resulting checksum.
- The extension never asks you to connect a wallet, paste a secret or approve a transaction. If an installation does, stop using it and disable it on your browser’s extensions page.

## Report a security issue

Use **Report a vulnerability** on the repository’s [Security tab](https://github.com/VersoXBT/pulse-signals/security) if available. Otherwise, request a private contact channel in an issue without publishing the details.

Include the version, browser, expected behavior, observed behavior and a minimal example with fictional data. Keep keys, seed phrases, session headers, transaction logs, account screenshots, balances, real addresses and profile files out of reports. Only use data and accounts that you control.
