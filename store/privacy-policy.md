# Privacy policy — Trifecta Developer Tools

This file is the privacy policy the Chrome Web Store listing points at. The dashboard asks for a URL, and the
URL is this file as GitHub serves it on `main`, so the policy cannot drift from the code it describes: a change
that would make it untrue is visible in the same pull request as the change itself.

A page carrying an earlier copy of this text is prepared for trifectatech.co.uk, in pull request #29 on that
repository, and will take over the dashboard field once that site is deployed. It is a copy; this file is the
source, and the copy needs the browser-neutral wording below before it goes live.

addons.mozilla.org takes the policy as text rather than a URL, so the section below is pasted into its form
([`amo-listing.md`](amo-listing.md)). The wording names no browser, so one text is true in both, and each
paragraph and list item of it is one line, because AMO shows every line break.

---

## Privacy policy

Last reviewed: 18/12/2026, against version 1.1.0.

Trifecta Developer Tools is a browser extension for developers working on IBM TRIRIGA. It is published by Trifecta Technology Services Ltd.

**The extension collects nothing, and we receive nothing.** There is no account, no sign-in, no analytics, no telemetry, no crash reporting and no advertising. The extension makes no request to any server belonging to Trifecta Technology Services, so there is nothing for us to collect, store, sell or pass on. We cannot tell who has installed it or what they do with it, beyond the install counts the Chrome Web Store and addons.mozilla.org show every developer.

**What it stores, and where.** Everything stays in your own browser:

- Your settings — the TRIRIGA addresses you have added, which toolbar button to build, and the results-per-page default — are kept in your browser's extension storage and, if you have its sync turned on, synced by the browser to your own profile, the same way your bookmarks are. We never see them.
- Working state for each TRIRIGA environment you have added: the base URL read from the page and, until the browser closes, the Workflow Agent settings it last read there, including whether workflow logging is on, and whether that environment's mode is one TRIRIGA warns against.
- The state of each "Stay signed in" switch, in session storage, which the browser clears when it closes.

It stores no passwords, no session cookies, no security tokens, no user names and no records from TRIRIGA. The anti-forgery field it must read from an Admin Console page to save a setting is sent straight back to the page it came from and is never stored or logged.

**Which sites it can see.** None, until you say so. The extension ships with no access to any website. You add a TRIRIGA environment by typing its address on the extension's settings page; your browser then asks you whether to grant access to that one site, and only what you grant is ever used. Remove the site, or revoke it from the browser's own extensions page, and the extension's access to it ends with it.

**What it sends, and to whom.** Only to the TRIRIGA environment you allowed, from your own browser tab, using the session you are already signed in with. There are four requests: three are the ones TRIRIGA's own Admin Console makes to read and save its Workflow Agent settings, and the fourth, while "Stay signed in" is on, asks every four minutes for a page that does not exist, which keeps the session open. All four are documented request by request in the project's README. Nothing is sent anywhere else, and no third party is involved.

**Children.** The extension is a tool for people doing paid work on enterprise software. It is not directed at children and collects nothing from anyone.

**Changes.** This policy is versioned with the extension's source code, and the date above says when it was last checked against it.

**Contact.** Through [trifectatech.co.uk](https://www.trifectatech.co.uk). To report a security issue, please use the private reporting route in the project's [security policy](https://github.com/Trifecta-Technology-Services/trifecta-dev-tools-extension/blob/main/SECURITY.md) rather than a public channel.
