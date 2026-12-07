# Release a new version

A tag `vX.Y.Z` releases puente. The workflow `.github/workflows/release.yml` checks that the tag matches the version in the manifests and `package.json`, runs the tests, has Mozilla sign the Firefox package on the unlisted channel, and publishes a GitHub release with the signed `puente-X.Y.Z.xpi`, `puente-X.Y.Z-chrome.zip` and `updates.json`. Firefox reads `updates.json` from the newest release through the manifest's `update_url`, so installed copies update themselves.

Mozilla can keep a new version in its review queue for longer than a run waits (two hours). The run then fails at "Download the package Mozilla signed" and publishes nothing. Run the failed job again later: it does not submit the version a second time, and it publishes the release once Mozilla has signed it. `scripts/amo.mjs exists X.Y.Z` and `download` ask Mozilla directly, with `AMO_JWT_ISSUER` and `AMO_JWT_SECRET` in the environment.

1. Choose the next version X.Y.Z with semantic versioning. Firefox only updates to a higher version.
2. Set the version in `manifests/chrome-manifest.json`, `manifests/chrome-manifest-dev.json`, `manifests/firefox-manifest.json` and `package.json`.
3. Write the release notes under `## X.Y.Z / YYYY-MM-DD` in `CHANGELOG.md`; the release takes its text from there.
4. Commit as `chore: release X.Y.Z` and push to `main`.
5. Tag and push: `git tag -a vX.Y.Z -m vX.Y.Z && git push origin vX.Y.Z`.

Signing needs two repository secrets from an addons.mozilla.org API key (Tools, Manage API Keys, on the developer hub): `AMO_JWT_ISSUER` and `AMO_JWT_SECRET`. The key is in gopass at `token/mozilla/addons` (the secret on the first line, the issuer as `jwt-issuer`); set the secrets from there.
