// resultSize.js

// Raise the `results per page` default on TRIRIGA list pages.
(async () => {
	try {
		// Build stamp, logged once per frame that carries the dropdown. Bump
		// it whenever this file changes, then look for it in the page
		// console: it is the only reliable way to tell whether Chrome is
		// running this copy of the extension or a stale one from somewhere
		// else on disk.
		const BUILD = "2026-12-03c";

		// How many rows to ask for, from the settings page. TRIRIGA's own
		// dropdown offers 10, 20, 50 and 100, but the server honours
		// whatever number is posted, so this is not limited to those four.
		const settings = await triChromeToolsSettings.read();
		const TARGET = String(settings.resultSize);

		// The user has asked for TRIRIGA's own size, so there is nothing to
		// do. Returning here rather than posting the current size back keeps
		// this script off a page it has been told to leave alone.
		if (TARGET === triChromeToolsSettings.RESULT_SIZE_OFF) {
			console.log(
				`Trifecta Developer Tools: build ${BUILD} result size left to TRIRIGA ` +
					`in ${location.pathname}`
			);
			return;
		}

		// The dropdown itself, and the hidden field beside it that carries
		// the size the server is actually using. Both sit in `form1` on
		// every list page: the query results, the Form Builder list, and so
		// on.
		const SELECT_ID = "resultSizeIn";
		const HIDDEN_NAME = "resultSize";

		// Most frames of a TRIRIGA page hold no list at all, so the retry is
		// a short one: enough for a frame that is still rendering, over
		// quickly in the navigation and header frames that will never have a
		// dropdown to find.
		const RETRY_MS = 250;
		const RETRY_WINDOW_MS = 5000;

		// What happened the last time this tab met this list. Keyed per
		// list, because `moduleId` is what tells two of them apart.
		// Keyed by size as well as by list: a size the server refused must
		// not stop a different one being tried after the setting changes.
		const STATE_KEY =
			`triChromeTools.resultSize:${TARGET}:${location.pathname}${location.search}`;
		// The form has been posted and the answer not yet seen.
		const PENDING = "pending";
		// The server was asked and kept its own size: do not ask again.
		const REFUSED = "refused";
		// A size was chosen on the page itself: leave this list alone.
		const CHOSEN = "chosen";

		// Set while the change event below is this script's own.
		let posting = false;

		/**
		 * Reads what this tab last did with this list.
		 *
		 * @returns {string} One of the states above, or "" when untouched
		 */
		function state() {
			try {
				return sessionStorage.getItem(STATE_KEY) || "";
			} catch (err) {
				// A frame with no storage access. Without somewhere to
				// record the attempt there is no way to tell a first visit
				// from a server that refused, and guessing wrong means
				// posting the form on every load, so do nothing at all.
				return REFUSED;
			}
		}

		/**
		 * Records what this tab has done with this list.
		 *
		 * @param {string} value - A state above, or "" to forget this list
		 */
		function remember(value) {
			try {
				if (value) sessionStorage.setItem(STATE_KEY, value);
				else sessionStorage.removeItem(STATE_KEY);
			} catch (err) {
				/* nothing to do: `state` already fails safe */
			}
		}

		/**
		 * Puts `TARGET` in the dropdown and selects it.
		 *
		 * Only called once the server has confirmed the larger size. The
		 * dropdown comes back from the server carrying its four fixed sizes
		 * and no selection at all, so it reads `10` while a thousand rows
		 * sit underneath it; this is what stops it misreporting the list.
		 * TRIRIGA never sees the added option: the server renders that list
		 * of sizes and ignores whatever the page adds to it.
		 *
		 * @param {HTMLSelectElement} select - TRIRIGA's size dropdown
		 */
		function showTarget(select) {
			const has = Array.from(select.options).some((option) => option.value === TARGET);
			if (!has) {
				const option = select.ownerDocument.createElement("option");
				option.value = TARGET;
				option.textContent = TARGET;
				select.appendChild(option);
			}
			if (select.value !== TARGET) select.value = TARGET;
		}

		/**
		 * Stops this script touching a list whose size was set on the page.
		 *
		 * Without this the feature would be a lock rather than a default:
		 * picking 20 from the dropdown posts the form, and the next run
		 * would see 20 and put it straight back to a thousand.
		 *
		 * @param {HTMLSelectElement} select - TRIRIGA's size dropdown
		 */
		function watchForChoice(select) {
			select.addEventListener(
				"change",
				() => {
					if (posting) return;
					remember(CHOSEN);
				},
				// Ahead of TRIRIGA's own handler, which posts the form.
				true
			);
		}

		/**
		 * Finds the size control and raises it.
		 *
		 * The form is posted by dispatching `change` on the dropdown rather
		 * than by calling TRIRIGA's `postAction`, which a content script
		 * cannot reach from its isolated world. The inline `onchange` is the
		 * page's own handler and runs in the page's own world, so TRIRIGA
		 * submits the form exactly as it would for a click, through
		 * `tririgaSecurity.submitForm` and its token where that is present.
		 *
		 * @returns {boolean} True once the dropdown has been found, whether
		 *   or not the size was changed, so the retry can stop
		 */
		function apply() {
			const select = document.getElementById(SELECT_ID);
			if (!select || select.tagName !== "SELECT") return false;

			const form = select.form;
			if (!form) return false;

			let hidden = form.elements[HIDDEN_NAME];
			// A repeated name gives a list of fields rather than a field.
			if (hidden && typeof hidden.value !== "string" && hidden.length) hidden = hidden[0];

			// The size the server is using, which is not the one the
			// dropdown shows.
			const current = hidden && hidden.value ? hidden.value : select.value;
			const was = state();

			watchForChoice(select);

			// Already there. Forgetting the list rather than marking it done
			// is deliberate: the size is a parameter of the request and not
			// a preference the server keeps, so coming back to this list
			// later starts again from TRIRIGA's own default.
			if (current === TARGET) {
				remember("");
				showTarget(select);
				console.log(
					`Trifecta Developer Tools: build ${BUILD} result size ${TARGET} in ${location.pathname}`
				);
				return true;
			}

			if (was === CHOSEN || was === REFUSED) {
				console.log(
					`Trifecta Developer Tools: build ${BUILD} leaving result size at ${current} ` +
						`in ${location.pathname} (${was})`
				);
				return true;
			}

			// The form was posted and the server sent its own size back.
			// Asking a second time would reload the page for as long as the
			// tab is open, so this list is left alone instead.
			if (was === PENDING) {
				remember(REFUSED);
				console.warn(
					`Trifecta Developer Tools: build ${BUILD} ${location.pathname} kept result size ` +
						`${current}, so ${TARGET} is not available here`
				);
				return true;
			}

			remember(PENDING);
			if (hidden) hidden.value = TARGET;
			showTarget(select);
			console.log(
				`Trifecta Developer Tools: build ${BUILD} result size ${current} -> ${TARGET} ` +
					`in ${location.pathname}`
			);
			posting = true;
			select.dispatchEvent(new Event("change", { bubbles: true }));
			posting = false;
			return true;
		}

		if (apply()) return;

		// No dropdown yet. Worth a few more looks in a frame that is still
		// rendering, and harmless in the frames that will never have one.
		const startedAt = Date.now();
		const timer = setInterval(() => {
			let done = false;
			try {
				done = apply();
			} catch (err) {
				console.error("Trifecta Developer Tools: could not set the result size", err);
				done = true;
			}
			if (done || Date.now() - startedAt > RETRY_WINDOW_MS) clearInterval(timer);
		}, RETRY_MS);
	} catch (err) {
		console.error("Trifecta Developer Tools: error in result size logic", err);
	}
})();
