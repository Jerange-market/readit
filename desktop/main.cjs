const fs = require("node:fs");
const path = require("node:path");
const { app, BrowserWindow, Menu, shell, ipcMain, session, dialog, nativeTheme } = require("electron");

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

function sendMenuAction(action) {
  if (!action || typeof action !== "object") return;
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.webContents.send("readit:menu-action", action);
  if (!mainWindow.isVisible()) mainWindow.show();
  mainWindow.focus();
}

function navigateAction(label, pathName, accelerator) {
  return {
    label,
    accelerator,
    click: () => sendMenuAction({ type: "navigate", path: pathName }),
  };
}

function reloadAppAction() {
  showingOfflinePage = false;
  void loadApp();
}

function showAboutDialog() {
  const options = {
    type: "info",
    title: `About ${APP_NAME}`,
    message: `${APP_NAME} ${app.getVersion()}`,
    detail: `Read books and discover stories from ReadIt creators.\n\nPlatform: ${platformUserAgentLabel()}\nCopyright © 2026 ReadIt`,
    buttons: ["OK"],
    defaultId: 0,
    noLink: true,
  };
  if (mainWindow) void dialog.showMessageBox(mainWindow, options);
  else void dialog.showMessageBox(options);
}

function buildMenu() {
  const isMac = process.platform === "darwin";
  const isWindows = process.platform === "win32";
  const mod = "CmdOrCtrl";

  const appMenu = isMac
    ? [{
        label: APP_NAME,
        submenu: [
          { role: "about" },
          { type: "separator" },
          {
            label: "Settings…",
            accelerator: "Command+,",
            click: () => sendMenuAction({ type: "navigate", path: "/settings" }),
          },
          { type: "separator" },
          { role: "services" },
          { type: "separator" },
          { role: "hide" },
          { role: "hideOthers" },
          { role: "unhide" },
          { type: "separator" },
          { role: "quit" },
        ],
      }]
    : [];

  const fileMenu = {
    label: "File",
    submenu: isMac
      ? [
          { role: "close" },
          { type: "separator" },
          navigateAction("New Story", "/studio", `${mod}+N`),
          navigateAction("Publish a Book", "/upload", `${mod}+Shift+O`),
        ]
      : [
          navigateAction("New Story", "/studio", `${mod}+N`),
          navigateAction("Publish a Book", "/upload", `${mod}+Shift+O`),
          { type: "separator" },
          { role: "close" },
          { role: "quit" },
        ],
  };

  const editMenu = {
    label: "Edit",
    submenu: [
      { role: "undo" },
      { role: "redo" },
      { type: "separator" },
      { role: "cut" },
      { role: "copy" },
      { role: "paste" },
      ...(isMac ? [{ role: "pasteAndMatchStyle" }] : [{ role: "delete" }]),
      { role: "selectAll" },
      ...(isMac
        ? [
            { type: "separator" },
            {
              label: "Speech",
              submenu: [{ role: "startSpeaking" }, { role: "stopSpeaking" }],
            },
          ]
        : []),
    ],
  };

  const viewMenu = {
    label: "View",
    submenu: [
      {
        label: "Reload App",
        accelerator: `${mod}+R`,
        click: reloadAppAction,
      },
      {
        label: "Toggle Sidebar",
        accelerator: `${mod}+B`,
        click: () => sendMenuAction({ type: "toggle-sidebar" }),
      },
      { type: "separator" },
      { role: "resetZoom" },
      { role: "zoomIn" },
      { role: "zoomOut" },
      { type: "separator" },
      { role: "togglefullscreen" },
      ...(!app.isPackaged
        ? [{ type: "separator" }, { role: "toggleDevTools" }]
        : []),
    ],
  };

  const navigateMenu = {
    label: isMac ? "Navigate" : "Go",
    submenu: [
      {
        label: "Back",
        accelerator: isMac ? "Command+[" : isWindows ? "Alt+Left" : "Alt+Left",
        click: () => sendMenuAction({ type: "back" }),
      },
      {
        label: "Forward",
        accelerator: isMac ? "Command+]" : "Alt+Right",
        click: () => sendMenuAction({ type: "forward" }),
      },
      { type: "separator" },
      navigateAction("Discover", "/fyp", `${mod}+1`),
      navigateAction("Search", "/search", `${mod}+2`),
      navigateAction("My Library", "/me", `${mod}+3`),
      navigateAction("Writing Studio", "/studio", `${mod}+4`),
      navigateAction("Notifications", "/notifications", `${mod}+5`),
      navigateAction("Settings", "/settings", isMac ? undefined : `${mod}+,`),
    ],
  };

  const windowMenu = {
    label: "Window",
    submenu: [
      { role: "minimize" },
      { role: "zoom" },
      ...(isMac
        ? [{ type: "separator" }, { role: "front" }]
        : [{ label: "Close", role: "close" }]),
    ],
  };

  const helpMenu = {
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
      { type: "separator" },
      isMac
        ? { label: "ReadIt Help", click: () => openExternal(config.appUrl) }
        : { label: `About ${APP_NAME}`, click: showAboutDialog },
    ],
  };

  const template = [
    ...appMenu,
    fileMenu,
    editMenu,
    viewMenu,
    navigateMenu,
    ...(isMac ? [windowMenu] : []),
    helpMenu,
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  const isMac = process.platform === "darwin";
  const isWindows = process.platform === "win32";
  const backgroundColor = isWindows ? "#111318" : isMac ? "#0a0c11" : "#0f1115";
  const windowOptions = {
    width: isWindows ? 1380 : 1320,
    height: isWindows ? 900 : 860,
    minWidth: isWindows ? 1000 : 960,
    minHeight: isWindows ? 680 : 640,
    title: APP_NAME,
    backgroundColor,
    show: false,
    autoHideMenuBar: isWindows,
    icon: process.platform === "linux" ? path.join(__dirname, "build", "icon.png") : undefined,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
    },
  };

  if (isWindows) {
    windowOptions.titleBarStyle = "hidden";
    windowOptions.titleBarOverlay = {
      color: "#101419",
      symbolColor: "#cbd5e1",
      height: 40,
    };
  } else if (isMac) {
    windowOptions.titleBarStyle = "hiddenInset";
    windowOptions.trafficLightPosition = { x: 18, y: 16 };
  }

  mainWindow = new BrowserWindow(windowOptions);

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
    if (params.misspelledWord) {
      for (const suggestion of params.dictionarySuggestions.slice(0, 5)) {
        items.push({
          label: suggestion,
          click: () => mainWindow?.webContents.replaceMisspelling(suggestion),
        });
      }
      if (params.dictionarySuggestions.length > 0) items.push({ type: "separator" });
    }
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
        items.push({ label: "Open Link in Browser", click: () => openExternal(link) });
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

ipcMain.on("readit:runtime-info", (event) => {
  event.returnValue = {
    version: app.getVersion(),
    platform: process.platform,
  };
});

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
    nativeTheme.themeSource = "dark";
    if (process.platform === "win32") app.setAppUserModelId("app.readit.desktop");
    app.setAboutPanelOptions({
      applicationName: APP_NAME,
      applicationSubtitle: "Read books. Discover stories.",
      applicationVersion: app.getVersion(),
      version: app.getVersion(),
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
