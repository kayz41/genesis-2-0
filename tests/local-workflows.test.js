const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const os=require("node:os");
const path=require("node:path");
const {createLocalStore}=require("../desktop/local-store.cjs");

async function signedIn(){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"salon-workflows-"));
 const store=createLocalStore({userDataPath:dir});await store.init();
 const login=await store.handle({method:"POST",url:"/api/auth",body:{action:"login",pin:"1"}});
 assert.equal(login.status,200);
 const cookie=login.headers["Set-Cookie"].split(";")[0];
 const call=(method,url,body={})=>store.handle({method,url,body,headers:{cookie}});
 return {dir,call};
}

test("local customer, inventory, appointments and timeclock workflows persist",async()=>{
 const f=await signedIn();
 const open=await f.call("POST","/api/pos",{action:"open-cashier"});assert.equal(open.status,201);
 const customer=await f.call("POST","/api/pos",{action:"manage-customer",firstName:"Amina",lastName:"N.",phone:"0700000000"});assert.equal(customer.status,200);
 const item=await f.call("POST","/api/pos",{action:"manage-inventory-item",name:"Shampoo",unit:"bottle",reorderLevel:2,costUgx:12000});assert.equal(item.status,200);
 const adjust=await f.call("POST","/api/pos",{action:"stock-adjust",itemId:item.body.item.id,quantityDelta:5,reason:"Opening stock"});assert.equal(adjust.status,200);assert.equal(adjust.body.item.quantity,5);
 const cat=await f.call("POST","/api/pos",{action:"manage-category",name:"Hair",sortOrder:0});assert.equal(cat.status,200);
 const svc=await f.call("POST","/api/pos",{action:"manage-service",name:"Wash",categoryId:cat.body.category.id,price:15000});assert.equal(svc.status,200);
 const stylist=await f.call("POST","/api/pos",{action:"manage-stylist",name:"Stylist A"});assert.equal(stylist.status,200);
 const start=new Date(Date.now()+86400000),end=new Date(start.getTime()+3600000);
 const appointment=await f.call("POST","/api/pos",{action:"manage-appointment",customerId:customer.body.customer.id,stylistId:stylist.body.stylist.id,serviceId:svc.body.service.id,startsAt:start.toISOString(),endsAt:end.toISOString()});
 assert.equal(appointment.status,200);
 const clockIn=await f.call("POST","/api/pos",{action:"timeclock",actionType:"clock-in"});assert.equal(clockIn.status,201);
 const clockOut=await f.call("POST","/api/pos",{action:"timeclock",actionType:"clock-out"});assert.equal(clockOut.status,200);
 assert.equal((await f.call("GET","/api/pos?action=customers")).body.customers.length,1);
 assert.equal((await f.call("GET","/api/pos?action=inventory")).body.items[0].quantity,5);
 assert.equal((await f.call("GET","/api/pos?action=appointments")).body.appointments.length,1);
 fs.rmSync(f.dir,{recursive:true,force:true});
});

test("local refund and payout ledgers enforce cashier session and collected-balance limits",async()=>{
 const f=await signedIn();
 await f.call("POST","/api/pos",{action:"open-cashier"});
 const cat=await f.call("POST","/api/pos",{action:"manage-category",name:"Grooming"});
 const svc=await f.call("POST","/api/pos",{action:"manage-service",name:"Beard Trim",categoryId:cat.body.category.id,price:20000});
 const order=await f.call("POST","/api/pos",{action:"create-order",items:[{serviceId:svc.body.service.id,quantity:1}]});
 assert.equal(order.status,201);
 await f.call("POST","/api/pos",{action:"add-payment",orderId:order.body.order.id,amount:20000,tendered:20000,method:"Cash"});
 const refund=await f.call("POST","/api/pos",{action:"create-refund",orderId:order.body.order.id,amount:5000,reason:"Service correction",method:"Cash"});
 assert.equal(refund.status,201);assert.equal(refund.body.remainingRefundableUgx,15000);
 const excessive=await f.call("POST","/api/pos",{action:"create-refund",orderId:order.body.order.id,amount:16000,reason:"Over limit",method:"Cash"});
 assert.equal(excessive.status,409);
 const payout=await f.call("POST","/api/pos",{action:"create-payout",amount:3000,reason:"Cleaning supplies",paidTo:"Supplier"});
 assert.equal(payout.status,201);
 const movement=await f.call("POST","/api/pos",{action:"cash-movement",movementType:"opening_float",amount:50000,reason:"Morning float"});
 assert.equal(movement.status,201);
 fs.rmSync(f.dir,{recursive:true,force:true});
});
