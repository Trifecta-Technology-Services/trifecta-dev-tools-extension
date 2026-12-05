// content.js

// Run specific code when URL contains `reportTemplateFrameSet.jsp`
(async () => {
	try {
		// Build stamp, logged once per frame. Bump it whenever this file
		// changes, then look for it in the page console: it is the only
		// reliable way to tell whether Chrome is running this copy of the
		// extension or a stale one from somewhere else on disk.
		const BUILD = "2026-12-05a";

		const target = "reportTemplateFrameSet.jsp";
		const active = location.href.includes(target);
		console.log(
			`Trifecta Developer Tools: build ${BUILD} ${active ? "active" : "idle"} in ${location.pathname}`
		);

		// Every frame says where the application lives, as it loads, whether
		// or not it is the one this file came here for.
		//
		// The popup needs this prefix to reach the Admin Console's servlet,
		// and it used to go looking for it: survey the tab's frames when
		// opened and read it off whichever one knew. On the app shell that is
		// a lottery. The frames a survey finds depend on what the page
		// happens to be doing at that instant — fourteen one moment, three
		// the next, the top one missing, or the survey failing outright with
		// `Frame with ID 0 was removed` — so the control came and went.
		//
		// Reported from here, the answer is already waiting whenever the
		// popup opens, gathered as the pages loaded rather than asked for at
		// the worst possible moment. This file is already in every frame for
		// the report builder button; a frame that knows the prefix is exactly
		// a frame this is running in.
		const prefix = location.pathname.match(/^(.*?\/html\/[^/]+\/[^/]+)\//);
		if (prefix) await triChromeToolsSettings.writeBase(location.origin, prefix[1]);

		if (!active) return;

		// Settings are read once, here, rather than watched. The button is
		// woven into TRIRIGA's own toolbar as the page builds it, so turning
		// it off means not putting it there in the first place rather than
		// taking it back out; a change therefore lands on the next page load,
		// which is what the settings page tells the user.
		const settings = await triChromeToolsSettings.read();
		if (!settings.showUserFilterButton) {
			console.log(
				`Trifecta Developer Tools: build ${BUILD} user filter button is off in settings`
			);
			return;
		}

		// Button added to the report builder toolbar
		const ID_BUTTON = "button-columns-to-filters";
		const ID_DIVIDER = "button-columns-to-filters-divider";
		const LABEL = "Columns to User Filters";
		// How long a success or failure state stays on the button
		const RESET_MS = 4000;
		// How long to wait for TRIRIGA to render its toolbar before falling
		// back to a floating button
		const FALLBACK_MS = 8000;
		// How often to re-check. `reportTemplateFrameSet.jsp` is a frameset:
		// the toolbar lives in a child frame, so a MutationObserver on this
		// document would never see it appear. Once the toolbar has been
		// found, its own document is watched as well, and this is only the
		// heartbeat behind that.
		const RECHECK_MS = 750;
		// How often to look while the page is still building itself. The
		// toolbar is one of the first things rendered and one of the first
		// things looked at, so a button that arrives a beat late is a button
		// that visibly jumps into place.
		const FAST_RECHECK_MS = 100;
		// How long that faster look lasts.
		const FAST_WINDOW_MS = 6000;

		// TRIRIGA's own toolbar container, which holds the record action
		// buttons. Checked before any guesswork about button labels.
		const TOOLBAR_IDS = ["actionsAllButtonContainer"];
		// Native toolbar buttons preferred as a styling template, best first.
		// Only used to rank candidates, and to find a toolbar at all when no
		// container from `TOOLBAR_IDS` is present.
		const NATIVE_LABELS = [
			"Run Report",
			"Save",
			"Save & Close",
			"Revert",
			"Copy",
			"Delete",
			"More"
		];
		// Longest text treated as a button label rather than page content.
		const MAX_LABEL_LENGTH = 28;
		// Elements that may carry a button label.
		const BUTTON_SELECTOR =
			"a, button, span, div, td, nobr, input[type='button'], input[type='submit']";
		// Attributes that would tie a cloned node back to TRIRIGA's own
		// widgets, event delegation or stylesheet lookups.
		const BINDING_ATTRIBUTES = [
			"id",
			"name",
			"for",
			"title",
			"accesskey",
			"widgetid",
			"jsid",
			"data-dojo-type",
			"data-dojo-attach-point",
			"data-dojo-attach-event",
			"data-dojo-props"
		];
		// Class or id fragments that suggest a button is unavailable, so it is
		// a poor styling template.
		const UNAVAILABLE = /disabl|inactive|readonly|hidden/i;
		// Class or id fragments that suggest an element is a toolbar separator.
		const SEPARATOR = /sep|divid|split|spacer/i;
		// Ancestors are relaxed when they would clip the new button. TRIRIGA
		// sizes the toolbar to the buttons it put there and hides whatever
		// overflows, so an extra one is laid out but never painted. An
		// ancestor's own inline style is stashed in this attribute, so
		// removing the button puts the page back as it was.
		const REVEAL_ATTRIBUTE = "data-trichrometools-revealed";
		// Pixels of slack before a box counts as clipping: layout rounding
		// regularly leaves a fraction of a pixel over.
		const CLIP_SLACK = 1;
		// Pixels added when growing a container, to cover the padding and
		// border that `getBoundingClientRect` includes but that `overflow`
		// clips inside of.
		const GROW_PAD = 8;
		// Relax-then-measure rounds before the toolbar is given up on.
		// Relaxing one container moves the others, so everything has to be
		// measured again after each round.
		const REVEAL_ROUNDS = 4;
		// Rounds of the placement timer spent unable to show the button
		// before the floating one takes over.
		const REVEAL_FAILURES = 3;
		// Computed properties copied from a native button's box onto the new
		// one. `width` is deliberately absent: the native button is sized to
		// its own shorter label.
		const BOX_PROPERTIES = [
			"background-attachment",
			"background-clip",
			"background-color",
			"background-image",
			"background-origin",
			"background-position",
			"background-repeat",
			"background-size",
			"border-bottom-color",
			"border-bottom-left-radius",
			"border-bottom-right-radius",
			"border-bottom-style",
			"border-bottom-width",
			"border-left-color",
			"border-left-style",
			"border-left-width",
			"border-right-color",
			"border-right-style",
			"border-right-width",
			"border-top-color",
			"border-top-left-radius",
			"border-top-right-radius",
			"border-top-style",
			"border-top-width",
			"box-shadow",
			"box-sizing",
			"height",
			"line-height",
			"margin-bottom",
			"margin-left",
			"margin-right",
			"margin-top",
			"min-height",
			"padding-bottom",
			"padding-left",
			"padding-right",
			"padding-top",
			"text-align",
			"vertical-align"
		];
		// Computed properties copied from the element holding a native
		// button's label, which is not always the one carrying the box.
		const TEXT_PROPERTIES = [
			"color",
			"font-family",
			"font-size",
			"font-stretch",
			"font-style",
			"font-variant",
			"font-weight",
			"letter-spacing",
			"line-height",
			"text-decoration-line",
			"text-shadow",
			"text-transform",
			"word-spacing"
		];
		// Laid on top of the two lists above for every mirrored element:
		// what a part of the button is, as well as what it looks like.
		// `float` and `clear` matter most, because TRIRIGA floats the pieces
		// of a button beside each other and clears them with a last, empty
		// one.
		const LAYOUT_PROPERTIES = [
			"clear",
			"display",
			"float",
			"overflow",
			"position",
			"top",
			"right",
			"bottom",
			"left",
			"white-space"
		];
		// Events swallowed on the new button, so that TRIRIGA's own toolbar
		// handlers never see a click meant for this one. `click` and
		// `keydown` are handled separately, because they do something.
		const SWALLOWED_EVENTS = [
			"mousedown",
			"mouseup",
			"pointerdown",
			"pointerup",
			"touchstart",
			"touchend",
			"dblclick",
			"auxclick",
			"contextmenu",
			"keyup",
			"keypress"
		];
		// Keys that activate the button, as a native one would be activated.
		const ACTIVATION_KEYS = ["Enter", " ", "Spacebar"];
		// Boxes that only exist inside a table. Margins and offsets do not
		// apply to them, so the toolbar cannot be moved by one of these.
		const INTERNAL_TABLE =
			/^table-(row|row-group|header-group|footer-group|cell|column|column-group|caption)$/;

		/**
		 * Trimmed text of an element, with runs of whitespace collapsed.
		 *
		 * @param {Element} element - Element to read
		 * @returns {string}
		 */
		const textOf = (element) => (element.textContent || "").replace(/\s+/g, " ").trim();

		/**
		 * Visible label of a candidate toolbar button.
		 *
		 * @param {Element} element - Element to read
		 * @returns {string}
		 */
		const labelOf = (element) =>
			element.tagName === "INPUT" ? (element.value || "").trim() : textOf(element);

		/**
		 * Every same-origin document reachable from this one, nearest first.
		 *
		 * The report builder is a frameset, so the toolbar is never in this
		 * document. `frame` elements are matched as well as `iframe`, because
		 * a frameset uses the former.
		 *
		 * @returns {Array<Document>}
		 */
		function reachableDocuments() {
			const documents = [];
			const seen = new Set();
			const queue = [document];

			while (queue.length > 0) {
				const doc = queue.shift();
				if (!doc || seen.has(doc)) continue;
				seen.add(doc);
				documents.push(doc);
				let frames = [];
				try {
					frames = doc.querySelectorAll("iframe, frame");
				} catch {
					continue;
				}
				for (const frame of frames) {
					let child = null;
					try {
						child = frame.contentDocument;
					} catch {
						child = null;
					}
					if (child && !seen.has(child)) queue.push(child);
				}
			}
			return documents;
		}

		/**
		 * Outermost wrapper around a label: the highest ancestor that still
		 * contains nothing but that label. TRIRIGA buttons are nests of styled
		 * elements, and the wrapper is the piece that carries the look.
		 *
		 * @param {Element} element - Element holding the label text
		 * @param {string} label - The label text
		 * @param {Element} limit - Ancestor to stop at
		 * @returns {Element}
		 */
		function wrapperOf(element, label, limit) {
			let wrapper = element;
			while (
				wrapper.parentElement &&
				wrapper.parentElement !== limit &&
				textOf(wrapper.parentElement) === label
			) {
				wrapper = wrapper.parentElement;
			}
			return wrapper;
		}

		/**
		 * Groups the button-like elements inside a root by their container.
		 *
		 * @param {Element} root - Element to search within
		 * @param {boolean} knownLabelsOnly - Only accept `NATIVE_LABELS`
		 * @returns {Map<Element, Array<object>>}
		 */
		function groupButtons(root, knownLabelsOnly) {
			const groups = new Map();
			const limit = root.ownerDocument.documentElement;

			for (const element of root.querySelectorAll(BUTTON_SELECTOR)) {
				const label = labelOf(element);
				if (!label || label.length > MAX_LABEL_LENGTH) continue;
				if (knownLabelsOnly && !NATIVE_LABELS.includes(label)) continue;
				// Keep only the innermost element holding the label.
				if (Array.from(element.children).some((child) => textOf(child) === label)) continue;

				const wrapper = wrapperOf(element, label, limit);
				const toolbar = wrapper.parentElement;
				if (!toolbar || toolbar === limit) continue;
				if (!groups.has(toolbar)) groups.set(toolbar, []);
				groups.get(toolbar).push({ label, element, wrapper });
			}
			return groups;
		}

		/**
		 * Picks the button best suited to be cloned for its styling: a plain,
		 * enabled, familiar one. An icon or a greyed out state would be
		 * inherited along with the look.
		 *
		 * @param {Array<object>} buttons - Candidates
		 * @returns {object}
		 */
		function pickTemplate(buttons) {
			const rank = (button) => {
				const known = NATIVE_LABELS.indexOf(button.label);
				let score = known === -1 ? NATIVE_LABELS.length : known;
				if (button.wrapper.querySelector("img, svg")) score += 100;
				const names = `${String(button.wrapper.className)} ${String(button.wrapper.id)}`;
				if (UNAVAILABLE.test(names)) score += 1000;
				return score;
			};
			return buttons.slice().sort((a, b) => rank(a) - rank(b))[0];
		}

		/**
		 * Finds the toolbar to add the button to, searching this document and
		 * every same-origin frame below it.
		 *
		 * TRIRIGA's own container is looked for first; only if no document has
		 * one does it fall back to spotting a cluster of familiar button
		 * labels.
		 *
		 * @returns {object|null} `{ toolbar, buttons, template }` or null
		 */
		function findToolbar() {
			const documents = reachableDocuments();

			// Preferred: TRIRIGA's own button container, nearest frame first.
			for (const doc of documents) {
				for (const id of TOOLBAR_IDS) {
					const container = doc.getElementById(id);
					if (!container) continue;
					const groups = groupButtons(container, false);
					let best = null;
					for (const [toolbar, buttons] of groups) {
						if (!best || buttons.length > best.buttons.length) best = { toolbar, buttons };
					}
					if (best) {
						return { ...best, template: pickTemplate(best.buttons) };
					}
				}
			}

			// Fallback: a container holding at least two familiar labels.
			for (const doc of documents) {
				const groups = groupButtons(doc.documentElement, true);
				let best = null;
				for (const [toolbar, buttons] of groups) {
					if (!best || buttons.length > best.buttons.length) best = { toolbar, buttons };
				}
				// One match on its own is likely an unrelated label.
				if (best && best.buttons.length >= 2) {
					return { ...best, template: pickTemplate(best.buttons) };
				}
			}
			return null;
		}

		/**
		 * Removes the attributes that would make a cloned node act as, or be
		 * styled as, the native button it was copied from. Event listeners are
		 * not copied by `cloneNode`, but inline handlers are.
		 *
		 * @param {Element} root - Clone to clean, including its descendants
		 */
		function stripBindings(root) {
			for (const node of [root, ...root.querySelectorAll("*")]) {
				for (const attribute of Array.from(node.attributes || [])) {
					const name = attribute.name.toLowerCase();
					if (name.startsWith("on") || BINDING_ATTRIBUTES.includes(name)) {
						node.removeAttribute(attribute.name);
					}
				}
				// Keep anchors looking like links without pointing anywhere.
				if (node.tagName === "A") node.setAttribute("href", "#");
			}
		}

		/**
		 * Copies computed properties from one element to another's inline
		 * style.
		 *
		 * @param {Element} source - Element to read from
		 * @param {Element} target - Element to style
		 * @param {Array<string>} properties - Property names to copy
		 */
		function copyStyles(source, target, properties) {
			const view = source.ownerDocument.defaultView;
			if (!view) return;
			const style = view.getComputedStyle(source);
			for (const property of properties) {
				const value = style.getPropertyValue(property);
				if (value) target.style.setProperty(property, value);
			}
		}

		/**
		 * Rebuilds a native button as plain, classless elements wearing its
		 * computed style, one element for one element.
		 *
		 * A TRIRIGA button is a sliding door: a left cap, a centre that
		 * repeats, and a right cap, each a floated div with its own slice of
		 * one sprite, the lot inset from the toolbar cell by a margin and
		 * closed off by an empty div that clears the floats. Copying one
		 * element's style onto one element loses the caps and paints the
		 * whole cell, which is why the first version of this sat too high
		 * with its ends cut off.
		 *
		 * @param {object} template - Entry from `findToolbar`
		 * @param {Document} doc - Document to build in
		 * @returns {object} `{ root, labelNode }`
		 */
		function mirrorButton(template, doc) {
			let labelNode = null;

			const build = (source, isRoot) => {
				const tag = source.tagName.toLowerCase();
				// An `input` holds no label element. At the top of the tree
				// a `button` stands in for it, and deeper down a `span`,
				// which can go anywhere.
				const copy = doc.createElement(
					tag === "input" ? (isRoot ? "button" : "span") : tag
				);
				if (copy.tagName === "BUTTON") copy.type = "button";

				copyStyles(source, copy, BOX_PROPERTIES);
				copyStyles(source, copy, TEXT_PROPERTIES);
				copyStyles(source, copy, LAYOUT_PROPERTIES);
				// A fixed width belongs to the parts that hold no label,
				// such as the end caps. The parts that do hold it have to
				// stretch to a label longer than any of TRIRIGA's own.
				if (!source.contains(template.element)) {
					copyStyles(source, copy, ["width"]);
				}

				for (const child of source.children) {
					copy.appendChild(build(child, false));
				}
				// The innermost element holding the template's text is where
				// ours goes, which also drops anything it held.
				if (source === template.element) {
					labelNode = copy;
					copy.textContent = LABEL;
				}
				return copy;
			};

			return { root: build(template.wrapper, true), labelNode };
		}

		/**
		 * Builds the button and wires it up.
		 *
		 * v1.0.1 cloned the native node, which inherited more than the
		 * styling. TRIRIGA finds its own toolbar buttons by class and
		 * handles their clicks from containers above them, so a clone of
		 * `Run Report` ran the report. A mirror carries the look without the
		 * identity, and every pointer event is stopped at the button as
		 * well, so nothing above it sees one.
		 *
		 * @param {object} found - Result of `findToolbar`
		 * @returns {object} `{ button, labelNode }`
		 */
		function buildButton(found) {
			const template = found.template;
			const doc = found.toolbar.ownerDocument;
			const mirrored = mirrorButton(template, doc);
			const button = mirrored.root;
			const labelNode = mirrored.labelNode || button;

			button.id = ID_BUTTON;
			button.dataset.variant = "native";
			button.setAttribute("role", "button");
			button.setAttribute("tabindex", "0");
			// This label is longer than any of TRIRIGA's own, so it has to be
			// kept off a second line the toolbar has no room for.
			button.style.setProperty("white-space", "nowrap");
			labelNode.style.setProperty("white-space", "nowrap");

			const swallow = (event) => {
				event.stopPropagation();
				event.stopImmediatePropagation();
			};
			for (const type of SWALLOWED_EVENTS) {
				button.addEventListener(type, swallow, true);
			}
			// Capture, so this runs before anything bound to the label or to
			// a container, whichever phase that was bound in.
			button.addEventListener(
				"click",
				(event) => {
					swallow(event);
					event.preventDefault();
					copyColumnsToUserFilters(button, labelNode);
				},
				true
			);
			button.addEventListener(
				"keydown",
				(event) => {
					swallow(event);
					if (!ACTIVATION_KEYS.includes(event.key)) return;
					event.preventDefault();
					copyColumnsToUserFilters(button, labelNode);
				},
				true
			);

			return { button, labelNode };
		}

		/**
		 * Divider placed before the new button: a clone of one the toolbar
		 * already uses, or a thin rule that adapts to the toolbar's own text
		 * colour. Built in the toolbar's own document, which is not this one.
		 *
		 * @param {object} found - Result of `findToolbar`
		 * @returns {Element}
		 */
		function buildDivider(found) {
			for (const child of found.toolbar.children) {
				const names = `${String(child.className)} ${String(child.id)}`;
				// A separator carries no label of its own.
				if (textOf(child) || !SEPARATOR.test(names)) continue;
				const clone = child.cloneNode(true);
				stripBindings(clone);
				clone.id = ID_DIVIDER;
				clone.setAttribute("aria-hidden", "true");
				return clone;
			}

			// Match the toolbar's own child element type: a `span` inside a
			// table row would not render.
			const toolbarTag = found.toolbar.tagName;
			const hostTag = toolbarTag === "TR" ? "td" : toolbarTag === "UL" || toolbarTag === "OL" ? "li" : "span";
			const divider = found.toolbar.ownerDocument.createElement(hostTag);
			divider.id = ID_DIVIDER;
			divider.dataset.variant = "synthetic";
			divider.setAttribute("aria-hidden", "true");
			divider.appendChild(found.toolbar.ownerDocument.createElement("span"));
			return divider;
		}

		/**
		 * Floating button used only when no toolbar can be found, placed in
		 * this frameset document so it floats over the frames.
		 *
		 * @returns {Element}
		 */
		function buildFloatingButton() {
			const button = document.createElement("div");
			button.id = ID_BUTTON;
			button.dataset.variant = "floating";
			button.textContent = LABEL;
			button.setAttribute("role", "button");
			// Why this is floating rather than sitting in the toolbar, for
			// anyone wondering what the green button is.
			if (fallbackReason) button.title = fallbackReason;
			button.addEventListener("click", () => copyColumnsToUserFilters(button, button));
			return button;
		}

		/**
		 * Short description of an element, for the console.
		 *
		 * @param {Element} element - Element to describe
		 * @returns {string}
		 */
		function describe(element) {
			const id = element.id ? `#${element.id}` : "";
			const names = String(element.className || "")
				.trim()
				.split(/\s+/)
				.filter(Boolean)
				.slice(0, 2);
			const classes = names.length > 0 ? `.${names.join(".")}` : "";
			return `${element.tagName.toLowerCase()}${id}${classes}`;
		}

		/**
		 * The rectangle an element lets its descendants paint in, or null
		 * when it clips on neither axis.
		 *
		 * @param {Element} element - Element to measure
		 * @returns {object|null}
		 */
		function clipOf(element) {
			const view = element.ownerDocument.defaultView;
			if (!view) return null;
			const style = view.getComputedStyle(element);
			const clipsX = style.overflowX !== "visible";
			const clipsY = style.overflowY !== "visible";
			if (!clipsX && !clipsY) return null;
			const rect = element.getBoundingClientRect();
			return {
				left: clipsX ? rect.left : -Infinity,
				right: clipsX ? rect.right : Infinity,
				top: clipsY ? rect.top : -Infinity,
				bottom: clipsY ? rect.bottom : Infinity,
				overflow: `${style.overflowX}/${style.overflowY}`,
				// `auto` and `scroll` hide the button just as well, but its
				// box stays reachable, so those are grown rather than opened
				// up: turning a scrolling panel inside out loses more than it
				// gains.
				hides:
					style.overflowX === "hidden" ||
					style.overflowX === "clip" ||
					style.overflowY === "hidden" ||
					style.overflowY === "clip"
			};
		}

		/**
		 * Where a placed button stands: rendered at all, given a box of its
		 * own, and painted inside every ancestor that clips as well as
		 * inside its own frame.
		 *
		 * @param {Element} button - The button element
		 * @returns {object} `{ state, rect, clippers }`, where state is one
		 *   of "visible", "unmeasurable", "undisplayed", "collapsed",
		 *   "clipped", "offscreen"
		 */
		function visibilityOf(button) {
			const rect = button.getBoundingClientRect();
			const viewport = button.ownerDocument.documentElement;

			// A background tab, or a frame the page keeps at zero size, has
			// no layout to read: everything would measure as lying outside a
			// 0x0 frame. Nothing here can be judged, let alone fixed, until
			// it has a viewport.
			if (viewport.clientWidth < 1 || viewport.clientHeight < 1) {
				return { state: "unmeasurable", rect, clippers: [] };
			}
			// No boxes at all means a `display: none` ancestor, which is
			// TRIRIGA hiding its own toolbar rather than anything to work
			// around.
			if (button.getClientRects().length === 0) {
				return { state: "undisplayed", rect, clippers: [] };
			}
			if (rect.width < 1 || rect.height < 1) {
				return { state: "collapsed", rect, clippers: [] };
			}

			const clippers = [];
			for (let element = button.parentElement; element; element = element.parentElement) {
				const clip = clipOf(element);
				if (!clip) continue;
				const overshoot = {
					x: Math.max(0, rect.right - clip.right, clip.left - rect.left),
					y: Math.max(0, rect.bottom - clip.bottom, clip.top - rect.top)
				};
				if (overshoot.x > CLIP_SLACK || overshoot.y > CLIP_SLACK) {
					clippers.push({ element, clip, overshoot });
				}
			}
			if (clippers.length > 0) return { state: "clipped", rect, clippers };

			// Nothing clips it, so all that is left to check is whether the
			// strip still fits the frame the toolbar lives in. The button
			// goes in at the left hand end, so what runs out of room is
			// TRIRIGA's own buttons, pushed along by it.
			const root = viewport;
			const offscreen =
				stripEdge(button) > root.clientWidth + CLIP_SLACK ||
				rect.bottom > root.clientHeight + CLIP_SLACK ||
				rect.bottom > root.clientHeight + CLIP_SLACK ||
				rect.right < 1 ||
				rect.bottom < 1;
			return { state: offscreen ? "offscreen" : "visible", rect, clippers };
		}

		/**
		 * The button's ancestry, a line per element: the boxes, what each
		 * one clips, and how each is laid out. Logged when the button cannot
		 * be shown, because the reason is always something in here that this
		 * code did not expect, and the page itself cannot be read from here.
		 *
		 * @param {Element} button - The button element
		 * @returns {Array<string>}
		 */
		function describeChain(button) {
			const doc = button.ownerDocument;
			const view = doc.defaultView;
			const rect = button.getBoundingClientRect();
			const size = (element) =>
				`${Math.round(element.getBoundingClientRect().width)}x` +
				`${Math.round(element.getBoundingClientRect().height)}`;
			const lines = [
				`button ${size(button)} at ${Math.round(rect.left)},${Math.round(rect.top)}`
			];

			for (let element = button.parentElement; element; element = element.parentElement) {
				const box = element.getBoundingClientRect();
				const style = view ? view.getComputedStyle(element) : null;
				let line =
					`${describe(element)} ${size(element)} at ` +
					`${Math.round(box.left)},${Math.round(box.top)} ` +
					`client ${element.clientWidth}x${element.clientHeight} ` +
					`scroll ${element.scrollWidth}x${element.scrollHeight}`;
				if (style) {
					line +=
						` ${style.display}/${style.position}` +
						` overflow ${style.overflowX}/${style.overflowY}`;
					// The usual reasons a box will not grow, which this code
					// cannot do anything about from the outside.
					if (style.tableLayout !== "auto") line += ` table-layout ${style.tableLayout}`;
					if (style.clipPath !== "none") line += ` clip-path ${style.clipPath}`;
					if (style.transform !== "none") line += " transformed";
					if (style.maxWidth !== "none") line += ` max-width ${style.maxWidth}`;
				}
				lines.push(line);
			}

			const root = doc.documentElement;
			lines.push(`frame ${root.clientWidth}x${root.clientHeight} ${doc.location.pathname}`);
			return lines;
		}

		/**
		 * Stops one ancestor clipping the button, and grows it when its own
		 * box is what cuts the toolbar short. Inline styles only, and the
		 * original is stashed first, so `restoreRevealed` can undo all of it.
		 *
		 * @param {object} clipper - Entry from `visibilityOf`
		 */
		function relax(clipper) {
			const element = clipper.element;
			stash(element);

			// TRIRIGA sizes its toolbar inline, so these have to be
			// `!important` to win. `min-width` and `min-height` are used
			// rather than `width` and `height` because they can only grow a
			// box, never shrink one that was already big enough.
			//
			// Growing is only worth it when the frame has room on that side.
			// The Report Manager's action buttons are right aligned, flush
			// against the edge of their frame, and widening a box there just
			// pushes the toolbar further out of sight and gives the frame a
			// scrollbar; `shiftIntoFrame` brings the strip inwards instead.
			const root = element.ownerDocument.documentElement;
			const box = element.getBoundingClientRect();
			if (
				clipper.overshoot.x > CLIP_SLACK &&
				box.right + clipper.overshoot.x <= root.clientWidth
			) {
				const width = element.clientWidth + clipper.overshoot.x + GROW_PAD;
				element.style.setProperty("max-width", "none", "important");
				element.style.setProperty("min-width", `${Math.ceil(width)}px`, "important");
			}
			if (
				clipper.overshoot.y > CLIP_SLACK &&
				box.bottom + clipper.overshoot.y <= root.clientHeight
			) {
				const height = element.clientHeight + clipper.overshoot.y + GROW_PAD;
				element.style.setProperty("max-height", "none", "important");
				element.style.setProperty("min-height", `${Math.ceil(height)}px`, "important");
			}
			// A container cannot always grow: the frame around it is only so
			// wide. Letting it paint outside its own box covers that, but
			// only where it was hiding the overflow outright.
			if (clipper.clip.hides) {
				element.style.setProperty("overflow", "visible", "important");
			}
		}

		/**
		 * The right hand edge of the whole button strip: the new button and
		 * every native one beside it.
		 *
		 * @param {Element} button - The button element
		 * @returns {number}
		 */
		function stripEdge(button) {
			const rect = button.getBoundingClientRect();
			const toolbar = button.parentElement;
			if (!toolbar) return rect.right;
			return Math.max(rect.right, toolbar.getBoundingClientRect().right);
		}

		/**
		 * Moves the toolbar in from the edge of its frame, when the button
		 * has run out of room to sit there. TRIRIGA right aligns the Report
		 * Builder's action buttons flush against that edge, so there is
		 * nothing to grow into: the whole strip has to come inwards, native
		 * buttons and all.
		 *
		 * @param {Element} button - The button element
		 * @returns {Element|null} The element that was moved
		 */
		function shiftIntoFrame(button) {
			const doc = button.ownerDocument;
			const view = doc.defaultView;
			if (!view) return null;
			const root = doc.documentElement;
			// Without a viewport there is no edge to come in from, and the
			// arithmetic below would move the toolbar off the page.
			if (root.clientWidth < 1 || root.clientHeight < 1) return null;

			// Sideways only. A toolbar that has wrapped onto a second line
			// is too tall for its frame, and lifting it would hide the first
			// line behind whatever sits above; that case is left to the
			// floating button instead.
			//
			// Moved by exactly what overhangs, with nothing to spare and no
			// rounding: the strip was flush with the frame's edge to begin
			// with, so this puts TRIRIGA's own buttons back precisely where
			// it had them, to the fraction of a pixel. Rounding up here
			// moved them by one or two, which is visible on a toolbar that
			// is otherwise still.
			const x = stripEdge(button) - root.clientWidth;
			if (x <= CLIP_SLACK) return null;

			// Rows and cells take neither margins nor offsets, so the shift
			// goes on the nearest ancestor that is a box in its own right.
			let host = button.parentElement;
			while (host && INTERNAL_TABLE.test(view.getComputedStyle(host).display)) {
				host = host.parentElement;
			}
			// Moving the whole document would move the page, not the toolbar.
			if (!host || host === root || host === doc.body) return null;

			const shift = (shifts.get(host) || 0) + x;
			shifts.set(host, shift);
			stash(host);
			// A transform rather than a margin: it moves the strip without
			// re-laying out the row around it.
			host.style.setProperty(
				"transform",
				`translateX(${-shift.toFixed(2)}px)`,
				"important"
			);
			return host;
		}

		/**
		 * Keeps an element's own inline style, once, so `restoreRevealed`
		 * can put it back exactly as it was.
		 *
		 * @param {Element} element - Element about to be restyled
		 */
		function stash(element) {
			if (!element.hasAttribute(REVEAL_ATTRIBUTE)) {
				element.setAttribute(REVEAL_ATTRIBUTE, element.getAttribute("style") || "");
			}
		}

		/**
		 * Puts back every inline style `relax` and `shiftIntoFrame` changed.
		 */
		function restoreRevealed() {
			for (const doc of reachableDocuments()) {
				let revealed = [];
				try {
					revealed = doc.querySelectorAll(`[${REVEAL_ATTRIBUTE}]`);
				} catch {
					continue;
				}
				for (const element of revealed) {
					const original = element.getAttribute(REVEAL_ATTRIBUTE);
					element.removeAttribute(REVEAL_ATTRIBUTE);
					shifts.delete(element);
					if (original) {
						element.setAttribute("style", original);
					} else {
						element.removeAttribute("style");
					}
				}
			}
		}

		/**
		 * Makes a placed button visible by relaxing whatever clips it,
		 * outermost first: an inner container is often only too small
		 * because an outer one is holding it in.
		 *
		 * @param {Element} button - The button element
		 * @returns {object} `{ state, notes }`
		 */
		function revealButton(button) {
			const notes = [];
			let visibility = visibilityOf(button);

			for (let round = 0; round < REVEAL_ROUNDS; round += 1) {
				if (visibility.state === "clipped") {
					for (const clipper of visibility.clippers.slice().reverse()) {
						notes.push(
							`${describe(clipper.element)} clipped it by ` +
								`${Math.round(clipper.overshoot.x)}x${Math.round(clipper.overshoot.y)}px ` +
								`(overflow ${clipper.clip.overflow})`
						);
						relax(clipper);
					}
				} else if (visibility.state === "offscreen") {
					const host = shiftIntoFrame(button);
					if (!host) break;
					notes.push(`moved ${describe(host)} in from the edge of the frame`);
				} else {
					break;
				}
				visibility = visibilityOf(button);
			}

			if (visibility.state === "offscreen") {
				const root = button.ownerDocument.documentElement;
				notes.push(
					`button at ${Math.round(visibility.rect.left)},${Math.round(visibility.rect.top)} ` +
						`sized ${Math.round(visibility.rect.width)}x${Math.round(visibility.rect.height)}px ` +
						`lies outside the ${root.clientWidth}x${root.clientHeight}px frame`
				);
			}

			return { state: visibility.state, notes };
		}

		/**
		 * Keeps a placed button painted, and gives up on the toolbar in
		 * favour of the floating button when it cannot be.
		 *
		 * @param {Element} button - The button element
		 */
		function keepVisible(button) {
			const visibility = visibilityOf(button);
			// `undisplayed` is TRIRIGA hiding the whole toolbar and
			// `unmeasurable` is a frame with no layout yet, such as a tab
			// that has never been looked at. Both come back on their own,
			// and neither is something to relax or shift.
			if (
				visibility.state === "visible" ||
				visibility.state === "undisplayed" ||
				visibility.state === "unmeasurable"
			) {
				revealFailures = 0;
				const said = {
					visible: "button visible in the toolbar",
					undisplayed: "toolbar not displayed; leaving the button where it is",
					unmeasurable: "frame has no layout yet; leaving the button where it is"
				};
				report(said[visibility.state]);
				return;
			}

			const outcome = revealButton(button);
			report(
				`button ${outcome.state} after relaxing its containers` +
					(outcome.notes.length > 0 ? `: ${outcome.notes.join("; ")}` : "")
			);
			if (outcome.state === "visible") {
				revealFailures = 0;
				return;
			}

			revealFailures += 1;
			if (revealFailures >= REVEAL_FAILURES && Date.now() - startedAt > FALLBACK_MS) {
				// Everything about the toolbar that this code can see, so the
				// next version does not have to guess at it.
				report(
					`the toolbar cannot show the button (${outcome.state}); falling back\n  ` +
						describeChain(button).join("\n  ")
				);
				fallbackReason = `The Report Manager toolbar could not show this button (${outcome.state}).`;
				floatingOnly = true;
				removeButton();
			}
		}

		/**
		 * Reflects what the extension is doing on the button itself. The
		 * service worker reports success and failure back, so there is
		 * something worth showing.
		 *
		 * @param {Element} button - The button element
		 * @param {Element} labelNode - Element holding the button text
		 * @param {string} state - One of "", "busy", "ok", "error"
		 * @param {string} text - Button text
		 * @param {string} title - Tooltip detail
		 */
		function setState(button, labelNode, state, text, title) {
			button.dataset.state = state;
			labelNode.textContent = text;
			if (title) {
				button.title = title;
			} else {
				button.removeAttribute("title");
			}
		}

		/**
		 * Sends the message to the service worker (background.js) to copy
		 * columns to user filters, then shows the outcome.
		 *
		 * @param {Element} button - The button element
		 * @param {Element} labelNode - Element holding the button text
		 */
		async function copyColumnsToUserFilters(button, labelNode) {
			if (button.dataset.state === "busy") return;
			setState(button, labelNode, "busy", "Copying…", "");

			try {
				const response = await chrome.runtime.sendMessage({
					action: "copyColumnsToUserFilters"
				});
				if (!response || !response.ok) {
					throw new Error((response && response.error) || "No response from Trifecta Developer Tools");
				}

				const missing = response.missing || [];
				const detail = missing.length > 0 ? ` (${missing.length} not matched)` : "";
				console.log("Trifecta Developer Tools: copied columns to user filters", response);
				setState(
					button,
					labelNode,
					"ok",
					`Copied ${response.copied} field${response.copied === 1 ? "" : "s"}${detail}`,
					missing.length > 0 ? `Could not match: ${missing.join(", ")}` : ""
				);
			} catch (err) {
				const detail = String((err && err.message) || err);
				console.error("Trifecta Developer Tools: could not copy columns to user filters", detail);
				setState(button, labelNode, "error", "Copy failed", detail);
			} finally {
				setTimeout(() => setState(button, labelNode, "", LABEL, ""), RESET_MS);
			}
		}

		/**
		 * The button, wherever it currently is.
		 *
		 * @returns {Element|null}
		 */
		function existingButton() {
			for (const doc of reachableDocuments()) {
				const button = doc.getElementById(ID_BUTTON);
				if (button) return button;
			}
			return null;
		}

		/**
		 * Removes the button and its divider from wherever they are, and
		 * puts back the container styles that were relaxed to show them.
		 */
		function removeButton() {
			for (const doc of reachableDocuments()) {
				for (const id of [ID_BUTTON, ID_DIVIDER]) {
					const node = doc.getElementById(id);
					if (node) node.remove();
				}
			}
			restoreRevealed();
		}

		const startedAt = Date.now();

		let lastReport = "";
		// Timer rounds in a row where the placed button could not be made
		// visible, and the switch that stops trying.
		let revealFailures = 0;
		let floatingOnly = false;
		// What sent the button out of the toolbar, shown on the floating one.
		let fallbackReason = "";
		// How far each element has been moved in from the frame's edge, so a
		// second pass adds to the shift rather than replacing it.
		const shifts = new WeakMap();
		// Documents already being watched for the toolbar being rebuilt.
		const watched = new WeakSet();

		/**
		 * Logs a placement outcome, but only when it changes, so the 750ms
		 * timer does not flood the console.
		 *
		 * @param {string} message
		 */
		function report(message) {
			if (message === lastReport) return;
			lastReport = message;
			console.log(`Trifecta Developer Tools: ${message}`);
		}

		/**
		 * Puts the button in the toolbar, after the last native button and
		 * behind a divider, and makes sure the toolbar actually shows it.
		 * Idempotent, and run on a timer because the toolbar is in a child
		 * frame that reloads as tabs change.
		 */
		function ensureButton() {
			const existing = existingButton();
			// Never replace the button mid-operation.
			if (existing && existing.dataset.state === "busy") return;
			if (existing && existing.isConnected && existing.dataset.variant === "native") {
				// TRIRIGA re-measures its toolbar as the tabs change, so the
				// clipping can come back long after the button was placed.
				keepVisible(existing);
				return;
			}

			// The toolbar has already proved it cannot show the button.
			if (floatingOnly) {
				if (existing && existing.isConnected) return;
				removeButton();
				document.documentElement.appendChild(buildFloatingButton());
				report("floating button in place of the toolbar button");
				return;
			}

			const documents = reachableDocuments();
			const found = findToolbar();
			if (found) {
				removeButton();
				const { button } = buildButton(found);
				// At the left hand end, ahead of TRIRIGA's own buttons. The
				// strip is right aligned against the edge of its frame, so
				// adding to the right of it pushes the new button out of the
				// frame; adding to the left pushes the native buttons out
				// instead, and the shift that brings them back lands them
				// exactly where they started. Either way the strip moves,
				// but this way TRIRIGA's buttons do not.
				const first = found.buttons[0].wrapper;
				first.before(button, buildDivider(found));
				watch(found.toolbar.ownerDocument);
				const where = found.toolbar.id
					? `#${found.toolbar.id}`
					: found.toolbar.tagName.toLowerCase();
				report(
					`button placed in ${where} of ${found.toolbar.ownerDocument.location.pathname}, ` +
						`beside ${found.buttons.length} native button(s)`
				);
				// Placing it is not the same as showing it: the toolbar is
				// sized to the buttons TRIRIGA put there.
				keepVisible(button);
				return;
			}

			report(
				`no toolbar yet: searched ${documents.length} same-origin document(s) ` +
					`(${documents.map((doc) => doc.location.pathname.split("/").pop() || "?").join(", ")}) ` +
					`for #${TOOLBAR_IDS.join(", #")}`
			);

			// No toolbar anywhere: fall back to a floating button so the
			// feature is still reachable.
			if (!existing && Date.now() - startedAt > FALLBACK_MS) {
				fallbackReason =
					`No Report Manager toolbar (#${TOOLBAR_IDS.join(", #")}) was found ` +
					`in ${documents.length} same-origin document(s).`;
				document.documentElement.appendChild(buildFloatingButton());
				report("fell back to the floating button");
			}
		}

		/**
		 * Watches the document the toolbar lives in, so the button goes back
		 * the moment TRIRIGA takes it out.
		 *
		 * Every tab click rebuilds the toolbar from scratch, and waiting for
		 * the next heartbeat to notice left the button missing for most of a
		 * second each time. Only `childList` is watched, so the button's own
		 * attributes and styles do not feed back into this.
		 *
		 * @param {Document} doc - The toolbar's document
		 */
		function watch(doc) {
			if (!doc || watched.has(doc)) return;
			const view = doc.defaultView;
			if (!view || typeof view.MutationObserver !== "function") return;
			watched.add(doc);

			let queued = false;
			const observer = new view.MutationObserver(() => {
				if (queued) return;
				queued = true;
				// One frame's grace, so TRIRIGA has finished rebuilding
				// before anything is measured.
				view.requestAnimationFrame(() => {
					queued = false;
					tick();
				});
			});
			observer.observe(doc.documentElement, { childList: true, subtree: true });
		}

		/**
		 * Runs `ensureButton`, guarded so one failure does not stop the timer.
		 */
		function tick() {
			try {
				ensureButton();
			} catch (err) {
				console.error("Trifecta Developer Tools: could not place the button", err);
			}
		}

		tick();
		// A quick look while the page is still putting itself together, so
		// the button arrives with the toolbar rather than just after it,
		// then the slower heartbeat behind the observer.
		const fastTimer = setInterval(tick, FAST_RECHECK_MS);
		setTimeout(() => clearInterval(fastTimer), FAST_WINDOW_MS);
		setInterval(tick, RECHECK_MS);
	} catch (err) {
		console.error("Trifecta Developer Tools: error in URL-specific logic", err);
	}
})();
