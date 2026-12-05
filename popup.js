// popup.js

// The panel under the toolbar icon. It says what the extension is, opens the
// settings, and carries the two controls that belong to the TRIRIGA tab behind
// it rather than to this browser's stored settings.
//
// It deliberately shows no *setting* values. The settings have already been
// read by the time a page loads, so anything repeated here would be a second
// place to keep correct. These two are the other way round, in opposite
// directions. Workflow logging belongs to the environment itself, so it is
// read fresh every time the panel opens and written straight there. Stay
// signed in belongs to this browser session only and is meant to be off again
// at the next sign in, so it is never stored past the session either.
(() => {
	const admin = globalThis.triChromeToolsAdmin;
	const keep = globalThis.triChromeToolsKeepAlive;

	const note = document.getElementById("note");
	const noteTitle = document.getElementById("note-title");
	const noteBody = document.getElementById("note-body");

	const stay = document.getElementById("stay");
	const stayOn = document.getElementById("stay-on");
	const stayStatus = document.getElementById("stay-status");

	const card = document.getElementById("wf");
	const host = document.getElementById("wf-host");
	const mode = document.getElementById("wf-mode");
	const warn = document.getElementById("wf-warn");
	const apply = document.getElementById("wf-apply");
	const status = document.getElementById("wf-status");

	// The environment the panel is pointed at, which is what scopes the stay
	// signed in switch: it is per environment, so being signed in to dev for
	// the afternoon says nothing about test.
	let origin = null;

	// Where to write, the mode in force, and the modes on offer. `current`
	// is null on every TRIRIGA page but the Admin Console, because the
	// servlet that sets the mode offers no way to ask what it is: only the
	// Admin Console's own dropdown knows, and only while it is on screen.
	let where = null;
	let current = null;
	let modes = [];

	// Why a write did not land, in the panel's words.
	const FAILURES = Object.freeze({
		network: "The environment could not be reached.",
		forbidden: "TRIRIGA would not allow it: this account has no admin rights here.",
		// Both reasons answer the same way, and the panel cannot tell them
		// apart, so it says so rather than guessing at one.
		"not-json":
			"TRIRIGA sent back a page rather than an answer, so either the session has timed out or this account has no admin rights here.",
		lost: "The page navigated while saving.",
		"no-result": "The page sent no answer back.",
	});

	// What the line under the switch says, by what the last check found. Only
	// the ones worth noticing carry a tone: waiting for a tab to be open is
	// not a problem, it is just nothing happening yet.
	const STAY_LINES = Object.freeze({
		"signed-out": { text: "Turned off: the session had already ended." },
		"new-session": { text: "Off again for this sign in." },
		"no-tab": { text: "Waiting for a tab to be open on this environment." },
		"no-page": { text: "Waiting for a TRIRIGA application page." },
		network: { text: "The environment could not be reached.", tone: "bad" },
	});

	/**
	 * Makes the function that writes the line under one control.
	 *
	 * @param {HTMLElement} element - The `p.status` to write into
	 * @returns {function(string, string=): void} Takes the text, and "ok" or
	 *   "bad" for the colour
	 */
	function liner(element) {
		return (text, tone) => {
			element.textContent = text;
			element.className = tone ? `status is-${tone}` : "status";
			element.hidden = !text;
		};
	}

	const say = liner(status);
	const sayStay = liner(stayStatus);

	/**
	 * The time of day a check happened, for the line under the switch.
	 *
	 * @param {number} at - Epoch milliseconds
	 * @returns {string} The local time, or a vaguer phrase if it will not read
	 */
	function clock(at) {
		try {
			return new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
		} catch (err) {
			return "just now";
		}
	}

	/**
	 * Matches the switch and its line to the state the worker has recorded.
	 *
	 * @param {object|null} state - From `keep.read`, or an `onChanged` value
	 */
	function showStay(state) {
		stayOn.checked = Boolean(state && state.on);

		const last = state && state.last;
		const line = last && STAY_LINES[last.reason];
		if (line) {
			sayStay(line.text, line.tone);
			return;
		}
		if (!state || !state.on) {
			sayStay("");
			return;
		}
		if (!last) {
			sayStay("Checking…");
			return;
		}
		if (last.ok) {
			sayStay(`Held open. Last checked ${clock(last.at)}.`);
			return;
		}
		sayStay("The last check did not land.", "bad");
	}

	/**
	 * Turns a failed write into something worth reading.
	 *
	 * @param {object} wrote - What `admin.write` returned
	 * @returns {string} The line to show
	 */
	function failure(wrote) {
		if (wrote.reason === "http") {
			return `TRIRIGA answered ${wrote.status}, so the mode was not changed.`;
		}
		if (wrote.reason === "refused") {
			const kept = modes.find((one) => one.value === wrote.echoed);
			return `TRIRIGA kept ${kept ? admin.modeLabel(kept) : wrote.echoed || "its own mode"}.`;
		}
		return FAILURES[wrote.reason] || "The mode could not be changed.";
	}

	/**
	 * Matches the Apply button and the warning to what is selected.
	 *
	 * Apply stays dead while nothing is chosen, and while the choice is the
	 * mode already in force, so the button is only ever live when pressing it
	 * would change something on the server.
	 */
	function sync() {
		apply.disabled = mode.value === "" || mode.value === current;
		const picked = modes.find((one) => one.value === mode.value);
		warn.hidden = !(picked && admin.isDangerous(picked));
	}

	/**
	 * Fills the dropdown.
	 *
	 * A placeholder goes in front while the mode in force is unknown, so the
	 * panel never shows a mode as selected that it has not actually read.
	 */
	function build() {
		mode.textContent = "";

		if (current === null) {
			const placeholder = document.createElement("option");
			placeholder.value = "";
			placeholder.textContent = "Choose a mode…";
			mode.appendChild(placeholder);
		}

		for (const one of modes) {
			const element = document.createElement("option");
			element.value = one.value;
			element.textContent = admin.modeLabel(one);
			// The full text TRIRIGA uses, for anyone who hovers.
			element.title = one.full || one.label || one.value;
			mode.appendChild(element);
		}

		mode.value = current === null ? "" : current;
		sync();
	}

	/** Writes the selected mode and reports what came back. */
	async function onApply() {
		const target = mode.value;
		const picked = modes.find((one) => one.value === target);

		mode.disabled = true;
		apply.disabled = true;
		say("Saving…");

		const wrote = await admin.write(where, target);

		if (wrote.ok) {
			mode.disabled = false;
			// The servlet echoes the value it accepted, so this is the
			// environment's word rather than ours, and the mode is known from
			// here on even on a page that could not read it to begin with.
			current = wrote.echoed;
			build();
			say(`Saved. Workflow logging is now ${admin.modeLabel(picked)}.`, "ok");
			return;
		}

		say(failure(wrote), "bad");

		// Nothing is gained by handing the control back to an account the
		// environment has just refused: the answer will not be different next
		// time, and a live Apply button invites the user to find that out.
		if (wrote.reason === "forbidden") return;

		mode.disabled = false;
		sync();
	}

	/**
	 * Shows the note, and says which of the two situations it is.
	 *
	 * A tab we can read that is simply not on the list is no problem: the host
	 * is named and left at that. A tab we cannot read at all is the one worth
	 * flagging, because an allowed site always gives its URL, so this is what
	 * a TRIRIGA environment nobody has added looks like from here.
	 *
	 * @param {object} answer - From `admin.read`, with `found` false
	 */
	function showNote(answer) {
		const host = answer && answer.host;

		if (host) {
			noteTitle.textContent = `${host} is not on your TRIRIGA list`;
			noteBody.textContent =
				"Add it below if it is a TRIRIGA environment. Until then the tools " +
				"leave this page alone.";
			note.classList.remove("is-warn");
		} else {
			noteTitle.textContent = "This tab cannot be read";
			noteBody.textContent =
				"If this is a TRIRIGA environment, open the settings below and add " +
				"its address: nothing here can see the page until you do.";
			note.classList.add("is-warn");
		}

		note.hidden = false;
	}

	/** Looks at the active tab and shows the control if it is TRIRIGA. */
	async function start() {
		const answer = await admin.read();

		if (!answer.found) {
			showNote(answer);
			return;
		}

		where = answer;
		origin = answer.origin;
		modes = answer.modes;
		current = answer.mode;

		showStay(await keep.read(origin));
		stay.hidden = false;

		host.textContent = answer.host;
		build();
		card.hidden = false;

		// TRIRIGA says so plainly by redirecting the settings page to its
		// unauthorized page, so this is a refusal rather than a guess. The
		// card is left on screen rather than hidden, because a control that
		// has quietly gone leaves the user hunting for it; one that is dead
		// with the reason beside it does not.
		if (answer.admin === false) {
			mode.disabled = true;
			apply.disabled = true;
			say("Workflow logging needs admin rights on this environment, and this account has none.");
			return;
		}

		if (current === null) {
			say("The mode in force could not be read. Choosing one still sets it.");
		}
	}

	try {
		document.getElementById("version").textContent =
			`v${chrome.runtime.getManifest().version}`;
	} catch (err) {
		document.getElementById("version").textContent = "";
	}

	document.getElementById("open-settings").addEventListener("click", () => {
		// `options_ui.open_in_tab` is set, so this lands in a new tab rather
		// than the cramped overlay Chrome uses otherwise.
		chrome.runtime.openOptionsPage();
		// The panel is closed by hand: Chrome leaves it open over the old
		// tab while the settings tab opens behind it.
		window.close();
	});

	stayOn.addEventListener("change", () => {
		if (!origin) return;
		// Writing the switch is the whole of it: the worker watches that
		// storage area, so it hears about this whether or not it happens to be
		// running, and what it then finds comes back through `onChanged`
		// below rather than through a reply.
		sayStay(stayOn.checked ? "Checking…" : "");
		keep.set(origin, stayOn.checked).catch((err) => {
			console.error("Trifecta Developer Tools: could not change the switch", err);
			sayStay("The switch could not be changed.", "bad");
		});
	});

	// The first check lands a moment after the switch is flipped, and later
	// ones while the panel sits open, so the line follows the storage rather
	// than being written once and left.
	try {
		chrome.storage.session.onChanged.addListener((changes) => {
			if (!origin) return;
			const change = changes[keep.key(origin)];
			if (change) showStay(change.newValue);
		});
	} catch (err) {
		// No session storage area to watch. The switch still works; its line
		// just will not catch up until the panel is opened again.
	}

	mode.addEventListener("change", sync);
	apply.addEventListener("click", () => {
		onApply().catch((err) => {
			console.error("Trifecta Developer Tools: could not set the workflow logging mode", err);
			mode.disabled = false;
			sync();
			say("Something went wrong. The console has the details.", "bad");
		});
	});

	start().catch((err) => {
		console.error("Trifecta Developer Tools: could not read the environment", err);
		showNote({});
	});
})();
