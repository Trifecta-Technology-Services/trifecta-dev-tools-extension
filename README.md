# triChromeTools (Chrome Extension MV3)

Starter Chrome Extension using Manifest V3, plain JavaScript, no bundler.

## Features

-   Action popup (`popup.html`) with a button that runs a script on the active tab
-   Background service worker (`background.js`)
-   Content script (`content.js`) that adds a `Columns to User Filters` button to the TRIRIGA Report Builder toolbar
-   Options page (`options.html`) using `chrome.storage`

## Load the extension (Chrome/Edge)

1. Open chrome://extensions
2. Enable "Developer mode" (top-right)
3. Click "Load unpacked"
4. Select this folder: `triChromeTools`

## Permissions

-   storage, activeTab, scripting
-   Host permissions: `<all_urls>`

No `debugger` permission is required, so Chrome never shows the "started
debugging this browser" banner.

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

v1.0.1 cloned the native button rather than copying its look, which is what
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
the buttons it put there and hides whatever overflows, so in v1.0.1 the new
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

## How the Report Builder frames are handled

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

## Development notes

-   Files are small and modular; no build step required
-   Service worker logs appear in chrome://extensions > triChromeTools > service worker "Inspect"
-   Update the manifest version field when you publish

## License

MIT (replace as needed)
