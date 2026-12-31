const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const os=require("node:os");
const path=require("node:path");
const {createLocalStore}=require("../desktop/local-store.cjs");

test("database backup restores only a valid Salon De Styles database",async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"salon-backup-"));
 const store=createLocalStore({userDataPath:dir});await store.init();
 const login=await store.handle({method:"POST",url:"/api/auth",body:{action:"login",pin:"1"}});
 assert.equal(login.status,200);
 const cookie=login.headers["Set-Cookie"].split(";")[0];
 const call=(body)=>store.handle({method:"POST",url:"/api/pos",body,headers:{cookie}});
 const read=()=>store.handle({method:"GET",url:"/api/pos?action=customers",headers:{cookie}});
 await call({action:"manage-customer",firstName:"Before Backup"});
 const backup=path.join(dir,"backup.sqlite");store.backupTo(backup);
 await call({action:"manage-customer",firstName:"After Backup"});
 assert.equal((await read()).body.customers.length,2);
 assert.equal(store.restoreFrom(backup).restored,true);
 assert.equal((await read()).body.customers.length,1);
 const invalid=path.join(dir,"invalid.sqlite");fs.writeFileSync(invalid,"not a database");
 assert.throws(()=>store.restoreFrom(invalid));
 fs.rmSync(dir,{recursive:true,force:true});
});
