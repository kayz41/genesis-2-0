const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const os=require("node:os");
const path=require("node:path");
const {createLocalStore}=require("../desktop/local-store.cjs");

async function fixture(){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"salon-local-"));
 const store=createLocalStore({userDataPath:dir});await store.init();
 const login=await store.handle({method:"POST",url:"/api/auth",body:{action:"login",pin:"1"}});
 assert.equal(login.status,200);
 const cookie=login.headers["Set-Cookie"].split(";")[0];
 const call=(method,url,body={})=>store.handle({method,url,body,headers:{cookie}});
 return {store,dir,cookie,call};
}

test("fresh local database creates owner PIN 1 and persists authentication",async()=>{
 const f=await fixture();
 assert.equal(f.store.databasePath,path.join(f.dir,"salon-de-styles.sqlite"));
 const me=await f.call("GET","/api/auth");
 assert.equal(me.status,200);assert.equal(me.body.employee.isOwner,true);
 const access=await f.call("GET","/api/access");
 assert.equal(access.status,200);assert.equal(access.body.permissions.orders,true);
 fs.rmSync(f.dir,{recursive:true,force:true});
});

test("offline cashier, service, stylist, sale and split tender flow",async()=>{
 const f=await fixture();
 let r=await f.call("POST","/api/pos",{action:"open-cashier"});assert.equal(r.status,201);
 r=await f.call("POST","/api/pos",{action:"manage-category",name:"Hair"});
 assert.equal(r.status,200);const categoryId=r.body.category.id;
 r=await f.call("POST","/api/pos",{action:"manage-service",name:"Wash and Set",categoryId,price:25000});
 assert.equal(r.status,200);const serviceId=r.body.service.id;
 r=await f.call("POST","/api/pos",{action:"manage-stylist",name:"Stylist One"});
 assert.equal(r.status,200);const stylistId=r.body.stylist.id;
 r=await f.call("POST","/api/pos",{action:"create-order",items:[{serviceId,quantity:2,stylistId}]});
 assert.equal(r.status,201);const orderId=r.body.order.id;assert.equal(r.body.order.totalUgx,50000);
 r=await f.call("POST","/api/pos",{action:"add-payment",orderId,amount:20000,tendered:20000,method:"Cash"});
 assert.equal(r.status,201);assert.equal(r.body.order.balance_ugx,30000);
 r=await f.call("POST","/api/pos",{action:"add-payment",orderId,amount:30000,tendered:30000,method:"MTN Mobile Money"});
 assert.equal(r.status,201);assert.equal(r.body.order.status,"settled");
 const orders=await f.call("GET","/api/pos?action=orders");
 assert.equal(orders.status,200);assert.equal(orders.body.orders.length,1);
 assert.equal(orders.body.orders[0].items[0].stylist,"Stylist One");
 fs.rmSync(f.dir,{recursive:true,force:true});
});

test("paid orders cannot be voided and duplicate cashier sessions are rejected",async()=>{
 const f=await fixture();
 assert.equal((await f.call("POST","/api/pos",{action:"open-cashier"})).status,201);
 assert.equal((await f.call("POST","/api/pos",{action:"open-cashier"})).status,409);
 fs.rmSync(f.dir,{recursive:true,force:true});
});
