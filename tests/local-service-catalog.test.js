const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const os=require("node:os");
const path=require("node:path");
const {createLocalStore}=require("../desktop/local-store.cjs");

test("Back Office service and category changes immediately appear in the POS bootstrap catalogue",async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"salon-service-sync-"));
 const store=createLocalStore({userDataPath:dir});await store.init();
 const login=await store.handle({method:"POST",url:"/api/auth",body:{action:"login",pin:"1"}});
 assert.equal(login.status,200);
 const cookie=login.headers["Set-Cookie"].split(";")[0];
 const call=(method,url,body={})=>store.handle({method,url,body,headers:{cookie}});
 try{
  const category=await call("POST","/api/pos",{action:"manage-category",name:"Hair Styling",sortOrder:2});
  assert.equal(category.status,200);
  const service=await call("POST","/api/pos",{action:"manage-service",name:"Wash and Set",categoryId:category.body.category.id,price:25000});
  assert.equal(service.status,200);

  let bootstrap=await call("GET","/api/pos?action=bootstrap");
  assert.equal(bootstrap.status,200);
  assert.deepEqual(bootstrap.body.services.map(s=>({name:s.name,price:s.price_ugx,category:s.category_name})),[
   {name:"Wash and Set",price:25000,category:"Hair Styling"}
  ]);
  assert.equal(bootstrap.body.categories.some(c=>c.id===category.body.category.id),true);

  const renamed=await call("POST","/api/pos",{action:"manage-category",id:category.body.category.id,name:"Hair & Beauty",sortOrder:1});
  assert.equal(renamed.status,200);
  const updated=await call("POST","/api/pos",{action:"manage-service",id:service.body.service.id,name:"Premium Wash and Set",categoryId:category.body.category.id,price:30000,active:true});
  assert.equal(updated.status,200);

  bootstrap=await call("GET","/api/pos?action=bootstrap");
  assert.deepEqual(bootstrap.body.services.map(s=>({id:s.id,name:s.name,price:s.price_ugx,category:s.category_name})),[
   {id:service.body.service.id,name:"Premium Wash and Set",price:30000,category:"Hair & Beauty"}
  ]);
  assert.equal(bootstrap.body.categories.find(c=>c.id===category.body.category.id).sort_order,1);

  const deactivated=await call("POST","/api/pos",{action:"manage-service",id:service.body.service.id,name:"Premium Wash and Set",categoryId:category.body.category.id,price:30000,active:false});
  assert.equal(deactivated.status,200);
  bootstrap=await call("GET","/api/pos?action=bootstrap");
  assert.equal(bootstrap.body.services.some(s=>s.id===service.body.service.id),false);
 }finally{
  fs.rmSync(dir,{recursive:true,force:true});
 }
});
