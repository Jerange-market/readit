# ReadIt Desktop (Electron)

Electron wrapper for ReadIt for Windows, macOS, and Linux. It loads the hosted
ReadIt site in a sandboxed Chromium window with native menus, external-browser
link handling, an offline retry page, and the in-app update prompt.

## Development

```powershell
npm install
npm start
```

By default the app loads the deployed ReadIt site at
`https://readit-swart.vercel.app`. To point it somewhere else (for example a
local dev server), either set `READIT_APP_URL` in the environment or create
`app-config.json` (gitignored) from `app-config.example.json`:

```json
{
  "appUrl": "https://readit-swart.vercel.app",
  "updateUrl": "https://github.com/Jerange-market/readit/releases/latest"
}
```

The app appends `ReadItApp/<version> Windows|macOS|Linux` to its user agent so
the hosted site can detect the installed version and show update prompts.

## Packaging

```powershell
# Writes app-config.json from READIT_APP_URL (and optional READIT_UPDATE_URL)
$env:READIT_APP_URL = "https://readit-swart.vercel.app"
npm run config

npm run dist:win   # Windows NSIS installer -> release/ReadIt-Setup-1.0.0.exe
npm run dist:mac   # macOS x64 + arm64 DMG/ZIP (run on macOS)
npm run dist:linux # Linux AppImage + DEB (run on Linux)
```

Outputs go to `desktop/release/`.

- **Windows:** unsigned installers work for testing but may trigger SmartScreen.
  Configure a code-signing certificate for public distribution.
- **macOS:** the produced app is unsigned unless Developer ID credentials are
  configured. Sign and notarize before public distribution.
- **Linux:** produces AppImage and DEB packages; no signing required for local
  use.

The `Build Apps` GitHub Actions workflow runs all three platforms when
`READIT_APP_URL` is configured as a repository variable. See
[`docs/APPS.md`](../docs/APPS.md) for the update system and store/signing
checklist.

## Release version

Update `version` in `desktop/package.json` and match it with the root web
version and mobile version for each release. The `Check for Updates` menu item
opens `app-config.json`’s `updateUrl` (or the GitHub releases page by default).
