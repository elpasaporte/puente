# puente

<p align="center">
  <img src=".github/assets/banner.webp" alt="puente: a panda with a large key walks over a glowing bridge to a browser window" width="880">
</p>

<p align="center">
  <a href="https://github.com/elpasaporte/puente/actions/workflows/nodejs.yml"><img src="https://img.shields.io/github/actions/workflow/status/elpasaporte/puente/nodejs.yml?branch=main&style=flat-square&label=ci" alt="ci"></a>
  <a href="https://github.com/elpasaporte/puente/releases/latest"><img src="https://img.shields.io/github/v/release/elpasaporte/puente?style=flat-square&color=0891b2" alt="release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-6366f1?style=flat-square" alt="license"></a>
  <a href="https://elpasaporte.github.io"><img src="https://img.shields.io/badge/part_of-El_Pasaporte-312e81?style=flat-square" alt="El Pasaporte"></a>
</p>

*Puente* is Spanish for "bridge". puente is the browser extension of [El Pasaporte](https://github.com/elpasaporte) for Firefox, Chrome and Edge: it fills logins, one-time codes and passkeys from your [gopass](https://www.gopass.pw) password store.

- 🔑 **Logins.** The popup lists the entries for the current site and fills the username and password with one click. It follows the page's `autocomplete` marks and handles two-step logins.
- ⌨️ **A fill shortcut.** `Ctrl+Shift+L` (`Cmd+Shift+L` on a Mac) fills the login when the site has exactly one entry.
- ⏱️ **One-time codes.** puente fills the entry's current TOTP code when a page asks for one.
- 🪪 **Passkeys** stored in gopass, for sign-in and registration. See [docs/passkeys.md](docs/passkeys.md).
- 🗂️ **Folder icons** from the store's `.icons.json`, as [pasaporte-android](https://github.com/elpasaporte/pasaporte-android) shows them. They need pilar.
- 🎲 **New passwords.** Random characters or a six-word passphrase from [EFF's large word list](https://www.eff.org/dice), kept in memory for the site until gopass saves it.
- 👤 **Entries without a password** (`login-method: google` and similar) fill only the username.
- 🌗 **HTTP authentication** from the store, and a glass design in light and dark mode.

## 🚀 Install puente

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

> [!IMPORTANT]
> Do you use gopassbridge? Remove it first, in every browser profile. puente has its own Firefox ID, `puente@elpasaporte.github.io`, so it does not replace gopassbridge by itself.

## 🌉 How it works

```mermaid
flowchart LR
  W([web page]) <--> P[puente]
  P <-->|native messaging| H[pilar]
  H <--> G[gopass]
  G <--> S[(your store)]
  classDef own fill:#6366f1,stroke:#312e81,color:#fff
  classDef store fill:#0891b2,stroke:#164e63,color:#fff
  class P,H own
  class G,S store
```

An extension can't run programs, so puente talks to gopass through [pilar](https://github.com/elpasaporte/pilar), a small program on your computer. `puente-host` installs it. puente also works with `gopass-jsonapi`.

## ⚙️ Settings

The settings page (the extension's "Options" or "Preferences") turns each feature on or off, and sets the defaults for new entries and new passwords. Change the keyboard shortcuts in `chrome://extensions/shortcuts` in Chrome, or with "Manage Extension Shortcuts" in the gear menu of Firefox's add-ons page.

## 🛠️ Development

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

## 🙏 Credits

puente is a fork of [gopassbridge](https://github.com/gopasspw/gopassbridge) by the gopass team, under the MIT license. Its [README](https://github.com/gopasspw/gopassbridge#readme) describes the original extension, which is on addons.mozilla.org and in the Chrome Web Store as "Gopass Bridge".

## License

[MIT](LICENSE). The illustration in the banner was made with an image model.
