# ReadIt Mobile (Capacitor)

Capacitor 9 wrapper for ReadIt on Android and iOS. Native projects load the
hosted ReadIt site using `READIT_APP_URL` and include local offline/error pages,
generated icons and splash screens, and the in-app update prompt.

## Setup

```bash
npm install

# Required to bake the hosted site URL into the native project config
READIT_APP_URL=https://readit-swart.vercel.app npx cap sync android
READIT_APP_URL=https://readit-swart.vercel.app npx cap sync ios
```

Android (`android/`, app ID `app.readit.mobile`, minSdk 26, compile/target SDK
37, version `1.0.0`) can be built on Windows/Linux with the Android SDK and
JDK 21. iOS (`ios/App/App.xcodeproj`, bundle ID `app.readit.mobile`, iOS 16+,
version `1.0.0`) uses Swift Package Manager and must be synced and built on
macOS with Xcode.

The wrappers append `ReadItApp/<version> Android|iOS` to the WebView user agent;
the deployed Next.js app reads that token to compare against published
`app_releases` and show an update prompt. Update `mobile/package.json`, Android
`versionName`/`versionCode`, and iOS
`MARKETING_VERSION`/`CURRENT_PROJECT_VERSION` together when releasing.

## Build

```bash
# Android debug APK (debug-signed, installable for testing)
cd android
./gradlew assembleDebug
# -> android/app/build/outputs/apk/debug/app-debug.apk

# iOS simulator build (macOS, unsigned)
cd ..
xcodebuild -project ios/App/App.xcodeproj -scheme App \
  -configuration Debug -sdk iphonesimulator \
  -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath ios/build CODE_SIGNING_ALLOWED=NO build
```

The `Build Apps` GitHub Actions workflow automates these builds and uploads
`ReadIt-Android-debug.apk` and `ReadIt-iOS-Simulator.zip`.

## Icons and splash screens

Source logo: `assets/logo.png` (transparent, 1024×1024). Regenerate native
assets with:

```bash
npx capacitor-assets generate --android --ios \
  --iconBackgroundColor "#0b0f17" --iconBackgroundColorDark "#0b0f17" \
  --splashBackgroundColor "#0b0f17" --splashBackgroundColorDark "#0b0f17" \
  --logoSplashScale 0.75
```

## Store signing

The CI Android artifact is a debug APK for testing. Google Play requires a
release keystore and signed AAB; keep the keystore and passwords in CI secrets,
never in git. App Store distribution requires an Apple Developer account,
signing certificates/provisioning profile, and an Xcode Archive upload. The CI
iOS artifact is a simulator build and is not installable on a physical iPhone.

See [`docs/APPS.md`](../docs/APPS.md) for the update system, signing checklist,
and release flow.
