## What this changes, and why

<!--
The why is the part worth your time. If you worked out something awkward along
the way — a trap, an approach that failed, behaviour read off the wire — put it
in a comment next to the code as well, where the next reader will find it.
-->

## What you exercised by hand

<!--
The tests do not load Chrome, so anything only a browser can show has to be
tried. Say what you actually ran against a real TRIRIGA: which page, which
feature, and what you saw. "Nothing, this is docs only" is a perfectly good
answer.
-->

## Checks

- [ ] `node --test test/*.js` passes
- [ ] Any new source file carries the Apache-2.0 header, with the year in `NOTICE`
- [ ] The README matches, if behaviour, a setting default or a documented contract moved
- [ ] The two files in `.github/code-review/` and `.github/security-review/` match, if this changed something they describe
- [ ] No client data anywhere in the diff: no real hostnames, client or user names, record data, HAR files or logs
- [ ] No packed build (`*.crx`, `*.xpi` or a package zip) and no signing key (`*.pem`)

## Reach

- [ ] This needs no new Chrome permission, no `host_permissions` entry, no static `content_scripts` block, and no wider grant
- [ ] This adds no request carrying the TRIRIGA session beyond the four the README documents

<!--
If either box above is unticked, say here why the feature cannot work without
it. That is not a blocker, it is the thing review will want to talk about.
-->

<!--
Used Claude or another tool heavily on this? Say so, and keep the
Co-Authored-By trailer on the commits — that is normal here, not a confession.
What review cares about is whether you understood the change. CONTRIBUTING.md
has the longer version.
-->
