const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const os=require("node:os");
const path=require("node:path");
const {createLocalStore}=require("../desktop/local-store.cjs");

test("stylist commission payments cannot exceed earned balance and refunds reduce future due",async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"salon-commission-pay-"));
 const store=createLocalStore({userDataPath:dir});await store.init();
 const login=await store.handle({method:"POST",url:"/api/auth",body:{action:"login",pin:"1"}});
 const cookie=login.headers["Set-Cookie"].split(";")[0];
 const call=(method,url,body={})=>store.handle({method,url,body,headers:{cookie}});
 await call("POST","/api/pos",{action:"open-cashier"});
 const category=await call("POST","/api/pos",{action:"manage-category",name:"Beauty"});
 const service=await call("POST","/api/pos",{action:"manage-service",name:"Treatment",categoryId:category.body.category.id,price:10000});
 const stylist=await call("POST","/api/pos",{action:"manage-stylist",name:"Stylist C"});
 await call("POST","/api/pos",{action:"manage-commission-rule",serviceId:service.body.service.id,stylistId:stylist.body.stylist.id,ratePercent:10,flatUgx:500});
 const order=await call("POST","/api/pos",{action:"create-order",items:[{serviceId:service.body.service.id,quantity:2,stylistId:stylist.body.stylist.id}]});
 await call("POST","/api/pos",{action:"add-payment",orderId:order.body.order.id,amount:20000,tendered:20000,method:"Cash"});
 const paid=await call("POST","/api/pos",{action:"pay-commission",stylistId:stylist.body.stylist.id,amount:1000,note:"Weekly payment"});
 assert.equal(paid.status,201);assert.equal(paid.body.dueUgx,2000);
 const tooMuch=await call("POST","/api/pos",{action:"pay-commission",stylistId:stylist.body.stylist.id,amount:2500});
 assert.equal(tooMuch.status,409);
 await call("POST","/api/pos",{action:"create-refund",orderId:order.body.order.id,amount:5000,reason:"Partial refund",method:"Cash"});
 const report=await call("GET","/api/pos?action=commissions");
 assert.equal(report.body.totals[0].due_ugx,1250);
 fs.rmSync(dir,{recursive:true,force:true});
});
