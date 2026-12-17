// Copyright 2026 Trifecta Technology Services Ltd
// Licensed under the Apache License, Version 2.0. See LICENSE.
// What the Firefox package is made of, run with `node test/firefox-build.js`.
//
// The Firefox package is the repository's files with a manifest of its own,
// written by `scripts/build-firefox.js`. Three things can go wrong there with
// nothing failing until somebody loads it: a file the extension needs is left
// out, the Firefox manifest drifts from Chrome's in a way nobody meant (a
// permission Chrome does not ask for, or a new add-on id, which strands every
// install), or a Firefox key lands in `manifest.json`, where Chrome warns
// about `background.scripts` on the extensions page. This pins all three. It
// stages a copy in a temporary folder and does not zip, so it needs no `zip`.
const fs = require("fs");
const os = require("os");
const path = require("path");
const assert = require("assert");
const { FILES, stage } = require("../scripts/build-firefox.js");

const root = path.join(__dirname, "..");
const shared = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));

// Chrome's manifest stays Chrome's, so loading the root unpacked warns about nothing new.
assert.deepStrictEqual(Object.keys(shared.background).sort(), ["service_worker", "type"]);
assert.strictEqual(shared.browser_specific_settings, undefined);

// Every script, style, page and mark is listed, so a new one cannot be left out of the package.
// shortcut: looks at the root and icons/ only, which is all the extension has; widen it if a subfolder such as _locales/ is added.
const onDisk = [
	...fs.readdirSync(root).filter((name) => /\.(js|css|html)$/.test(name)),
	...fs.readdirSync(path.join(root, "icons")).filter((name) => name.endsWith(".png")).map((name) => `icons/${name}`),
];
assert.deepStrictEqual(onDisk.filter((file) => !FILES.includes(file)), [], "in the repository but not in FILES");

/**
 * A manifest without the two keys the Firefox build is allowed to change.
 *
 * @param {object} manifest - Either browser's manifest
 * @returns {object} Every other key, as it is
 */
const unchanged = (manifest) =>
	Object.fromEntries(
		Object.entries(manifest).filter(([key]) => key !== "background" && key !== "browser_specific_settings"),
	);

const folder = fs.mkdtempSync(path.join(os.tmpdir(), "firefox-build-"));
try {
	stage(root, folder);
	const firefox = JSON.parse(fs.readFileSync(path.join(folder, "manifest.json"), "utf8"));

	assert.deepStrictEqual(unchanged(firefox), unchanged(shared), "the Firefox manifest changed more than background and gecko");
	assert.deepStrictEqual(firefox.background, { scripts: [shared.background.service_worker], type: "module" });
	assert.deepStrictEqual(firefox.browser_specific_settings, {
		gecko: {
			// Never changes once signed. A new id is a new add-on.
			id: "trifecta-dev-tools@trifectatech.co.uk",
			strict_min_version: "140.0",
			data_collection_permissions: { required: ["none"] },
		},
	});

	// Shipped as they are: the reviewer is told nothing but the manifest is rewritten.
	for (const file of FILES) {
		assert.ok(fs.readFileSync(path.join(folder, file)).equals(fs.readFileSync(path.join(root, file))), `${file} changed in the copy`);
	}
	// And everything the manifest names is in it.
	const named = [
		...Object.values(firefox.icons),
		...Object.values(firefox.action.default_icon),
		firefox.action.default_popup,
		firefox.options_ui.page,
		...firefox.background.scripts,
	];
	assert.deepStrictEqual(named.filter((file) => !fs.existsSync(path.join(folder, file))), [], "named in the manifest but not packaged");
} finally {
	fs.rmSync(folder, { recursive: true, force: true });
}

console.log(`ok: the Firefox manifest is Chrome's with only background and gecko changed, and all ${FILES.length} files are packaged as they are`);
