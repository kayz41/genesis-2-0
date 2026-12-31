const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const os=require("node:os");
const path=require("node:path");
const {createLocalStore}=require("../desktop/local-store.cjs");

test("administrator cannot deactivate or change the primary owner",async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"salon-owner-protection-"));
 const store=createLocalStore({userDataPath:dir});await store.init();
 const login=await store.handle({method:"POST",url:"/api/auth",body:{action:"login",pin:"1"}});
 const ownerId=login.body.employee.id,ownerCookie=login.headers["Set-Cookie"].split(";")[0];
 const ownerCall=(method,url,body={})=>store.handle({method,url,body,headers:{cookie:ownerCookie}});
 await ownerCall("POST","/api/owner",{action:"set-my-pin",pin:"2468"});
 const created=await ownerCall("POST","/api/owner",{action:"create-employee",firstName:"Manager",lastName:"One",role:"admin",pin:"2222",permissions:{}});
 assert.equal(created.status,201);
 const adminLogin=await store.handle({method:"POST",url:"/api/auth",body:{action:"login",pin:"2222"}});
 const adminCookie=adminLogin.headers["Set-Cookie"].split(";")[0];
 const adminCall=(method,url,body={})=>store.handle({method,url,body,headers:{cookie:adminCookie}});
 const result=await adminCall("POST","/api/owner",{action:"update-employee",employeeId:ownerId,active:false});
 assert.equal(result.status,403);
 fs.rmSync(dir,{recursive:true,force:true});
});
