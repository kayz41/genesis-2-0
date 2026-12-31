const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("genesisDesktop", Object.freeze({
  isDesktop: true,
  getVersion: () => ipcRenderer.invoke("genesis:version"),
  backupDatabase: () => ipcRenderer.invoke("genesis:backup"),
  restoreDatabase: () => ipcRenderer.invoke("genesis:restore")
}));
