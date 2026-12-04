// popup.js

// The panel under the toolbar icon. It says what the extension is, opens the
// settings, and carries the one control that acts on a TRIRIGA environment
// rather than on this browser.
//
// It deliberately shows no *setting* values. The settings have already been
// read by the time a page loads, so anything repeated here would be a second
// place to keep correct. Workflow logging is the other way round: it belongs
// to the environment in the tab behind the panel, so it is read fresh every
// time the panel opens, and written straight to that environment.
(() => {
	const admin = globalThis.triChromeToolsAdmin;

	const card = document.getElementById("wf");
	const note = document.getElementById("wf-note");
	const host = document.getElementById("wf-host");
	const mode = document.getElementById("wf-mode");
	const warn = document.getElementById("wf-warn");
	const apply = document.getElementById("wf-apply");
	const status = document.getElementById("wf-status");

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
		"not-json":
			"TRIRIGA sent back a page rather than an answer, so the session has probably timed out.",
		lost: "The page navigated while saving.",
		"no-result": "The page sent no answer back.",
	});

	/**
	 * Shows a line under the control.
	 *
	 * @param {string} text - What to say, or "" to clear the line
	 * @param {string} [tone] - "ok" or "bad", for the colour
	 */
	function say(text, tone) {
		status.textContent = text;
		status.className = tone ? `status is-${tone}` : "status";
		status.hidden = !text;
	}

	/**
	 * Turns a failed write into something worth reading.
	 *
	 * @param {object} wrote - What `admin.write` returned
	 * @returns {string} The line to show
	 */
	function failure(wrote) {
		if (wrote.reason === "http") {
			return `TRIRIGA answered ${wrote.status}. You may not have admin rights here.`;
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
		mode.disabled = false;

		if (wrote.ok) {
			// The servlet echoes the value it accepted, so this is the
			// environment's word rather than ours, and the mode is known from
			// here on even on a page that could not read it to begin with.
			current = wrote.echoed;
			build();
			say(`Saved. Workflow logging is now ${admin.modeLabel(picked)}.`, "ok");
			return;
		}

		sync();
		say(failure(wrote), "bad");
	}

	/** Looks at the active tab and shows the control if it is TRIRIGA. */
	async function start() {
		const answer = await admin.read();

		if (!answer.found) {
			note.hidden = false;
			return;
		}

		where = answer;
		modes = answer.modes;
		current = answer.mode;

		host.textContent = answer.host;
		build();
		card.hidden = false;

		if (current === null) {
			say("The mode in force is only readable on the Admin Console.");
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
		note.hidden = false;
	});
})();
