const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("readitDesktop", {
  openExternal: (url) => ipcRenderer.invoke("readit:open-external", url),
  retryLoad: () => ipcRenderer.invoke("readit:retry-load"),
});
