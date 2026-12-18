# addons.mozilla.org listing

What goes in the Firefox Add-on Developer Hub for `Trifecta Developer Tools`: the counterpart of
[`listing.md`](listing.md), kept here for the same reason. Nothing here is read by any code. Where a field is
the same as the Chrome Web Store's, this says so rather than repeating it.

The limits quoted are the fields' own, in mozilla/addons-server: name 50 characters, slug 30, summary 250 with no
URLs and description 15,000 (`src/olympia/addons/models.py`), and notes to reviewer 3,000 (`approval_notes`, in
`src/olympia/versions/models.py`).

## The package

Built, not packed by hand: `node scripts/build-firefox.js` from a clean checkout of the tagged commit, and the
upload is `dist/trifecta-dev-tools-<version>-firefox.zip`. It is the Chrome package's 24 files, unchanged, with a
manifest of its own; [`README.md`](../README.md) ("How the Firefox build differs") says what that manifest
changes and why.

The upload form asks whether source code must be submitted. **No**: nothing is minified, bundled, transpiled or
generated except `manifest.json`, which is rewritten from the repository's own. If a reviewer asks anyway, upload
`git archive` of the tag.

## Identity

| Field | Value |
| --- | --- |
| Add-on id | `trifecta-dev-tools@trifectatech.co.uk`, from `browser_specific_settings.gecko.id`. Permanent from the first signed upload: confirm it before then |
| Name | Trifecta Developer Tools |
| Slug | `trifecta-dev-tools` |
| Distribution | On this site (listed), decided 18/12/2026. Firefox users find it by searching, and AMO hosts, signs and updates it, so the manifest needs no `update_url`. Unlisted would mean hosting the signed file and an update manifest ourselves |
| Compatibility | Firefox only, 140.0 and later. Untick Firefox for Android |
| Category | Web Development |
| Licence | Apache License 2.0 |
| Homepage | https://github.com/Trifecta-Technology-Services/trifecta-dev-tools-extension |
| Support | The repository's Issues tab |
| Requires payment, non-free services or software, or additional hardware | Ticked: it does nothing without an IBM TRIRIGA environment |

## Summary

159 characters, no URL (the cap is 250):

> TRIRIGA tools for developers: Admin Console workflow settings, a stay-signed-in switch, report columns and
> bigger list pages. Needs an IBM TRIRIGA environment.

## Description

The Chrome Web Store text from [`listing.md`](listing.md), with "Chrome asks you about that one origin, and the
extension's content scripts are registered for that origin alone" made "Firefox asks you about that one site, and
the extension's content scripts are registered for that site alone, on any port: Firefox cannot limit a grant to
one port".

## Data collection

Declared in the manifest, not in the form: `data_collection_permissions` of `required: ["none"]`. Mozilla counts
data as collected when it is handled outside the add-on or the local browser. The only requests go from the
user's own tab to the user's own TRIRIGA, and nothing reaches a server of ours. A change that sends data anywhere
else changes that key, [`privacy-policy.md`](privacy-policy.md) and both listings together.

## Privacy policy

Pasted as text: the "Privacy policy" section of [`privacy-policy.md`](privacy-policy.md), from its heading down.

## Notes to Reviewer

> This add-on is for developers working on IBM TRIRIGA, an enterprise facilities product that each customer
> hosts on their own server, so it does nothing on a public website.
>
> Host access: https://*/* is in optional_host_permissions only. The settings page turns one typed address into
> one host's pattern and calls permissions.request() for it alone, from the click (options.js, addHost). The port
> is left out because a Firefox match pattern cannot carry one, so the grant covers that host's ports.
> background.js registers the content scripts with scripting.registerContentScripts() for granted origins on
> the user's site list and nowhere else (syncContentScripts).
>
> Injected code: fixed functions from the package only. copyColumnsToUserFilters (background.js) runs in the
> main world of the Report Manager frame that asked for it. The popup's Admin Console and Stay signed in
> functions (adminConsole.js, keepAlive.js) run in the isolated world of the TRIRIGA tab. No remote code, eval,
> new Function or string timers.
>
> Network: four same-origin requests to the user's own TRIRIGA, from the tab, each documented with its payload
> in the README. Nothing else is sent anywhere.
>
> The package's manifest differs from the repository's manifest.json only in "background" and
> "browser_specific_settings"; every other file is the repository's, byte for byte, and
> `node scripts/build-firefox.js` at the tag rebuilds it.
>
> To check it without TRIRIGA: open the settings page, add https://tririga.example.com under TRIRIGA sites,
> see Firefox ask for that one site, then remove it.

## Screenshots

The four from [`listing.md`](listing.md), taken in Firefox, under the same rule: no real hostnames, client or
user names, or record data.

## Before submitting

- [ ] `node --test test/*.js` passes
- [ ] Built with `node scripts/build-firefox.js` from a clean checkout of the tagged commit
- [ ] `npx web-ext@10.10.0 lint --source-dir dist/firefox` reports no errors (it needs Node 20)
- [ ] `dist/firefox/` loads through `about:debugging` in the current release and the current ESR, and the popup,
      settings page and both content scripts work against a TRIRIGA
- [ ] `manifest.json`'s version matches the tag and [`listing.md`](listing.md)
- [ ] The add-on id is the one confirmed above: a different one is a different add-on
