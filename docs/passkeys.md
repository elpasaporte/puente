# Passkeys in puente

puente can sign in and register on websites with passkeys stored in gopass. The option "Use passkeys from gopass" turns this on; it is off by default.

## What it needs

- [pilar](https://github.com/elpasaporte/pilar), or `gopass-jsonapi` 1.17.6 or newer. An older host cannot answer passkey requests, and the browser handles them as before.
- A graphical `pinentry`. The host asks you to confirm every new passkey and every sign-in with it; neither the website nor the extension can skip this.

## How it works

When the option is on, puente answers `navigator.credentials.create()` and `navigator.credentials.get()` on secure top-level pages. If gopass has no passkey for a site, or the site asks for something gopass does not offer (a security key, for example), the browser handles the request as usual. If gopass has several passkeys for a site, a window lets you pick the account. Pages inside frames and passkey suggestions in the autofill of login fields (conditional mediation) always use the browser. Reload open pages after you change the option.

Passkeys use gopass's own format, `passkeys/<site>/<account>`, so a passkey made by gopass, by pasaporte-android or by puente works on each of them. See the [gopass documentation](https://github.com/gopasspw/gopass/blob/master/docs/commands/passkey.md) for how gopass stores passkeys.

## Test vectors

The passkey unit tests in `tests/unit/passkey-vectors.test.mjs` check the extension against the shared test vectors of [formato](https://github.com/elpasaporte/formato), which gopass's own `pkg/passkey` made. `tests/vectors/gopass-1.17.6.json` is a pinned copy and `tests/vectors/VECTORS_REF` names the formato commit it comes from. Never edit either by hand: `pnpm vectors <formato checkout>` copies the file as committed at the checkout's HEAD, `pnpm vectors <commit>` downloads it from GitHub at that full commit hash, and both write `VECTORS_REF`. CI downloads formato's file at `VECTORS_REF` and fails on a difference, so push the formato commit before the copy.
