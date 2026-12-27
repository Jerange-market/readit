# ReadIt desktop and mobile apps

ReadIt ships as installable apps around the hosted Next.js site:

- **Desktop (Windows, macOS, Linux):** Electron app in `desktop/`, packaged with
  `electron-builder` as an NSIS installer, DMG/ZIP, AppImage, and DEB.
- **Mobile (iOS, Android):** Capacitor app in `mobile/`, created from the
  generated native Android and iOS projects.

Both wrappers load the deployed ReadIt site with the system WebView. Keep the
Supabase service-role key and other server secrets on the web deployment; the
desktop and mobile packages do not embed Supabase credentials.

## Required one-time setup

1. **Apply the app updates migration** in the Supabase SQL Editor:

   ```sql
   -- File: supabase/migrations/202612250001_app_releases.sql
   ```

   It adds the `app_releases` table and administrator-only RLS policies used by
   `/admin/updates` and the in-app update prompt.

2. **Deploy the web app** and note its public HTTPS URL (for example
   `https://readit-swart.vercel.app`). Set it as the GitHub Actions repository
   variable `READIT_APP_URL` under **Settings → Secrets and variables → Actions
   → Variables**. Optionally set `READIT_UPDATE_URL` to the page that should
   open when a user taps the desktop “Check for Updates” menu item; it defaults
   to `https://github.com/Jerange-market/readit/releases/latest`.

3. **Build the apps** with the `Build Apps` GitHub Actions workflow
   (`.github/workflows/apps.yml`, also triggered by `app-v*` tags) or locally
   with the commands below.

## How in-app update prompts work

The web, desktop, and mobile builds include an `AppUpdateNotice` component
(`app/components/AppUpdateNotice.tsx`) that checks `app_releases` on load, when
the app regains focus, and every five minutes. A prompt appears only when a
published release has a version newer than the running build.

- **Admin page:** `/admin/updates` (also linked from the navigation drawer for
  administrators). Create a draft or publish a release with:
  - semantic version (for example `1.0.1`);
  - short title and “What’s new” notes;
  - platform target (`All apps`, `Web`, `Windows`, `macOS`, `Linux`, `iOS`, or
    `Android`);
  - optional download/store link for installed apps;
  - important/required flag (hides the dismiss buttons).
- **Web:** the prompt offers **Reload to update**. The browser bundle’s version
  comes from the root `package.json` version. Bump that version and deploy the
  matching web build before publishing a release row with the same number.
- **Desktop and mobile:** the wrappers append a
  `ReadItApp/<version> <platform>` token to the user agent. The prompt’s
  **Update** button opens the release’s `download_url` in the system browser,
  falling back to the ReadIt releases page. Dismissed optional releases are
  remembered in `localStorage`; required releases keep prompting until the
  installed version catches up.

Version numbers live in three places and should match for a release:

- Web: root `package.json` (`version`)
- Desktop: `desktop/package.json` (`version`)
- Mobile: `mobile/package.json` (`version`), Android
  `versionName`/`versionCode`, and iOS `MARKETING_VERSION`/`CURRENT_PROJECT_VERSION`

Recommended release order: bump the versions, build and distribute the native
apps, deploy the web build, then publish the matching version on
`/admin/updates`.

## Desktop app

See [`desktop/README.md`](../desktop/README.md) for details.

```powershell
cd desktop
npm install
# Optional local override; app-config.json is gitignored
# { "appUrl": "http://localhost:3000", "updateUrl": "..." }
npm start

# Package with the deployed URL written into app-config.json
$env:READIT_APP_URL = "https://readit-swart.vercel.app"
npm run config
npm run dist:win   # release/ReadIt-Setup-1.0.0.exe
npm run dist:mac   # run on macOS: DMG + ZIP
npm run dist:linux # run on Linux: AppImage + DEB
```

The Electron main process uses `contextIsolation`, a sandboxed preload bridge,
single-instance locking, an offline retry page, an Edit/View/Help menu, context
menu copy/paste actions, and sends external links to the system browser. The
Help → **Check for Updates** menu item opens `updateUrl`.

## Mobile app

See [`mobile/README.md`](../mobile/README.md) for details.

```bash
cd mobile
npm install
READIT_APP_URL=https://readit-swart.vercel.app npx cap sync android
READIT_APP_URL=https://readit-swart.vercel.app npx cap sync ios
```

- Android project: `mobile/android/` (application ID `app.readit.mobile`,
  minSdk 26, compile/target SDK 37, version `1.0.0`).
- iOS project: `mobile/ios/App/App.xcodeproj` (bundle ID `app.readit.mobile`,
  iOS 16+, version `1.0.0`). Capacitor 9 uses Swift Package Manager; run
  `npx cap sync ios` on macOS so plugin symlinks and `Package.swift` resolve.
- Brand assets: `mobile/assets/logo.png`; regenerate native icons and splash
  screens with:

  ```bash
  npx capacitor-assets generate --android --ios \
    --iconBackgroundColor "#0b0f17" --iconBackgroundColorDark "#0b0f17" \
    --splashBackgroundColor "#0b0f17" --splashBackgroundColorDark "#0b0f17" \
    --logoSplashScale 0.75
  ```

Capacitor config sets dark native backgrounds, a status bar/launch theme, and
the user-agent version token. Android includes a dark theme and disabled
backups; iOS includes light status bar content, dark launch screen, and
`ITSAppUsesNonExemptEncryption=false`.

## GitHub Actions builds

`.github/workflows/apps.yml` has five outputs:

| Artifact | Runner | Notes |
| --- | --- | --- |
| `readit-windows` | `windows-latest` | NSIS `ReadIt-Setup-1.0.0.exe`, unsigned |
| `readit-macos` | `macos-latest` | x64 + arm64 DMG/ZIP, unsigned |
| `readit-linux` | `ubuntu-latest` | AppImage + DEB |
| `readit-android` | `ubuntu-latest` | `ReadIt-Android-debug.apk` (debug-signed, installable for testing) |
| `readit-ios-simulator` | `macos-latest` | zipped simulator `.app`; proves the build compiles |

The workflow reads `vars.READIT_APP_URL` and fails early with a clear message
if it is unset. It does not store signing secrets in the repository.

## Signing and store distribution

The CI artifacts are suitable for testing and direct sideloading. Public store
distribution still requires owner accounts and credentials:

- **Android / Google Play:** create an upload keystore, then configure release
  signing in `mobile/android/app/build.gradle` (or CI secrets) before building a
  signed AAB for Play Console.
- **iOS / App Store:** an Apple Developer Program membership, an App Store
  distribution certificate, provisioning profile, and App Store Connect app
  record. Run `npx cap sync ios`, open `mobile/ios/App/App.xcodeproj` in Xcode,
  set the signing team, then archive and upload. The CI simulator ZIP cannot be
  installed on a physical iPhone.
- **macOS:** Developer ID signing and notarization are required to avoid
  Gatekeeper warnings. Set `CSC_IDENTITY_AUTO_DISCOVERY` and signing secrets in
  CI or sign locally on a Mac.
- **Windows:** code signing is optional but reduces SmartScreen warnings. Add a
  code-signing certificate in CI or via electron-builder’s `CSC_LINK` /
  `CSC_KEY_PASSWORD` environment variables.

Never commit keystores, certificates, provisioning profiles, or passwords.
