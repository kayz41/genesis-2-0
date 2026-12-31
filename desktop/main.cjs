const { app, BrowserWindow, ipcMain, session, shell } = require("electron");
const path = require("node:path");
const { createLocalServer, listenLocal } = require("./local-server.cjs");
const { createLocalStore } = require("./local-store.cjs");

let localServer;
let localStore;

function isTrustedUrl(rawUrl,localOrigin){try{const u=new URL(rawUrl);return u.origin===localOrigin&&u.protocol==="http:";}catch{return false;}}
function openExternal(rawUrl){try{const u=new URL(rawUrl);if(u.protocol==="https:"||u.protocol==="http:")shell.openExternal(u.toString());}catch{}}
async function createWindow(localUrl){
 const win=new BrowserWindow({width:1440,height:960,minWidth:1024,minHeight:700,show:false,title:"Salon De Styles",backgroundColor:"#0b0c0f",autoHideMenuBar:true,webPreferences:{preload:path.join(__dirname,"preload.cjs"),nodeIntegration:false,contextIsolation:true,sandbox:true,webviewTag:false,devTools:!app.isPackaged}});
 win.once("ready-to-show",()=>win.show());
 win.webContents.setWindowOpenHandler(({url})=>{openExternal(url);return {action:"deny"};});
 win.webContents.on("will-navigate",(event,url)=>{if(!isTrustedUrl(url,localUrl.origin)){event.preventDefault();openExternal(url);}});
 win.webContents.on("will-redirect",(event,url)=>{if(!isTrustedUrl(url,localUrl.origin)){event.preventDefault();openExternal(url);}});
 await win.loadURL(localUrl.toString());
}
app.whenReady().then(async()=>{
 app.setAppUserModelId("com.salondestyles.desktop");
 ipcMain.handle("genesis:version",()=>app.getVersion());
 session.defaultSession.setPermissionRequestHandler((_contents,_permission,callback)=>callback(false));
 localStore=createLocalStore({userDataPath:app.getPath("userData")});
 await localStore.init();
 localServer=createLocalServer({appRoot:app.getAppPath(),localStore});
 const address=await listenLocal(localServer);
 const localUrl=new URL("http://127.0.0.1:"+address.port+"/pos.html");
 await createWindow(localUrl);
 app.on("activate",async()=>{if(BrowserWindow.getAllWindows().length===0)await createWindow(localUrl);});
}).catch(error=>{console.error("Salon De Styles failed to start:",error);app.quit();});
app.on("before-quit",()=>{if(localServer)localServer.close();});
app.on("window-all-closed",()=>{if(process.platform!=="darwin")app.quit();});
