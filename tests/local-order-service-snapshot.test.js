const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const os=require("node:os");
const path=require("node:path");
const {createLocalStore}=require("../desktop/local-store.cjs");

test("existing orders retain service name and price snapshots after Back Office edits",async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"salon-order-snapshot-"));
 const store=createLocalStore({userDataPath:dir});await store.init();
 const login=await store.handle({method:"POST",url:"/api/auth",body:{action:"login",pin:"1"}});
 assert.equal(login.status,200);
 const cookie=login.headers["Set-Cookie"].split(";")[0];
 const call=(method,url,body={})=>store.handle({method,url,body,headers:{cookie}});
 try{
  assert.equal((await call("POST","/api/pos",{action:"open-cashier"})).status,201);
  const category=await call("POST","/api/pos",{action:"manage-category",name:"Hair"});
  assert.equal(category.status,200);
  const service=await call("POST","/api/pos",{action:"manage-service",name:"Classic Wash",categoryId:category.body.category.id,price:10000});
  assert.equal(service.status,200);
  const order=await call("POST","/api/pos",{action:"create-order",items:[{serviceId:service.body.service.id,quantity:2}]});
  assert.equal(order.status,201);
  assert.equal(order.body.order.totalUgx,20000);

  const edited=await call("POST","/api/pos",{action:"manage-service",id:service.body.service.id,name:"Premium Wash",categoryId:category.body.category.id,price:18000,active:true});
  assert.equal(edited.status,200);
  const current=await call("GET","/api/pos?action=bootstrap");
  assert.equal(current.body.services.find(s=>s.id===service.body.service.id).name,"Premium Wash");
  assert.equal(current.body.services.find(s=>s.id===service.body.service.id).price_ugx,18000);

  const history=await call("GET","/api/pos?action=orders");
  const saved=history.body.orders.find(o=>o.id===order.body.order.id);
  assert.equal(saved.total_ugx,20000);
  assert.equal(saved.items[0].service,"Classic Wash");
  assert.equal(saved.items[0].lineTotal,20000);
 }finally{
  fs.rmSync(dir,{recursive:true,force:true});
 }
});
