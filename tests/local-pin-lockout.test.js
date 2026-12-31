const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const os=require("node:os");
const path=require("node:path");
const {createLocalStore}=require("../desktop/local-store.cjs");

test("five incorrect local PIN attempts temporarily lock authentication",async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"salon-pin-lock-"));
 const store=createLocalStore({userDataPath:dir});await store.init();
 for(let i=0;i<5;i++){
  const r=await store.handle({method:"POST",url:"/api/auth",headers:{remoteAddress:"127.0.0.1"},body:{action:"login",pin:"9999"}});
  assert.equal(r.status,401);
 }
 const locked=await store.handle({method:"POST",url:"/api/auth",headers:{remoteAddress:"127.0.0.1"},body:{action:"login",pin:"1"}});
 assert.equal(locked.status,429);
 fs.rmSync(dir,{recursive:true,force:true});
});
