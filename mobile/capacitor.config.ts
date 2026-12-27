import type { CapacitorConfig } from "@capacitor/cli";

const APP_VERSION = process.env.READIT_APP_VERSION || "1.0.0";

function normalizeAppUrl(value: string | undefined) {
  if (!value) return null;
  try {
    const parsed = new URL(value.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

const appUrl = normalizeAppUrl(process.env.READIT_APP_URL);

const config: CapacitorConfig = {
  appId: "app.readit.mobile",
  appName: "ReadIt",
  webDir: "www",
  loggingBehavior: "debug",
  backgroundColor: "#0b0f17",
  android: {
    appendUserAgent: ` ReadItApp/${APP_VERSION} Android`,
    backgroundColor: "#0b0f17",
  },
  ios: {
    appendUserAgent: ` ReadItApp/${APP_VERSION} iOS`,
    backgroundColor: "#0b0f17",
    contentInset: "automatic",
    scrollEnabled: true,
  },
  ...(appUrl
    ? {
        server: {
          url: appUrl,
          cleartext: appUrl.startsWith("http://"),
          errorPath: "index.html",
          allowNavigation: [],
        },
      }
    : {}),
  plugins: {
    SplashScreen: {
      launchShowDuration: 1200,
      launchAutoHide: true,
      backgroundColor: "#0b0f17",
      showSpinner: false,
      androidScaleType: "CENTER_CROP",
    },
    Keyboard: {
      resize: "body",
      resizeOnFullScreen: true,
    },
  },
};

export default config;
