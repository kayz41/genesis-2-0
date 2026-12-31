const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const os=require("node:os");
const path=require("node:path");
const {createLocalStore}=require("../desktop/local-store.cjs");

test("saved customer is linked to a sale for visit history",async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"salon-customer-history-"));
 const store=createLocalStore({userDataPath:dir});await store.init();
 const login=await store.handle({method:"POST",url:"/api/auth",body:{action:"login",pin:"1"}});
 const cookie=login.headers["Set-Cookie"].split(";")[0];
 const call=(method,url,body={})=>store.handle({method,url,body,headers:{cookie}});
 await call("POST","/api/pos",{action:"open-cashier"});
 const customer=await call("POST","/api/pos",{action:"manage-customer",firstName:"Joel",lastName:"Customer"});
 const category=await call("POST","/api/pos",{action:"manage-category",name:"Cuts"});
 const service=await call("POST","/api/pos",{action:"manage-service",name:"Haircut",categoryId:category.body.category.id,price:10000});
 const order=await call("POST","/api/pos",{action:"create-order",customerId:customer.body.customer.id,items:[{serviceId:service.body.service.id,quantity:1}]});
 assert.equal(order.status,201);
 await call("POST","/api/pos",{action:"add-payment",orderId:order.body.order.id,amount:10000,tendered:10000,method:"Cash"});
 const customerHistory=await call("GET","/api/pos?action=customers");
 assert.equal(customerHistory.body.customers[0].visit_count,1);assert.equal(customerHistory.body.customers[0].total_spend,10000);
 const orders=await call("GET","/api/pos?action=orders");
 assert.equal(orders.body.orders[0].customer_id,customer.body.customer.id);
 fs.rmSync(dir,{recursive:true,force:true});
});
