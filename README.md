# API Cartographer 🌐🎨

API Cartographer is a premium Chrome/Brave DevTools extension designed to automatically reverse-engineer, map, test, and audit backend API endpoints as you navigate and interact with a website.

## 🚀 Key Features

*   **Dynamic Traffic Interception:** Captures fetch, XHR, and REST requests, logging active query arguments, parameters, request body models, and headers in real-time.
*   **Static Code Scanner:** Audits injected scripts and script resources (`.js`/`.ts`) to extract potential backend API paths (e.g. `/api/v1/...`) that have not been triggered yet.
*   **Interactive Visual Graph:** Renders a mathematical ring network map using SVG paths that visually displays connections between page loaders, scripts, and REST endpoints.
*   **Context-Aware REST Playground:** Allows developers to mock, edit, and replay API queries directly in DevTools. Executions evaluate within the page context to inherit active cookies, sessions, and bypass CORS blockages automatically.
*   **Schema Drift Detection:** Enables uploading standard Swagger/OpenAPI specifications to validate actual JSON network payloads and log schema drifts or validation mismatches in real-time.
*   **Security Leak Inspection:** Inspects network responses in the background to audit for leaked AWS keys, Stripe tokens, JWT exposures, and bloated database schema payloads.
*   **OpenAPI v3 Spec Exporter:** Compiles both static and dynamic endpoints into a valid OpenAPI YAML/JSON schema ready for download.

---

## 📂 Project Structure

```
api-cartographer/
├── manifest.json       # Manifest configuration registering devtools and popups
├── devtools.html       # Entrypoint page for the Chrome DevTools process
├── devtools.js         # Panel registrar script
├── popup.html          # Extension toolbar instructions card
├── panel.html          # Main HTML structure of the DevTools dashboard
├── panel.css           # Premium glassmorphic dark-theme stylesheet
├── panel.js            # Core parser, scanner, validator, and SVG renderer
├── test_harness.html   # Testing harness loaded with API actions for verification
├── .gitignore          # Excludes OS and editor configurations from git
└── icons/              # Logos in required sizes
    ├── icon16.png
    ├── icon48.png
    └── icon128.png
```

---

## 🛠️ Installation

1.  Clone this repository or download the source files.
2.  Open Chrome or any Chromium-based browser (Brave, Edge) and navigate to `chrome://extensions/`.
3.  Toggle **Developer mode** on in the top-right corner.
4.  Click **Load unpacked** in the top-left and select the `api-cartographer` directory.
5.  Pin the extension. Clicking the toolbar icon will open the instruction window and guide you on how to start.

---

## 🧪 Verification & Testing

To test and verify the extension's capabilities immediately:
1.  Click the toolbar extension icon and select **Open Test Harness Page** (or open `test_harness.html` directly).
2.  Press `F12` (or right-click -> `Inspect`) to open Developer Tools.
3.  Click the **API Cartographer** tab in the DevTools menu.
4.  **Static Scan:** Click **Scan Page Source** to crawl files and extract hidden route targets.
5.  **Dynamic Scan:** Click the buttons on the test page to trigger fetch requests, which will immediately appear in the extension sidebar and node graph.
6.  **Playground Replay:** Select a route, adjust inputs, and click **Send** to see the response payload.

## 📝 License

This project is licensed under the MIT License - see the LICENSE file for details.
