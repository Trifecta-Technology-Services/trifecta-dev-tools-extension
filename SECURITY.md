# Security

Trifecta Developer Tools is a Manifest V3 extension that developers load
unpacked in Chrome, or in Firefox from the package `scripts/build-firefox.js`
builds. It runs in their browser, on IBM TRIRIGA pages, with their TRIRIGA
session. Two of its features change server state that everybody on that
environment shares, so a fault here can reach further than the one browser it
runs in. Reports are welcome.

## Reporting a vulnerability

**Please do not open a public issue.** Use GitHub's private vulnerability
reporting instead:

[**Report a vulnerability**](https://github.com/Trifecta-Technology-Services/trifecta-dev-tools-extension/security/advisories/new)

That opens a private advisory visible only to you and the maintainers. If you
cannot use it, contact Trifecta Technology Services through
[trifectatech.co.uk](https://www.trifectatech.co.uk) and say you are reporting a
security issue; do not put the detail in a public channel.

Useful things to include, as far as you have them:

- what an attacker can do, and what they need in order to do it
- the file and function, or the request on the wire
- the browser and its version, and the TRIRIGA release if the behaviour depends on it
- a way to reproduce it, even a rough one

Please do not test against a TRIRIGA environment you are not authorised to use.

## What happens next

We aim to acknowledge a report within ten working days, and to tell you what we
think of it — including that we think it is not a problem, and why — rather than
leaving you without an answer. If a fix is needed we will agree the timing with
you before anything is published, and credit you in the advisory unless you
would rather we did not.

## Scope

The extension declares no host permissions. It reaches a TRIRIGA environment
only after the developer adds that site on its settings page and the browser
grants it, one origin at a time (one host, in Firefox). The developer, their browser profile and their own
settings are trusted; the pages the extension runs on are not.

In scope:

- a site other than an allowed TRIRIGA origin reaching the extension, its
  storage or its content scripts
- a TRIRIGA page, or data in one, getting script of its choosing to run in the
  extension, in a TRIRIGA page as the developer, or in another tab
- a request going to a host or path the README does not document, or carrying a
  field the browser's own save would not have sent
- the TRIRIGA session cookie, the `tririgaSecurity` token, the Admin Console's
  per-session anti-forgery field, or a credential being read, stored, logged or
  sent anywhere it should not go
- a permission, content-script match or grant that reaches wider than the single
  origin the developer typed (in Firefox, that host on every port, because a
  Firefox grant cannot be limited to one port)
- anything that lets a pull request reach CI secrets or write access

Out of scope:

- TRIRIGA's own behaviour, including the Admin Console contracts this extension
  posts. Those were read off the wire and are documented in the README as
  observed behaviour; a release that changes them is a compatibility bug, not a
  vulnerability. Report TRIRIGA vulnerabilities to IBM.
- anything that needs the developer's own machine or browser profile to be
  compromised already
- the extension doing what it says it does: the Workflow Agent settings and the
  `Stay signed in` switch change real state, deliberately, on a click

## Supported versions

A Chrome Web Store listing for 1.0.1 is in preparation, and an addons.mozilla.org
listing follows from the first release tagged with the Firefox build; until
they are live, the extension is loaded from a checkout. Only the current release on
`main` is supported, and fixes land there rather than being backported.

| Version | Supported |
| --- | --- |
| 1.0.1 (current) | Yes |
| 1.0.0 and earlier, and the `triChromeTools` predecessor | No |
