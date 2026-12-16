# puente

![El Pasaporte logo: a passport with a key on its cover, on a night-blue tile](https://raw.githubusercontent.com/elpasaporte/.github/main/brand/app-icon.svg)

[![Release](https://img.shields.io/github/v/release/elpasaporte/puente?colorB=45bf1e)](https://github.com/elpasaporte/puente/releases/latest)
[![Node.js CI](https://github.com/elpasaporte/puente/actions/workflows/nodejs.yml/badge.svg?branch=main)](https://github.com/elpasaporte/puente/actions/workflows/nodejs.yml)
[![E2E Tests](https://github.com/elpasaporte/puente/actions/workflows/e2e.yml/badge.svg?branch=main)](https://github.com/elpasaporte/puente/actions/workflows/e2e.yml)
[![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

*Puente* is Spanish for "bridge". puente is the browser extension of [El Pasaporte](https://github.com/elpasaporte) for Firefox, Chrome and Edge: it fills logins, one-time codes and passkeys from your [gopass](https://www.gopass.pw) password store. It talks to gopass through [pilar](https://github.com/elpasaporte/pilar), El Pasaporte's native-messaging host, and also works with `gopass-jsonapi`. puente is a fork of [gopassbridge](https://github.com/gopasspw/gopassbridge); see [Credits](#credits).

## What puente does

- **Logins.** The popup lists the entries for the current site and fills the username and password with one click. It follows the page's `autocomplete` marks and handles two-step logins.
- **A fill shortcut.** `Ctrl+Shift+L` (`Cmd+Shift+L` on a Mac) fills the login when the site has exactly one entry.
- **One-time codes.** puente fills the entry's current TOTP code when a page asks for one.
- **Passkeys** stored in gopass, for sign-in and registration. See [docs/passkeys.md](docs/passkeys.md).
- **Folder icons** from the store's `.icons.json`, as [pasaporte-android](https://github.com/elpasaporte/pasaporte-android) shows them. They need pilar.
- **New passwords.** Random characters or a six-word passphrase from [EFF's large word list](https://www.eff.org/dice), kept in memory for the site until gopass saves it.
- **Entries without a password** (`login-method: google` and similar) fill only the username.
- **HTTP authentication** from the store, and a glass design in light and dark mode.

## Install puente

1. Install the native-messaging host and register it with your browsers (macOS or Linux, with [Homebrew](https://brew.sh/)):

   ```bash
   brew install elpasaporte/tap/puente-host
   puente-setup install
   ```

2. Install puente from your browser's store:
   - **Firefox:** [addons.mozilla.org](https://addons.mozilla.org/firefox/addon/puente-gopass/)
   - **Chrome** and other Chromium browsers: [Chrome Web Store](https://chromewebstore.google.com/detail/puente/dcfljialplggfhjgbpjgkmdidipijddc)
   - **Microsoft Edge:** [Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/puente/odokaiomapelokcpchbfmhhjmkgddlej)

The stores update puente by themselves. The store copies need `puente-host` 0.6.0 or newer. Each [GitHub release](https://github.com/elpasaporte/puente/releases/latest) also has the signed Firefox `.xpi` and the Chrome zip, to load by hand.

puente's Firefox ID is `puente@elpasaporte.github.io`, so it does not replace gopassbridge. Remove gopassbridge first, in every browser profile.

## Settings

The settings page (the extension's "Options" or "Preferences") turns each feature on or off, and sets the defaults for new entries and new passwords. Change the keyboard shortcuts in `chrome://extensions/shortcuts` in Chrome, or with "Manage Extension Shortcuts" in the gear menu of Firefox's add-ons page.

## Development

```bash
corepack enable pnpm
pnpm install
make develop          # the chrome/ and firefox/ folders to load in a browser
make package          # the release folders
npm test              # Biome, web-ext lint, vitest with 100% coverage
npm run test:e2e      # Playwright in Docker
make run-firefox      # a temporary Firefox with the development build
```

`npm test` lints `firefox-release/`, so run `make package` first. vitest needs Node 22 or newer. A tag `vX.Y.Z` releases a new version: see [RELEASE.md](RELEASE.md). Read [CONTRIBUTING.md](CONTRIBUTING.md) before a pull request. The passkey test vectors are in [docs/passkeys.md](docs/passkeys.md#test-vectors).

## Credits

puente is a fork of [gopassbridge](https://github.com/gopasspw/gopassbridge) by the gopass team, under the MIT license. Its [README](https://github.com/gopasspw/gopassbridge#readme) describes the original extension, which is on addons.mozilla.org and in the Chrome Web Store as "Gopass Bridge".
