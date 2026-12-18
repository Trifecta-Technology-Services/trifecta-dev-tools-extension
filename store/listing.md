# Chrome Web Store listing

What goes in the Developer Dashboard for `Trifecta Developer Tools`, kept here so the listing is reviewed like
everything else and so the next submission starts from what was actually published rather than from memory.
Copy it into the dashboard field by field; nothing here is read by any code. The Firefox counterpart, for
addons.mozilla.org, is [`amo-listing.md`](amo-listing.md).

The store's own limits are the reason some of this is terse: the short description is capped at 132 characters,
and each permission justification is read by a reviewer who has not seen this repository.

## Identity

| Field | Value |
| --- | --- |
| Name | Trifecta Developer Tools |
| Version | 1.1.0 (`manifest.json`) |
| Category | Developer Tools |
| Language | English (UK) |
| Visibility | Public |
| Homepage | https://github.com/Trifecta-Technology-Services/trifecta-dev-tools-extension |
| Support | The repository's Issues tab |

## Short description

125 characters, including spaces (the cap is 132):

> TRIRIGA tools for developers: Admin Console workflow settings, a stay-signed-in switch, report columns and
> bigger list pages.

## Detailed description

> Trifecta Developer Tools adds the small things an IBM TRIRIGA developer does all day and TRIRIGA makes
> tedious.
>
> • Workflow Agent controls in the toolbar popup: workflow instance recording, In Memory Smart Object mode,
> workflow max threads and max active threads per user — set from any TRIRIGA page instead of walking the Admin
> Console. Hidden from an account without admin rights.
> • "Stay signed in": holds a TRIRIGA session open while a tab is on it, and switches itself off at every sign
> in.
> • "Columns to User Filters": one button in the Report Manager toolbar that copies a report's columns into its
> user filters.
> • A bigger results-per-page default on TRIRIGA list pages, up to 2500 rows.
> • A settings page with a search box, so a setting is found by typing part of its name.
>
> It reaches no website until you add one. The extension declares no host permissions: you type a TRIRIGA
> address on its settings page, Chrome asks you about that one origin, and the extension's content scripts are
> registered for that origin alone. Remove the site and the access goes with it. Nothing is sent anywhere but
> the TRIRIGA you added, from your own tab — no analytics, no accounts, no servers of ours.
>
> Two of the features change server state that everybody on that environment shares: the Workflow Agent
> settings, and workflow logging. Both only ever act on a deliberate click, and both are documented in full.
>
> Open source under the Apache License 2.0. The code, the request-by-request documentation of everything it
> sends, and its security policy are at
> github.com/Trifecta-Technology-Services/trifecta-dev-tools-extension.

## Single purpose

> Adds developer tools to IBM TRIRIGA pages, on the TRIRIGA environments the user has explicitly allowed.

## Permission justifications

Each field takes a sentence or two. These are written to be checkable against the code, which is what a
reviewer will do.

**storage** — Holds the user's own settings so they survive a restart and follow the Chrome profile: the
TRIRIGA sites they have added, which toolbar button to build, and the results-per-page default. It also holds
per-origin working state: the base URL read off a TRIRIGA page, in `storage.local`; and in `storage.session`, so
it goes when Chrome closes, the Workflow Agent settings last read from that environment, whether its mark belongs
red, and the "Stay signed in" switches, which are off again at the next sign in. No credentials, tokens, user
names or record data are stored.

**scripting** — The extension has no static `content_scripts` block, because its content scripts follow the
origins the user has allowed rather than a fixed list in the manifest. `background.js` registers them with
`chrome.scripting.registerContentScripts()` for exactly those origins, and re-registers when the user adds or
revokes one. The same permission runs the Report Manager column copy in the page that asked for it, and reads
and writes the Admin Console settings from the tab the popup is pointed at, so those requests carry the user's
own TRIRIGA session and nothing else.

**alarms** — "Stay signed in" touches an inert TRIRIGA page every four minutes. A Manifest V3 service worker is
stopped between events, so an alarm is the only way for that check to survive; a timer would die with the
worker.

**Host permission `https://*/*`, optional and never declared as a host permission** — The extension cannot know
which host runs TRIRIGA: every customer has their own, and a developer may work against several. So the
manifest asks for nothing up front and the user adds one environment at a time on the settings page.
`options.js` turns what was typed into a single origin pattern — host and port kept, wildcard hosts refused,
plain `http` refused — and calls `chrome.permissions.request()` straight from the click. A fresh install can
reach no site at all, and Chrome shows no "read and change all your data on all websites" warning against it.
The breadth of the optional pattern is the set of hosts a user is *allowed to choose from*, not a set the
extension holds.

**Remote code** — None. Everything the extension runs ships in the package. Every injected function is a fixed,
self-contained function in the package: `copyColumnsToUserFilters` in `background.js`, run in the main world, and
the popup's Admin Console and "Stay signed in" functions in `adminConsole.js` and `keepAlive.js`, run in the
isolated world. Nothing is fetched and evaluated, and there is no `eval`,
`new Function` or string `setTimeout` anywhere in the code.

## Data use declarations

Tick nothing. The extension collects none of the categories the form lists: no personally identifiable
information, no health, financial or authentication information, no personal communications, no location, no
web history, no user activity. It makes no network request to any host of ours — the four requests it makes go
to the user's own TRIRIGA, from the user's own tab, with the session already in that browser.

Then certify, truthfully, that the data handling is not sold or transferred, not used for anything unrelated to
the single purpose, and not used to judge creditworthiness or for lending.

Privacy policy, for the dashboard's URL field:

> https://github.com/Trifecta-Technology-Services/trifecta-dev-tools-extension/blob/main/store/privacy-policy.md

That is [`store/privacy-policy.md`](privacy-policy.md) as GitHub serves it on `main`, chosen over a page on
trifectatech.co.uk because that site has not been deployed yet — the domain still serves the old one, and a
reviewer following a 404 is the one ordering mistake worth avoiding here. A page with an earlier copy of the text
is prepared there (pull request #29 on that repository). It needs the wording in `privacy-policy.md` as it stands
before it takes over the field once the site is live; the dashboard allows that change at any time.

## Screenshots

At least one, 1280×800 or 640×400, PNG or JPEG. These have to be taken against a real TRIRIGA, so they are the
one part of the submission that cannot be produced from this repository. Keep client data out of them — the
same rule as issues and pull requests: no real hostnames, no client or user names, no record data. A demo or
sandbox environment, or a renamed host, is the way to do it.

Worth capturing, in this order:

1. The toolbar popup on a TRIRIGA page, with the host line showing its green tick and the Workflow Agent
   controls visible.
2. The settings page, with the search box filtering to one group.
3. The Report Manager toolbar with the `Columns to User Filters` button in it.
4. A list page showing the raised results-per-page default.

## Before submitting

- [ ] `node --test test/*.js` passes
- [ ] The package is built from a clean checkout of `main` at the tagged commit
- [ ] The unzipped package loads with `Load unpacked` and the popup, settings page and both content scripts work
- [ ] `manifest.json`'s version matches the tag and this file
- [ ] The privacy policy URL resolves — it points at `main`, so it only resolves once this material has merged
- [ ] No `*.pem`, `*.crx`, `test/`, `scripts/`, `.github/` or documentation in the zip beyond `LICENSE` and `NOTICE`
