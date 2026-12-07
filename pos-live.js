(() => {
"use strict";
const $=id=>document.getElementById(id);
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const cash=n=>"UGX "+Number(n||0).toLocaleString("en-UG");
const S={employee:null,access:{},services:[],stylists:[],categories:[],orders:[],lines:[],session:null,settlement:null,mode:"pending",ticket:{discount:0,surcharge:0,noTax:false,notes:"",chairRoom:"",customerName:"Walk-in",selectedLine:-1,retail:false}};
async function api(url,body){
 const o={credentials:"same-origin",headers:{"Accept":"application/json"}};
 if(body){o.method="POST";o.headers["Content-Type"]="application/json";o.body=JSON.stringify(body);}
 const r=await fetch(url,o);let d={};try{d=await r.json()}catch{}
 if(!r.ok||d.ok===false)throw Error(d.error||("Request failed ("+r.status+")"));return d;
}
function text(id,v){if($(id))$(id).textContent=v??"";}
function can(a){return !!S.access[a]||!!S.employee?.isOwner||S.employee?.role==="admin";}
function top(){text("topStaff",S.employee?S.employee.firstName+" "+S.employee.lastName+" · "+S.employee.role.toUpperCase():"Not signed in");}
function legacyOrder(o){return {dbId:o.id,id:o.order_number,time:new Date(o.occurred_at).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"}),date:new Date(o.occurred_at).toLocaleDateString(),cashier:o.cashier_name_snapshot,total:Number(o.total_ugx),subtotal:Number(o.subtotal_ugx??o.total_ugx),discount:Number(o.discount_ugx||0),surcharge:Number(o.surcharge_ugx||0),noTax:!!o.no_tax,notes:o.notes||"",chairRoom:o.chair_room||"",customer:o.customer_name_snapshot||"Walk-in",amountPaid:Number(o.amount_paid_ugx),balance:Number(o.balance_ugx),status:String(o.status).toUpperCase(),payment:o.payment_summary||"Unpaid",reference:o.payment_reference||"",sessionId:o.cashier_session_id,lines:(o.items||[]).map(i=>({itemId:i.id,service:i.service,qty:Number(i.quantity),price:Number(i.lineTotal)/Math.max(1,Number(i.quantity)),barber:i.stylist||"Unassigned"}))};}
async function bootstrap(){const b=await api("/api/pos?action=bootstrap");S.services=b.services||[];S.stylists=b.stylists||[];S.categories=b.categories||[];S.session=b.cashierSession||null;S.settings=b.settings||null;S.systemSettings=b.systemSettings||null;document.documentElement.style.setProperty("--receipt-width",(S.systemSettings?.paperWidthMm||80)+"mm");barbers=S.stylists.map(x=>x.display_name);services=S.services.map(x=>({id:x.id,name:x.name,category:x.category_name||"General",price:Number(x.price_ugx)}));}
async function ordersLoad(){const b=await api("/api/pos?action=orders&limit=200");S.orders=(b.orders||[]).map(legacyOrder);orders=S.orders;}
function main(){
 const tile=document.querySelector('#main [data-panel="cashierin"] b');
 if(tile)tile.textContent=S.session?"CASHIER OUT":"CASHIER IN";
 text("menuSessionTitle",S.employee?(S.session?"Cashier session open · ":"Signed in · ")+S.employee.firstName+" "+S.employee.lastName:"No cashier signed in");
 text("menuSessionDetail",S.session?"Session opened "+new Date(S.session.started_at).toLocaleString():"Sign in to open a cashier session.");
 text("orderCashier",S.session?"Session open · "+(S.session.employee_name_snapshot||""):"No open cashier session");
}
function view(id){document.querySelectorAll(".view").forEach(v=>v.classList.toggle("active",v.id===id));}
function showPlaceholder(title,description){
 text("placeholderTitle",title);text("placeholderDescription",description);
 text("placeholderMessage",description);
 view("panel-placeholder");
 const back=$("placeholderBack");if(back)back.onclick=()=>{view("main");main();};
}
async function show(id){
 if(id==="login"){view("login");return;}
 if(id==="main"){view("main");main();updateMenuLocks();return;}
 if(id==="panel-placeholder"){view(id);return;}
 if(!S.employee){view("main");openPanelPin(id);return;}
 const area={order:"orders",recall:"orders",settlement:"orders",reports:"reports",cashout:"cashier",backoffice:"backoffice",exit:"cashier",cashdrawer:"cashier",refund:"void",payout:"cashier",giftcard:"orders",customers:"orders",timecard:"cashier",cashierin:"cashier"}[id];
 if(area&&!can(area)){alert("Your account does not have access to "+id.toUpperCase()+".");return;}
 try{
  if(["order","recall","settlement","reports","cashout","backoffice"].includes(id))await bootstrap();
  if(id==="order"){
   if(S.session&&S.session.employee_id!==S.employee.id)throw Error("Another cashier session is open. Close it before starting a new shift.");
   if(!S.session)S.session=(await api("/api/pos",{action:"open-cashier"})).session;
   sessionOpen=true;openedAt=new Date(S.session.started_at).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"});openedDate=new Date(S.session.started_at).toLocaleDateString();
  }
  if(["recall","settlement","reports","cashout"].includes(id))await ordersLoad();
  if(id==="timecard"){await timeCard();view("panel-placeholder");updateMenuLocks();return;}
   if(["cashdrawer","refund","payout","giftcard","customers","exit"].includes(id)){
   const labels={cashdrawer:"Open Cash Drawer",refund:"Refund",payout:"Pay Out",giftcard:"Gift Cards",customers:"Customers",timecard:"Time Card",exit:"Exit"};
   const descriptions={cashdrawer:"Cash drawer control is not connected to a physical drawer device yet.",refund:"Refund workflow is not yet available in this build.",payout:"Pay Out workflow is not yet available in this build.",giftcard:"Gift card management screen is not yet available in this build.",customers:"Customer management screen is not yet available in this build.",timecard:"Time card management screen is not yet available in this build.",exit:"Genesis runs in your browser. Close this browser tab to exit the application."};
   showPlaceholder(labels[id],descriptions[id]);updateMenuLocks();return;
  }
  view(id);
  if(id==="order"){catalog();renderLines();text("ticketNumber","New ticket");}
  if(id==="recall")renderRecall();
  if(id==="reports")await reports();
  if(id==="cashout")await cashout();
  if(id==="backoffice")await backoffice();
  updateMenuLocks();
 }catch(e){alert(e.message);updateMenuLocks();}
}
async function login(){
 text("loginError","");
 try{
  const pin=$("staffPin")?.value||"";
  if(!/^[0-9]{1,4}$/.test(pin))throw Error("Enter your PIN (1 to 4 digits).");
  const a=await api("/api/auth",{action:"login",pin});S.employee=a.employee;staff=a.employee.firstName+" "+a.employee.lastName;
  S.access=(await api("/api/access")).permissions||{};
  const next=new URLSearchParams(window.location.search).get("next");
  if(next==="/"||next==="/index.html"){
   const dashboardAllowed=!!S.employee.isOwner||S.employee.role==="admin"||(S.employee.role==="manager"&&!!S.access.reports);
   if(!dashboardAllowed)throw Error("This account does not have Owner Dashboard access. Sign in with the owner account or ask the owner to grant Reports access.");
   window.location.replace("/");return;
  }
  if(can("orders")){
   await bootstrap();
   if(S.session&&S.session.employee_id!==S.employee.id&&!can("backoffice")){await api("/api/auth",{action:"logout"});S.employee=null;throw Error("Another cashier session is open. Ask an administrator to close it.");}
   if(!S.session&&can("cashier")&&!can("backoffice"))S.session=(await api("/api/pos",{action:"open-cashier"})).session;
   await ordersLoad();
  }
  sessionOpen=!!S.session;openedAt=S.session?new Date(S.session.started_at).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"}):"";openedDate=S.session?new Date(S.session.started_at).toLocaleDateString():"";
  $("staffPin").value="";top();main();await show("main");
 }catch(e){S.employee=null;staff=null;top();text("loginError",e.message);}
}
async function logout(){
 try{if(S.session)await api("/api/pos",{action:"close-cashier"});await api("/api/auth",{action:"logout"});}
 catch(e){alert(e.message);return;}
 S.employee=null;S.access={};S.session=null;S.orders=[];orders=[];sessionOpen=false;staff=null;top();show("login");
}
let activeCategoryId=null;
function ticketReset(){S.ticket={discount:0,surcharge:0,noTax:false,notes:"",chairRoom:"",customerName:"Walk-in",selectedLine:-1,retail:false};}
function catalog(){
 const categories=S.categories.length?S.categories:[...new Map(S.services.map(s=>[s.category_id||s.category_name,{id:s.category_id||s.category_name,name:s.category_name||"General"}])).values()];
 if(activeCategoryId===null&&categories.length)activeCategoryId=categories[0].id;
 const host=$("menuCategories");if(host)host.innerHTML=categories.length?categories.map(c=>'<button class="gm-category '+(String(c.id)===String(activeCategoryId)?"active":"")+'" data-category="'+esc(c.id)+'"><b>'+esc((c.name||"").slice(0,1).toUpperCase())+'</b><span>'+esc(c.name)+'</span></button>').join(""):'<div class="gm-empty">No service groups configured. Add categories and services in Back Office.</div>';
 host?.querySelectorAll("[data-category]").forEach(b=>b.onclick=()=>{activeCategoryId=b.dataset.category;S.ticket.retail=false;catalog();});
 const title=categories.find(c=>String(c.id)===String(activeCategoryId))?.name||(S.ticket.retail?"RETAIL ITEMS":"SERVICES");
 text("activeCategoryTitle",S.ticket.retail?"RETAIL ITEMS":String(title||"SERVICES").toUpperCase());
 const filtered=S.ticket.retail?[]:S.services.filter(s=>String(s.category_id||s.category_name||"General")===String(activeCategoryId));
 text("serviceCount",filtered.length+" items");
 const serviceHost=$("menuServices");
 if(serviceHost)serviceHost.innerHTML=filtered.length?filtered.map(s=>'<button class="gm-service" data-service="'+esc(s.id)+'"><span>'+esc(s.name)+'</span><small>'+cash(s.price_ugx)+(s.prompt_for_price?" · price on entry":"")+'</small></button>').join(""):'<div class="gm-empty">'+(S.ticket.retail?"No retail products are configured yet. Retail catalogue setup is not part of this Menu change.":"No services in this group. Add services in Back Office; no sample items are shown.")+'</div>';
 serviceHost?.querySelectorAll("[data-service]").forEach(b=>b.onclick=()=>addLineLive(b.dataset.service));
 text("menuDate",new Date().toLocaleDateString());
}
function addLineLive(id){
 const s=S.services.find(x=>x.id===id);if(!s)return;
 const p=s.prompt_for_price?Number(prompt("Enter price in UGX for "+s.name,"")):Number(s.price_ugx);
 if(!Number.isSafeInteger(p)||p<1){alert("Enter a valid whole-number UGX price.");return;}
 S.lines.push({service:s.name,serviceId:s.id,manualName:null,price:p,qty:1,stylistId:S.stylists[0]?.id||null,barber:S.stylists[0]?.display_name||"Unassigned"});S.ticket.selectedLine=S.lines.length-1;lines=S.lines;renderLines();
}
function renderLines(){
 const body=$("orderLines");if(!body)return;
 body.innerHTML=S.lines.length?S.lines.map((l,i)=>'<div class="gm-line '+(S.ticket.selectedLine===i?"selected":"")+'" data-select-line="'+i+'"><button class="gm-remove" data-remove="'+i+'" title="Remove line">×</button><input class="gm-qty" data-qty="'+i+'" type="number" min="1" max="100" value="'+l.qty+'" aria-label="Quantity"><span>'+esc(l.service)+'<select class="gm-stylist" data-stylist="'+i+'" aria-label="Stylist"><option value="">Unassigned</option>'+S.stylists.map(st=>'<option value="'+esc(st.id)+'" '+(st.id===l.stylistId?"selected":"")+'>'+esc(st.display_name)+'</option>').join("")+'</select></span><strong>'+cash(l.price*l.qty)+'</strong></div>').join(""):'<div class="gm-empty">Tap a service to start the ticket</div>';
 body.querySelectorAll("[data-select-line]").forEach(x=>x.onclick=e=>{if(e.target.closest("[data-remove],[data-qty]"))return;S.ticket.selectedLine=Number(x.dataset.selectLine);renderLines();});
 body.querySelectorAll("[data-qty]").forEach(x=>x.onchange=()=>{S.lines[+x.dataset.qty].qty=Math.max(1,Math.min(100,Number(x.value)||1));S.ticket.selectedLine=+x.dataset.qty;renderLines();});
 body.querySelectorAll("[data-stylist]").forEach(x=>x.onchange=()=>{const l=S.lines[+x.dataset.stylist];l.stylistId=x.value||null;l.barber=S.stylists.find(st=>st.id===l.stylistId)?.display_name||"Unassigned";S.ticket.selectedLine=+x.dataset.stylist;renderLines();});
 body.querySelectorAll("[data-remove]").forEach(x=>x.onclick=e=>{e.stopPropagation();S.lines.splice(+x.dataset.remove,1);S.ticket.selectedLine=Math.min(S.lines.length-1,S.ticket.selectedLine);renderLines();});
 const subtotal=S.lines.reduce((n,l)=>n+l.price*l.qty,0);if(S.ticket.discount>subtotal)S.ticket.discount=subtotal;const total=subtotal-S.ticket.discount+S.ticket.surcharge;
 text("subtotal",cash(subtotal));text("total",cash(total));text("menuTax",cash(0));
 text("ticketAdjustments",[
  S.ticket.discount?"Discount −"+cash(S.ticket.discount):"",
  S.ticket.surcharge?"Surcharge +"+cash(S.ticket.surcharge):"",
  S.ticket.noTax?"No tax applied":"",
  S.ticket.notes?"Notes added":"",
 ].filter(Boolean).join(" · ")||"No adjustments");
 text("ticketCustomer",S.ticket.customerName||"Walk-in");text("ticketChair",S.ticket.chairRoom||"—");
 text("ticketCashier",S.employee?S.employee.firstName+" "+S.employee.lastName:"Not signed in");
 lines=S.lines;
}
function addManualItem(){
 const name=prompt("Manual item name");if(name===null)return;
 const clean=name.trim().slice(0,100);if(!clean){alert("Enter an item name.");return;}
 const price=Number(prompt("Enter the manual item price in whole UGX",""));
 if(!Number.isSafeInteger(price)||price<1){alert("Enter a valid whole-number UGX price.");return;}
 S.lines.push({service:clean,serviceId:null,manualName:clean,price,qty:1,stylistId:null,barber:"Unassigned"});S.ticket.selectedLine=S.lines.length-1;renderLines();
}
async function saveOrder(){
 if(!S.lines.length){alert("Add at least one service or manual item before saving.");return null;}
 try{
  const payload={action:"create-order",items:S.lines.map(l=>({serviceId:l.serviceId||null,manualName:l.manualName||undefined,quantity:l.qty,stylistId:l.stylistId,unitPrice:l.price})),discount:S.ticket.discount,surcharge:S.ticket.surcharge,noTax:S.ticket.noTax,notes:S.ticket.notes,chairRoom:S.ticket.chairRoom,customerName:S.ticket.customerName};
  const b=await api("/api/pos",payload);
  const saved=b.order;
  await ordersLoad();
  S.lines=[];lines=[];ticketReset();renderLines();text("ticketNumber","New ticket");
  return saved;
 }catch(e){alert(e.message);return null;}
}
async function menuAction(action){
 const selected=S.ticket.selectedLine>=0?S.ticket.selectedLine:S.lines.length-1;
 if(action==="quantity"){
  if(selected<0){alert("Select a ticket line first.");return;}
  const q=Number(prompt("Enter quantity (1–100)",String(S.lines[selected].qty)));
  if(!Number.isInteger(q)||q<1||q>100){alert("Quantity must be a whole number from 1 to 100.");return;}
  S.lines[selected].qty=q;S.ticket.selectedLine=selected;renderLines();return;
 }
 if(action==="manual"){addManualItem();return;}
 if(action==="discount"||action==="surcharge"){
  const sub=S.lines.reduce((n,l)=>n+l.price*l.qty,0),label=action==="discount"?"discount":"surcharge";
  const amount=Number(prompt("Enter "+label+" amount in whole UGX",String(action==="discount"?S.ticket.discount:S.ticket.surcharge)));
  if(!Number.isSafeInteger(amount)||amount<0){alert("Enter a valid whole-number UGX amount.");return;}
  if(action==="discount"&&amount>sub){alert("Discount cannot exceed the ticket subtotal.");return;}
  S.ticket[action]=amount;renderLines();return;
 }
 if(action==="notes"||action==="chair"||action==="customer"){
  const key=action==="notes"?"notes":action==="chair"?"chairRoom":"customerName";
  const label=action==="notes"?"Ticket notes":action==="chair"?"Chair / room":"Customer name (leave blank for Walk-in)";
  const value=prompt(label,S.ticket[key]||"");if(value===null)return;
  S.ticket[key]=action==="customer"?(value.trim().slice(0,100)||"Walk-in"):value.trim().slice(0,action==="notes"?1000:80);renderLines();return;
 }
 if(action==="tax"){S.ticket.noTax=!S.ticket.noTax;renderLines();return;}
 if(action==="retail"){S.ticket.retail=true;text("activeCategoryTitle","RETAIL ITEMS");text("serviceCount","0 items");$("menuServices").innerHTML='<div class="gm-empty">No retail products are configured. Retail catalogue setup is not included in this approved Menu-only scope.</div>';return;}
 if(action==="recall"){
  if(S.lines.length){if(!confirm("Save this ticket as OPEN before leaving Menu?"))return;const saved=await saveOrder();if(!saved)return;}
  S.mode="pending";show("recall");return;
 }
 if(action==="more"){
  const detail="Customer: "+(S.ticket.customerName||"Walk-in")+"\nChair / room: "+(S.ticket.chairRoom||"—")+"\nNotes: "+(S.ticket.notes||"—")+"\nDiscount: "+cash(S.ticket.discount)+"\nSurcharge: "+cash(S.ticket.surcharge)+"\nNo tax: "+(S.ticket.noTax?"Yes":"No");
  alert(detail);return;
 }
 if(action==="return"){
  S.mode="paid";show("recall");alert("Paid tickets are shown. Return/refund processing is not enabled in the existing server workflow; no payment or order will be altered from this panel.");return;
 }
}
function recall(){
 const q=($("recallSearch").value||"").toLowerCase(),paid=S.mode==="paid";
 const list=S.orders.filter(o=>paid?o.status==="SETTLED":o.status==="PENDING").filter(o=>(o.id+" "+o.cashier+" "+o.payment).toLowerCase().includes(q));
 $("showPendingOrders").classList.toggle("gold",!paid);$("showPaidOrders").classList.toggle("gold",paid);
 $("recallRows").innerHTML=list.map(o=>'<div class="order-row"><div class="order-meta"><b>'+esc(o.id)+'</b><small>'+o.lines.map(l=>esc(l.qty+" × "+l.service+" · "+l.barber)).join("<br>")+'</small><small>'+esc(o.status+" · "+o.payment+" · "+o.cashier+" · "+o.date)+'</small></div><b>'+cash(o.total)+'</b><div class="row order-tools">'+(paid?'<span class="status">PAID</span>':'<button class="btn gold" data-settle="'+esc(o.dbId)+'">SETTLE</button>')+(can("void")&&!paid?'<button class="btn red" data-void-order="'+esc(o.dbId)+'">VOID</button>':'')+'<button class="btn" data-print="'+esc(o.dbId)+'">PRINT</button></div></div>').join("")||'<div class="empty">No orders found.</div>';
 $("recallRows").querySelectorAll("[data-settle]").forEach(b=>b.onclick=()=>openSettle(b.dataset.settle));
 $("recallRows").querySelectorAll("[data-void-order]").forEach(b=>b.onclick=async()=>{const reason=prompt("Reason for voiding this unpaid order:");if(!reason||reason.trim().length<3)return;try{await api("/api/pos",{action:"void-order",orderId:b.dataset.voidOrder,reason:reason.trim()});await ordersLoad();recall();}catch(e){alert(e.message);}});
 $("recallRows").querySelectorAll("[data-print]").forEach(b=>b.onclick=()=>{const o=S.orders.find(x=>x.dbId===b.dataset.print);if(o){lastOrder=o;$("receiptPrint").innerHTML=buildReceipt(o,1);$("receiptModal").classList.add("open");}});
}
async function splitOrderLive(){
 const candidates=S.orders.filter(o=>o.status==="PENDING");
 if(!candidates.length){alert("No pending orders available to split.");return;}
 const choice=prompt("Enter the order number to split:\\n"+candidates.map(o=>o.id+" — "+cash(o.total)).join("\\n"));
 if(!choice)return;const order=candidates.find(o=>o.id===choice.trim());if(!order){alert("Order not found.");return;}
 if(order.lines.length<2){alert("At least two order lines are required to split.");return;}
 const selection=prompt("Enter line numbers to move, separated by commas. Leave at least one line on the original order.\\n"+order.lines.map((l,i)=>(i+1)+") "+l.qty+" × "+l.service+" — "+cash(l.price*l.qty)).join("\\n"));
 if(!selection)return;
 const indexes=selection.split(",").map(x=>Number(x.trim())-1);
 if(indexes.some(i=>!Number.isInteger(i)||i<0||i>=order.lines.length)||new Set(indexes).size!==indexes.length||indexes.length>=order.lines.length){alert("Select valid, unique line numbers and leave one line behind.");return;}
 try{const result=await api("/api/pos",{action:"split-order",orderId:order.dbId,itemIds:indexes.map(i=>order.lines[i].itemId)});await ordersLoad();recall();alert("Split saved. New order: "+result.order.order_number);}catch(e){alert(e.message);}
}
async function combineOrdersLive(){
 const candidates=S.orders.filter(o=>o.status==="PENDING");
 if(candidates.length<2){alert("At least two pending orders are required.");return;}
 const ids=prompt("Enter at least two order numbers separated by commas:\\n"+candidates.map(o=>o.id+" — "+cash(o.total)).join("\\n"));
 if(!ids)return;const selected=ids.split(",").map(x=>x.trim()).filter(Boolean);
 const chosen=selected.map(id=>candidates.find(o=>o.id===id));
 if(chosen.length<2||chosen.some(o=>!o)||new Set(selected).size!==selected.length){alert("Select at least two different pending orders exactly as shown.");return;}
 try{const result=await api("/api/pos",{action:"combine-orders",orderIds:chosen.map(o=>o.dbId)});await ordersLoad();recall();alert("Orders combined into "+result.order.order_number);}catch(e){alert(e.message);}
}
function openSettle(id){
 S.settlement=S.orders.find(o=>o.dbId===id);if(!S.settlement)return;
 const o=S.settlement;text("settleOrderNo",o.id);text("settleTicketNo",o.id);text("settleDue",cash(o.total));text("settlePaid",cash(o.amountPaid));text("settleBalance",cash(o.balance));$("cashTendered").value="";
 settlementMethod="Cash";document.querySelectorAll("[data-method]").forEach(b=>b.classList.toggle("selected",b.dataset.method==="Cash"));show("settlement");
}
async function pay(){
 const o=S.settlement;if(!o)return;const tender=Number($("cashTendered").value),method=settlementMethod==="Credit / Debit Card"?"Card":settlementMethod;
 if(!Number.isSafeInteger(tender)||tender<1){alert("Enter a whole-number amount received.");return;}
 const amount=Math.min(tender,o.balance);if(method!=="Cash"&&tender!==amount){alert("For non-cash payments, enter the exact amount being paid.");return;}
 try{await api("/api/pos",{action:"add-payment",orderId:o.dbId,amount,tendered:method==="Cash"?tender:amount,method,reference:$("settleReference")?.value.trim()||""});await ordersLoad();const next=S.orders.find(x=>x.dbId===o.dbId);S.settlement=null;S.mode=next?.status==="SETTLED"?"paid":"pending";alert(next?.status==="SETTLED"?"Payment completed. Change due: "+cash(Math.max(0,tender-amount)):"Partial payment saved. Remaining balance: "+cash(next?.balance||0));show("recall");}
 catch(e){alert(e.message);}
}
async function timeCard(){
 const data=await api("/api/pos?action=timecard"),current=data.current;
 text("placeholderTitle","Time Card");
 text("placeholderDescription","Record staff attendance independently of cashier sessions.");
 const team=(data.team||[]).map(e=>'<div class="sumrow"><span>'+esc(e.first_name+" "+e.last_name)+' · '+esc(e.role)+'</span><b>'+(e.clock_in_at&&!e.clock_out_at?"CLOCKED IN":"CLOCKED OUT")+'</b></div>').join("");
 $("placeholderMessage").innerHTML='<div class="card"><h3>'+(current?"You are clocked in":"You are clocked out")+'</h3><p class="muted">'+(current?"Started "+new Date(current.clock_in_at).toLocaleString():"Clock in when your shift begins.")+'</p><button class="btn gold" id="timeCardToggle">'+(current?"CLOCK OUT":"CLOCK IN")+'</button></div>'+(data.team?.length?'<div class="card"><h3>Team attendance</h3>'+team+'</div>':"");
 $("timeCardToggle").onclick=async()=>{try{await api("/api/pos",{action:current?"timecard-clock-out":"timecard-clock-in"});await timeCard();}catch(e){alert(e.message);}};
}
async function reports(){
 const b=await api("/api/pos?action=reports");text("reportSales",cash(b.today?.collected_ugx||0));text("reportOrders",(b.today?.order_count||0)+" orders today");text("reportScope",can("backoffice")?"Administrator · all employees":"Your own sales only");
 let p=$("reportMethods");if(!p){p=document.createElement("p");p.id="reportMethods";p.className="muted";$("reportSales").parentElement.appendChild(p);}
 p.textContent=(b.paymentMethods||[]).map(x=>x.method+": "+cash(x.amount_ugx)).join(" · ");
}
async function cashout(){
 const mine=S.session?S.orders.filter(o=>o.sessionId===S.session.id):[];
 const sessionSummary=S.session?await api("/api/pos?action=cashier-summary&sessionId="+encodeURIComponent(S.session.id)):null;
 const report=await api("/api/pos?action=reports");
 const totals=sessionSummary?.totals||{order_count:0,paid_order_count:0,pending_order_count:0,sales_ugx:0};
 const methods=sessionSummary?.paymentMethods||[];
 const day=sessionSummary?.businessDay||report.today||{order_count:0,paid_order_count:0,pending_order_count:0,sales_ugx:0};
 text("outCashier",S.session?.employee_name_snapshot||staff);text("outStarted",S.session?new Date(S.session.started_at).toLocaleString():"—");text("outClosing",new Date().toLocaleString());
 text("outOrders",totals.order_count);text("outPaidOrders",totals.paid_order_count);text("outPendingOrders",totals.pending_order_count);text("outSales",cash(totals.sales_ugx));
 text("outCash",cash(methods.find(x=>x.method==="Cash")?.amount_ugx||0));text("outMtn",cash(methods.find(x=>x.method==="MTN Mobile Money")?.amount_ugx||0));text("outAirtel",cash(methods.find(x=>x.method==="Airtel Money")?.amount_ugx||0));
 text("dayOrders",day.order_count);text("dayPaidOrders",day.paid_order_count);text("dayPendingOrders",day.pending_order_count);text("daySales",cash(day.sales_ugx||day.collected_ugx||0));text("daySessions",sessionSummary?.closedSessions||0);text("dayGrandTotal",cash(day.sales_ugx||day.collected_ugx||0));
}
async function backoffice(){
 await bootstrap();servicesRender();stylistsRender();categoriesRender();settingsRender();
 if(S.employee?.isOwner||S.employee?.role==="admin")await employeesRender();
 if(can("audit"))await auditRender();
}
function categoriesRender(){
 const select=$("serviceCategory");
 if(select)select.innerHTML='<option value="">General (uncategorized)</option>'+S.categories.map(c=>'<option value="'+esc(c.id)+'">'+esc(c.name)+'</option>').join("");
 let h=$("categoryManagement");if(!h){h=document.createElement("div");h.id="categoryManagement";h.className="card";$("backoffice").appendChild(h);}
 h.innerHTML='<h2>Service categories</h2><p class="muted">Create categories here, then assign each service to one. Deactivating a category never deletes services; you must choose where its services move.</p><div class="row"><input id="newCategoryName" maxlength="80" placeholder="New category name"><button class="btn gold" id="addCategory">ADD CATEGORY</button></div><div style="margin-top:10px">'+S.categories.map(c=>'<div class="sumrow"><span><b>'+esc(c.name)+'</b><br><small class="muted">'+esc(c.service_count||0)+' assigned services · display order '+esc(c.sort_order)+'</small></span><span class="row"><button class="btn" data-category-edit="'+esc(c.id)+'">EDIT</button><button class="btn" data-category-off="'+esc(c.id)+'">DEACTIVATE</button></span></div>').join("")+'</div>';
 $("addCategory").onclick=async()=>{
  const name=$("newCategoryName").value.trim();if(!name)return;
  try{await api("/api/pos",{action:"manage-category",name,active:true,sortOrder:S.categories.length});await bootstrap();categoriesRender();servicesRender();}
  catch(e){alert(e.message);}
 };
 h.querySelectorAll("[data-category-off]").forEach(b=>b.onclick=async()=>{
  const cat=S.categories.find(x=>x.id===b.dataset.categoryOff);let reassignToCategoryId;
  if(Number(cat.service_count||0)>0){
   const choices=[{id:null,name:"General (uncategorized)"},...S.categories.filter(x=>x.id!==cat.id).map(x=>({id:x.id,name:x.name}))];
   const answer=prompt('Category "'+cat.name+'" has '+cat.service_count+' assigned service(s).\nChoose where to move them:\n'+choices.map((x,i)=>(i+1)+". "+x.name).join("\n"),"1");
   if(answer===null)return;
   const n=Number(answer)-1;if(!Number.isInteger(n)||n<0||n>=choices.length){alert("Choose one of the listed destinations.");return;}
   reassignToCategoryId=choices[n].id;
  }
  if(!confirm('Deactivate category "'+cat.name+'"? Its services will be moved to the selected destination.'))return;
  try{
   const payload={action:"manage-category",id:cat.id,name:cat.name,active:false,sortOrder:cat.sort_order};
   if(Number(cat.service_count||0)>0)payload.reassignToCategoryId=reassignToCategoryId;
   await api("/api/pos",payload);await bootstrap();categoriesRender();servicesRender();
  }catch(e){alert(e.message);}
 });
 h.querySelectorAll("[data-category-edit]").forEach(b=>b.onclick=async()=>{
  const cat=S.categories.find(x=>x.id===b.dataset.categoryEdit);
  const name=prompt("Category name",cat.name);if(name===null)return;
  const orderInput=prompt("Display order (0 or higher)",String(cat.sort_order));
  if(orderInput===null)return;
  const order=Number(orderInput);
  if(!Number.isInteger(order)||order<0){alert("Enter a whole-number display order.");return;}
  try{await api("/api/pos",{action:"manage-category",id:cat.id,name,active:true,sortOrder:order});await bootstrap();categoriesRender();servicesRender();}
  catch(e){alert(e.message);}
 });
}
function settingsRender(){
 let h=$("settingsManagement");if(!h){h=document.createElement("div");h.id="settingsManagement";h.className="card";$("backoffice").appendChild(h);}
 const s=S.settings||{},w=S.systemSettings||{stationName:"Reception",printerMode:"browser",paperWidthMm:80,receiptCopies:1,cashEnabled:true,mtnEnabled:true,airtelEnabled:true,cardEnabled:false};
 h.innerHTML='<h2>Salon identity</h2><div class="grid two"><div class="field"><label>Salon name</label><input id="setSalonName" value="'+esc(s.salon_name||"Salon de Styles")+'"></div><div class="field"><label>Phone</label><input id="setPhone" value="'+esc(s.phone_number||"")+'"></div><div class="field"><label>Address</label><input id="setAddress" value="'+esc(s.address||"")+'"></div><div class="field"><label>City</label><input id="setCity" value="'+esc(s.city||"")+'"></div><div class="field"><label>Region</label><input id="setRegion" value="'+esc(s.region||"")+'"></div></div><button class="btn gold" id="saveSettings">SAVE SALON DETAILS</button><hr style="border:0;border-top:1px solid var(--line);margin:18px 0"><h2>Workstation & receipt configuration</h2><div class="grid two"><div class="field"><label>Workstation name</label><input id="setStationName" maxlength="60" value="'+esc(w.stationName)+'"></div><div class="field"><label>Printer connection</label><select id="setPrinterMode"><option value="browser" selected>Browser print dialog</option><option value="network" disabled>Network / thermal printer (not configured)</option></select></div><div class="field"><label>Receipt paper width</label><select id="setPaperWidth"><option value="58" '+(w.paperWidthMm===58?"selected":"")+'>58 mm</option><option value="80" '+(w.paperWidthMm===80?"selected":"")+'>80 mm</option></select></div><div class="field"><label>Receipt copies</label><select id="setReceiptCopies"><option value="1" '+(w.receiptCopies===1?"selected":"")+'>1 copy</option><option value="2" '+(w.receiptCopies===2?"selected":"")+'>2 copies</option><option value="3" '+(w.receiptCopies===3?"selected":"")+'>3 copies</option></select></div></div><p class="muted">Mobile money provider status: manual recording only. Provider credentials and webhook verification are not connected.</p><div class="row"><label><input type="checkbox" id="setCash" '+(w.cashEnabled?"checked":"")+'> Cash</label><label><input type="checkbox" id="setMtn" '+(w.mtnEnabled?"checked":"")+'> MTN MoMo (manual)</label><label><input type="checkbox" id="setAirtel" '+(w.airtelEnabled?"checked":"")+'> Airtel Money (manual)</label><label><input type="checkbox" id="setCard" '+(w.cardEnabled?"checked":"")+'> Card</label></div><button class="btn gold" id="saveSystemSettings" style="margin-top:12px">SAVE WORKSTATION SETTINGS</button>';
 $("saveSettings").onclick=async()=>{try{await api("/api/pos",{action:"update-settings",salonName:$("setSalonName").value.trim(),phoneNumber:$("setPhone").value.trim(),address:$("setAddress").value.trim(),city:$("setCity").value.trim(),region:$("setRegion").value.trim()});await bootstrap();settingsRender();alert("Salon settings saved.");}catch(e){alert(e.message);}};
 $("saveSystemSettings").onclick=async()=>{try{await api("/api/pos",{action:"update-system-settings",stationName:$("setStationName").value.trim(),printerMode:$("setPrinterMode").value,paperWidthMm:Number($("setPaperWidth").value),receiptCopies:Number($("setReceiptCopies").value),cashEnabled:$("setCash").checked,mtnEnabled:$("setMtn").checked,airtelEnabled:$("setAirtel").checked,cardEnabled:$("setCard").checked});await bootstrap();settingsRender();alert("Workstation settings saved.");}catch(e){alert(e.message);}};
 let providerPanel=$("providerStatus")?.parentElement;if(!providerPanel){providerPanel=document.createElement("div");providerPanel.className="card";providerPanel.innerHTML='<h2>Payment provider connection status</h2><div id="providerStatus" class="muted">Checking provider configuration…</div>';h.after(providerPanel);}
 api("/api/payment-status").then(result=>{const target=$("providerStatus");if(!target)return;const p=result.payments||{};target.innerHTML='<div class="sumrow"><span>Cash</span><b>Available · manual</b></div><div class="sumrow"><span>MTN MoMo</span><b>'+esc((p.mtn?.status||"unknown").replaceAll("_"," "))+'</b></div><div class="sumrow"><span>Airtel Money</span><b>'+esc((p.airtel?.status||"unknown").replaceAll("_"," "))+'</b></div><div class="sumrow"><span>Card</span><b>'+esc(p.card?.status||"unknown")+'</b></div><small>'+esc(result.note||"")+'</small>';}).catch(e=>{const target=$("providerStatus");if(target)target.textContent=e.message;});

}
async function auditRender(){
 let h=$("auditManagement");if(!h){h=document.createElement("div");h.id="auditManagement";h.className="card";$("backoffice").appendChild(h);}
 const b=await api("/api/pos?action=audit");
 h.innerHTML='<h2>Recent audit activity</h2>'+((b.events||[]).map(e=>'<div class="sumrow" style="padding:8px 0;border-bottom:1px solid var(--line)"><span><b>'+esc(e.action)+'</b><br><small>'+esc(e.actor_name_snapshot+' · '+e.entity_type+' · '+new Date(e.created_at).toLocaleString())+'</small></span><small>'+esc(e.entity_id||"")+'</small></div>').join("")||'<p class="muted">No audit events yet.</p>');
}
function servicesRender(){
 const h=$("serviceList");
 h.innerHTML=S.services.map(s=>'<div class="sumrow"><span><b>'+esc(s.name)+'</b><br><small class="muted">'+esc(s.category_name||"General")+(s.description?' · '+esc(s.description):"")+'</small></span><b>'+cash(s.price_ugx)+'</b><span class="row"><button class="btn" data-service-edit="'+esc(s.id)+'">EDIT</button><button class="btn" data-service-remove="'+esc(s.id)+'">DEACTIVATE</button></span></div>').join("")||'<div class="empty">No services configured.</div>';
 h.querySelectorAll("[data-service-remove]").forEach(b=>b.onclick=async()=>{
  const service=S.services.find(x=>x.id===b.dataset.serviceRemove);
  if(!confirm('Deactivate "'+service.name+'"? Existing orders will remain unchanged.'))return;
  try{await api("/api/pos",{action:"manage-service",id:service.id,name:service.name,categoryId:service.category_id,price:Number(service.price_ugx),description:service.description||"",promptForPrice:service.prompt_for_price,promptForQuantity:service.prompt_for_quantity,active:false});await bootstrap();servicesRender();categoriesRender();}
  catch(e){alert(e.message);}
 });
 h.querySelectorAll("[data-service-edit]").forEach(b=>b.onclick=async()=>{
  const service=S.services.find(x=>x.id===b.dataset.serviceEdit);
  const name=prompt("Service name",service.name);if(name===null)return;
  const price=Number(prompt("Price in UGX (whole number)",String(service.price_ugx)));
  if(!Number.isSafeInteger(price)||price<0){alert("Enter a valid whole-number price.");return;}
  const choices=[{id:null,name:"General (uncategorized)"},...S.categories.map(c=>({id:c.id,name:c.name}))];
  const selected=Math.max(0,choices.findIndex(c=>c.id===(service.category_id||null)));
  const categoryChoice=prompt("Choose category by number:\n"+choices.map((c,i)=>(i+1)+". "+c.name).join("\n"),String(selected+1));
  if(categoryChoice===null)return;
  const categoryIndex=Number(categoryChoice)-1;
  if(!Number.isInteger(categoryIndex)||categoryIndex<0||categoryIndex>=choices.length){alert("Choose one of the listed categories.");return;}
  const description=prompt("Internal name / service notes (optional)",service.description||"");
  if(description===null)return;
  try{
   await api("/api/pos",{action:"manage-service",id:service.id,name,categoryId:choices[categoryIndex].id,price,description,promptForPrice:service.prompt_for_price,promptForQuantity:service.prompt_for_quantity,active:true});
   await bootstrap();servicesRender();categoriesRender();
  }catch(e){alert(e.message);}
 });
}
function stylistsRender(){
 const h=$("barberList");h.innerHTML=S.stylists.map(s=>'<div class="row" style="justify-content:space-between;border:1px solid var(--line);border-radius:9px;padding:9px 10px"><span>'+esc(s.display_name)+'</span><span class="row"><button class="btn" data-stylist-edit="'+esc(s.id)+'">RENAME</button><button class="btn" data-stylist-remove="'+esc(s.id)+'">DEACTIVATE</button></span></div>').join("")||'<span class="muted">No stylists configured.</span>';
 h.querySelectorAll("[data-stylist-remove]").forEach(b=>b.onclick=async()=>{const s=S.stylists.find(x=>x.id===b.dataset.stylistRemove);try{await api("/api/pos",{action:"manage-stylist",id:s.id,name:s.display_name,active:false});await bootstrap();stylistsRender();}catch(e){alert(e.message);}});
 h.querySelectorAll("[data-stylist-edit]").forEach(b=>b.onclick=async()=>{const s=S.stylists.find(x=>x.id===b.dataset.stylistEdit);const name=prompt("Stylist name",s.display_name);if(name===null)return;try{await api("/api/pos",{action:"manage-stylist",id:s.id,name,active:true});await bootstrap();stylistsRender();}catch(e){alert(e.message);}});
}
async function employeesRender(){
 let h=$("employeeManagement");if(!h){h=document.createElement("div");h.id="employeeManagement";h.className="card";$("backoffice").appendChild(h);}
 const b=await api("/api/owner");S.employees=b.employees||[];const areas=b.areas||["backoffice","reports","cashier","orders","services","stylists","employees","settings","audit","void"];
 const labels={backoffice:"Back Office",reports:"Reports",cashier:"Cashier sessions",orders:"Orders & recall",services:"Service catalogue",stylists:"Stylists",employees:"Staff accounts",settings:"Salon & workstation settings",audit:"Audit history",void:"Void orders"};
 h.innerHTML='<h2>Administrator account & staff access</h2><p class="muted">Manage accounts, PINs, roles and every function permission here. PINs are securely hashed and never displayed.</p><div class="card"><h3>My administrator PIN</h3><div class="row"><input id="myAdminPin" type="password" inputmode="numeric" maxlength="4" placeholder="New PIN (1–4 digits)"><button class="btn gold" id="saveMyAdminPin">CHANGE MY PIN</button></div></div><h3>Create staff account</h3><div class="grid three"><div class="field"><label>First name</label><input id="newStaffFirst" maxlength="80"></div><div class="field"><label>Last name</label><input id="newStaffLast" maxlength="80"></div><div class="field"><label>Role</label><select id="newStaffRole"><option value="cashier">Staff / Cashier</option><option value="admin">Administrator · all functions</option></select></div></div><div class="field"><label>PIN (1–4 digits)</label><input id="newStaffPin" type="password" maxlength="4" inputmode="numeric"></div><div class="field"><label>Function permissions for Staff / Cashier role</label><div class="grid two">'+areas.map(a=>'<label><input type="checkbox" id="newperm-'+a+'" '+(["orders","cashier"].includes(a)?"checked":"")+'> '+esc(labels[a]||a)+'</label>').join("")+'</div></div><button class="btn gold" id="createStaff">CREATE STAFF ACCOUNT</button><h3 style="margin-top:24px">Existing accounts</h3><div id="staffRows">'+S.employees.map(e=>'<div class="card" data-employee-card="'+esc(e.id)+'"><div class="row" style="justify-content:space-between"><b>'+esc(e.first_name+" "+e.last_name)+(e.is_owner?" · PRIMARY OWNER":"")+'</b><span class="status">'+esc(e.role)+' · '+(e.active?"ACTIVE":"INACTIVE")+'</span></div><small class="muted">'+(e.has_pin?"PIN assigned":"No PIN assigned")+'</small>'+(e.id!==S.employee.id&&(!e.is_owner||S.employee.isOwner)?'<div class="grid two" style="margin-top:10px"><div class="field"><label>Role</label><select data-role="'+esc(e.id)+'"><option value="cashier" '+(e.role==="cashier"?"selected":"")+'>Staff / Cashier</option><option value="admin" '+(e.role==="admin"?"selected":"")+'>Administrator</option></select></div><button class="btn" data-active="'+esc(e.id)+'">'+(e.active?"DEACTIVATE":"REACTIVATE")+'</button></div><div class="row"><button class="btn" data-pin="'+esc(e.id)+'">ASSIGN / RESET PIN</button><button class="btn red" data-revoke="'+esc(e.id)+'">REVOKE PIN</button></div><div class="field"><label>Function permissions · apply to Staff / Cashier role</label><div class="grid two">'+areas.map(a=>'<label><input type="checkbox" data-perm-id="'+esc(e.id)+'" data-permission="'+a+'" '+(e.permissions?.[a]===true?"checked":"")+(e.role==="admin"?" disabled":"")+'> '+esc(labels[a]||a)+'</label>').join("")+'</div><button class="btn" data-save-perms="'+esc(e.id)+'">SAVE FUNCTION ACCESS</button></div>':'<p class="muted">Signed-in administrator account. Change your PIN above.</p>')+'</div>').join("")+'</div>';
 $("saveMyAdminPin").onclick=async()=>{const pin=$("myAdminPin").value;if(!/^\d{1,4}$/.test(pin)){alert("Enter 1 to 4 digits.");return;}try{await api("/api/owner",{action:"set-my-pin",pin});$("myAdminPin").value="";alert("Administrator PIN changed.");}catch(e){alert(e.message);}};
 $("createStaff").onclick=async()=>{try{const first=$("newStaffFirst").value.trim(),last=$("newStaffLast").value.trim(),role=$("newStaffRole").value,pin=$("newStaffPin").value;if(!first||!last||!/^\d{1,4}$/.test(pin))throw Error("Enter names and a PIN of 1 to 4 digits.");const permissions={};areas.forEach(a=>permissions[a]=!!$("newperm-"+a)?.checked);await api("/api/owner",{action:"create-employee",firstName:first,lastName:last,role,pin,permissions});await employeesRender();alert("Staff account created.");}catch(e){alert(e.message);}};
 h.querySelectorAll("[data-role]").forEach(x=>x.onchange=async()=>{try{await api("/api/owner",{action:"update-employee",employeeId:x.dataset.role,role:x.value});await employeesRender();}catch(e){alert(e.message);}});
 h.querySelectorAll("[data-save-perms]").forEach(x=>x.onclick=async()=>{const card=x.closest("[data-employee-card]"),permissions={};card.querySelectorAll("[data-perm-id]").forEach(k=>permissions[k.dataset.permission]=k.checked);try{await api("/api/owner",{action:"update-employee",employeeId:x.dataset.savePerms,permissions});await employeesRender();alert("Function permissions saved.");}catch(e){alert(e.message);}});
 h.querySelectorAll("[data-active]").forEach(x=>x.onclick=async()=>{const employee=S.employees.find(y=>y.id===x.dataset.active);if(!confirm((employee.active?"Deactivate ":"Reactivate ")+employee.first_name+" "+employee.last_name+"?"))return;try{await api("/api/owner",{action:"update-employee",employeeId:employee.id,active:!employee.active});await employeesRender();}catch(e){alert(e.message);}});
 h.querySelectorAll("[data-pin]").forEach(x=>x.onclick=async()=>{const pin=prompt("Enter a new PIN (1 to 4 digits).");if(pin===null)return;if(!/^\d{1,4}$/.test(pin)){alert("PIN must contain 1 to 4 digits.");return;}try{await api("/api/owner",{action:"set-pin",employeeId:x.dataset.pin,pin});await employeesRender();alert("PIN assigned.");}catch(e){alert(e.message);}});
 h.querySelectorAll("[data-revoke]").forEach(x=>x.onclick=async()=>{if(!confirm("Revoke this PIN and end all active sessions?"))return;try{await api("/api/owner",{action:"revoke-pin",employeeId:x.dataset.revoke});await employeesRender();alert("PIN revoked.");}catch(e){alert(e.message);}});
}
function bind(){
 $("signIn").onclick=login;$("staffPin").maxLength=4;$("employee")?.closest(".field")?.classList.add("hide");
 $("staffPin").addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();e.stopImmediatePropagation();login();}},true);
 $("saveNew").onclick=async()=>{const saved=await saveOrder();if(saved)alert("Ticket "+saved.orderNumber+" saved as OPEN. A new empty ticket is ready.");};
 $("menuSettle").onclick=async()=>{if(!S.lines.length){alert("Add services to the ticket before settling.");return;}const saved=await saveOrder();if(saved){await ordersLoad();openSettle(saved.id);}};
 $("cancelOrderEntry").onclick=()=>{if(!S.lines.length&&!S.ticket.notes&&!S.ticket.discount&&!S.ticket.surcharge){ticketReset();renderLines();return;}if(!confirm("Discard the current unsaved ticket?"))return;S.lines=[];lines=[];ticketReset();renderLines();text("ticketNumber","New ticket");};
 $("menuExit").onclick=()=>{if(S.lines.length){if(confirm("Save this ticket as OPEN before exiting Menu?")){saveOrder().then(saved=>{if(saved)show("main");});return;}if(!confirm("Discard this unsaved ticket and exit Menu?"))return;S.lines=[];lines=[];ticketReset();}show("main");};
 document.querySelectorAll("[data-menu-action]").forEach(b=>b.onclick=()=>menuAction(b.dataset.menuAction));
 $("categoryPrev").onclick=()=>$("menuCategories").scrollBy({top:-90,behavior:"smooth"});
 $("categoryNext").onclick=()=>$("menuCategories").scrollBy({top:90,behavior:"smooth"});
 $("servicePrev").onclick=()=>$("menuServices").scrollBy({top:-120,behavior:"smooth"});
 $("serviceNext").onclick=()=>$("menuServices").scrollBy({top:120,behavior:"smooth"});
 
 document.querySelectorAll("[data-goto]").forEach(b=>b.onclick=()=>show(b.dataset.goto));
 $("showPendingOrders").onclick=()=>{S.mode="pending";recall();};$("showPaidOrders").onclick=()=>{S.mode="paid";recall();};$("recallSearch").oninput=recall;
 $("openRecallFromOrder").onclick=()=>menuAction("recall");$("settleBack").onclick=()=>show("recall");$("confirmSettlement").onclick=pay;
 $("cashTendered").oninput=()=>{const o=S.settlement;if(!o)return;const v=Number($("cashTendered").value)||0;text("settlePaid",cash(o.amountPaid+Math.min(v,o.balance)));text("settleBalance",cash(Math.max(0,o.balance-v)));};
 document.querySelectorAll("[data-method]").forEach(b=>b.onclick=()=>{settlementMethod=b.dataset.method;document.querySelectorAll("[data-method]").forEach(x=>x.classList.toggle("selected",x===b));});
 document.querySelectorAll("[data-quick-cash]").forEach(b=>b.onclick=()=>{$("cashTendered").value=b.dataset.quickCash;$("cashTendered").dispatchEvent(new Event("input"));});
 $("clearTender").onclick=()=>{$("cashTendered").value="";$("cashTendered").dispatchEvent(new Event("input"));};
  $("finishReceipt").onclick=()=>{$("receiptModal").classList.remove("open");show("main");};$("closeReceipt").onclick=()=>$("receiptModal").classList.remove("open");$("printReceipt").onclick=()=>{if(lastOrder){$("receiptPrint").innerHTML=buildReceipt(lastOrder,Number(S.systemSettings?.receiptCopies||1));window.print();}};document.querySelectorAll("[data-print-copies]").forEach(b=>b.onclick=()=>{if(lastOrder){$("receiptPrint").innerHTML=buildReceipt(lastOrder,Number(b.dataset.printCopies)||1);window.print();}});
 $("cashOut").onclick=()=>$("confirmModal").classList.add("open");$("cancelClose").onclick=()=>$("confirmModal").classList.remove("open");
 $("confirmClose").onclick=async()=>{try{await api("/api/pos",{action:"close-cashier"});$("confirmModal").classList.remove("open");S.session=null;await logout();}catch(e){alert(e.message);}};
 $("exitToMain").onclick=()=>show("main");$("exitSignOut").onclick=logout;$("adminAllReports").onclick=reports;
 $("addGratuity").onclick=()=>alert("Gratuity adjustment is disabled until its audited server workflow is deployed.");$("mySplitOrder").onclick=splitOrderLive;$("myCombineOrders").onclick=combineOrdersLive;
 $("balanceSplit").onclick=()=>alert("Use Confirm Payment to record a partial payment. The remaining balance stays on the order.");
 $("modifySettledOrder").onclick=()=>alert("Order editing is disabled until its audited server workflow is deployed.");
 $("settlementReceipt").onclick=()=>{if(S.settlement){lastOrder=S.settlement;$("receiptPrint").innerHTML=buildReceipt(lastOrder,Number(S.systemSettings?.receiptCopies||1));$("receiptModal").classList.add("open");}};
 $("printClose").onclick=()=>{document.body.classList.add("print-summary");window.onafterprint=()=>document.body.classList.remove("print-summary");window.print();};
 $("addService").onclick=async()=>{
  const name=$("serviceName").value.trim(),price=Number($("servicePrice").value),description=$("serviceDescription")?.value||"";
  if(!name||!Number.isSafeInteger(price)||price<1){alert("Enter a service name and whole-number UGX price.");return;}
  if(description.length>1000){alert("Service notes must be 1,000 characters or fewer.");return;}
  try{
   await api("/api/pos",{action:"manage-service",name,categoryId:$("serviceCategory").value||null,price,description,promptForPrice:false,promptForQuantity:false,active:true});
   $("serviceName").value="";$("servicePrice").value="";$("serviceDescription").value="";
   await bootstrap();servicesRender();categoriesRender();
  }catch(e){alert(e.message);}
 };
 $("addBarber").onclick=async()=>{const name=$("barberName").value.trim();if(!name)return;try{await api("/api/pos",{action:"manage-stylist",name,active:true});$("barberName").value="";await bootstrap();stylistsRender();}catch(e){alert(e.message);}};
 document.querySelectorAll("[data-view]").forEach(b=>b.onclick=()=>show(b.dataset.view));
}
let pendingPanel=null;
function updateMenuLocks(){
 const signed=!!S.session;
 ["refundTile","payoutTile"].forEach(id=>{const el=$(id);if(el)el.disabled=!signed;});
}
function openPanelPin(panel){
 pendingPanel=panel;
 const titles={order:"Menu",recall:"Recall / Settle",cashdrawer:"Open Cash Drawer",refund:"Refund",payout:"Pay Out",giftcard:"Gift Card",customers:"Customers",cashierin:"Cashier In",timecard:"Time Card",reports:"Reports",backoffice:"Back Office",exit:"Exit"};
 text("pinPanelTitle",titles[panel]||"Staff Authentication");
 text("pinPanelDescription","Enter your assigned PIN (1 to 4 digits) to open "+(titles[panel]||"this panel")+".");
 text("panelPinError","");
 $("panelPinInput").value="";
 $("panelPinModal").classList.add("open");
 setTimeout(()=>$("panelPinInput").focus(),40);
}
async function confirmPanelAccess(){
 const pin=$("panelPinInput").value;
 if(!/^\d{1,4}$/.test(pin)){text("panelPinError","Enter 1 to 4 digits.");return;}
 const panel=pendingPanel;
 try{
  await api("/api/auth",{action:"logout"});
  const a=await api("/api/auth",{action:"login",pin});
  S.employee=a.employee;staff=a.employee.firstName+" "+a.employee.lastName;
  S.access=(await api("/api/access")).permissions||{};
  const area={order:"orders",recall:"orders",reports:"reports",cashierin:"cashier",cashdrawer:"cashier",refund:"void",payout:"cashier",giftcard:"orders",customers:"orders",timecard:"cashier",cashierout:"cashier",backoffice:"backoffice",exit:"cashier"}[panel];
  if(area&&!can(area))throw Error("This PIN is valid, but this account is not authorized for that panel.");
  $("panelPinModal").classList.remove("open");$("panelPinInput").value="";
  top();
  if(panel==="cashierout"){
   await bootstrap();
   if(!S.session||S.session.employee_id!==S.employee.id)throw Error("The open cashier session belongs to another person.");
   await api("/api/pos",{action:"close-cashier"});S.session=null;view("main");main();updateMenuLocks();return;
  }
  if(panel==="cashierin"||panel==="order")await show("order");
  else if(panel==="recall")await show("recall");
  else if(panel==="reports")await show("reports");
  else if(panel==="backoffice")await show("backoffice");
  else if(panel==="exit")await show("exit");
  else await show(panel);
  updateMenuLocks();
 }catch(e){
  text("panelPinError",e.message);
  S.employee=null;S.access={};staff=null;top();
  try{await api("/api/auth",{action:"logout"});}catch{}
  updateMenuLocks();
 }
}
function bindPanelPin(){
 $("confirmPanelPin").onclick=confirmPanelAccess;
 $("cancelPanelPin").onclick=()=>{$("panelPinModal").classList.remove("open");pendingPanel=null;};
 $("panelPinInput").addEventListener("input",()=>{$("panelPinInput").value=$("panelPinInput").value.replace(/\D/g,"").slice(0,4);});
 $("panelPinInput").addEventListener("keydown",e=>{if(e.key==="Enter")confirmPanelAccess();if(e.key==="Escape")$("cancelPanelPin").click();});
 $("panelPinPad").querySelectorAll("[data-pin-key]").forEach(b=>b.onclick=()=>{
  const key=b.dataset.pinKey,input=$("panelPinInput");
  if(key==="clear")input.value="";else if(key==="back")input.value=input.value.slice(0,-1);else if(input.value.length<4)input.value+=key;
  input.focus();
 });
 document.querySelectorAll("#main [data-panel]").forEach(b=>{
  b.addEventListener("click",async e=>{
   e.preventDefault();e.stopPropagation();if(b.disabled)return;
   if(b.dataset.panel==="cashierin"&&S.session){
    if(S.employee&&S.session.employee_id===S.employee.id){
     try{await api("/api/pos",{action:"close-cashier"});S.session=null;main();updateMenuLocks();}catch(err){alert(err.message);}
    }else openPanelPin("cashierout");
    return;
   }
   openPanelPin(b.dataset.panel);
  });
 });
 $("infoSettings").onclick=()=>openPanelPin("backoffice");
 $("placeholderBack").onclick=()=>{view("main");main();};
}
async function start(){
 bind();bindPanelPin();top();view("main");updateMenuLocks();
 try{await api("/api/auth",{action:"logout"});}catch{}
 try{await api("/api/health");}
 catch(e){text("trialStatus","SERVER CONNECTION UNAVAILABLE");}
 const device=navigator.userAgentData?.platform||navigator.platform||"Browser workstation";
 text("deviceName",String(device).slice(0,32));
}
window.show=show;window.renderMain=main;window.renderLines=renderLines;window.renderRecall=recall;window.renderReports=reports;window.renderOut=cashout;window.renderBarbers=backoffice;window.openSettlement=openSettle;
start();
})();