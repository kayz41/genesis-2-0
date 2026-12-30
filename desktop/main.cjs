const { app, BrowserWindow, ipcMain, session, shell } = require("electron");
const path = require("node:path");
const { createLocalServer, listenLocal } = require("./local-server.cjs");

const BACKEND_URL = process.env.GENESIS_APP_URL || "https://genesis-preview-xi.vercel.app";
const backendOrigin = new URL(BACKEND_URL).origin;
let localServer;

function isTrustedUrl(rawUrl, localOrigin) {
  try {
    const url = new URL(rawUrl);
    return url.origin === localOrigin && url.protocol === "http:";
  } catch {
    return false;
  }
}

function openExternal(rawUrl) {
  try {
    const url = new URL(rawUrl);
    if (url.protocol === "https:" || url.protocol === "http:") {
      shell.openExternal(url.toString());
    }
  } catch {
    // Ignore malformed or unsupported URLs.
  }
}

async function createWindow(localUrl) {
  const win = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 1024,
    minHeight: 700,
    show: false,
    title: "Project Genesis",
    backgroundColor: "#0b0c0f",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webviewTag: false,
      devTools: !app.isPackaged
    }
  });

  win.once("ready-to-show", () => win.show());
  win.webContents.setWindowOpenHandler(({ url }) => {
    openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event, url) => {
    if (!isTrustedUrl(url, localUrl.origin)) {
      event.preventDefault();
      openExternal(url);
    }
  });
  win.webContents.on("will-redirect", (event, url) => {
    if (!isTrustedUrl(url, localUrl.origin)) {
      event.preventDefault();
      openExternal(url);
    }
  });

  await win.loadURL(localUrl.toString());
}

app.whenReady().then(async () => {
  app.setAppUserModelId("com.projectgenesis.desktop");
  ipcMain.handle("genesis:version", () => app.getVersion());
  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false));

  localServer = createLocalServer({
    appRoot: app.getAppPath(),
    backendOrigin
  });
  const address = await listenLocal(localServer);
  const localUrl = new URL(`http://127.0.0.1:${address.port}/pos.html`);
  await createWindow(localUrl);

  app.on("activate", async () => {
    if (BrowserWindow.getAllWindows().length === 0) await createWindow(localUrl);
  });
}).catch(error => {
  console.error("Project Genesis failed to start:", error);
  app.quit();
});

app.on("before-quit", () => {
  if (localServer) localServer.close();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
