# CLAUDE.md

Guidance for Claude Code in this repository.

## What this is

puente is the browser extension of [El Pasaporte](https://github.com/elpasaporte): a fork of [gopassbridge](https://github.com/gopasspw/gopassbridge) with gopass passkeys and a glass design. It talks to gopass through the native-messaging host `com.justwatch.gopass`. The tap's `puente-host` formula installs [pilar](https://github.com/elpasaporte/pilar) as that host: gopass-jsonapi with messages of its own, such as `getIcons`. puente must keep working with plain gopass-jsonapi, so a pilar-only message is optional: without an answer puente looks as gopassbridge does. The fork `1995parham/gopassbridge` is a separate repository, kept for pull requests to upstream; this repository is not in its fork network.

The code is plain JavaScript in `web-extension/`, with no build step and no third-party library except the vendored `webextension-polyfill`, so the installed extension stays reviewable. `vendor/lucide.json` is data, not code: the Lucide icon paths that pasaporte-android vendors (`app/src/main/assets/lucide.json`); copy that file over it when pasaporte-android updates Lucide. `manifests/` holds the Chrome (Manifest V3, a service worker) and Firefox (Manifest V2, background scripts) manifests; `make develop` and `make package` copy one of them with `web-extension/` into `chrome/`, `firefox/`, `chrome-release/` and `firefox-release/`, which are build output.

## Commands

```bash
pnpm install
npm run lint:biome      # Biome, warnings are errors
make package            # format, then the release folders
npm test                # Biome, web-ext lint of firefox-release, vitest with coverage
npm run test:e2e        # Playwright in Docker
make run-firefox        # a temporary Firefox with the development build
pnpm vectors <formato checkout or commit>
```

`npm test` lints `firefox-release/`, so run `make package` first. vitest needs Node 22 or newer.

## Rules that matter

- **The Firefox ID is `puente@elpasaporte.github.io`.** The tap's `puente-setup` allows it in the Firefox host manifest, beside gopassbridge's ID; change both together, or Firefox refuses the host.
- **One version in four places.** `manifests/*.json` and `package.json` carry the same version; the release workflow fails on a tag that disagrees. RELEASE.md has the steps.
- **A release is a tag `vX.Y.Z`.** The Firefox package goes to addons.mozilla.org on the listed channel (slug `puente-gopass`) with the secrets `AMO_JWT_ISSUER` and `AMO_JWT_SECRET`, and each release sends the listing in `store/amo-metadata.json` too: change the listing there, not in the developer hub, or the next release puts the old text back. Firefox updates a listed copy from addons.mozilla.org; the `updates.json` of the newest GitHub release is only for copies up to 2.4.0, whose manifest has `update_url`. Never add `update_url` back: Mozilla refuses it in a listed version. Firefox only updates to a higher version. The workflow submits a version once and waits for the signature with `scripts/amo.mjs`, so a failed run can run again; RELEASE.md says when.
- **The Chrome zip goes to the Chrome Web Store** (item `dcfljialplggfhjgbpjgkmdidipijddc`) right after the tests, before Mozilla's review can hold the job, through API v2 with the service account that the repository variables `CWS_*` name; the job signs in with its GitHub OIDC token, so there is no secret. The API cannot change the listing (texts, icon, screenshots): change those in the developer dashboard.
- **The same zip goes to Microsoft Edge Add-ons** (product `3198924d-4820-44d6-abef-2f0e6a453f24`, CRX ID `odokaiomapelokcpchbfmhhjmkgddlej`) in the next step, through API v1.1 with the secrets `EDGE_CLIENT_ID` and `EDGE_API_KEY`. The key expires on 2027-02-20. A submission while another is in review is a warning, not an error.
- **Passkeys stay byte-compatible with gopass 1.17.6.** `tests/vectors/gopass-1.17.6.json` is a pinned copy of formato's vectors, and `VECTORS_REF` names the formato commit. Never edit either by hand: `pnpm vectors` writes both, and CI compares the copy with formato's file. `.gitattributes` keeps its line ends on Windows.
- **The passkey interception is off by default** (option "Use passkeys from gopass"), and it leaves to the browser every call it cannot answer safely: an opaque origin, a document without focus, a call the page cancelled, options it would have to convert.
- **The settings page and the popup keep the glass design.** The settings page opens in its own tab (`open_in_tab`), no manifest sets `browser_style` to true (Firefox would add its own form styles), and the page never scrolls sideways in a narrow window; `tests/unit/manifests.test.mjs` checks the manifests. Look at a change in light and dark mode, at a narrow and a wide window.
- **Folder icons come from the store's `.icons.json`** through pilar's `getIcons` (`folder-icons.js`): a search result in a folder with an icon shows it, in the hues of pasaporte-android's `ui/icon/LucideIcon.kt`, and any other result keeps the site's icon or the key. The icons are inline SVG elements, because the extension's Content Security Policy refuses `data:` images.
- **A login can read the entry twice.** `getLogin` fills the fields; `getData` follows only when the page has a field for a one-time code (the content script answers `FILL_LOGIN_FIELDS` with `otpField`) or the entry has no password (its `login-method`, with the labels of pasaporte-android's `LoginMethods.kt`). Keep the second read conditional: each read decrypts the entry.
- **The background script uses `browser.i18n`**, never the bare `i18n`: Chrome's service worker does not load `i18n.js`.
- **The `fill-login` command** fills the site's entry only when `queryHost` finds exactly one; otherwise it opens the popup, so a shortcut never picks between accounts.
- **Field detection follows `autocomplete` first** (`username`, `current-password`, `one-time-code`), then the id and name lists. A field marked `new-password` is never filled, and a field hidden with `hidden` or `aria-hidden` is not a candidate. On a page with a username field but no password field, `content.js` fills the username and keeps the password for one minute, until a password field appears. Each detection rule has a page in `tests/unit/login_pages/` (a reduced model written by hand, never a saved copy of a real site with its scripts) and a row in `content.test.mjs` that says which fields are filled.
- **puente generates new passwords itself** (`generator.js`) and sends gopass the password with `generate: false`, so plain gopass-jsonapi and pilar store it unchanged. Randomness is `crypto.getRandomValues` with rejection sampling; never `Math.random` or a plain modulo. A passphrase draws from `vendor/eff_large_wordlist.txt`, EFF's large word list byte for byte (the list gopass's `--xkcd` uses); `tests/unit/generator.test.mjs` pins its SHA-256, and `.gitattributes` keeps its line ends.
- **A generated password is kept until it is saved** (`pending.js`): one per site in `browser.storage.session`, which is in memory only and not readable by content scripts, for at most 24 hours. Never move it to `storage.local` or `storage.sync`. A successful `create` clears it, an error keeps it, and the popup opens the create dialog with it when the site has one. It goes into the page only through `FILL_NEW_PASSWORD`, which fills `new-password` fields (or unmarked password fields that are not `current-password`), the fields a login fill never touches.
- **Tests import the extension by relative path** (`../../web-extension/...`).
- **The README is puente's own.** It never links to gopassbridge's store listings (people installed gopassbridge from them by mistake); gopassbridge is credited, with a link to its README, under "Credits".
- **Public repository.** Never commit a store entry, a real passkey, a key, the AMO credentials or `chrome.pem`.
