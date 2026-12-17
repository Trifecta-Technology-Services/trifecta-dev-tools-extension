# Contributing

Thanks for looking. This is a small extension with no dependencies and, for
Chrome, no build step, so getting from a clone to a running copy takes about a
minute. Firefox takes one command more.

## How this is built

Claude writes a good deal of the code here, and the history says so rather than
hiding it: most commits carry a `Co-Authored-By: Claude` trailer. Two of the
three checks on a pull request are Claude's as well — a code review and a
security review. We would rather state that plainly than leave you to work it
out from the trailers.

It is an accelerant. It is not what drives the work forward, and it decides
nothing.

A person chooses what to build, judges whether the answer is right, and says
whether it ships. The two reviews run to rules a person wrote and maintains —
[`.github/code-review/review-instructions.txt`](.github/code-review/review-instructions.txt)
and
[`.github/security-review/scan-instructions.txt`](.github/security-review/scan-instructions.txt)
— and those files are the interesting part: they are engineering judgement
written down, about this extension, so a review has something specific to hold
code against instead of generic advice. A model is very good at applying a rule
like that consistently. Deciding the rule was worth having is the human half.

Where a review cannot run it is meant to say so rather than stay quiet. A pull
request that edits the review workflows themselves gets a red check, because
claude-code-action refuses to run against a workflow differing from the copy on
its own default branch — so a person reads that change instead.

Three cases skip rather than fail, and it is worth knowing which, because a
skipped job publishes its check as *skipped*, and GitHub counts that as a pass:
**a pull request from a fork, a draft, and a run Dependabot starts.** None of
them is given the token a review needs. So those read green without having been
reviewed, and a maintainer reads them by hand before merging. If you are
contributing from a fork, two green-but-skipped Claude checks are expected and
not something you can fix from your side — `node --test` is the one that really
ran.

That is why `node --test` is the only check `main` requires. It is the one that
runs whatever the pull request is, so it is the only one whose green means the
same thing every time. The two reviews are read before merging rather than
enforced.

Nothing merges here because a model said it was fine.

It shows in what the hard parts cost. Three of the sharper problems this
codebase has met are written up in the README, and not one of them came from a
model reasoning about an API:

- the session check that read a `404` as proof of being signed in, which was
  wrong the first time it met a real TRIRIGA
- the toolbar button that ran the report when you clicked it, because cloning a
  native button keeps the classes TRIRIGA recognises its own buttons by
- the save that wrote `-1` into the workflow thread counts, because echoing a
  shared form's hidden fields back hands the page every other setting's
  `…Action` flag

Each was found by a person watching a real environment behave badly, understood
by a person, and then written down so the next reader inherits the lesson. That
is the part that compounds. The typing is the part we hand off.

So: use whatever tools you like on a contribution here, and say so in the
commit if a tool did a lot of it. What we will read is whether you understood
the change.

## Getting set up

1. Clone the repository
2. Open `chrome://extensions`
3. Turn on **Developer mode**, top right
4. **Load unpacked**, and pick the checkout folder

Nothing to install and nothing to compile. The extension reaches no site until
you add one: open its settings and add a TRIRIGA address under **TRIRIGA
sites**, which asks Chrome for that one origin. Reload any TRIRIGA tab
afterwards, because registering a content script does not reach a tab that is
already open.

Service worker logs are behind **Inspect** next to the extension on
`chrome://extensions`. Content script logs go to the TRIRIGA page's own
console, prefixed `Trifecta Developer Tools:`.

Firefox does not load the checkout folder itself. Run
`node scripts/build-firefox.js`, then on `about:debugging#/runtime/this-firefox`
choose **Load Temporary Add-on…** and pick `dist/firefox/manifest.json`. Build
again after every edit and press **Reload** there. Firefox 140 or later; the
README's "How the Firefox build differs" lists what does not work there yet.

## Running the tests

```bash
node --test test/*.js
```

Five plain Node scripts, no framework and no dependencies. Pass the files as
paths rather than `node --test test/`: from Node 23 a bare directory matches
only `*.test.js`-style names, finds nothing here, and exits 0 — a green check
that ran nothing.

They evaluate the extension's own files against a stub `chrome`, a stub
document and a stub page, so they reach the injected code and the popup's
markup. They do not load Chrome. Anything only a browser can exercise —
permission prompts, `Site access`, what the worker does on a navigation — still
needs the extension loaded against a real TRIRIGA environment, and saying in
the pull request what you exercised by hand is worth more than a checkbox.

## House style

The code is plain ES modules and classic scripts, formatted with tabs. Beyond
that:

- **Comments say why, not what.** The reasoning behind an awkward decision, the
  approach that was tried and failed, the trap the next reader will otherwise
  fall into. This repository is unusually heavy on that on purpose; please keep
  it up rather than trimming it.
- **JSDoc on functions**, with `@param` and `@returns`.
- **Fail closed and carry on.** `chrome.*` and `fetch` are wrapped where a
  failure is survivable, and the fallback is the safe answer rather than the
  convenient one.
- **Page data reaches the DOM as text** — `textContent`, `title` — never
  `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval`,
  `new Function` or a string `setTimeout`. Everything a TRIRIGA page hands over
  is untrusted.
- **Name things for what they hold.** Loop counters aside, no single-letter
  variables.
- **Every source file carries the Apache-2.0 header**, with the year in
  [NOTICE](NOTICE).

## Opening a pull request

The template asks for the useful things. In short: say what changed and why,
run the tests, update the README if behaviour or a contract moved, and update
the two review-instruction files if you changed something they describe — a
rule in there that the code no longer keeps is worse than no rule, because it
reads as already checked.

Three things get particular attention in review:

**New permissions.** The extension declares none for any host, only
`optional_host_permissions`, and asks for one origin at a time from the click
itself (one host, on every port, in Firefox, which cannot grant a port). A new permission, a `host_permissions` entry, a static
`content_scripts` block, `externally_connectable`, `web_accessible_resources`
or a looser CSP all need the pull request to say why the feature cannot work
without it.

**Requests carrying the TRIRIGA session.** There are four, all documented in
the README with the wire beside them. A fifth needs a contract in the README
and a reason.

**The Firefox manifest.** `scripts/build-firefox.js` changes `background` and
adds the `gecko` block, and nothing else; `test/firefox-build.js` holds it to
that. The add-on id never changes once signed. `data_collection_permissions`
says `none` because nothing goes anywhere but the user's own TRIRIGA: a change
that sends data elsewhere changes that key, the privacy policy and both store
listings in the same pull request.

## Please keep client data out

This repository is public. Nothing client-specific belongs in an issue, a pull
request, a commit or a test fixture: no real TRIRIGA hostnames, no client
names, no user names, no record data, and no screenshots, HAR files or logs
carrying any of it. Examples here use `tririga.example.com`, and so should
yours.

## Security

Please do not report a vulnerability in a public issue. [SECURITY.md](SECURITY.md)
says how, what is in scope, and what happens next.

## License

Contributions are taken under the [Apache License 2.0](LICENSE), the same terms
the project is released under. The Trifecta name and the mark in `icons/` are
not covered by it: section 6 grants no trademark rights, so a fork carries its
own name.
