# Release a new version

A tag `vX.Y.Z` releases puente. The workflow `.github/workflows/release.yml` checks that the tag matches the version in the manifests and `package.json`, runs the tests, submits the Firefox package to [addons.mozilla.org](https://addons.mozilla.org/firefox/addon/puente-gopass/) on the listed channel, and publishes a GitHub release with the signed `puente-X.Y.Z.xpi`, `puente-X.Y.Z-chrome.zip` and `updates.json`. Firefox updates a copy from addons.mozilla.org. Copies up to 2.4.0 came from the unlisted channel and read `updates.json` from the newest GitHub release through their manifest's `update_url`; the update brings them to the listed version, which updates from addons.mozilla.org afterwards.

Each release also sends the listing (summary, description, category, links, license and notes for Mozilla's reviewers) from `store/amo-metadata.json`. Change the listing in that file: a change made only in the developer hub goes back at the next release. The listing's icon is not in that file: it is `web-extension/icons/puente-128.png`, uploaded once to the listing (in the developer hub, or with a `PATCH` of the add-on's `icon` through the API), and a new icon must be uploaded the same way.

Mozilla reviews each listed version and can keep it in its review queue for longer than a run waits (two hours); the first listed version can wait for days. The run then fails at "Download the package Mozilla signed" and publishes nothing. Run the failed job again later (GitHub allows that for 30 days): it does not submit the version a second time, and it publishes the release once Mozilla has signed it. `scripts/amo.mjs exists X.Y.Z` and `download` ask Mozilla directly, with `AMO_JWT_ISSUER` and `AMO_JWT_SECRET` in the environment.

The last step submits `puente-X.Y.Z-chrome.zip` to the [Chrome Web Store](https://chromewebstore.google.com/detail/puente/dcfljialplggfhjgbpjgkmdidipijddc) through its API v2, and Google publishes it after its review. The job signs in to Google Cloud with its GitHub OIDC token as the service account in the repository variables `CWS_SERVICE_ACCOUNT` and `CWS_WORKLOAD_IDENTITY_PROVIDER`, with `CWS_PUBLISHER_ID` and `CWS_ITEM_ID`; without these variables the step is skipped. The store refuses an upload while an older version waits for its review: cancel that submission in the developer dashboard, then run the job again. A version the store has already is not submitted again. The API cannot change the listing's texts, icon or screenshots; change them in the dashboard.

1. Choose the next version X.Y.Z with semantic versioning. Firefox only updates to a higher version.
2. Set the version in `manifests/chrome-manifest.json`, `manifests/chrome-manifest-dev.json`, `manifests/firefox-manifest.json` and `package.json`.
3. Write the release notes under `## X.Y.Z / YYYY-MM-DD` in `CHANGELOG.md`; the release takes its text from there.
4. Commit as `chore: release X.Y.Z` and push to `main`.
5. Tag and push: `git tag -a vX.Y.Z -m vX.Y.Z && git push origin vX.Y.Z`.

Signing needs two repository secrets from an addons.mozilla.org API key (Tools, Manage API Keys, on the developer hub): `AMO_JWT_ISSUER` and `AMO_JWT_SECRET`. The key is in gopass at `token/mozilla/addons` (the secret on the first line, the issuer as `jwt-issuer`); set the secrets from there.
