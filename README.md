# Trifecta Developer Tools (Chrome and Firefox, MV3)

TRIRIGA tools for developers. Manifest V3, plain JavaScript, no bundler.

The extension is named `Trifecta Developer Tools` in Chrome and logs under
that name too, so `Trifecta Developer Tools:` is what to search the console
for. The repository and the unpacked folder are both
`trifecta-dev-tools-extension`. The internal identifiers that would break
something if they moved keep the old name: `globalThis.triChromeToolsSettings`,
the `data-trichrometools-revealed` attribute, the `triChromeTools.keepAlive`
alarm, the `triChromeTools-keep-alive.jsp` probe path and the
`triChromeTools.resultSize` session key.

Claude writes a good deal of this code, and the history says so rather than
hiding it: most commits carry a `Co-Authored-By: Claude` trailer, and two of
the three checks on a pull request are Claude's. It is an accelerant, and
it decides nothing — a person chooses what to build, judges whether the answer
is right, and says whether it ships. The reviews run to rules a person wrote,
and the problems that actually cost something here were found by a person
watching a real TRIRIGA misbehave. [CONTRIBUTING.md](CONTRIBUTING.md) has the
longer version, with the three worked examples.

## Features

-   Toolbar popup (`popup.html`) saying what the extension is, with a button that
    opens the settings in a new tab
-   The host of the tab in the popup, small, with a green tick where the tools
    run on that page and a red cross where they do not
-   Workflow Agent controls in the popup (`adminConsole.js`), which set the
    Admin Console's workflow instance recording mode, In Memory Smart Object
    mode, workflow max threads and max active threads per user from any TRIRIGA
    page, and are hidden from an account without TRIRIGA admin rights
-   `Stay signed in` switch in the popup (`keepAlive.js`), which holds a TRIRIGA
    session open while a tab is on it, and is off again at every sign in
-   Settings page (`options.html`) styled with the Trifecta design tokens
-   Background service worker (`background.js`)
-   Content script (`content.js`) that adds a `Columns to User Filters` button to the TRIRIGA Report Manager toolbar
-   Shared settings (`settings.js`, `theme.css`) behind both pages and both content scripts
-   Content script (`resultSize.js`) that raises the `results per page` default on TRIRIGA list pages to the configured size
-   Trifecta brand mark (`icons/`) as the toolbar and extensions-page icon

## Settings

Click the toolbar icon, then `Open settings`. Settings are grouped by the
TRIRIGA page they act on. Each is written as it changes and syncs with the
Chrome profile, and each is read once when a page loads, so an already-open
TRIRIGA tab needs a reload to pick up a change.

The search box filters the groups as you type, matching a setting's heading,
its description, its group name and the labels in any dropdown it carries, so
`form builder`, `toolbar` and `2500` each find something. `/` jumps to it and
`Escape` clears it. The index is read out of the page at load rather than
listed in `options.js`: a setting added to `options.html`, in a new group or
an existing one, is searchable with no change to the script.

### Report Manager

| Setting | Default | What it does |
| --- | --- | --- |
| Show User Filter Button | On | Whether `content.js` adds `Columns to User Filters` to the Report Manager toolbar. Off means the button is never built, not that it is built and hidden. |

### Form Builder

| Setting | Default | What it does |
| --- | --- | --- |
| Default page size | 1000 rows | What `resultSize.js` posts as the row count on the Form Builder list, and on other TRIRIGA lists built on the same control. `Leave TRIRIGA's default` turns the feature off entirely. |

`settings.js` holds the defaults and the list of sizes, and is the only place
either needs changing. It loads before the other content scripts and defines
`globalThis.triChromeToolsSettings`; the popup and settings page pull in the
same file with a `<script>` tag, so there is one definition of a setting
rather than three.

## The tab's host

Under the blurb the popup shows the host of the tab it is pointed at, small,
with a green tick in front of it where the tools run on that page and a red
cross where they do not.

The host rather than the whole address: what follows it on a TRIRIGA page is a
query string long enough to fill the panel, and it says nothing the user does
not already have in front of them. Which environment they are on is the part
they cannot always tell at a glance.

The mark is the point of the line rather than decoration. A tick means the
page is on your TRIRIGA list *and* Chrome still allows it, which together are
what make the tools run there; a cross means one of the two is missing.

The host alone proves nothing, which is the trap worth naming. Chrome hands
over the host of a tab for any origin the extension holds a grant for, a grant
of every site included, and it does not consult the list. The list is what
`isTririga` goes by and what `syncContentScripts` registers the content scripts
for, so a granted origin that is not on it has a host and no tools. The mark
follows the list, not the host.

Where there is no host there is nothing to name, so the line spends itself on
the fix instead: *To enable these tools on this page, add the domain to your
Settings*, with `Settings` a link straight to the page that takes it. A site
that is granted but not on the list is named with the cross beside it, and the
note under the line says so in full.

Which of the two is wrong is the most common thing to be wrong, and it used to
take opening the settings to find out.

The state is in the line as hidden text as well, because a colour and a glyph
are nothing to a screen reader.

## Workflow logging from the popup

Everything under *Settings* is a browser preference. Workflow logging is not:
it is server state, so setting it from the popup changes the TRIRIGA
environment itself, for everyone using it. The popup treats it as a different
kind of thing on purpose. The host is named at the top of the panel, above
everything, so the environment is named before anything is written to it.

It works from **any** TRIRIGA page, not only the Admin Console. That is the
whole point of putting it in the popup: a control you can only reach from the
page that already has it is not worth having. Turning instance recording on
before running a workflow, and off again afterwards, is something you do from
wherever you happen to be.

### The contract

The popup does not drive the Admin Console's UI. It posts the servlet behind
it, which is one request and needs no page of its own:

```
POST <base>/admin/wf/wf-config-servlet
Content-Type: application/x-www-form-urlencoded

action=setWFInstanceRecording&WF_INSTANCE_SAVE=ERRORS_ONLY&_=

-> 200 {"WF_INSTANCE_SAVE":"ERRORS_ONLY"}
```

One XHR, no redirect, no page reload, and no CSRF token in the payload: the
session cookie is the whole of the authentication. The `_=` is an empty
cache-buster of jQuery's and appears to be ignored. The fetch runs in the
tab's isolated world, so it carries the page's origin and cookies. Chrome does
not hold it to the page's content security policy. Firefox does, which a
same-origin request passes wherever the policy's `connect-src` (or
`default-src`) allows `'self'` or is not set.

Reading the mode is a second request, to the Admin Console's own settings
page, because the servlet will not answer for it:

```
GET <base>/admin/wfAgentSetting.jsp

-> the page, with <select id="wfInstanceRecordingMode"> in it
-> or the request landing on <base>/unauthorized.jsp, which is the refusal
```

The page is parsed with `DOMParser` and the dropdown read out of it. The option
marked `selected` is the mode in force, and the options themselves are the
modes this release offers, which is why an environment on another release
shows its own list rather than the one compiled in here.

Where the request lands on `unauthorized.jsp` instead, that is TRIRIGA saying
plainly that this account may not go near the page, so it is taken as the
admin check rather than as a failure. Everything in the panel that needs those
rights then goes, and one line stands in its place saying to sign in as a
TRIRIGA admin.

Note that the dropdown is `wfInstanceRecordingMode` but the field posts as
`WF_INSTANCE_SAVE`. The page's own script renames it, so going by the select's
id would be a dead end.

This contract was read off the wire rather than taken from IBM documentation,
so treat it as observed behaviour that a release could change. The failure is
loud if it does: an HTTP status, or a login page where JSON was expected.

### The other three settings

In Memory Smart Object mode, workflow max threads and max active threads per
user sit on the same page, and the read above already carries all three: one
`DOMParser` pass takes the lot, so they cost no request of their own.

Writing them is a different contract. There is no servlet: `wfAgentSetting.jsp`
posts back to itself as an ordinary form, and that form carries an anti-CSRF
field whose **name** is generated per session.

```
POST <base>/admin/wfAgentSetting.jsp
Content-Type: application/x-www-form-urlencoded

<token>=<value>&wfMaxThreads=100&saveWfMaxThreadsAction=1&saveWfMaxThreads=Save

-> 200, the settings page again, showing what it now holds
```

Three fields of the setting's own, in every case: the control's value, an
`…Action` flag the page's script raises when the control is touched, and the
Save button's name and value.

Four fields, and **only** those four. The token is found by elimination — the
hidden field that is not one of the page's own setting controls — rather than
by sending every hidden field back. That distinction matters: where the page
wraps its settings in one form rather than giving each its own, echoing the
hidden fields back hands it every other setting's `…Action` flag as well, and
it takes those as an instruction to save those settings too. Nothing is behind
them, because the post carries only the control being changed, so they are
written from whatever a missing value parses to. Saving one setting wrote -1
into the thread counts that way.

More than one hidden field it does not know is a page this code does not
understand, so the write is refused — the panel says *The settings page is not
the shape this expects* — rather than guessed at. With none at all the three
fields are posted without a token, the way the browser would, and TRIRIGA
decides. `test/write-fields.js` pins the field set against every shape the
page might have, and the refusal with it.

| Setting                | Control              | Action flag                     | Save button                |
| ---------------------- | -------------------- | ------------------------------- | -------------------------- |
| In Memory Smart Object | `debugIMSOMode`      | `saveInMemorySmartObjectModeAction` | `saveInMemorySmartObjectMode` |
| Max threads            | `wfMaxThreads`       | `saveWfMaxThreadsAction`        | `saveWfMaxThreads`         |
| Max active per user    | `wfMaxActivePerUser` | `saveWfMaxActivePerUserAction`  | `saveWfMaxActivePerUser`    |

Because the token's name cannot be known in advance, a write fetches the page
first and reads the field off it, then posts. That is two requests on a
deliberate click, and it is what makes the token current rather than however
old the panel is.

There is no JSON to echo the value back either, so the write confirms itself by
parsing the page that comes back and reading the control again. A value TRIRIGA
would not take comes back as the one it kept, and the panel says so.

The thread counts are free text on the Admin Console. The panel makes them
number fields and will not post anything but a positive integer, but it sets no
ceiling of its own: TRIRIGA's is not knowable from the outside, and a made-up
one would turn away values the server would have taken.

### What it can and cannot tell you

The servlet sets the mode and offers no way to ask what it currently is. Only
the settings page above knows. So:

-   On the Admin Console, the dropdown is already in the tab, so the card is
    drawn from it at once. That is a starting point and not the answer: the
    page saves workflow logging with an XHR and never reloads, so what it
    shows can be a save behind. The settings page is fetched anyway, and what
    comes back replaces it.
-   On any other page there is nothing to draw from, so the card is drawn from
    what is already known and the mode fills itself in a moment later, the
    dropdown reading `Reading the current mode...` until it does. It is the
    same request either way, and Apply appears only once what is in the
    control differs from what came back.
-   Where an environment has answered once already this browser session, the
    card opens on what it said rather than on a wait. That is never trusted on
    its own: the request still goes out, and whatever comes back replaces it.
    An answer that does not arrive clears it rather than leaving it standing,
    because a remembered refusal left in place would hide the controls from an
    account entitled to use them.
-   Where the page cannot be read at all, the popup says so rather than
    showing a value it has not read. Choosing a mode still sets it.

The response echoes the value the server accepted, so the write confirms
itself: nothing has to be read back, and a mismatch is reported as the server
keeping its own mode. After a successful write the mode is known even on a
page that could not read it to begin with.

Where the tab does happen to be showing the Admin Console, its dropdown is put
in step afterwards so the page is not left reporting a mode that is no longer
in force. Its value is set directly rather than through a `change` event,
because the page's own `displayConfirm` handler would arm its save button and
offer to post the value that has just been posted.

### The mark on the toolbar

Two of the four modes carry TRIRIGA's own `NEVER USE IN A PRODUCTION SYSTEM!`
on them: workflow instance recording set to *Always*, and In Memory Smart
Object mode set to *Debug*. While an environment is in either, the toolbar
mark for that tab goes red, so a window left in debug mode says so without
the panel being opened.

It is set per tab, because the mode belongs to the environment behind the tab
rather than to the browser: a tab on production is not in trouble because dev
is. Chrome is told while the panel is open, which means the mark says what
was true the last time somebody looked. Catching an environment that went bad
on its own would mean fetching the settings page for every TRIRIGA tab on a
timer, which is a great deal of traffic for a setting only this panel and the
Admin Console can change.

Chrome drops a tab's own mark as soon as that tab navigates, so a reload or a
sign in would otherwise put the purple mark back on an environment that is
still in the mode — the very window the mark is there for. The panel's
verdict is kept for the session instead, one key per origin, and the service
worker paints the mark again when that tab finishes loading. Nothing is
fetched to do it. An environment the panel has never read has no verdict, and
a tab the extension holds no grant on reports no address, so both keep
whatever mark Chrome gives them.

The red mark is the same mark on a `--danger` tile, rendered from
`icons/trifecta-mark-danger.svg` at the sizes the manifest lists.

### Knowing where to post

Two things are worked out from the tab rather than hard-coded.

Whether the tab is TRIRIGA at all is decided by matching its URL against the
host permissions the user has allowed, so adding a site on the settings page
turns the popup on for it at the same moment it lets the content scripts run
there, with nothing else to change.

The `<base>` above is the application's path prefix. It is `/html/en/default`
on a stock English install, but the language and the skin are both segments of
it (`/html/de/custom/...` posts to `/html/de/custom/admin/wf/wf-config-servlet`),
so it is worked out rather than assumed. The content script writes it to
`chrome.storage.local` as `triChromeTools.base:<origin>` from every TRIRIGA
page it loads on, and the popup reads it from there rather than off the tab in
front of you — which is what lets the card work on pages that cannot say
themselves.

A prefix is vetted on the way in and on the way out again, and anything that
would not stay on the origin it was found on is dropped. It has to be: a
prefix is the base of a URL, and a pathname such as
`//elsewhere.example/html/en/default/x` would send the fetch and the post to
whoever it names. Any site can hand you that pathname in a link, with no
TRIRIGA script involved, and the content script runs on it like any other page
on the host. The URL parser makes the call rather than a pattern, because it
is the same code that resolves the prefix when the request goes out — it knows
that a leading `//` leaves the origin, and that a backslash is a slash to it,
which is the case a "starts with one slash" test lets through.

The app shell at `/app/tririga/` is the page that cannot say, and it is where
most of the day is spent. Where nothing is stored for an environment yet, the
popup falls back to `/html/en/default` and takes it on trust. On an install
with another language or skin that is the wrong path, and a write aimed
through it fails and says so. The trade is deliberate: a write that fails
loudly costs less than withholding the control on a page you are entitled to
use. Opening any application page once stores the right prefix from then on.

### Modes

The five values come from the servlet's own vocabulary:

| Value | Shown as |
| --- | --- |
| `ERRORS_ONLY` | Errors only |
| `DATA_LOAD` | Data loading — never save |
| `PER_WORKFLOW_ALWAYS` | As configured in the workflow |
| `ALWAYS` | Always |
| `TRIRIGAWEB.properties` | Restore from TRIRIGAWEB.properties |

`TRIRIGAWEB.properties` is a quirk: a "reset to the file-configured default"
sentinel passed through the same field as the real modes.

Only the short labels are ours. TRIRIGA's own read as instructions rather than
names (`Always *** NEVER USE IN A PRODUCTION SYSTEM! ***`), which is too long
for a 340px panel, so the full text becomes the option's tooltip. On the Admin
Console the page's own option list wins over the built-in one, so an
environment on a different release shows its own modes; a value we do not
recognise keeps the wording TRIRIGA gave it.

Which mode to warn about is read out of the page for the same reason: the
warning matches on TRIRIGA's own "never use ... in a production system" text,
so it stays correct if IBM ever flags another.

### Admin-only controls

Workflow logging is the first control here that needs TRIRIGA admin rights and
it will not be the last, so the panel groups them rather than special-casing
this one. They are marked `admin-only` in `popup.html` rather than listed in
`popup.js`, so a second one is a class on the markup and no change to the
script, the same way the settings page builds its search index out of the page.

Where the admin check refuses — the settings page redirecting to
`unauthorized.jsp`, or a write answered with 401 or 403 — every control in the
group goes at once and one line takes their place, saying to sign in as a
TRIRIGA admin. They go rather than sitting there dead because there is nothing
to be done about it from this panel, and a panel of dead controls reads as a
fault in the extension.

A refusal remembered from earlier in the browser session hides the group the
same way, and the live answer behind it brings it back where this account is
entitled to it. An answer that never arrives brings it back too: a remembered
refusal is never enough on its own to withhold a control.

### Permissions

No new permissions were needed. `scripting` was already there for the Report
Manager, and the host permission the user allowed for that site is what makes
`chrome.tabs.query` return the active tab's URL and lets the probe reach its
frames. On a site that has not been allowed the URL comes back empty, so the
panel says there is no TRIRIGA page here rather than failing further in.

Three things are stored, all keyed by origin and none of them secret. The
path prefix above is `triChromeTools.base:<origin>` in `chrome.storage.local`,
which is meant to outlive the browser. What an environment last answered about
the mode is `triChromeTools.wfMode:<origin>` in `chrome.storage.session`, held
in memory only, so it goes when Chrome does — a mode is worth not asking for
twice in a sitting, and not worth remembering past one. The third is
`triChromeTools.danger:<origin>`, also in `chrome.storage.session`: a boolean,
the panel's own verdict on whether that environment's mark belongs red, which
is what lets the worker paint it again after a navigation without reading the
environment a second time. `storage.session` keeps its default access level,
so content scripts cannot read it.

## Stay signed in

A switch in the popup, per environment, that stops TRIRIGA signing you out
while you are in another window. It is deliberately not a setting: it defaults
to off at every sign in, so a session is never held open by something you
turned on last week and forgot about.

### Off again at every sign in

Three things put it back to off, which between them cover every way a session
ends:

| | |
| --- | --- |
| The browser closes | The switch lives in `chrome.storage.session`, which Chrome empties. There is nothing to clear and nothing to get wrong |
| A tab lands on a login or logout page | `chrome.tabs.onUpdated` sees the path and resets that environment at once |
| A check finds the session already gone | The switch turns itself off and the popup says why |

Only the last of these is a guarantee. The second is a fast path: it matches a
whole path segment (`login`, `logout`, `signin`, `signon`, `signoff`, with or
without an extension) rather than any name beginning with one, because TRIRIGA
is perfectly capable of serving a `loginHistoryReport.jsp` that has nothing to
do with signing in, and turning the switch off under someone who is working is
worse than turning it off a few minutes late. A sign out the pattern does not
recognise is still caught by the next check.

### How the session is touched

Every four minutes, a `GET` for a path that nothing serves:

```
GET <base>/triChromeTools-keep-alive.jsp?_=<now>
```

The inert path is the point. TRIRIGA's session filter sits in front of
everything in the web application, so the request passes through the filter —
which is what refreshes the session — without reaching anything that could have
a side effect. A real endpoint would have to be read as well as counted, and a
page would cost a page's worth of work. The cost of this is one line in the
access log every four minutes, carrying the name of the extension that asked
for it.

What comes back is deliberately **not** read as a verdict on the session,
beyond the two answers that can only mean one thing:

| Answer | What it means |
| --- | --- |
| A redirect to a login page | Signed out: the switch turns itself off and says so |
| `401` / `403` | Signed out, said plainly |
| Anything else that answers | The request went through the filter, so the session has just been touched |
| Nothing at all | The environment could not be reached |

The first version of this read a `404` as proof of being signed in and anything
else as proof of the opposite. That was wrong, and it showed up the first time
it met a real environment: how a server answers for a path it does not serve is
its own business — a `404`, a redirect to a home page, a friendly error page
with a `200` — and none of those says anything about the session. All of them
went through the filter, which is the only thing this feature actually needs.

The gap left is a login page *forwarded* rather than redirected, which keeps the
URL and so looks like any other answer. The switch stays on and goes on asking,
which is harmless; the sign in that follows puts it back to off.

### Why it runs where it does

The request is made **by the page**, injected into a TRIRIGA tab, not by the
service worker. A `fetch` from a worker is a cross-site request as far as
cookies are concerned, so a `SameSite` session cookie would be left behind and
every check would arrive signed out. From the page it is same-origin and the
cookie goes with it — the same reason `adminConsole.js` posts from the page.
It follows that the switch only works while a tab is open on that environment,
which is the right meaning for "stay signed in" anyway; with no tab open the
popup says it is waiting for one.

The loop runs on `chrome.alarms` rather than a timer, because neither end of a
timer survives. MV3 stops the service worker as soon as it goes idle, and a
timer in the page is throttled and then stopped outright when Chrome freezes a
background tab — which is exactly the tab this feature is for.

### Talking to the worker

Flipping the switch writes to `chrome.storage.session` **first**, then sends
the worker a message. That order matters: MV3 has usually stopped the worker by
the time the popup is opened, and a message is what is certain to start it
again. The worker also watches the storage area, but only to keep the alarm
right — whether a write alone is enough to wake it is not something to rest the
feature on. If the message never lands, the switch is already stored and the
alarm still picks it up, so the cost is a late first check rather than a switch
that does nothing.

Nothing comes back by reply. The worker records what each check found in the
same storage area, and the popup follows it through `onChanged`, so the line
under the switch keeps up while the panel sits open.

Two things are checked before anything is injected, because the origin that
decides which tabs are reached arrives from two places that cannot vouch for
it. The listener takes only the extension's own pages: a content script
carries a `tab` on its sender and an extension page does not, and the sender's
URL has to sit under `chrome.runtime.getURL("")`. A web page cannot reach
`chrome.runtime` at all without `externally_connectable`, which this extension
does not declare, but that is the manifest's doing rather than the handler's.

And `touch` vets the origin against the site list, because the alarm reaches
it with no sender to vet. A site removed on the settings page leaves its
switch behind in `storage.session` until the browser closes, and a held grant
of every site would otherwise make every stored origin somewhere this injects.
Nothing is written when the answer is no: turning the switch off there would
destroy state over what may be a passing storage error, and an alarm that
declines to touch an origin costs nothing. The list is read through
`triChromeToolsSettings.onSite`, which is the same answer the popup goes by,
and which skips an all-sites pattern exactly as `syncContentScripts` does.

### Permissions

One new permission: `alarms`. Chrome shows no warning for it. `storage` and
`scripting` were already there, and the host permission allowed for the
environment is what lets `chrome.tabs.query` find a tab on it.

## Load the extension (Chrome/Edge)

1. Open chrome://extensions
2. Enable "Developer mode" (top-right)
3. Click "Load unpacked"
4. Select this folder: `trifecta-dev-tools-extension`

## Load the extension (Firefox)

The repository root does not load in Firefox. Its manifest names a service
worker, which Firefox does not have, and carries no add-on id. The Firefox
keys are not added to it because Chrome warns about `background.scripts`
against the extension on its extensions page. So Firefox gets a copy of the
extension with a manifest of its own:

1. `node scripts/build-firefox.js`, which writes `dist/firefox/` and
   `dist/trifecta-dev-tools-<version>-firefox.zip`. It needs Node 16 or later
   and the `zip` command, which macOS and most Linux systems have
2. Open `about:debugging#/runtime/this-firefox`
3. Click "Load Temporary Add-on…"
4. Pick `dist/firefox/manifest.json`

Run the script again after every edit, then press **Reload** on that page.
**Inspect** opens the background page's console. A temporary add-on is gone
at the next restart. Firefox 140 or later is required: the current release and
ESR 153 both qualify, and ESR 115 does not.

### How the Firefox build differs

Only the manifest. `scripts/build-firefox.js` copies the 24 files the Chrome
zip ships, unchanged, and writes a manifest that is Chrome's with two keys
changed: `background` runs `background.js` as a module event page
(`"scripts"` in place of `"service_worker"`), and
`browser_specific_settings.gecko` adds the add-on id, `strict_min_version`
`140.0` and `data_collection_permissions` of `none`. The id is permanent once
the add-on is signed: Firefox keys the synced settings and every update by it.
`test/firefox-build.js` holds the script to that.

Known differences:

-   **A site is allowed by host, on every port.** Firefox match patterns
    cannot carry a port: `https://tririga.example.com:9443/*` is granted and
    then matches no page at all (Mozilla bugs 1362809 and 1468162), while
    `https://tririga.example.com/*` matches every port on the host. So in
    Firefox the settings page asks for, and stores, the host alone, even when
    a port was typed, and the grant, the content scripts and the site list
    cover every port there. Firefox's prompt names the host. `Stay signed in`
    still touches only tabs on the origin it was switched on for. All of it
    hangs on `PORTLESS_SITES` in `settings.js`; Chrome keeps the port
-   **Container tabs.** `Stay signed in` touches the first tab that answers,
    so where one environment is open in two containers only one container's
    session is kept
-   **The page's content security policy** applies to the four requests, as
    described above
-   **A long `Columns to User Filters` run** can lose its answer. The
    background is an event page that Firefox stops after 30 seconds without an
    event, and a pending injection does not hold it open
-   **Settings follow Firefox Sync** where it is turned on

## Permissions

-   storage (so the settings sync with the Chrome profile, so the
    `Stay signed in` switch has a per-session area to live in, and so workflow
    logging can keep `triChromeTools.base:<origin>` in `storage.local`, and
    `triChromeTools.wfMode:<origin>` and `triChromeTools.danger:<origin>` in
    `storage.session`)
-   scripting (so `background.js` can inject into the Report Manager frames, and
    the popup can probe the tab and post the workflow logging servlet)
-   alarms (so the session check survives the service worker being stopped)
-   Host permissions: none declared. Sites are allowed one at a time, below

No `debugger` permission is required, so Chrome never shows the "started
debugging this browser" banner.

### One TRIRIGA site at a time

The extension declares no host permissions, only `optional_host_permissions`,
so a fresh install can reach no site at all and Chrome shows no "read and
change all your data on all websites" warning against it.

A TRIRIGA environment is added by its address on the settings page, under
`TRIRIGA sites`. `options.js` turns what was typed into a single origin
pattern, keeping the host and port (the host alone in Firefox, which cannot
grant a port: see "How the Firefox build differs"), refusing a wildcard host,
and refusing
anything that is not `https`: a TRIRIGA worth a session is served over TLS, and
the optional permission the manifest asks for is `https://*/*`, so plain `http`
could not be granted anyway. It then calls `chrome.permissions.request()`
straight from the click: Chrome shows the prompt only from the gesture itself,
never after an `await`. `Remove` calls `chrome.permissions.remove()`, and the
access goes with it.

The content scripts follow those grants rather than a manifest entry. A
manifest `content_scripts` block has to name its hosts up front and cannot be
tied to an optional permission, so `background.js` registers them at run time
with `chrome.scripting.registerContentScripts()`. `syncContentScripts()` is
the one place that happens, and it runs on install, on browser start, and on
`chrome.permissions.onAdded` and `onRemoved`, so a site revoked from Chrome's
own extensions page takes its content scripts with it.

Two records, because they answer different questions. Chrome's grants say what
the extension is *allowed* to touch. The `sites` setting says which of that is
TRIRIGA, and nothing in a grant can tell you that: Chrome keeps a permission it
has already granted when an update moves it from `host_permissions` to
`optional_host_permissions`, and its own extensions page offers `On all sites`,
so the extension can hold a grant of everything without anybody having asked
for one here. Registering content scripts from the grants alone read that as
"every site is TRIRIGA" and put them on every page the developer visited.

So the content scripts are registered from `sites`, each one kept only if
`chrome.permissions.contains()` still allows it, and an all-sites pattern is
never registered against. `adminConsole.js` decides whether a tab is TRIRIGA
the same way.

Adding a site also clears an all-sites grant, if one is being held: once a
named origin has been allowed, the wildcard has nothing left to do, so
`options.js` calls `chrome.permissions.remove()` on it and then checks with
`chrome.permissions.contains()` that the named origin survived. Chrome can
treat the narrow grant as covered by the broad one and drop both together,
which is why it is checked rather than assumed; if that happens the settings
page asks for the site to be allowed once more. A grant that is still wider
than the sites added — because none has been added yet, or because `On all
sites` was set again — is called out on the settings page, which points at
the browser's own extensions page (`Site access` in Chrome, the add-on's
`Permissions and data` tab in Firefox's `about:addons`), the only place it
can be changed by hand.

Registering a content script does not reach into a tab that is already open,
so reload any TRIRIGA tab after adding a site.

From the popup's side the two failures read differently. A tab whose host it
can see, that is simply not on the list, is named and left at that. A tab it
cannot see at all is already answered by the line at the top of the panel, with
a red cross and the way to add the domain, because an allowed site always gives
up its host: no host is what a TRIRIGA environment nobody has added looks like
from the popup. It is said there and nowhere else, rather than twice over in
two sizes.

## How the toolbar button is styled

Rather than hard-coding colours and borders that would drift from TRIRIGA's
own stylesheet, `content.js` finds the toolbar holding the native buttons
(`Run Report`, `Save`, ...), picks the plainest one as a template, and mirrors
it: every element of that button is rebuilt as a plain, classless element of
the same type wearing its *computed* style, with our label in place of its
text. It goes in at the left hand end of the strip, ahead of TRIRIGA's own
buttons, with a divider after it cloned from the toolbar's own separator, or a
thin `currentColor` rule when the toolbar has none.

Mirroring the whole button rather than one element matters, because a TRIRIGA
button is a sliding door: a left cap, a centre that repeats, and a right cap,
each a floated div with its own slice of one sprite, the lot inset from the
toolbar cell by a margin and closed off by an empty div that clears the
floats. Copying a single element's style onto a single element loses the caps
and paints the whole cell, which looks a little too tall with its ends cut
off. Only the parts that hold no label keep their width; the rest stretch to a
label longer than any of TRIRIGA's own.

triChromeTools 1.0.1, the extension this one replaces, cloned the native
button rather than copying its look, which is what
made clicking `Columns to User Filters` run the report: a clone keeps
TRIRIGA's own classes, and TRIRIGA recognises its buttons by class and handles
their clicks from containers further up the tree, so the clone was treated as
the button it had been copied from. The new button carries none of TRIRIGA's
classes, ids or attributes, and it stops every pointer and key event in the
capture phase, so no handler above it sees a click meant for this one. The
cost is that `:hover` and `:active` rules cannot be copied, so `content.css`
reproduces them with a brightness shift.

## How the button is kept visible

Placing the button is not the same as showing it. TRIRIGA sizes the toolbar to
the buttons it put there and hides whatever overflows, so in triChromeTools
1.0.1 the new
button was laid out but never painted. After each placement the extension
measures the button against every ancestor that clips it, and relaxes only
those: `max-width`/`max-height` are cleared, `min-width`/`min-height` are
grown to make room, and `overflow` is opened up where it was `hidden`. A
scrolling panel is grown but not opened up, so it keeps its scrollbars.

Growing only helps where the frame has room on that side, and in the Report
Builder it does not: `#actionsAllButtonContainer` is right aligned inside
`#upperPageNav`, flush against the right edge of its frame, so a new button
lands outside the frame no matter how wide its containers are made. Widening a
box there would only push the toolbar further out of sight and give the frame
a scrollbar, so instead the whole button strip is moved inwards with a
`transform`, native buttons and all, far enough to bring the new one back
inside. That is what the `shift` lines in the console mean.

Adding the button at the left hand end is what makes this invisible. What
overhangs the frame is then TRIRIGA's own buttons, pushed along by it, and the
shift that brings them back in lands them exactly where they started, to the
fraction of a pixel, because the strip was flush with the frame's edge to
begin with. Both happen before the browser paints, so the toolbar never
appears to move; add the button on the right instead and the whole strip
visibly jumps left as it arrives.

None of this runs against a frame that has no layout to read. A background tab
reports a 0x0 viewport, where every box would measure as lying outside the
frame and the toolbar would be shifted off the page; such a frame is left
alone until it has been laid out.

Each ancestor's original inline style is stashed in a
`data-trichrometools-revealed` attribute and put back when the button is
removed, and the console reports every container that was in the way, with the
full ancestor chain when the button cannot be shown at all.

The toolbar lives in a child frame of `reportTemplateFrameSet.jsp`, so a
`MutationObserver` on the frameset document would never see it appear. A timer
finds it instead: every 100 ms for the first six seconds, so the button is
there as the toolbar renders rather than a beat later, then every 750 ms as a
heartbeat. Once the toolbar has been found, its own document *is* watched with
a `MutationObserver`, because every tab click rebuilds the toolbar from
scratch and takes the button with it; the observer puts it back on the next
animation frame, where the heartbeat alone left it missing for up to three
quarters of a second each time. If the button cannot be shown at all, or no
toolbar is found within 8 seconds, a floating button is added instead so the
feature stays reachable.

## How the Report Manager frames are handled

`Columns to User Filters` has to call TRIRIGA's own page functions
(`fieldListItemClickEventHandler`, `runtimeFiltersWidget`), which a content
script cannot reach from its isolated world. Instead of attaching the debugger,
`background.js` injects one self-contained function with
`chrome.scripting.executeScript({ world: "MAIN" })`, targeted at the document
that sent the message.

That function finds the report template frameset by walking the same-origin
frame tree, then drives the Columns and Filters tabs in sequence, awaiting each
load by polling the content frame instead of juggling `load` listeners and
page globals. Display fields are recorded as identifiers and re-resolved
against the Filters tab's own document, because the Columns tab's DOM nodes are
destroyed when the content frame navigates. The result is returned to
`content.js`, which reports success or failure on the button.

## How the results per page default is raised

TRIRIGA's list pages offer four sizes in their `results per page` dropdown:
10, 20, 50 and 100. The server itself is not limited to them. The dropdown
(`select#resultSizeIn`) sits beside a hidden `resultSize` field in `form1`,
and the server honours whatever number that field is posted with, so
`resultSize.js` posts 1000 and gets all of them on one page.

The form is posted by dispatching `change` on the dropdown rather than by
calling TRIRIGA's `postAction`, which a content script cannot reach from its
isolated world. The inline `onchange` is the page's own handler and runs in
the page's own world, so TRIRIGA submits the form exactly as it would for a
click, through `tririgaSecurity.submitForm` and its token where that is
present. As with the toolbar button, no `debugger` permission is involved.

The dropdown cannot be used to tell what size is in force. What comes back
from the server carries the same four sizes and no selection at all, so a
page showing a thousand rows has a dropdown reading `10`. Only the hidden
`resultSize` field holds the real number, and that is what is read before
anything is changed. A `1000` option is added to the dropdown and selected,
but only once the server has confirmed the larger size, so the control still
reports the truth when the size is something else.

That mismatch is also what makes a guard necessary. A script that only
compared the dropdown against its target would find them different on every
single load and post the form again each time, which is a reload loop against
the TRIRIGA server. Each list therefore records what this tab last did with
it in `sessionStorage`, keyed by path and query because `moduleId` is what
tells two lists apart:

-   `pending` is written before the form is posted. Seeing it again, with the
    size still unchanged, means the server kept its own number, so the list is
    marked `refused` and left alone from then on.
-   `chosen` is written when a `change` event comes from the page rather than
    from this script, so picking 20 by hand is not immediately undone. This is
    a default, not a lock.
-   Success clears the record instead of marking it done, because the size is
    a parameter of the request and not a preference the server keeps. Coming
    back to the list later starts again from TRIRIGA's own default, and the
    1000 is applied again.

Where `sessionStorage` cannot be read at all, the list is treated as
`refused`: without somewhere to record the attempt there is no way to tell a
first visit from a server that turned the size down, and guessing wrong is the
reload loop above.

The dropdown is looked for as soon as the script runs and then every 250 ms
for five seconds. Most frames of a TRIRIGA page hold no list at all, so the
retry is deliberately short: long enough for a frame that is still rendering,
over quickly in the navigation and header frames that will never have a
dropdown to find.

## Tests

Six Node scripts, no dependencies and no build step. Run them all:

```
node --test test/*.js
```

-   `test/popup-loads.js` asks one question: would the popup load? It evaluates
    the four scripts `popup.html` loads against a stub document whose ids are
    read out of the markup, so a card whose id is missing or misspelt fails
    here rather than silently never appearing in Chrome.
-   `test/write-fields.js` pins what a write puts on the wire: the four fields
    a save carries, against all three shapes the settings page takes. Echoing
    back a shared form's other `…Action` flags is what once wrote -1 into the
    thread counts.
-   `test/read-settings.js` pins the read that goes with it: one request,
    absolute and on the origin the panel named, carrying the session cookie;
    nothing read, fetched or stored once the tab has moved on; and
    `unauthorized.jsp` the only redirect that counts as a refusal, since
    taking a sign-in page for one hides the controls from an account that is
    entitled to them.
-   `test/keep-alive-gates.js` pins who may ask for a session check and which
    environments one may reach: a content script and a stranger's extension
    page are both turned away, the alarm reaches only an origin still on the
    site list, and an empty list, an unreadable one and an all-sites pattern
    in it each reach nothing. Removing either gate turns this red.
-   `test/firefox-build.js` pins what `scripts/build-firefox.js` packages:
    every root script, style, page and icon, copied byte for byte, and a
    manifest that differs from Chrome's in `background` and the `gecko` block
    alone, with the add-on id spelt out. It also fails if `background.scripts`
    or `browser_specific_settings` lands in `manifest.json`, which stays
    Chrome's. It stages a copy in a temporary folder and never zips, so it
    needs no `zip`.
-   `test/add-site.js` pins what the settings page asks for when a site is
    added: the typed origin, port included, in Chrome, and the host alone in
    Firefox, which cannot grant a port. It loads `options.js` against a stub
    page in each browser's world and presses Add.

[`.github/workflows/tests.yml`](.github/workflows/tests.yml) runs them on every
pull request, drafts included, and on every push to `main`, using the runner's
own Node — nothing to install. Give `node --test` the files as paths rather
than the `test/` directory: from Node 23 a bare directory matches only
`*.test.js`-style names, so it finds nothing here and passes anyway.

## Development notes

-   Files are small and modular; no build step required for Chrome. Firefox's
    package is built by `scripts/build-firefox.js`, which copies the files
    and writes a manifest of its own
-   Service worker logs appear in chrome://extensions > Trifecta Developer Tools > service worker "Inspect".
    In Firefox, the background page's are behind "Inspect" on
    `about:debugging#/runtime/this-firefox`
-   Update the manifest version field when you publish. `1.0.0` is the first
    release of this extension under this name: the version reached 1.5.0 while
    it was only ever loaded unpacked, and none of those unpacked builds was
    tagged or shipped, so the first real release took 1.0.0 and the `v1.0.0`
    tag starts the history. 1.1.0 was taken again for the first tag with the
    Firefox build (`v1.1.0`), but it was never uploaded to addons.mozilla.org:
    its settings page still named Chrome. 1.1.1, which makes the add-on's own
    wording name no browser, is the first version there. A build reporting
    1.2.0 to 1.5.0 is pre-1.0.0 code. References to `triChromeTools 1.0.1`
    above are to the predecessor, not to this repository
-   [`.github/dependabot.yml`](.github/dependabot.yml) watches `actions/checkout`
    in `tests.yml` monthly, bumping the SHA pin and the version comment beside
    it together. It is the only thing here carrying a version: there is no
    `package.json`, and the two review workflows — pinned to a branch on
    purpose, in a private repository Dependabot is given no access to — are
    listed under `ignore` so it does not try to reach them
-   [`store/`](store/) holds what goes in the Chrome Web Store dashboard: the
    listing copy, the justification for each permission, and the privacy policy
    text to publish at a URL. The dashboard is not a source of truth; that
    folder is. [`store/amo-listing.md`](store/amo-listing.md) is the same for
    addons.mozilla.org
-   Icons are rendered from `icons/trifecta-mark.svg` (the Trifecta mark on a
    brand-purple tile). To regenerate a size:
    `sips -s format png --resampleHeightWidth 128 128 icons/trifecta-mark.svg --out icons/icon128.png`
-   `icons/trifecta-mark-danger.svg` is the same mark on a red tile, and
    `icons/icon*-danger.png` are rendered from it the same way. It is the
    `--danger` of `theme.css`, so the toolbar and the panel's own warnings
    are the one colour.

## Contributing

[CONTRIBUTING.md](CONTRIBUTING.md) covers loading the extension, running the
tests, the house style, and the two things review pays most attention to: a new
permission, and a new request carrying the TRIRIGA session. Please keep client
data — real hostnames, client or user names, record data — out of issues, pull
requests and fixtures; `tririga.example.com` stands in.

## Security

Please report a vulnerability privately rather than in a public issue.
[SECURITY.md](SECURITY.md) says how, what is in scope and what happens next.

## License

Apache License 2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE).

The code may be used, changed and redistributed under those terms, by anyone,
including commercially. The Trifecta name and the Trifecta mark in `icons/`
are not part of that: section 6 grants no trademark rights, so a fork carries
its own name.
