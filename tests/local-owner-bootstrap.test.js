const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const os=require("node:os");
const path=require("node:path");
const {createLocalStore}=require("../desktop/local-store.cjs");

test("temporary first-run owner PIN must be changed before normal POS access",async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"salon-owner-pin-"));
 const store=createLocalStore({userDataPath:dir});await store.init();
 const login=await store.handle({method:"POST",url:"/api/auth",body:{action:"login",pin:"1"}});
 assert.equal(login.status,200);assert.equal(login.body.employee.mustChangePin,true);
 const cookie=login.headers["Set-Cookie"].split(";")[0];
 const call=(method,url,body={})=>store.handle({method,url,body,headers:{cookie}});
 const changed=await call("POST","/api/owner",{action:"set-my-pin",pin:"2468"});assert.equal(changed.status,200);
 const me=await call("GET","/api/auth");assert.equal(me.body.employee.mustChangePin,false);
 const old=await store.handle({method:"POST",url:"/api/auth",body:{action:"login",pin:"1"}});
 assert.equal(old.status,401);
 const fresh=await store.handle({method:"POST",url:"/api/auth",body:{action:"login",pin:"2468"}});
 assert.equal(fresh.status,200);
 fs.rmSync(dir,{recursive:true,force:true});
});
