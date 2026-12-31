const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const os=require("node:os");
const path=require("node:path");
const {createLocalStore}=require("../desktop/local-store.cjs");

async function ownerFixture(){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"salon-discount-"));
 const store=createLocalStore({userDataPath:dir});await store.init();
 const login=await store.handle({method:"POST",url:"/api/auth",body:{action:"login",pin:"1"}});
 assert.equal(login.status,200);
 const cookie=login.headers["Set-Cookie"].split(";")[0];
 const call=(method,url,body={})=>store.handle({method,url,body,headers:{cookie}});
 return {dir,store,call};
}

test("administrator discount is audited and preserved through split, combine, payment and commission",async()=>{
 const f=await ownerFixture();
 await f.call("POST","/api/pos",{action:"open-cashier"});
 const category=await f.call("POST","/api/pos",{action:"manage-category",name:"Styling"});
 const service=await f.call("POST","/api/pos",{action:"manage-service",name:"Blow Dry",categoryId:category.body.category.id,price:10000});
 const stylist=await f.call("POST","/api/pos",{action:"manage-stylist",name:"Stylist One"});
 const rule=await f.call("POST","/api/pos",{action:"manage-commission-rule",serviceId:service.body.service.id,stylistId:stylist.body.stylist.id,ratePercent:10,flatUgx:0});
 assert.equal(rule.status,200);
 const order=await f.call("POST","/api/pos",{action:"create-order",items:[{serviceId:service.body.service.id,quantity:1,stylistId:stylist.body.stylist.id},{serviceId:service.body.service.id,quantity:1,stylistId:stylist.body.stylist.id}],discountUgx:2000,discountReason:"Loyalty promotion"});
 assert.equal(order.status,201);
 assert.equal(order.body.order.subtotalUgx,20000);
 assert.equal(order.body.order.discountUgx,2000);
 assert.equal(order.body.order.totalUgx,18000);

 let orders=await f.call("GET","/api/pos?action=orders");
 const original=orders.body.orders.find(x=>x.id===order.body.order.id);
 assert.equal(original.discount_ugx,2000);
 assert.equal(original.discount_reason,"Loyalty promotion");
 const split=await f.call("POST","/api/pos",{action:"split-order",orderId:original.id,itemIds:[original.items[0].id]});
 assert.equal(split.status,200);
 assert.equal(split.body.order.discount_ugx,1000);
 assert.equal(split.body.order.total_ugx,9000);
 orders=await f.call("GET","/api/pos?action=orders");
 const remaining=orders.body.orders.find(x=>x.id===original.id);
 assert.equal(remaining.discount_ugx,1000);
 assert.equal(remaining.total_ugx,9000);
 const combined=await f.call("POST","/api/pos",{action:"combine-orders",orderIds:[remaining.id,split.body.order.id]});
 assert.equal(combined.status,200);
 assert.equal(combined.body.order.discount_ugx,2000);
 assert.equal(combined.body.order.total_ugx,18000);
 const payment=await f.call("POST","/api/pos",{action:"add-payment",orderId:original.id,amount:18000,tendered:18000,method:"Cash"});
 assert.equal(payment.status,201);
 const commissions=await f.call("GET","/api/pos?action=commissions");
 assert.equal(commissions.status,200);
 assert.equal(Number(commissions.body.totals[0].earned_ugx),1800);
 const audit=await f.call("GET","/api/pos?action=audit");
 assert.ok(audit.body.events.some(x=>x.action==="ORDER_CREATED"&&x.details.discountReason==="Loyalty promotion"));
 fs.rmSync(f.dir,{recursive:true,force:true});
});

test("discounts require administrator access, a reason and a positive remaining order total",async()=>{
 const f=await ownerFixture();
 await f.call("POST","/api/pos",{action:"open-cashier"});
 const category=await f.call("POST","/api/pos",{action:"manage-category",name:"Grooming"});
 const service=await f.call("POST","/api/pos",{action:"manage-service",name:"Trim",categoryId:category.body.category.id,price:10000});
 const noReason=await f.call("POST","/api/pos",{action:"create-order",items:[{serviceId:service.body.service.id,quantity:1}],discountUgx:1000});
 assert.equal(noReason.status,400);
 const fullDiscount=await f.call("POST","/api/pos",{action:"create-order",items:[{serviceId:service.body.service.id,quantity:1}],discountUgx:10000,discountReason:"Free"});
 assert.equal(fullDiscount.status,400);
 const staff=await f.call("POST","/api/owner",{action:"create-employee",firstName:"Staff",lastName:"Cashier",role:"cashier",pin:"2",permissions:{orders:true,cashier:true}});
 assert.equal(staff.status,201);
 await f.call("POST","/api/pos",{action:"cash-movement",movementType:"closing_count",amount:0,reason:"Close test session"});
 await f.call("POST","/api/pos",{action:"close-cashier"});
 await f.call("POST","/api/auth",{action:"logout"});
 const login=await f.store.handle({method:"POST",url:"/api/auth",body:{action:"login",pin:"2"}});
 assert.equal(login.status,200);
 const cookie=login.headers["Set-Cookie"].split(";")[0];
 const cashierCall=(method,url,body={})=>f.store.handle({method,url,body,headers:{cookie}});
 await cashierCall("POST","/api/pos",{action:"open-cashier"});
 const denied=await cashierCall("POST","/api/pos",{action:"create-order",items:[{serviceId:service.body.service.id,quantity:1}],discountUgx:1000,discountReason:"Promotion"});
 assert.equal(denied.status,403);
 fs.rmSync(f.dir,{recursive:true,force:true});
});
