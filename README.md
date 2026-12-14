# puente

![El Pasaporte logo: a passport with a key on its cover, on a night-blue tile](https://raw.githubusercontent.com/elpasaporte/.github/main/brand/app-icon.svg)

[![Release](https://img.shields.io/github/v/release/elpasaporte/puente?colorB=45bf1e)](https://github.com/elpasaporte/puente/releases/latest)
[![Node.js CI](https://github.com/elpasaporte/puente/actions/workflows/nodejs.yml/badge.svg?branch=main)](https://github.com/elpasaporte/puente/actions/workflows/nodejs.yml)
[![E2E Tests](https://github.com/elpasaporte/puente/actions/workflows/e2e.yml/badge.svg?branch=main)](https://github.com/elpasaporte/puente/actions/workflows/e2e.yml)
[![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

*Puente* is Spanish for "bridge". puente is the browser extension of [El Pasaporte](https://github.com/elpasaporte) for Firefox, Chrome and Edge: it fills logins, one-time codes and passkeys from your [gopass](https://www.gopass.pw) password store. It talks to gopass through [pilar](https://github.com/elpasaporte/pilar), El Pasaporte's native-messaging host, and also works with `gopass-jsonapi`. puente is a fork of [gopassbridge](https://github.com/gopasspw/gopassbridge); see [Credits](#credits).

## What puente does

- **Logins.** The popup lists the entries for the current site; a click fills the username and the password, and can submit the form. Search the whole store from the same field. puente follows the page's `autocomplete` marks, so it never puts the entry's password into a new-password field, and on a two-step login it fills the username first and the password when its field appears.
- **A shortcut that fills at once.** `Ctrl+Shift+L` (`Cmd+Shift+L` on a Mac) fills the login when the site has one entry, and opens the popup when it has none or several.
- **One-time codes.** When a page asks for a code (a field marked `autocomplete="one-time-code"`, or one named for a code), puente fills the entry's current TOTP code, after the login or on the page that follows.
- **Passkeys.** puente signs in and registers on websites with passkeys stored in gopass; see [Passkeys](#passkeys).
- **Folder icons.** Each result shows the icon of its top-level folder in the folder's colour, from the store's `.icons.json`, as the Android app [pasaporte-android](https://github.com/elpasaporte/pasaporte-android) shows them. The folder button at the end of the search field lists the folders with the number of entries in each. The icons need pilar; with `gopass-jsonapi` the results keep the key.
- **New passwords.** The create dialog generates the password in the browser: random characters (each class at least once) or a passphrase of words from [EFF's large word list](https://www.eff.org/dice), the list `gopass pwgen --xkcd` uses, six words by default (about 77 bits). It shows the strength, copies the password, and fills it into the page's new-password fields, so you can sign up before you save. Until gopass stores it, the password is kept for the site in the browser's memory (`storage.session`, never on disk): reopen the popup and it is still there. It is gone after 24 hours, when the browser closes, or when you discard it.
- **Entries without a password.** An entry with a `login-method` field (`google`, `apple`, `github`, `microsoft`, `sso` or `magic-link`, as the Android app writes it) fills only the username and says "Sign in with Google" instead of submitting the form.
- **HTTP authentication.** puente can answer a site's basic-authentication dialog from the store.
- **A glass design** in light and dark mode, the same as the El Pasaporte apps.

## Install puente

puente is on [addons.mozilla.org](https://addons.mozilla.org/firefox/addon/puente-gopass/) from 2.4.1, after Mozilla's review; it waits for Google's review in the Chrome Web Store.

1. Install the native-messaging host and register it with your browsers:

   ```bash
   brew install elpasaporte/tap/puente-host
   puente-setup install
   ```

2. **Firefox:** install [puente from addons.mozilla.org](https://addons.mozilla.org/firefox/addon/puente-gopass/), or search for "puente" in Firefox's add-ons. Firefox updates it by itself. The `puente-X.Y.Z.xpi` of each [release](https://github.com/elpasaporte/puente/releases/latest) is the same signed file.
3. **Chrome:** download `puente-X.Y.Z-chrome.zip` from the [newest release](https://github.com/elpasaporte/puente/releases/latest) and unpack it, or run `make develop` in a clone. Open `chrome://extensions`, turn on "Developer mode", click "Load unpacked" and choose the folder (`chrome` in a clone). Chrome does not update an unpacked extension: load the next release the same way.
4. **Microsoft Edge:** Edge runs the Chrome build. Open `edge://extensions`, turn on "Developer mode", click "Load unpacked" and choose the same folder. Edge needs puente-host 0.4.0 or newer, whose `puente-setup install` also registers the host with Edge.

puente's Firefox ID is `puente@elpasaporte.github.io`, so it does not replace gopassbridge; remove gopassbridge first, in every browser profile. The host allows both, so gopassbridge keeps working with pilar if you keep it.

## Settings

The settings page (the extension's "Options" or "Preferences") has these switches: mark the login fields, show notifications, submit the form after filling, fill the one-time code, answer HTTP authentication, append the login to a new entry's name, and use passkeys from gopass. It also sets the default folder and password length of new entries, whether new passwords are passphrases and how many words they have, and the keys that the details view hides.

Change the keyboard shortcuts in `chrome://extensions/shortcuts` in Chrome, or with "Manage Extension Shortcuts" in the gear menu of Firefox's add-ons page.

## Passkeys

puente can sign in and register on websites with passkeys stored in gopass. The option "Use passkeys from gopass" turns this on; it is off by default.

It needs:

- pilar, or `gopass-jsonapi` 1.17.6 or newer. An older host cannot answer passkey requests, and the browser handles them as before.
- A graphical `pinentry`. The host asks you to confirm every new passkey and every sign-in with it; neither the website nor the extension can skip this.

When the option is on, puente answers `navigator.credentials.create()` and `navigator.credentials.get()` on secure top-level pages. If gopass has no passkey for a site, or the site asks for something gopass does not offer (a security key, for example), the browser handles the request as usual. If gopass has several passkeys for a site, a window lets you pick the account. Pages inside frames and passkey suggestions in the autofill of login fields (conditional mediation) always use the browser. Reload open pages after you change the option.

Passkeys use gopass's own format, `passkeys/<site>/<account>`, so a passkey made by gopass, by pasaporte-android or by puente works on each of them. See the [gopass documentation](https://github.com/gopasspw/gopass/blob/master/docs/commands/passkey.md) for how gopass stores passkeys.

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

`npm test` lints `firefox-release/`, so run `make package` first. vitest needs Node 22 or newer. A tag `vX.Y.Z` releases a new version: see [RELEASE.md](RELEASE.md). Read [CONTRIBUTING.md](CONTRIBUTING.md) before a pull request.

### Passkey test vectors

The passkey unit tests in `tests/unit/passkey-vectors.test.mjs` check the extension against the shared test vectors of [formato](https://github.com/elpasaporte/formato), which gopass's own `pkg/passkey` made. `tests/vectors/gopass-1.17.6.json` is a pinned copy and `tests/vectors/VECTORS_REF` names the formato commit it comes from. Never edit either by hand: `pnpm vectors <formato checkout>` copies the file as committed at the checkout's HEAD, `pnpm vectors <commit>` downloads it from GitHub at that full commit hash, and both write `VECTORS_REF`. CI downloads formato's file at `VECTORS_REF` and fails on a difference, so push the formato commit before the copy.

## Credits

puente is a fork of [gopassbridge](https://github.com/gopasspw/gopassbridge) by the gopass team, under the MIT license. Its [README](https://github.com/gopasspw/gopassbridge#readme) describes the original extension, which is on addons.mozilla.org and in the Chrome Web Store as "Gopass Bridge". The fork [1995parham/gopassbridge](https://github.com/1995parham/gopassbridge) carries puente's changes back to upstream as pull requests.
