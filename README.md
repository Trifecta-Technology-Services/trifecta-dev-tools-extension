# triChromeTools (Chrome Extension MV3)

Starter Chrome Extension using Manifest V3, plain JavaScript, no bundler.

## Features

-   Action popup (`popup.html`) with a button that runs a script on the active tab
-   Background service worker (`background.js`)
-   Content script (`content.js`) that shows a temporary banner
-   Options page (`options.html`) using `chrome.storage`

## Load the extension (Chrome/Edge)

1. Open chrome://extensions
2. Enable "Developer mode" (top-right)
3. Click "Load unpacked"
4. Select this folder: `triChromeTools`

## Permissions

-   storage, activeTab, scripting
-   Host permissions: `<all_urls>`

## Development notes

-   Files are small and modular; no build step required
-   Service worker logs appear in chrome://extensions > triChromeTools > service worker "Inspect"
-   Update the manifest version field when you publish

## License

MIT (replace as needed)
