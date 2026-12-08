# puente

![El Pasaporte logo: a passport with a key on its cover, on a night-blue tile](https://raw.githubusercontent.com/elpasaporte/.github/main/brand/app-icon.svg)

*Puente* is Spanish for "bridge". puente is the browser extension of [El Pasaporte](https://github.com/elpasaporte): a fork of [gopassbridge](https://github.com/gopasspw/gopassbridge) with gopass passkeys, folder icons and a glass design. It talks to gopass through [pilar](https://github.com/elpasaporte/pilar), El Pasaporte's copy of `gopass-jsonapi`, and works with `gopass-jsonapi` itself as gopassbridge does. The [Homebrew tap](https://github.com/elpasaporte/homebrew-tap) installs pilar as the native-messaging host with `brew install elpasaporte/tap/puente-host`.

Each search result shows the icon of its top-level folder in the folder's colour, as the Android app [pasaporte-android](https://github.com/elpasaporte/pasaporte-android) does. The icons come from `.icons.json` at the top of the store, which the Android app writes; only pilar can read that file, so with `gopass-jsonapi` the results keep the key. The folder button at the end of the search field lists the top-level folders with their icons and the number of entries in each, and the popup shows that list on a page that is not a website.

`Ctrl+Shift+L` (`Cmd+Shift+L` on a Mac) fills the login for the site without the popup when the site has one entry; with none or several it opens the popup. Change the key in the browser's shortcut settings (`chrome://extensions/shortcuts`, or "Manage Extension Shortcuts" in Firefox's add-ons page). When a page asks for a one-time code (a field marked `autocomplete="one-time-code"`, or one named for a code), puente fills the entry's current TOTP code after the login; the option "Fill the one-time code" turns this off. An entry without a password and with a `login-method` field (`google`, `apple`, `github`, `microsoft`, `sso` or `magic-link`, as the Android app writes it) fills only the username and says "Sign in with Google" instead of submitting the form.

## Install puente

1. Install the native-messaging host and register it with your browsers: `brew install elpasaporte/tap/puente-host`, then `puente-setup install`.
2. Firefox: open the newest [release](https://github.com/elpasaporte/puente/releases/latest) in Firefox and click `puente-X.Y.Z.xpi`. Mozilla signs it, but it is not listed on addons.mozilla.org; Firefox updates it from the `updates.json` of the newest release.
3. Chrome: run `make develop` in a clone, open `chrome://extensions`, turn on developer mode, and load the `chrome` folder with "Load unpacked". The `-chrome.zip` of a release holds the same folder.

puente's Firefox ID is `puente@elpasaporte.github.io`, so it does not replace gopassbridge from addons.mozilla.org; remove that one first. A tag `vX.Y.Z` releases a new version: see [RELEASE.md](RELEASE.md).

The rest of this file is gopassbridge's own README, kept as upstream wrote it.

![Build Status](https://github.com/gopasspw/gopassbridge/actions/workflows/nodejs.yml/badge.svg?branch=master)
[![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)](https://github.com/gopasspw/gopass/blob/master/LICENSE)
[![codecov](https://codecov.io/gh/gopasspw/gopassbridge/branch/master/graph/badge.svg)](https://codecov.io/gh/gopasspw/gopassbridge)

### Firefox:
[![Mozilla Add-on](https://img.shields.io/amo/v/gopass-bridge.svg?colorB=45bf1e)](https://addons.mozilla.org/firefox/addon/gopass-bridge/)
[![Mozilla Add-on](https://img.shields.io/amo/users/gopass-bridge?color=45bf1e)](https://addons.mozilla.org/firefox/addon/gopass-bridge/)

### Chrome / Edge ([via Chrome Webstore](https://support.microsoft.com/en-us/microsoft-edge/add-turn-off-or-remove-extensions-in-microsoft-edge-9c0ec68c-2fbc-2f2c-9ff0-bdc76f46b026)):
[![Chrome Web Store](https://img.shields.io/chrome-web-store/v/kkhfnlkhiapbiehimabddjbimfaijdhk.svg?colorB=45bf1e)](https://chrome.google.com/webstore/detail/gopass-bridge/kkhfnlkhiapbiehimabddjbimfaijdhk)
[![Chrome Web Store](https://img.shields.io/chrome-web-store/users/kkhfnlkhiapbiehimabddjbimfaijdhk.svg)](https://chrome.google.com/webstore/detail/gopass-bridge/kkhfnlkhiapbiehimabddjbimfaijdhk)

# gopassbridge

A web extension for Firefox and Chrome to insert login credentials from [gopass](https://www.gopass.pw)

## Summary

[Gopass](https://github.com/gopasspw/gopass) is the awesome command line password manager.
This plugin enables input of login credentials from gopass.
To access gopass, a native app has to be configured in the browser in addition to installing this extension. 
The native app is a wrapper that calls `gopass-jsonapi` to communicate via stdin/stdout. 

## Quick impression

[![Watch the video](https://raw.github.com/gopasspw/gopassbridge/master/media/GopassBridgeWalkaroundPlaceholder.png)](https://youtu.be/ovOX_xP0d3s)

## Setup

### Install browser extension

Gopass Bridge needs Firefox 128 or Chrome 105 or newer.

#### Firefox Extension

https://addons.mozilla.org/en-US/firefox/addon/gopass-bridge/

#### Chrome / Chromium Extension

https://chrome.google.com/webstore/detail/gopass-bridge/kkhfnlkhiapbiehimabddjbimfaijdhk

#### Build and install browser extension from source

See `Makefile` release target. For Firefox, the development plugin can be installed only temporarily while for Chrome, the extracted extension can be installed permanently.

### Connect to gopass

The connection to gopass is achieved via the native messaging API.
For this a native messaging manifest must be configured for your browser.

Since **gopass v1.12** `gopass-jsonapi` has moved to its own repo where the binary can be downloaded and unpacked from the
[archive files on Github Releases](https://github.com/gopasspw/gopass-jsonapi/releases).

It is recommended that you set up the manifests with `gopass-jsonapi` as described in the 
[gopass documentation, "filling passwords from browser"](https://github.com/gopasspw/gopass/blob/master/docs/setup.md#filling-in-passwords-from-browser).
In most cases it is enough to run `gopass-jsonapi configure` and follow the tutorial.

More details about Native Messaging can be found in the [Chrome](https://developer.chrome.com/apps/nativeMessaging)
and [MDN](https://developer.mozilla.org/en-US/Add-ons/WebExtensions/Native_messaging) documentation.

### Passkeys

Gopass Bridge can sign in and register on websites with passkeys stored in gopass. The option "Use passkeys from gopass" in the extension settings turns this on; it is off by default.

It needs:

* `gopass-jsonapi` 1.17.6 or newer. An older version can not answer passkey requests, and the browser handles them as before.
* A graphical `pinentry`. `gopass-jsonapi` asks you to confirm every new passkey and every sign-in with it; neither the website nor the extension can skip this.

When the option is on, the extension answers `navigator.credentials.create()` and `navigator.credentials.get()` on secure top-level pages. If gopass has no passkey for a site, or the site asks for something gopass does not offer (a security key, for example), the browser handles the request as usual. If gopass has several passkeys for a site, a window lets you pick the account. Pages inside frames and passkey suggestions in the autofill of login fields (conditional mediation) always use the browser. Reload open pages after you change the option.

See the [gopass documentation](https://github.com/gopasspw/gopass/blob/master/docs/commands/passkey.md) for how gopass stores passkeys.

### Change default shortcut

On firefox, you can change the shortcut via "manage extension shortcut" in the extension menu. 
In Chrome under "keyboard shortcuts" in the hamburger menu in extensions.

## Development

Contributions to this project are welcome!

For details on Pull Requests please read [CONTRIBUTING.md](./CONTRIBUTING.md).

To start with development of this extension
* clone the repo
* install latest Node.js LTS version (includes `corepack`)
* run `corepack enable pnpm` to enable the `pnpm` package manager
* run `pnpm install` to install the dependencies
* run `make develop` to setup the development directories for Firefox and Chrome
* run `make package` to setup the release directories for Firefox and Chrome
* run `npm test` to run all unit tests, linters and auto-formatters
* run `npm run test:e2e` to run Playwright tests within a temporary Docker container
* run `make run-firefox` to start an empty Firefox profile with the extension loaded and a debugger open

### Passkey test vectors

The passkey unit tests in `tests/unit/passkey-vectors.test.mjs` check the extension against the shared test vectors of [formato](https://github.com/elpasaporte/formato), which gopass's own `pkg/passkey` made. `tests/vectors/gopass-1.17.6.json` is a pinned copy and `tests/vectors/VECTORS_REF` names the formato commit it comes from. Never edit either by hand: `pnpm vectors <formato checkout>` copies the file as committed at the checkout's HEAD, `pnpm vectors <commit>` downloads it from GitHub at that full commit hash, and both write `VECTORS_REF`. CI downloads formato's file at `VECTORS_REF` and fails on a difference, so push the formato commit before the copy.
