const { contextBridge, ipcRenderer } = require("electron");

let runtime = { version: "", platform: process.platform };
try {
  const info = ipcRenderer.sendSync("readit:runtime-info");
  if (info && typeof info === "object") {
    runtime = {
      version: typeof info.version === "string" ? info.version : "",
      platform: typeof info.platform === "string" ? info.platform : process.platform,
    };
  }
} catch {
  // The hosted bundle also detects native builds from the user-agent token.
}

contextBridge.exposeInMainWorld("readitDesktop", {
  version: runtime.version,
  platform: runtime.platform,
  openExternal: (url) => ipcRenderer.invoke("readit:open-external", url),
  retryLoad: () => ipcRenderer.invoke("readit:retry-load"),
  onMenuAction: (callback) => {
    if (typeof callback !== "function") return () => undefined;
    const listener = (_event, action) => {
      if (action && typeof action === "object") callback(action);
    };
    ipcRenderer.on("readit:menu-action", listener);
    return () => ipcRenderer.removeListener("readit:menu-action", listener);
  },
});
