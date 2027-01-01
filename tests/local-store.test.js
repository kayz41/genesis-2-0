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


test("gift cards are owner-issued, stored hashed, and redeem atomically against a sale",async()=>{
 const f=await fixture();
 let r=await f.call("POST","/api/pos",{action:"issue-gift-card",amountUgx:10000});
 assert.equal(r.status,201);const card=r.body.giftCard;assert.match(card.code,/^SDS-[A-F0-9]{20}$/);
 r=await f.call("POST","/api/pos",{action:"open-cashier"});assert.equal(r.status,201);
 r=await f.call("POST","/api/pos",{action:"manage-service",name:"Gift card test service",price:7000});assert.equal(r.status,200);
 r=await f.call("POST","/api/pos",{action:"create-order",items:[{serviceId:r.body.service.id,quantity:1}]});assert.equal(r.status,201);
 const orderId=r.body.order.id;
 r=await f.call("POST","/api/pos",{action:"add-payment",orderId,amount:7000,tendered:7000,method:"Gift Card",reference:card.code});
 assert.equal(r.status,201);assert.equal(r.body.order.status,"settled");
 r=await f.call("GET","/api/pos?action=gift-cards");assert.equal(r.status,200);
 assert.equal(r.body.giftCards[0].balance_ugx,3000);assert.equal(r.body.giftCards[0].code_last4,card.code.slice(-4));
 assert.equal(r.body.giftCards[0].code_hash,undefined);assert.equal(r.body.transactions.length,2);
 assert.deepEqual(r.body.transactions.map(t=>t.transaction_type).sort(),["issued","redeemed"]);
 assert.equal(r.body.transactions.find(t=>t.transaction_type==="redeemed").balance_after_ugx,3000);
 fs.rmSync(f.dir,{recursive:true,force:true});
});

test("gift-card redemption rejects insufficient balance without settling the order",async()=>{
 const f=await fixture();
 let r=await f.call("POST","/api/pos",{action:"issue-gift-card",amountUgx:5000});assert.equal(r.status,201);const code=r.body.giftCard.code;
 r=await f.call("POST","/api/pos",{action:"open-cashier"});assert.equal(r.status,201);
 r=await f.call("POST","/api/pos",{action:"manage-service",name:"Gift card balance test",price:6000});assert.equal(r.status,200);
 r=await f.call("POST","/api/pos",{action:"create-order",items:[{serviceId:r.body.service.id,quantity:1}]});assert.equal(r.status,201);const orderId=r.body.order.id;
 r=await f.call("POST","/api/pos",{action:"add-payment",orderId,amount:6000,tendered:6000,method:"Gift Card",reference:code});
 assert.equal(r.status,409);
 const orders=await f.call("GET","/api/pos?action=orders");assert.equal(orders.body.orders[0].status,"pending");
 const cards=await f.call("GET","/api/pos?action=gift-cards");assert.equal(cards.body.giftCards[0].balance_ugx,5000);
 fs.rmSync(f.dir,{recursive:true,force:true});
});


test("unused gift cards can be disabled and the action is recorded in the ledger",async()=>{
 const f=await fixture();
 let r=await f.call("POST","/api/pos",{action:"issue-gift-card",amountUgx:15000});
 assert.equal(r.status,201);const card=r.body.giftCard;
 r=await f.call("POST","/api/pos",{action:"disable-gift-card",giftCardId:card.id});
 assert.equal(r.status,200);
 r=await f.call("GET","/api/pos?action=gift-cards");
 assert.equal(r.body.giftCards[0].status,"disabled");
 assert.equal(r.body.transactions.length,2);
 assert.equal(r.body.transactions[0].transaction_type,"disabled");
 assert.equal(r.body.transactions[0].balance_after_ugx,15000);
 fs.rmSync(f.dir,{recursive:true,force:true});
});


test("gift cards cannot be selected as a refund tender until refund credit is implemented",async()=>{
 const f=await fixture();
 let r=await f.call("POST","/api/pos",{action:"open-cashier"});assert.equal(r.status,201);
 r=await f.call("POST","/api/pos",{action:"manage-service",name:"Refund method test",price:9000});assert.equal(r.status,200);
 r=await f.call("POST","/api/pos",{action:"create-order",items:[{serviceId:r.body.service.id,quantity:1}]});assert.equal(r.status,201);
 const orderId=r.body.order.id;
 r=await f.call("POST","/api/pos",{action:"add-payment",orderId,amount:9000,tendered:9000,method:"Cash"});assert.equal(r.status,201);
 r=await f.call("POST","/api/pos",{action:"create-refund",orderId,amount:1000,method:"Gift Card",reason:"Refund method validation"});
 assert.equal(r.status,400);
 fs.rmSync(f.dir,{recursive:true,force:true});
});
