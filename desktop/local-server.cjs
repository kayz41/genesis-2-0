const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const MIME = {".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8",".svg":"image/svg+xml",".png":"image/png",".jpg":"image/jpeg",".jpeg":"image/jpeg",".webp":"image/webp",".ico":"image/x-icon",".woff2":"font/woff2"};

function createLocalServer({appRoot, localStore}) {
 const root=path.resolve(appRoot);
 let server;
 server=http.createServer(async(req,res)=>{
  const requestUrl=new URL(req.url||"/","http://127.0.0.1");
  let pathname;try{pathname=decodeURIComponent(requestUrl.pathname);}catch{res.writeHead(400).end("Invalid path");return;}
  const boundPort=server.address()?.port;
  const expectedHost="127.0.0.1:"+boundPort;
  const expectedOrigin="http://"+expectedHost;
  if(req.headers.host!==expectedHost||(req.headers.origin&&req.headers.origin!==expectedOrigin)){res.writeHead(403).end("Forbidden");return;}
  res.setHeader("X-Content-Type-Options","nosniff");
  res.setHeader("Referrer-Policy","strict-origin-when-cross-origin");
  res.setHeader("Cross-Origin-Resource-Policy","same-origin");
  res.setHeader("Cache-Control","no-store");
  if(pathname.startsWith("/api/")){
   if(!["GET","POST"].includes(req.method||"GET")){res.writeHead(405).end("Method not allowed");return;}
   try{
    let body={};
    if(req.method==="POST"){
     const chunks=[];let size=0;
     for await(const chunk of req){size+=chunk.length;if(size>1024*1024){res.writeHead(413).end("Request too large");return;}chunks.push(chunk);}
     if(chunks.length){body=JSON.parse(Buffer.concat(chunks).toString("utf8"));if(!body||typeof body!=="object"||Array.isArray(body))throw new Error("Invalid JSON body");}
    }
    const headers={cookie:req.headers.cookie||"",remoteAddress:req.socket.remoteAddress||"local"};
    const out=await localStore.handle({method:req.method,url:req.url,headers,body});
    res.writeHead(out.status,{"Content-Type":"application/json; charset=utf-8",...out.headers});
    res.end(typeof out.body==="string"?out.body:JSON.stringify(out.body));
   }catch(error){res.writeHead(400,{"Content-Type":"application/json; charset=utf-8"});res.end(JSON.stringify({ok:false,error:"Invalid request"}));}
   return;
  }
  if(!["GET","HEAD"].includes(req.method||"GET")){res.writeHead(405).end("Method not allowed");return;}
  const relative=pathname==="/"?"pos.html":pathname.slice(1);
  if(relative.split("/").some(part=>!part||part==="."||part==="..") || relative.includes(String.fromCharCode(92))){res.writeHead(400).end("Invalid path");return;}
  const filePath=path.resolve(root,relative);
  if(!filePath.startsWith(root+path.sep)){res.writeHead(403).end("Forbidden");return;}
  const extension=path.extname(filePath).toLowerCase();
  if(!MIME[extension]){res.writeHead(404).end("Not found");return;}
  try{
   const stat=await fs.promises.stat(filePath);if(!stat.isFile())throw new Error("Not a file");
   res.writeHead(200,{"Content-Type":MIME[extension],"Content-Length":stat.size,"Cache-Control":"no-store"});
   if(req.method==="HEAD")res.end();else fs.createReadStream(filePath).pipe(res);
  }catch{res.writeHead(404).end("Not found");}
 });
 return server;
}
function listenLocal(server){return new Promise((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",()=>{server.removeListener("error",reject);resolve(server.address());});});}
module.exports={createLocalServer,listenLocal};
