# addons.mozilla.org listing

What goes in the Firefox Add-on Developer Hub for `Trifecta Developer Tools`: the counterpart of
[`listing.md`](listing.md), kept here for the same reason. Nothing here is read by any code. The sections follow
the submission form, in the order it asks.

The field rules come from mozilla/addons-server, the code behind the form, as read on 18/12/2026: name 50
characters, slug 30, summary 250 with no URLs, description 15,000 (`src/olympia/addons/models.py`), notes to
reviewer 3,000 (`approval_notes`, in `src/olympia/versions/models.py`). Extension Workshop's submission guide
lags the code: it still asks the source-code question before the listing details, and allows two categories per
application where the form now takes up to three from one list.

The first version goes through the web form, not `web-ext sign`. The API cannot set a privacy policy when it
creates an add-on, so an auto-approved first version could go public without one.

## Before you start: the account

AMO has no company accounts. An add-on belongs to individual Mozilla accounts, its authors.

| | |
| --- | --- |
| Submitting account | A Mozilla account on a mailbox the company controls, not a person's. Review email goes to every author, from `@mozilla.org`, and replies route through `@addons.mozilla.org`: the mail filter has to let both through |
| Two-step authentication | Required before the submission form opens, and at every later sign-in. Keep the recovery codes where the company, not one person, can reach them: losing them can lose the account and the add-on with it |
| Display name | The company's public name. It is the add-on's public author, and it is AMO's own field, not the Mozilla account's: the agreement page asks for it when it is empty. The profile goes public once the add-on is approved, so leave its other fields empty |
| More authors | After approval, from Manage Authors & License. An invitation defaults to a listed Owner: pick Developer, and untick Listed, for anyone who should not appear publicly. Keep two Owners, and add the second before the first leaves: an invited owner counts only once they accept |

## 1. Agreement

Tick both: the Firefox Add-on Distribution Agreement and the Review Policies and Rules, in the versions in force
from 1 December 2026, read first. An account that accepted an earlier version is asked again. The page may also
carry a reCAPTCHA.

## 2. How to distribute this version

**On this site.**, decided 18/12/2026. Firefox users find it by searching, and AMO hosts, signs and updates it,
so the manifest needs no `update_url`. "On your own." would mean hosting the signed file and an update manifest
ourselves. "An enterprise add-on." is for add-ons only an administrator installs (`admin_install_only`), which
this is not.

## 3. Upload version

Built, not packed by hand: `node scripts/build-firefox.js` from a clean checkout of the release tag, and the
upload is `dist/trifecta-dev-tools-<version>-firefox.zip`. It is the Chrome package's 24 files, unchanged, with a
manifest of its own; [`README.md`](../README.md) ("How the Firefox build differs") says what that manifest
changes and why.

- **Language.** The manifest has no `default_locale`, so AMO gives the listing the Developer Hub's language at the
  moment of upload. Upload from `https://addons.mozilla.org/en-GB/developers/`, for English (UK), which is how
  the text below is spelt.
- **Compatibility.** Leave Firefox ticked and Firefox for Android unticked, as the form sets them. The minimum,
  140.0, comes from the manifest.
- **Validation** runs on upload: addons-linter, then AMO's own checks. An error stops the submission and a
  warning does not, but read every warning: a security or privacy one can still fail review.
- **The add-on id**, `trifecta-dev-tools@trifectatech.co.uk` (`browser_specific_settings.gecko.id`), is claimed
  by this first upload for good, even if the add-on is deleted later. Confirm it before uploading, and never make
  a trial upload with it.
- **A version number is used once.** A rejected or deleted version still uses its number up, so a fix goes out
  under a new one.

## 4. Describe add-on

| Field | Value |
| --- | --- |
| Name | Trifecta Developer Tools |
| Add-on URL | `trifecta-dev-tools`. The form fills in `trifecta-developer-tools` from the name: click Edit |
| Summary | Below |
| Description | Below |
| This add-on is experimental | Unticked |
| This add-on requires payment, non-free services or software, or additional hardware | Ticked: it does nothing without an IBM TRIRIGA environment, which is commercial software, and Mozilla's policies ask a listing to say when something must be paid for |
| Categories | Web Development, alone |
| Support email | Left blank: support goes through the website below |
| Support website | https://github.com/Trifecta-Technology-Services/trifecta-dev-tools-extension/issues |
| License | Apache License 2.0 |
| Privacy Policy | Tick "This add-on has a Privacy Policy", then paste the text below |
| Notes to Reviewer | Below |

If the form caps the name and summary at 70 characters together, a newer rule that may not be on yet (ours come
to 183), shorten the summary to fit and change it here too.

### Summary

159 characters, no URL (the cap is 250):

```text
TRIRIGA tools for developers: Admin Console workflow settings, a stay-signed-in switch, report columns and bigger list pages. Needs an IBM TRIRIGA environment.
```

### Description

The Chrome Web Store text from [`listing.md`](listing.md), told for Firefox. AMO renders a small Markdown subset
(bold, italics, links, code, block quotes and lists) and drops a heading together with its text, so there is no
heading. Paste it as it stands, one line per paragraph:

```text
Trifecta Developer Tools adds the small things an IBM TRIRIGA developer does all day and TRIRIGA makes tedious.

- Workflow Agent controls in the toolbar popup: workflow instance recording, In Memory Smart Object mode, workflow max threads and max active threads per user — set from any TRIRIGA page instead of walking the Admin Console. Hidden from an account without admin rights.
- "Stay signed in": holds a TRIRIGA session open while a tab is on it, and switches itself off at every sign in.
- "Columns to User Filters": one button in the Report Manager toolbar that copies a report's columns into its user filters.
- A bigger results-per-page default on TRIRIGA list pages, up to 2500 rows.
- A settings page with a search box, so a setting is found by typing part of its name.

It reaches no website until you add one. The extension declares no host permissions: you type a TRIRIGA address on its settings page, Firefox asks you about that one site, and the extension's content scripts are registered for that site alone, on any port, because Firefox cannot limit a grant to one port. Remove the site and the access goes with it. Nothing is sent anywhere but the TRIRIGA you added, from your own tab — no analytics, no accounts, no servers of ours.

Two of the features change server state that everybody on that environment shares: the Workflow Agent settings, and workflow logging. Both only ever act on a deliberate click, and both are documented in full.

Open source under the Apache License 2.0. The code, the request-by-request documentation of everything it sends, and its security policy are at [github.com/Trifecta-Technology-Services/trifecta-dev-tools-extension](https://github.com/Trifecta-Technology-Services/trifecta-dev-tools-extension).
```

### Privacy Policy

The "Privacy policy" section of [`privacy-policy.md`](privacy-policy.md), copied from the raw file from its
"Last reviewed" line down, so the Markdown comes with it. Each paragraph there is one line, because AMO shows
every line break. The heading stays out: AMO would drop it.

### Notes to Reviewer

Seen only by us and the reviewers. Mozilla's policies ask for test credentials when a feature needs an account,
and nearly every feature here needs a TRIRIGA one, so `[TEST ACCESS]` is replaced in the form, never in this
file: either the address of a test TRIRIGA and temporary administrator and non-administrator accounts, removed
after review, or "We have no TRIRIGA we can open to you. We can show any feature on a call or in a recording, on
request." About 2,400 characters before that, against the cap of 3,000, which leaves about 600 for it:

```text
This add-on is for developers working on IBM TRIRIGA, an enterprise facilities product that each customer hosts on their own server, so it does nothing on a public website.

Testing: every feature except the settings page needs a signed-in TRIRIGA account, and the Workflow Agent controls need an administrator. [TEST ACCESS] Once signed in: add the TRIRIGA address on the settings page and allow it; on a TRIRIGA page, open the toolbar popup (Workflow Agent controls, Stay signed in); in Report Manager, press Columns to User Filters; on a list page, see the results-per-page default. Without TRIRIGA: add https://tririga.example.com on the settings page, see Firefox ask for that one site, then remove it.

Host access: https://*/* is in optional_host_permissions only. The settings page turns one typed address into one host's pattern and calls permissions.request() for it alone, from the click (options.js, addHost). The port is left out because a Firefox match pattern cannot carry one. background.js registers the content scripts for granted sites on the user's list and nowhere else (syncContentScripts).

Injected code: fixed functions from the package only. copyColumnsToUserFilters (background.js) runs in the main world of the Report Manager frame that asked for it, to reach TRIRIGA's own fieldListItemClickEventHandler and runtimeFiltersWidget. The Admin Console functions (adminConsole.js, injected by the popup) and the Stay signed in check (keepAlive.js, injected by the background on an alarm) run in the isolated world of the TRIRIGA tab. No remote code, eval, new Function or string timers.

Data collection is "none": the extension's own requests are four, from the user's own tab to the TRIRIGA they added, with the session they are signed in with, each documented with its payload in the README. Otherwise it only drives TRIRIGA's own page there: the list form's results-per-page field, and the Report Manager tabs and filter handler. Nothing reaches us or any third party. Settings stay in extension storage, synced only by Firefox Sync if the user has it on.

Source: git archive of the release tag. Every file in the package is the repository's, byte for byte, except manifest.json, which differs only in "background" and "browser_specific_settings". To rebuild: node scripts/build-firefox.js (Node 16 or later, and zip), then compare dist/firefox/.
```

## 5. Source code

**Yes.** The page asks about "any other tool that ... generates code or file(s)", and `scripts/build-firefox.js`
writes the package's `manifest.json`; nothing else is minified, bundled or transpiled. Upload
`git archive --format=zip -o dist/trifecta-dev-tools-<version>-source.zip v<version>`, after the build has made
`dist/`. The build steps are in the
Notes to Reviewer. Reviewers build on Ubuntu 24.04 with Node 24 unless told otherwise, and the script needs Node
16 or later and `zip`.

## 6. After "Version Submitted"

The form does not ask for these, and the version can go public before they are in, so add them straight away.
Have them ready before starting: the new Developer Hub, in preview, asks for the icon and screenshots during
submission.

- **Icon**, under Edit Product Page, Media: `icons/icon128.png`. AMO does not take the listing's icon from the
  manifest; without one it shows its default.
- **Screenshots**, same place: the four views from [`listing.md`](listing.md), taken in Firefox, under the same
  rule (no real hostnames, client or user names, or record data). Take them at 4:3, at least 1000×750 (1600×1200
  or 2400×1800), not the Chrome set's 16:10: AMO recommends 2400×1800 and takes up to 4 MB each, and the newer
  rule that would cap the name and summary also refuses anything but 4:3. Captions take up to 280 characters.
- **Homepage**, under Additional details:
  https://github.com/Trifecta-Technology-Services/trifecta-dev-tools-extension
- **Version notes**, through Edit version (Markdown, 3,000 characters, shown on the listing): "First release on
  addons.mozilla.org."

## 7. Review

- The first listed version cannot be auto-approved for 24 hours. A version sent to a human reviewer is due
  within three working days. Announce the link once the version shows as public, and do not upload again while
  it waits.
- Review can come again after approval. A rejection with no other public version takes the listing down,
  though existing installs keep working. Answer reviewers within days, and make a fix version only the fix.
- For the listing's first 90 days, a change to the name or summary (not the description) keeps it out of search
  engines for seven days. The Describe step is one, since it replaces the summary AMO took from the manifest's
  description, so expect the first week unindexed. Settle the name and summary before submitting so there is no
  second.

## Data collection

Declared in the manifest, not in the form: `data_collection_permissions` of `required: ["none"]`. Mozilla counts
data as collected when it is handled outside the add-on or the local browser. The only requests go from the
user's own tab to the user's own TRIRIGA, and nothing reaches a server of ours. No Mozilla text says whether a
request to the very site the user is working on counts; the Notes to Reviewer say why it is "none". If a reviewer
disagrees, the change is that key in `scripts/build-firefox.js` (`websiteContent`, for example),
[`privacy-policy.md`](privacy-policy.md) and both listings, in a new version. Any change that sends data
anywhere else changes them all the same way.

## Before submitting

- [ ] The release is tagged on `main`, and `manifest.json`'s version matches the tag and [`listing.md`](listing.md)
- [ ] This version number has never been uploaded to AMO
- [ ] `node --test test/*.js` passes
- [ ] Built with `node scripts/build-firefox.js` from a clean checkout of the tag
- [ ] `npx web-ext@10.10.0 lint --source-dir dist/firefox` reports no errors. It needs Node 22 or later,
      Mozilla's requirement for web-ext 10, though its `package.json` still says 20
- [ ] `dist/firefox/` loads through `about:debugging` in the current release and the current ESR, and the popup,
      settings page and both content scripts work against a TRIRIGA
- [ ] The add-on id is the one confirmed above: a different one is a different add-on
- [ ] The submitting account has two-step authentication on, its recovery codes kept by the company, and the
      company's name as its display name
- [ ] Reviewer test access is decided, and goes into the form's Notes to Reviewer only
- [ ] The privacy policy's "Last reviewed" line names this version
- [ ] The icon and four screenshots are ready
