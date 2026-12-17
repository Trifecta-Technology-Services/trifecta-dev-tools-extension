// Copyright 2026 Trifecta Technology Services Ltd
// Licensed under the Apache License, Version 2.0. See LICENSE.
// Builds the Firefox package, run with `node scripts/build-firefox.js`.
//
// The repository root is the Chrome extension, loaded unpacked with no build
// step, and it stays that way. This copies the files the Chrome zip ships into
// `dist/firefox/`, writes a Firefox manifest beside them, and zips the folder
// for addons.mozilla.org. `manifest.json` is read and never written.
//
// Firefox needs a different manifest, not different code. It has no
// `background.service_worker` and refuses a manifest whose only background is
// one. It signs no Manifest V3 add-on without an id of its own, and
// `storage.sync` throws under the temporary id it would otherwise hand out.
// And addons.mozilla.org rejects a new add-on that does not say what data it
// collects. The background fix cannot go in the shared manifest: Chrome lists
// "'background.scripts' requires manifest version of 2 or lower" against it
// on the extensions page, and Chrome before 121 refuses to load it.
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const ROOT = path.join(__dirname, "..");

// Permanent from the first signed upload. Firefox knows an update is the
// same add-on by it, and keys the synced settings by it, so changing it
// strands every install. `test/firefox-build.js` pins it.
const GECKO_ID = "trifecta-dev-tools@trifectatech.co.uk";

// What the extension is made of: the same files as the Chrome zip. Listed
// rather than globbed, so what reaches a store is in the diff that changes
// it; `test/firefox-build.js` fails when a script, style, page or mark at the
// root is missing from here.
const FILES = Object.freeze([
	"LICENSE",
	"NOTICE",
	"adminConsole.js",
	"background.js",
	"content.css",
	"content.js",
	"keepAlive.js",
	"options.css",
	"options.html",
	"options.js",
	"popup.css",
	"popup.html",
	"popup.js",
	"resultSize.js",
	"settings.js",
	"theme.css",
	...[16, 32, 48, 128].flatMap((size) => [`icons/icon${size}.png`, `icons/icon${size}-danger.png`]),
]);

/**
 * The Firefox manifest, from Chrome's.
 *
 * Everything is carried over as it is except `background`, which Firefox runs
 * as a module event page from the same file, and the `gecko` block, which only
 * Firefox reads.
 *
 * @param {object} manifest - `manifest.json`, parsed
 * @returns {object} The manifest to ship to Firefox
 */
function firefoxManifest(manifest) {
	return {
		...manifest,
		background: { scripts: [manifest.background.service_worker], type: manifest.background.type },
		browser_specific_settings: {
			gecko: {
				id: GECKO_ID,
				// The first release that reads `data_collection_permissions`,
				// and the floor Mozilla suggests for a new add-on using it. The
				// code alone needs 128, for `optional_host_permissions` and
				// `world: "MAIN"`.
				strict_min_version: "140.0",
				// Nothing leaves the browser except the user's own requests to
				// their own TRIRIGA, from their own tab: store/amo-listing.md.
				data_collection_permissions: { required: ["none"] },
			},
		},
	};
}

/**
 * Writes the package folder: the shipped files, and the Firefox manifest.
 *
 * Emptied first, so a file dropped from `FILES` does not linger from an
 * earlier build.
 *
 * @param {string} from - The repository root
 * @param {string} to - The folder to write
 * @returns {object} The manifest written
 */
function stage(from, to) {
	fs.rmSync(to, { recursive: true, force: true });
	for (const file of FILES) {
		fs.mkdirSync(path.dirname(path.join(to, file)), { recursive: true });
		fs.copyFileSync(path.join(from, file), path.join(to, file));
	}
	const manifest = firefoxManifest(JSON.parse(fs.readFileSync(path.join(from, "manifest.json"), "utf8")));
	fs.writeFileSync(path.join(to, "manifest.json"), `${JSON.stringify(manifest, null, "\t")}\n`);
	return manifest;
}

if (require.main === module) {
	const dist = path.join(ROOT, "dist");
	const folder = path.join(dist, "firefox");
	const { version } = stage(ROOT, folder);
	const zip = path.join(dist, `trifecta-dev-tools-${version}-firefox.zip`);
	// zip adds to an archive that is already there, so a stale entry would survive.
	fs.rmSync(zip, { force: true });
	try {
		// shortcut: the system zip, which macOS and Linux carry and Windows does not; zip dist/firefox/'s contents by hand there, or build under WSL.
		execFileSync("zip", ["-q", "-X", zip, "manifest.json", ...FILES], { cwd: folder, stdio: "inherit" });
	} catch (err) {
		console.error(`Trifecta Developer Tools: ${folder} is built, but it could not be zipped: ${err.message}`);
		process.exit(1);
	}
	console.log(`Trifecta Developer Tools: built ${folder} and ${zip}`);
}

module.exports = { FILES, firefoxManifest, stage };
