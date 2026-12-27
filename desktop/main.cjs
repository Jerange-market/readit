const fs = require("node:fs");
const path = require("node:path");
const { app, BrowserWindow, Menu, shell, ipcMain, session } = require("electron");

const APP_NAME = "ReadIt";
const DEFAULT_APP_URL = "https://readit-swart.vercel.app";
const DEFAULT_UPDATE_URL = "https://github.com/Jerange-market/readit/releases/latest";

function readConfig() {
  let fileConfig = {};
  try {
    const raw = fs.readFileSync(path.join(__dirname, "app-config.json"), "utf8");
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") fileConfig = parsed;
  } catch {
    fileConfig = {};
  }

  const rawAppUrl = process.env.READIT_APP_URL || fileConfig.appUrl || DEFAULT_APP_URL;
  const rawUpdateUrl = process.env.READIT_UPDATE_URL || fileConfig.updateUrl || DEFAULT_UPDATE_URL;

  let appUrl = DEFAULT_APP_URL;
  let updateUrl = DEFAULT_UPDATE_URL;
  try {
    const parsed = new URL(rawAppUrl);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") appUrl = parsed.toString();
  } catch {
    appUrl = DEFAULT_APP_URL;
  }
  try {
    const parsed = new URL(rawUpdateUrl);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") updateUrl = parsed.toString();
  } catch {
    updateUrl = DEFAULT_UPDATE_URL;
  }

  return { appUrl, updateUrl };
}

const config = readConfig();
const appOrigin = new URL(config.appUrl).origin;

function platformKey() {
  if (process.platform === "win32") return "windows";
  if (process.platform === "darwin") return "macos";
  return "linux";
}

function platformUserAgentLabel() {
  if (process.platform === "win32") return "Windows";
  if (process.platform === "darwin") return "macOS";
  return "Linux";
}

function parseExternalUrl(value) {
  try {
    const parsed = new URL(String(value));
    if (parsed.protocol === "http:" || parsed.protocol === "https:") return parsed.toString();
  } catch {
    return null;
  }
  return null;
}

function openExternal(value) {
  const target = parseExternalUrl(value);
  if (target) void shell.openExternal(target);
}

let mainWindow = null;
let showingOfflinePage = false;
let loadingApp = false;

function showOfflinePage() {
  if (!mainWindow || showingOfflinePage) return;
  showingOfflinePage = true;
  loadingApp = false;
  void mainWindow.loadFile(path.join(__dirname, "offline.html"));
}

async function loadApp() {
  if (!mainWindow) return;
  showingOfflinePage = false;
  loadingApp = true;
  try {
    await mainWindow.loadURL(config.appUrl);
  } catch {
    if (mainWindow) showOfflinePage();
  } finally {
    loadingApp = false;
  }
}

function buildMenu() {
  const isMac = process.platform === "darwin";
  const template = [
    ...(isMac
      ? [{
          label: APP_NAME,
          submenu: [
            { role: "about" },
            { type: "separator" },
            { role: "hide" },
            { role: "hideOthers" },
            { role: "unhide" },
            { type: "separator" },
            { role: "quit" },
          ],
        }]
      : []),
    {
      label: "File",
      submenu: isMac ? [{ role: "close" }] : [{ role: "quit" }],
    },
    {
      label: "Edit",
      submenu: [
        { role: "undo" },
        { role: "redo" },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "selectAll" },
      ],
    },
    {
      label: "View",
      submenu: [
        { role: "reload" },
        { role: "forceReload" },
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" },
      ],
    },
    {
      label: "Help",
      submenu: [
        {
          label: "Check for Updates",
          click: () => openExternal(config.updateUrl),
        },
        {
          label: "Open ReadIt in Browser",
          click: () => openExternal(config.appUrl),
        },
        ...(isMac ? [] : [{ type: "separator" }, { role: "about" }]),
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 980,
    minHeight: 640,
    title: APP_NAME,
    backgroundColor: "#0b0f17",
    show: false,
    icon: process.platform === "linux" ? path.join(__dirname, "build", "icon.png") : undefined,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
    },
  });

  mainWindow.once("ready-to-show", () => {
    mainWindow?.show();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    openExternal(url);
    return { action: "deny" };
  });

  mainWindow.webContents.on("will-navigate", (event, url) => {
    const target = parseExternalUrl(url);
    if (!target) {
      event.preventDefault();
      return;
    }
    if (new URL(target).origin !== appOrigin) {
      event.preventDefault();
      openExternal(target);
    }
  });

  mainWindow.webContents.on("will-attach-webview", (event) => {
    event.preventDefault();
  });

  mainWindow.webContents.on("did-fail-load", (_event, errorCode, _description, validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === -3) return;
    if (validatedURL.startsWith("file://")) return;
    if (loadingApp || !showingOfflinePage) showOfflinePage();
  });

  mainWindow.webContents.on("context-menu", (_event, params) => {
    const items = [];
    if (params.isEditable) {
      items.push(
        { role: "cut", enabled: params.editFlags.canCut },
        { role: "copy", enabled: params.editFlags.canCopy },
        { role: "paste", enabled: params.editFlags.canPaste },
        { role: "selectAll", enabled: params.editFlags.canSelectAll },
      );
    } else if (params.selectionText) {
      items.push({ role: "copy" });
    }
    if (params.linkURL) {
      const link = parseExternalUrl(params.linkURL);
      if (link) {
        if (items.length > 0) items.push({ type: "separator" });
        items.push({ label: "Open link in browser", click: () => openExternal(link) });
      }
    }
    if (items.length > 0) {
      Menu.buildFromTemplate(items).popup({ window: mainWindow ?? undefined });
    }
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  void loadApp();
}

ipcMain.handle("readit:open-external", (_event, url) => {
  openExternal(url);
});

ipcMain.handle("readit:retry-load", async () => {
  await loadApp();
});

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.whenReady().then(() => {
    if (process.platform === "win32") app.setAppUserModelId("app.readit.desktop");
    app.setAboutPanelOptions({
      applicationName: APP_NAME,
      applicationVersion: app.getVersion(),
      copyright: "Copyright © 2026 ReadIt",
    });
    app.userAgentFallback = `${app.userAgentFallback} ReadItApp/${app.getVersion()} ${platformUserAgentLabel()}`;

    session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
      const allowed = new Set(["notifications", "fullscreen", "clipboard-sanitized-write"]);
      callback(allowed.has(permission));
    });

    buildMenu();
    createWindow();

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
}
