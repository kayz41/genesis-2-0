const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const os=require("node:os");
const path=require("node:path");
const {createLocalStore}=require("../desktop/local-store.cjs");

test("retail product sale deducts stock and unpaid void restores it",async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"salon-products-"));
 const store=createLocalStore({userDataPath:dir});await store.init();
 const login=await store.handle({method:"POST",url:"/api/auth",body:{action:"login",pin:"1"}});
 const cookie=login.headers["Set-Cookie"].split(";")[0];
 const call=(method,url,body={})=>store.handle({method,url,body,headers:{cookie}});
 await call("POST","/api/pos",{action:"open-cashier"});
 const product=await call("POST","/api/pos",{action:"manage-product",name:"Hair Oil",sku:"HO-01",priceUgx:12000,costUgx:7000,initialQuantity:3,reorderLevel:1});
 assert.equal(product.status,200);assert.equal(product.body.product.quantity,3);
 const first=await call("POST","/api/pos",{action:"create-order",items:[{productId:product.body.product.id,quantity:2}]});
 assert.equal(first.status,201);
 let inventory=await call("GET","/api/pos?action=inventory");
 assert.equal(inventory.body.products[0].quantity,1);
 await call("POST","/api/pos",{action:"void-order",orderId:first.body.order.id,reason:"Customer cancelled"});
 inventory=await call("GET","/api/pos?action=inventory");
 assert.equal(inventory.body.products[0].quantity,3);
 const second=await call("POST","/api/pos",{action:"create-order",items:[{productId:product.body.product.id,quantity:2}]});
 assert.equal(second.status,201);
 const oversell=await call("POST","/api/pos",{action:"create-order",items:[{productId:product.body.product.id,quantity:2}]});
 assert.equal(oversell.status,409);
 fs.rmSync(dir,{recursive:true,force:true});
});
