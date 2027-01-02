const { app, BrowserWindow, ipcMain, session, shell, dialog } = require("electron");
const path = require("node:path");
const { createLocalServer, listenLocal } = require("./local-server.cjs");
const { createLocalStore } = require("./local-store.cjs");

let localServer;
let localStore;

function isTrustedUrl(rawUrl,localOrigin){try{const u=new URL(rawUrl);return u.origin===localOrigin&&u.protocol==="http:";}catch{return false;}}
function openExternal(rawUrl){try{const u=new URL(rawUrl);if(u.protocol==="https:"||u.protocol==="http:")shell.openExternal(u.toString());}catch{}}
async function createWindow(localUrl){
 const win=new BrowserWindow({width:1440,height:960,minWidth:1024,minHeight:700,show:false,title:"Salon De Styles",icon:path.join(__dirname,"assets","salon-de-styles.ico"),backgroundColor:"#0F1F4D",autoHideMenuBar:true,webPreferences:{preload:path.join(__dirname,"preload.cjs"),nodeIntegration:false,contextIsolation:true,sandbox:true,webviewTag:false,devTools:!app.isPackaged}});
 win.once("ready-to-show",()=>win.show());
 win.webContents.setWindowOpenHandler(({url})=>{openExternal(url);return {action:"deny"};});
 win.webContents.on("will-navigate",(event,url)=>{if(!isTrustedUrl(url,localUrl.origin)){event.preventDefault();openExternal(url);}});
 win.webContents.on("will-redirect",(event,url)=>{if(!isTrustedUrl(url,localUrl.origin)){event.preventDefault();openExternal(url);}});
 await win.loadURL(localUrl.toString());
}
app.whenReady().then(async()=>{
 app.setAppUserModelId("com.salondestyles.desktop");
 ipcMain.handle("genesis:version",()=>app.getVersion());
 ipcMain.handle("genesis:backup",async()=>{
  const choice=await dialog.showSaveDialog(BrowserWindow.getFocusedWindow(),{title:"Back up Salon De Styles data",defaultPath:path.join(app.getPath("documents"),"Salon-De-Styles-Backup-"+new Date().toISOString().slice(0,10)+".sqlite"),filters:[{name:"SQLite database backup",extensions:["sqlite"]}]});
  if(choice.canceled||!choice.filePath)return {canceled:true};
  return localStore.backupTo(choice.filePath);
 });
 ipcMain.handle("genesis:restore",async()=>{
  const choice=await dialog.showOpenDialog(BrowserWindow.getFocusedWindow(),{title:"Restore Salon De Styles backup",properties:["openFile"],filters:[{name:"SQLite database backup",extensions:["sqlite","db"]}]});
  if(choice.canceled||!choice.filePaths?.[0])return {canceled:true};
  const confirm=await dialog.showMessageBox(BrowserWindow.getFocusedWindow(),{type:"warning",buttons:["Cancel","Restore backup"],defaultId:0,cancelId:0,message:"Restore this backup? Current local data will be replaced.",detail:"Make a backup of the current database first. The app will reload after a successful restore."});
  if(confirm.response!==1)return {canceled:true};
  const restored=localStore.restoreFrom(choice.filePaths[0]);
  BrowserWindow.getFocusedWindow()?.webContents.reload();
  return restored;
 });
 session.defaultSession.setPermissionRequestHandler((_contents,_permission,callback)=>callback(false));
 localStore=createLocalStore({userDataPath:app.getPath("userData")});
 await localStore.init();
 localServer=createLocalServer({appRoot:app.getAppPath(),localStore});
 const address=await listenLocal(localServer);
 const localUrl=new URL("http://127.0.0.1:"+address.port+"/pos.html");
 await createWindow(localUrl);
 app.on("activate",async()=>{if(BrowserWindow.getAllWindows().length===0)await createWindow(localUrl);});
}).catch(error=>{console.error("Salon De Styles failed to start:",error);dialog.showErrorBox("Salon De Styles could not start",String(error?.message||error));app.quit();});
app.on("before-quit",()=>{if(localServer)localServer.close();});
app.on("window-all-closed",()=>{if(process.platform!=="darwin")app.quit();});
