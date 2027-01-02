(() => {
"use strict";
const $=id=>document.getElementById(id);
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const cash=n=>"UGX "+Number(n||0).toLocaleString("en-UG");
const S={employee:null,access:{},adminElevated:false,services:[],stylists:[],categories:[],orders:[],lines:[],session:null,settlement:null,mode:"pending"};
async function api(url,body){
 const o={credentials:"same-origin",headers:{"Accept":"application/json"}};
 if(body){o.method="POST";o.headers["Content-Type"]="application/json";o.body=JSON.stringify(body);}
 const r=await fetch(url,o);let d={};try{d=await r.json()}catch{}
 if(!r.ok||d.ok===false)throw Error(d.error||("Request failed ("+r.status+")"));return d;
}
function text(id,v){if($(id))$(id).textContent=v??"";}
function can(a){return !!S.access[a]||!!S.employee?.isOwner||S.employee?.role==="admin";}
function top(){text("topStaff",S.employee?S.employee.firstName+" "+S.employee.lastName+" · "+S.employee.role.toUpperCase():"Not signed in");}
function legacyOrder(o){return {dbId:o.id,id:o.order_number,customerId:o.customer_id||null,subtotal:Number(o.subtotal_ugx||o.total_ugx),discount:Number(o.discount_ugx||0),discountReason:o.discount_reason||"",time:new Date(o.occurred_at).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"}),date:new Date(o.occurred_at).toLocaleDateString(),cashier:o.cashier_name_snapshot,total:Number(o.total_ugx),amountPaid:Number(o.amount_paid_ugx),balance:Number(o.balance_ugx),status:String(o.status).toUpperCase(),payment:o.payment_summary||"Unpaid",reference:o.payment_reference||"",sessionId:o.cashier_session_id,lines:(o.items||[]).map(i=>({itemId:i.id,service:i.service,qty:Number(i.quantity),price:Number(i.lineTotal)/Math.max(1,Number(i.quantity)),barber:i.stylist||"Unassigned"}))};}
async function bootstrap(){const b=await api("/api/pos?action=bootstrap");S.services=b.services||[];S.stylists=b.stylists||[];S.categories=b.categories||[];S.customers=b.customers||[];S.products=b.products||[];S.session=b.cashierSession||null;S.settings=b.settings||null;S.systemSettings=b.systemSettings||null;document.documentElement.style.setProperty("--receipt-width",(S.systemSettings?.paperWidthMm||80)+"mm");barbers=S.stylists.map(x=>x.display_name);services=S.services.map(x=>({id:x.id,name:x.name,category:x.category_name||"General",price:Number(x.price_ugx)}));if($("orderCustomer"))$("orderCustomer").innerHTML='<option value="">Walk-in customer</option>'+S.customers.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.first_name+" "+(x.last_name||"")+" · "+(x.phone||""))+'</option>').join("");}
async function ordersLoad(){const b=await api("/api/pos?action=orders&limit=200");S.orders=(b.orders||[]).map(legacyOrder);orders=S.orders;}
function main(){text("menuSessionTitle",S.employee?(S.session?"Cashier session open · ":"Signed in · ")+S.employee.firstName+" "+S.employee.lastName:"No cashier signed in");text("menuSessionDetail",S.session?"Session opened "+new Date(S.session.started_at).toLocaleString():"Sign in to open a cashier session.");text("orderCashier",S.session?"Session open · "+(S.employee?.firstName||""):"No open cashier session");const cashierTile=document.querySelector("#main [data-panel=\"cashierin\"]");if(cashierTile){const activeForCurrentUser=!!S.session&&!!S.employee&&S.session.employee_id===S.employee.id;const label=cashierTile.querySelector("b");if(label)label.textContent=activeForCurrentUser?"CASHIER OUT":"CASHIER IN";cashierTile.dataset.panel=activeForCurrentUser?"cashierout":"cashierin";}}
async function endAdminElevation(){
 if(!S.adminElevated)return;
 try{
  const r=await api("/api/auth",{action:"admin-logout"});
  S.adminElevated=false;
  if(r.employee){S.employee=r.employee;staff=r.employee.firstName+" "+r.employee.lastName;S.access=(await api("/api/access")).permissions||{};}
  else{S.employee=null;S.access={};staff=null;}
  await bootstrap();top();main();updateMenuLocks();
 }catch(e){text("trialStatus","ADMIN SESSION RESTORE FAILED — "+e.message);}
}
function view(id){
 document.querySelectorAll(".view").forEach(v=>v.classList.toggle("active",v.id===id));
 if(id==="main"&&S.adminElevated)void endAdminElevation();
}
function showPlaceholder(title,description){
 text("placeholderTitle",title);text("placeholderDescription",description);
 text("placeholderMessage",description);
 view("panel-placeholder");
 const back=$("placeholderBack");if(back)back.onclick=()=>{view("main");main();};
}
async function showLocalPanel(id){
 const host=$("placeholderMessage");
 const titles={cashdrawer:"Cash drawer movements",refund:"Refund a payment",payout:"Record a payout",customers:"Customer records",timecard:"Employee time clock",inventory:"Inventory control",appointments:"Appointments",giftcard:"Gift cards"};
 text("placeholderTitle",titles[id]||"Salon workspace");
 text("placeholderDescription","Saved locally on this computer. No internet connection is required.");
 view("panel-placeholder");
 const button='<button class="btn gold" id="localPanelSave">SAVE</button>';
 if(id==="giftcard"){
  if(!S.employee?.isOwner&&S.employee?.role!=="admin"){host.innerHTML="<p>Administrator access is required to issue and view gift cards.</p>";return;}
  const b=await api("/api/pos?action=gift-cards");
  host.innerHTML='<div class="notice">Gift-card codes are displayed only once at issue time. Store the code securely; the database stores a one-way hash.</div><div class="grid two"><div class="field"><label>Gift-card value (UGX)</label><input id="giftCardAmount" type="number" min="1000" max="100000000" step="1000" placeholder="e.g. 50000"></div><div class="field"><label>Minimum value</label><input value="UGX 1,000" disabled></div></div><button class="btn gold" id="issueGiftCard">ISSUE GIFT CARD</button><div id="giftCardIssued" class="notice" hidden></div><h3>Gift-card balances</h3><div class="tablewrap">'+(b.giftCards||[]).map(x=>'<div class="sumrow"><span><b>•••• '+esc(x.code_last4)+'</b><small>Issued '+new Date(x.created_at).toLocaleString()+'</small></span><span>'+cash(x.balance_ugx)+' remaining<small>'+esc(x.status)+' · Original '+cash(x.initial_balance_ugx)+'</small></span>'+(x.status==="active"?'<button class="btn" data-disable-gift-card="'+esc(x.id)+'">DISABLE</button>':'')+'</div>').join('')+'</div><h3>Recent gift-card transactions</h3><div class="tablewrap">'+(b.transactions||[]).map(t=>'<div class="sumrow"><span><b>'+esc(t.transaction_type.toUpperCase())+'</b><small>•••• '+esc(t.code_last4)+' · '+new Date(t.created_at).toLocaleString()+(t.order_id?' · Order '+esc(t.order_id):'')+'</small></span><span>'+cash(t.amount_ugx)+' · Balance '+cash(t.balance_after_ugx)+'</span></div>').join('')+'</div>';
  $("issueGiftCard").onclick=async()=>{const amountUgx=Number($("giftCardAmount").value);if(!Number.isSafeInteger(amountUgx)||amountUgx<1000){alert("Enter a whole-number gift-card value of at least UGX 1,000.");return;}if(!confirm("Issue a gift card for "+cash(amountUgx)+"? The code will be shown once."))return;try{const r=await api("/api/pos",{action:"issue-gift-card",amountUgx});const box=$("giftCardIssued");box.hidden=false;box.innerHTML='<b>Gift card issued. Copy this code now; it cannot be retrieved later.</b><p><code>'+esc(r.giftCard.code)+'</code></p><button class="btn" id="copyGiftCardCode">COPY CODE</button>'; $("copyGiftCardCode").onclick=async()=>{try{await navigator.clipboard.writeText(r.giftCard.code);alert("Gift-card code copied.");}catch{alert("Clipboard unavailable; copy the code manually.");}};$("giftCardAmount").value="";}catch(e){alert(e.message);}};
  host.querySelectorAll("[data-disable-gift-card]").forEach(button=>button.onclick=async()=>{if(!confirm("Disable this gift card? Cards with previous transactions cannot be disabled."))return;try{await api("/api/pos",{action:"disable-gift-card",giftCardId:button.dataset.disableGiftCard});await showLocalPanel("giftcard");}catch(e){alert(e.message);}});
  return;
 }
 if(id==="customers"){
  const b=await api("/api/pos?action=customers");
  host.innerHTML='<div class="grid two"><div class="field"><label>First name</label><input id="custFirst"></div><div class="field"><label>Last name</label><input id="custLast"></div><div class="field"><label>Phone</label><input id="custPhone"></div><div class="field"><label>Email</label><input id="custEmail"></div><div class="field"><label>Notes</label><input id="custNotes"></div></div>'+button+'<h3>Saved customers</h3><div class="tablewrap">'+(b.customers||[]).map(x=>'<div class="sumrow"><span><b>'+esc(x.first_name+' '+(x.last_name||''))+'</b><small> '+esc(x.phone||'')+' · '+Number(x.visit_count||0)+' recorded visits</small></span><span>'+esc(x.email||'')+'<small> Lifetime spend: '+cash(x.total_spend||0)+(x.last_visit?' · Last visit: '+new Date(x.last_visit).toLocaleDateString():'')+'</small></span></div>').join('')+'</div>';
  $("localPanelSave").onclick=async()=>{try{await api("/api/pos",{action:"manage-customer",firstName:$("custFirst").value,lastName:$("custLast").value,phone:$("custPhone").value,email:$("custEmail").value,notes:$("custNotes").value});await showLocalPanel(id);}catch(e){alert(e.message);}};
  return;
 }
 if(id==="cashdrawer"){
  if(!S.session){host.innerHTML='<p>Open a cashier session before recording drawer movements.</p>';return;}
  host.innerHTML='<div class="grid two"><div class="field"><label>Movement</label><select id="cashMoveType"><option value="opening_float">Opening float</option><option value="cash_in">Cash in</option><option value="cash_out">Cash out</option><option value="closing_count">Closing count</option></select></div><div class="field"><label>Amount (UGX)</label><input id="cashMoveAmount" type="number" min="0"></div><div class="field"><label>Reason / note</label><input id="cashMoveReason" maxlength="160"></div></div>'+button+'<p class="muted">Physical cash-drawer kick is not connected; this records the cash movement in the local audit ledger.</p>';
  $("localPanelSave").onclick=async()=>{try{await api("/api/pos",{action:"cash-movement",movementType:$("cashMoveType").value,amount:Number($("cashMoveAmount").value),reason:$("cashMoveReason").value});alert("Cash movement recorded.");$("cashMoveAmount").value="";$("cashMoveReason").value="";}catch(e){alert(e.message);}};
  return;
 }
 if(id==="refund"){
  await ordersLoad();const paid=S.orders.filter(o=>o.status==="SETTLED");
  host.innerHTML='<div class="field"><label>Paid order</label><select id="refundOrder">'+paid.map(o=>'<option value="'+esc(o.dbId)+'">'+esc(o.id)+' · '+cash(o.total)+'</option>').join('')+'</select></div><div class="grid two"><div class="field"><label>Refund amount (UGX)</label><input id="refundAmount" type="number" min="1"></div><div class="field"><label>Refund method</label><select id="refundMethod"><option>Cash</option><option>MTN Mobile Money</option><option>Airtel Money</option><option>Card</option><option>Cheque</option></select></div></div><div class="field"><label>Reason (required)</label><input id="refundReason" maxlength="160"></div>'+button+'<p class="muted">Refunds are separately recorded and cannot exceed the collected amount after previous refunds.</p>';
  $("localPanelSave").onclick=async()=>{try{await api("/api/pos",{action:"create-refund",orderId:$("refundOrder").value,amount:Number($("refundAmount").value),method:$("refundMethod").value,reason:$("refundReason").value});alert("Refund recorded.");await showLocalPanel(id);}catch(e){alert(e.message);}};
  return;
 }
 if(id==="payout"){
  host.innerHTML='<div class="grid two"><div class="field"><label>Amount (UGX)</label><input id="payoutAmount" type="number" min="1"></div><div class="field"><label>Paid to</label><input id="payoutTo"></div></div><div class="field"><label>Reason / description</label><input id="payoutReason" maxlength="160"></div>'+button;
  $("localPanelSave").onclick=async()=>{try{await api("/api/pos",{action:"create-payout",amount:Number($("payoutAmount").value),paidTo:$("payoutTo").value,reason:$("payoutReason").value});alert("Payout recorded.");$("payoutAmount").value="";$("payoutTo").value="";$("payoutReason").value="";}catch(e){alert(e.message);}};
  return;
 }
 if(id==="timecard"){
  const b=await api("/api/pos?action=timecards"),open=(b.timecards||[]).find(x=>x.employee_id===S.employee.id&&!x.clock_out);
  host.innerHTML='<p>'+ (open?'You are currently clocked in since '+new Date(open.clock_in).toLocaleString():'You are currently clocked out.')+'</p><button class="btn gold" id="timeClockAction">'+(open?'CLOCK OUT':'CLOCK IN')+'</button><h3>Recent time records</h3>'+ (b.timecards||[]).filter(x=>x.employee_id===S.employee.id).slice(0,20).map(x=>'<div class="sumrow"><span>'+new Date(x.clock_in).toLocaleString()+'</span><span>'+(x.clock_out?new Date(x.clock_out).toLocaleString():'OPEN')+'</span></div>').join('');
  $("timeClockAction").onclick=async()=>{try{await api("/api/pos",{action:"timeclock",actionType:open?"clock-out":"clock-in"});await showLocalPanel(id);}catch(e){alert(e.message);}};
  return;
 }
 if(id==="inventory"){
  const b=await api("/api/pos?action=inventory");
  host.innerHTML='<h2>Retail products for sale</h2><div class="grid two"><div class="field"><label>Product name</label><input id="productName"></div><div class="field"><label>SKU / barcode</label><input id="productSku"></div><div class="field"><label>Selling price (UGX)</label><input id="productPrice" type="number" min="1"></div><div class="field"><label>Cost (UGX)</label><input id="productCost" type="number" min="0" value="0"></div><div class="field"><label>Initial quantity</label><input id="productQty" type="number" min="0" value="0"></div><div class="field"><label>Reorder level</label><input id="productReorder" type="number" min="0" value="0"></div></div><button class="btn gold" id="productCreate">ADD RETAIL PRODUCT</button><h3>Products in stock</h3>'+(b.products||[]).map(x=>'<div class="sumrow"><span><b>'+esc(x.name)+'</b><small> '+esc(x.sku||'')+'</small></span><span>'+esc(x.quantity)+' in stock · '+cash(x.price_ugx)+'</span><button class="btn" data-product-stock="'+esc(x.id)+'">ADJUST</button></div>').join('')+'<hr><h2>Consumable inventory</h2><div class="grid two"><div class="field"><label>Item name</label><input id="stockName"></div><div class="field"><label>SKU</label><input id="stockSku"></div><div class="field"><label>Unit</label><input id="stockUnit" value="unit"></div><div class="field"><label>Reorder level</label><input id="stockReorder" type="number" min="0" value="0"></div><div class="field"><label>Unit cost (UGX)</label><input id="stockCost" type="number" min="0" value="0"></div></div><button class="btn gold" id="stockCreate">ADD ITEM</button><h3>Consumables on hand</h3>'+(b.items||[]).map(x=>'<div class="sumrow"><span><b>'+esc(x.name)+'</b><small> '+esc(x.sku||'')+'</small></span><span>'+esc(x.quantity)+' '+esc(x.unit)+' · reorder at '+esc(x.reorder_level)+'</span><button class="btn" data-stock="'+esc(x.id)+'">ADJUST</button></div>').join('');
  $("productCreate").onclick=async()=>{try{await api("/api/pos",{action:"manage-product",name:$("productName").value,sku:$("productSku").value,priceUgx:Number($("productPrice").value),costUgx:Number($("productCost").value),initialQuantity:Number($("productQty").value),reorderLevel:Number($("productReorder").value)});await showLocalPanel(id);}catch(e){alert(e.message);}};
  host.querySelectorAll("[data-product-stock]").forEach(x=>x.onclick=async()=>{const delta=Number(prompt("Enter product stock change. Use a negative number for stock out."));if(!Number.isInteger(delta)||delta===0)return;const reason=prompt("Reason for product stock adjustment");if(reason===null)return;try{await api("/api/pos",{action:"product-stock-adjust",productId:x.dataset.productStock,quantityDelta:delta,reason});await showLocalPanel(id);}catch(e){alert(e.message);}});
  $("stockCreate").onclick=async()=>{try{await api("/api/pos",{action:"manage-inventory-item",name:$("stockName").value,sku:$("stockSku").value,unit:$("stockUnit").value,reorderLevel:Number($("stockReorder").value),costUgx:Number($("stockCost").value)});await showLocalPanel(id);}catch(e){alert(e.message);}};
  host.querySelectorAll("[data-stock]").forEach(x=>x.onclick=async()=>{const delta=Number(prompt("Enter stock change. Use a negative number for stock out."));if(!Number.isFinite(delta)||delta===0)return;const reason=prompt("Reason for stock adjustment");if(reason===null)return;try{await api("/api/pos",{action:"stock-adjust",itemId:x.dataset.stock,quantityDelta:delta,reason});await showLocalPanel(id);}catch(e){alert(e.message);}});
  return;
 }
 if(id==="appointments"){
  await bootstrap();const b=await api("/api/pos?action=appointments"),customers=(await api("/api/pos?action=customers")).customers||[];
  host.innerHTML='<div class="grid two"><div class="field"><label>Customer</label><select id="apptCustomer"><option value="">Walk-in / not assigned</option>'+customers.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.first_name+' '+(x.last_name||''))+'</option>').join('')+'</select></div><div class="field"><label>Stylist</label><select id="apptStylist"><option value="">Unassigned</option>'+S.stylists.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.display_name)+'</option>').join('')+'</select></div><div class="field"><label>Service</label><select id="apptService"><option value="">Not selected</option>'+S.services.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.name)+'</option>').join('')+'</select></div><div class="field"><label>Start</label><input id="apptStart" type="datetime-local"></div><div class="field"><label>End</label><input id="apptEnd" type="datetime-local"></div><div class="field"><label>Notes</label><input id="apptNotes"></div></div><button class="btn gold" id="apptCreate">BOOK APPOINTMENT</button><h3>Upcoming appointments</h3>'+(b.appointments||[]).map(x=>'<div class="sumrow"><span><b>'+esc(x.customer_name||'Walk-in')+'</b><small> '+esc(x.service_name||'Service')+' · '+esc(x.stylist_name||'Unassigned')+'</small></span><span>'+new Date(x.starts_at).toLocaleString()+' · '+esc(x.status)+'</span><span class="row"><button class="btn" data-appt-done="'+esc(x.id)+'">COMPLETE</button><button class="btn red" data-appt-cancel="'+esc(x.id)+'">CANCEL</button></span></div>').join('');
  $("apptCreate").onclick=async()=>{try{await api("/api/pos",{action:"manage-appointment",customerId:$("apptCustomer").value,stylistId:$("apptStylist").value,serviceId:$("apptService").value,startsAt:$("apptStart").value,endsAt:$("apptEnd").value,notes:$("apptNotes").value});alert("Appointment booked.");await showLocalPanel(id);}catch(e){alert(e.message);}};
  const updateAppointment=async(appointmentId,status)=>{const appt=(b.appointments||[]).find(x=>x.id===appointmentId);if(!appt)return;try{await api("/api/pos",{action:"manage-appointment",id:appt.id,customerId:appt.customer_id,stylistId:appt.stylist_id,serviceId:appt.service_id,startsAt:appt.starts_at,endsAt:appt.ends_at,status,notes:appt.notes});await showLocalPanel(id);}catch(e){alert(e.message);}};
  host.querySelectorAll("[data-appt-done]").forEach(x=>x.onclick=()=>updateAppointment(x.dataset.apptDone,"completed"));
  host.querySelectorAll("[data-appt-cancel]").forEach(x=>x.onclick=()=>updateAppointment(x.dataset.apptCancel,"cancelled"));
 }
}
async function show(id){
 if(S.employee?.mustChangePin&&id!=="backoffice"&&id!=="login"){
  alert("This is the temporary owner PIN. Change it in Back Office before using the POS.");
  id="backoffice";
 }
 if(id==="login"){view("login");return;}
 if(id==="main"){view("main");main();updateMenuLocks();return;}
 if(id==="panel-placeholder"){view(id);return;}
 if(!S.employee){view("main");openPanelPin(id);return;}
 const area={order:"orders",recall:"orders",settlement:"orders",reports:"reports",cashout:"cashier",backoffice:"backoffice",exit:"cashier",cashdrawer:"cashier",refund:"void",payout:"cashier",giftcard:"orders",customers:"customers",timecard:"timecard",inventory:"inventory",appointments:"appointments",cashierin:"cashier",cashierout:"cashier"}[id];
 if(area&&!can(area)){alert("Your account does not have access to "+id.toUpperCase()+".");return;}
 try{
  if(["order","recall","settlement","reports","cashout","backoffice"].includes(id))await bootstrap();
  if(id==="order"){
   if(S.session&&S.session.employee_id!==S.employee.id)throw Error("Another cashier session is open. Close it before starting a new shift.");
   if(!S.session)S.session=(await api("/api/pos",{action:"open-cashier"})).session;
   sessionOpen=true;openedAt=new Date(S.session.started_at).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"});openedDate=new Date(S.session.started_at).toLocaleDateString();
  }
  if(["recall","settlement","reports","cashout"].includes(id))await ordersLoad();
  if(["cashdrawer","refund","payout","customers","timecard","inventory","appointments","giftcard"].includes(id)){
   await showLocalPanel(id);updateMenuLocks();return;
  }
  if(id==="exit"){
   const labels={giftcard:"Gift Cards",exit:"Exit"};
   const descriptions={giftcard:"Gift card issuance and redemption are not implemented in this release.",exit:"Use the window close control to exit Salon De Styles."};
   showPlaceholder(labels[id],descriptions[id]);updateMenuLocks();return;
  }
  view(id);
  if(id==="order"){catalog();renderLines();}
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
 try{
  if(S.session){
   const summary=await api("/api/pos?action=cashier-summary&sessionId="+encodeURIComponent(S.session.id));
   if(summary.cashCountedUgx===null){alert("Record the closing cash count before signing out.");await show("cashout");return;}
   await api("/api/pos",{action:"close-cashier"});
  }
  await api("/api/auth",{action:"logout"});
 }catch(e){alert(e.message);return;}
 S.employee=null;S.access={};S.session=null;S.orders=[];orders=[];sessionOpen=false;staff=null;top();show("login");
}
function catalog(){
 const host=$("serviceCatalog");if(!host)return;
 const serviceHtml=S.services.map(s=>'<button class="servicebtn" data-service="'+esc(s.id)+'"><b>'+esc(s.name)+'</b><small>'+esc(s.category_name||"General")+'</small><strong>'+cash(s.price_ugx)+'</strong></button>').join("");
 const productHtml=S.products.map(p=>'<button class="servicebtn productbtn" data-product="'+esc(p.id)+'"><b>'+esc(p.name)+'</b><small>Retail · '+esc(p.quantity)+' in stock</small><strong>'+cash(p.price_ugx)+'</strong></button>').join("");
 host.innerHTML=serviceHtml+productHtml||'<div class="empty">Add services or retail products in Back Office.</div>';
 host.querySelectorAll("[data-service]").forEach(b=>b.onclick=()=>addLineLive(b.dataset.service));
 host.querySelectorAll("[data-product]").forEach(b=>b.onclick=()=>addProductLine(b.dataset.product));
}
function addProductLine(id){
 const p=S.products.find(x=>x.id===id);if(!p)return;
 if(p.quantity<1){alert("This product is out of stock.");return;}
 S.lines.push({service:p.name,serviceId:null,productId:p.id,price:Number(p.price_ugx),qty:1,stylistId:null,barber:"Retail"});
 lines=S.lines;renderLines();
}
function addLineLive(id){
 const s=S.services.find(x=>x.id===id);if(!s)return;
 const p=s.prompt_for_price?Number(prompt("Enter price in UGX for "+s.name,"")):Number(s.price_ugx);
 if(!Number.isSafeInteger(p)||p<1){alert("Enter a valid whole-number UGX price.");return;}
 S.lines.push({service:s.name,serviceId:s.id,price:p,qty:1,stylistId:S.stylists[0]?.id||null,barber:S.stylists[0]?.display_name||"Unassigned"});lines=S.lines;renderLines();
}
function renderLines(){
 const body=$("orderLines");if(!body)return;text("lineCount",S.lines.length+" active items");
 body.innerHTML=S.lines.length?S.lines.map((l,i)=>'<tr><td>'+esc(l.service)+'</td><td><select data-stylist="'+i+'">'+S.stylists.map(s=>'<option value="'+esc(s.id)+'" '+(s.id===l.stylistId?"selected":"")+'>'+esc(s.display_name)+'</option>').join("")+'<option value="" '+(!l.stylistId?"selected":"")+'>Unassigned</option></select></td><td><div class="row" style="gap:4px;flex-wrap:nowrap"><button class="btn" data-down="'+i+'">−</button><input data-qty="'+i+'" type="number" min="1" max="100" value="'+l.qty+'" style="width:55px"><button class="btn" data-up="'+i+'">+</button></div></td><td>'+cash(l.price)+'</td><td>'+cash(l.price*l.qty)+'</td><td><button class="btn red" data-remove="'+i+'">REMOVE</button></td></tr>').join(""):'<tr><td colspan="6" class="empty">No services added yet.</td></tr>';
 body.querySelectorAll("[data-stylist]").forEach(x=>x.onchange=()=>{const l=S.lines[+x.dataset.stylist];l.stylistId=x.value||null;l.barber=S.stylists.find(s=>s.id===l.stylistId)?.display_name||"Unassigned";});
 body.querySelectorAll("[data-qty]").forEach(x=>x.onchange=()=>{S.lines[+x.dataset.qty].qty=Math.max(1,Math.min(100,Number(x.value)||1));renderLines();});
 body.querySelectorAll("[data-up]").forEach(x=>x.onclick=()=>{const l=S.lines[+x.dataset.up];l.qty=Math.min(100,l.qty+1);renderLines();});
 body.querySelectorAll("[data-down]").forEach(x=>x.onclick=()=>{const l=S.lines[+x.dataset.down];l.qty=Math.max(1,l.qty-1);renderLines();});
 body.querySelectorAll("[data-remove]").forEach(x=>x.onclick=()=>{S.lines.splice(+x.dataset.remove,1);renderLines();});
 const subtotal=S.lines.reduce((n,l)=>n+l.price*l.qty,0),discount=Math.max(0,Math.trunc(Number($("discountAmount")?.value||0))),total=Math.max(0,subtotal-discount);if($("discountControls"))$("discountControls").hidden=!(S.employee?.isOwner||S.employee?.role==="admin");text("subtotal",cash(subtotal));text("discountValue",cash(discount));text("total",cash(total));lines=S.lines;
}
async function saveOrder(){
 if(!S.lines.length){alert("Add at least one service.");return;}
 try{
  const b=await api("/api/pos",{action:"create-order",items:S.lines.map(l=>({serviceId:l.serviceId,productId:l.productId||null,quantity:l.qty,stylistId:l.stylistId,unitPrice:l.price})),customerId:$("orderCustomer")?.value||null,discountUgx:Number($("discountAmount")?.value||0),discountReason:$("discountReason")?.value.trim()||"",paymentReference:$("paymentRef").value.trim()});
  const o={id:b.order.orderNumber,dbId:b.order.id,time:new Date().toLocaleTimeString(),date:new Date().toLocaleDateString(),cashier:staff,subtotal:b.order.subtotalUgx,discount:b.order.discountUgx||0,discountReason:$("discountReason")?.value.trim()||"",total:b.order.totalUgx,amountPaid:0,balance:b.order.balanceUgx,status:"PENDING",payment:"Unpaid",reference:$("paymentRef").value.trim(),lines:S.lines.map(l=>({...l}))};
  S.lines=[];lines=[];if($("discountAmount"))$("discountAmount").value="0";if($("discountReason"))$("discountReason").value="";await bootstrap();await ordersLoad();lastOrder=o;$("receiptPrint").innerHTML=buildReceipt(o,1);$("receiptModal").classList.add("open");renderLines();
 }catch(e){alert(e.message);}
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
function updateSettlementReferenceField(){
 const input=$("settleReference"),label=input?.previousElementSibling;if(!input||!label)return;
 const gift=settlementMethod==="Gift Card";label.textContent=gift?"Gift-card code (required)":"Transaction reference (optional)";
 input.placeholder=gift?"Enter gift-card code (SDS-...)":"Mobile money / receipt reference";input.autocomplete="off";
}
function openSettle(id){
 S.settlement=S.orders.find(o=>o.dbId===id);if(!S.settlement)return;
 const o=S.settlement;text("settleOrderNo",o.id);text("settleTicketNo",o.id);text("settleDue",cash(o.total));text("settlePaid",cash(o.amountPaid));text("settleBalance",cash(o.balance));$("cashTendered").value="";
 settlementMethod="Cash";document.querySelectorAll("[data-method]").forEach(b=>b.classList.toggle("selected",b.dataset.method==="Cash"));if($("settleReference"))$("settleReference").value="";updateSettlementReferenceField();show("settlement");
}
async function pay(){
 const o=S.settlement;if(!o)return;const tender=Number($("cashTendered").value),method=settlementMethod==="Credit / Debit Card"?"Card":settlementMethod;
 if(!Number.isSafeInteger(tender)||tender<1){alert("Enter a whole-number amount received.");return;}
 const amount=Math.min(tender,o.balance),reference=$("settleReference")?.value.trim()||"";if(method!=="Cash"&&tender!==amount){alert("For non-cash payments, enter the exact amount being paid.");return;}if(method==="Gift Card"&&!reference){alert("Enter the gift-card code to redeem.");$("settleReference")?.focus();return;}
 try{await api("/api/pos",{action:"add-payment",orderId:o.dbId,amount,tendered:method==="Cash"?tender:amount,method,reference});await ordersLoad();const next=S.orders.find(x=>x.dbId===o.dbId);S.settlement=null;S.mode=next?.status==="SETTLED"?"paid":"pending";alert(next?.status==="SETTLED"?"Payment completed. Change due: "+cash(Math.max(0,tender-amount)):"Partial payment saved. Remaining balance: "+cash(next?.balance||0));show("recall");}
 catch(e){alert(e.message);}
}
async function reports(){
 const b=await api("/api/pos?action=reports");text("reportSales",cash(b.today?.net_collected_ugx??b.today?.collected_ugx??0));text("reportOrders",(b.today?.order_count||0)+" orders today");text("reportScope",can("backoffice")?"Administrator · all employees":"Your own sales only");
 let p=$("reportMethods");if(!p){p=document.createElement("p");p.id="reportMethods";p.className="muted";$("reportSales").parentElement.appendChild(p);}
 p.textContent=(b.paymentMethods||[]).map(x=>x.method+": "+cash(x.amount_ugx)).join(" · ")+" · Refunds: "+cash(b.refundsUgx||0)+" · Payouts: "+cash(b.payoutsUgx||0);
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
 let recon=$("cashReconciliation");if(!recon){recon=document.createElement("div");recon.id="cashReconciliation";recon.className="card";$("cashout").appendChild(recon);}
 recon.innerHTML='<h2>Cash reconciliation</h2><div class="summary"><div class="sumrow"><span>Expected cash in drawer</span><b>'+cash(sessionSummary?.cashExpectedUgx||0)+'</b></div><div class="sumrow"><span>Cash counted</span><b>'+(sessionSummary?.cashCountedUgx===null||sessionSummary?.cashCountedUgx===undefined?'Not recorded':cash(sessionSummary.cashCountedUgx))+'</b></div><div class="sumrow"><span>Over / short</span><b>'+(sessionSummary?.cashDiscrepancyUgx===null||sessionSummary?.cashDiscrepancyUgx===undefined?'Awaiting count':cash(sessionSummary.cashDiscrepancyUgx))+'</b></div><div class="sumrow"><span>Cash refunds</span><b>'+cash(sessionSummary?.cashRefundsUgx||0)+'</b></div><div class="sumrow"><span>Cash payouts</span><b>'+cash(sessionSummary?.cashPayoutsUgx||0)+'</b></div></div><div class="grid two" style="margin-top:12px"><div class="field"><label>Actual cash counted (UGX)</label><input id="closingCashCount" type="number" min="0"></div><div class="field"><label>Closing note</label><input id="closingCashNote" placeholder="Optional discrepancy explanation"></div></div><button class="btn gold" id="saveClosingCount">RECORD CLOSING COUNT</button>';
 $("saveClosingCount").onclick=async()=>{try{const amount=Number($("closingCashCount").value);if(!Number.isSafeInteger(amount)||amount<0)throw Error("Enter the whole-number cash counted.");await api("/api/pos",{action:"cash-movement",movementType:"closing_count",amount,reason:$("closingCashNote").value.trim()||"Cashier closing count"});await cashout();alert("Closing cash count recorded.");}catch(e){alert(e.message);}};

}
async function commissionsRender(){
 let h=$("commissionManagement");if(!h){h=document.createElement("div");h.id="commissionManagement";h.className="card";$("bo-store").appendChild(h);}
 const b=await api("/api/pos?action=commissions");
 h.innerHTML='<h2>Stylist commission rules</h2><p class="muted">Set a percentage and/or fixed amount per completed service line. Commission becomes earned when the order is fully paid; refunds create proportional reversals.</p><div class="grid two"><div class="field"><label>Service</label><select id="commissionService">'+S.services.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.name)+'</option>').join("")+'</select></div><div class="field"><label>Stylist (optional: default for all stylists)</label><select id="commissionStylist"><option value="">All stylists</option>'+S.stylists.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.display_name)+'</option>').join("")+'</select></div><div class="field"><label>Commission percentage</label><input id="commissionRate" type="number" min="0" max="100" step="0.1" value="0"></div><div class="field"><label>Fixed commission per service (UGX)</label><input id="commissionFlat" type="number" min="0" value="0"></div></div><button class="btn gold" id="saveCommissionRule">SAVE COMMISSION RULE</button><h3>Active rules</h3>'+(b.rules||[]).map(x=>'<div class="sumrow"><span><b>'+esc(x.service_name)+'</b><small> '+esc(x.stylist_name||"All stylists")+'</small></span><span>'+Number(x.rate_basis_points)/100+'% + '+cash(x.flat_ugx)+'</span></div>').join("")+'<h3>Commission balances</h3>'+(b.totals||[]).map(x=>'<div class="sumrow"><span><b>'+esc(x.display_name)+'</b><small> Earned '+cash(x.earned_ugx)+' · Paid '+cash(x.paid_ugx)+'</small></span><b>Due '+cash(x.due_ugx)+'</b></div>').join("")+'<h3>Pay earned commission</h3><div class="grid two"><div class="field"><label>Stylist</label><select id="commissionPayStylist">'+S.stylists.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.display_name)+'</option>').join("")+'</select></div><div class="field"><label>Amount (UGX)</label><input id="commissionPayAmount" type="number" min="1"></div><div class="field"><label>Payment note</label><input id="commissionPayNote"></div></div><button class="btn gold" id="payCommission">RECORD COMMISSION PAYMENT</button><h3>Recent commission ledger</h3>'+(b.ledger||[]).slice(0,100).map(x=>'<div class="sumrow"><span>'+esc(x.stylist_name)+' · '+esc(x.order_number)+'<small> '+esc(x.entry_type)+' · '+esc(x.status)+'</small></span><b>'+cash(x.amount_ugx)+'</b></div>').join("");
 $("payCommission").onclick=async()=>{try{await api("/api/pos",{action:"pay-commission",stylistId:$("commissionPayStylist").value,amount:Number($("commissionPayAmount").value),note:$("commissionPayNote").value});await commissionsRender();alert("Commission payment recorded.");}catch(e){alert(e.message);}};
 $("saveCommissionRule").onclick=async()=>{try{await api("/api/pos",{action:"manage-commission-rule",serviceId:$("commissionService").value,stylistId:$("commissionStylist").value||null,ratePercent:Number($("commissionRate").value),flatUgx:Number($("commissionFlat").value)});await commissionsRender();alert("Commission rule saved.");}catch(e){alert(e.message);}};
}
function backofficeTab(id){document.querySelectorAll("[data-bo-panel]").forEach(p=>p.classList.toggle("active",p.dataset.boPanel===id));document.querySelectorAll("[data-bo-tab]").forEach(b=>{const active=b.dataset.boTab===id;b.classList.toggle("active",active);b.setAttribute("aria-selected",active?"true":"false");});}
async function backoffice(){
 await bootstrap();servicesRender();stylistsRender();categoriesRender();settingsRender();
 if(S.employee?.isOwner||S.employee?.role==="admin")await employeesRender();
 if(can("audit"))await auditRender();
 if(can("reports"))await commissionsRender();
 document.querySelectorAll("[data-bo-tab]").forEach(b=>b.onclick=()=>backofficeTab(b.dataset.boTab));
 backofficeTab("general");
}
function categoriesRender(){
 const select=$("serviceCategory");
 if(select)select.innerHTML='<option value="">General</option>'+S.categories.map(c=>'<option value="'+esc(c.id)+'">'+esc(c.name)+'</option>').join("");
 let h=$("categoryManagement");if(!h){h=document.createElement("div");h.id="categoryManagement";h.className="card";$("bo-store").appendChild(h);}
 h.innerHTML='<h2>Service categories</h2><div class="row"><input id="newCategoryName" placeholder="New category name"><button class="btn gold" id="addCategory">ADD CATEGORY</button></div><div style="margin-top:10px">'+S.categories.map(c=>'<div class="sumrow"><span>'+esc(c.name)+' · order '+esc(c.sort_order)+'</span><span class="row"><button class="btn" data-category-edit="'+esc(c.id)+'">EDIT</button><button class="btn" data-category-off="'+esc(c.id)+'">DEACTIVATE</button></span></div>').join("")+'</div>';
 $("addCategory").onclick=async()=>{const name=$("newCategoryName").value.trim();if(!name)return;try{await api("/api/pos",{action:"manage-category",name,active:true,sortOrder:S.categories.length});await bootstrap();categoriesRender();}catch(e){alert(e.message);}};
 h.querySelectorAll("[data-category-off]").forEach(b=>b.onclick=async()=>{const cat=S.categories.find(x=>x.id===b.dataset.categoryOff);try{await api("/api/pos",{action:"manage-category",id:cat.id,name:cat.name,active:false,sortOrder:cat.sort_order});await bootstrap();categoriesRender();}catch(e){alert(e.message);}});
 h.querySelectorAll("[data-category-edit]").forEach(b=>b.onclick=async()=>{const cat=S.categories.find(x=>x.id===b.dataset.categoryEdit);const name=prompt("Category name",cat.name);if(name===null)return;const order=Number(prompt("Display order (0 or higher)",String(cat.sort_order)));if(!Number.isInteger(order)||order<0){alert("Enter a whole-number display order.");return;}try{await api("/api/pos",{action:"manage-category",id:cat.id,name,active:true,sortOrder:order});await bootstrap();categoriesRender();}catch(e){alert(e.message);}});
}
function settingsRender(){
 let h=$("settingsManagement");if(!h){h=document.createElement("div");h.id="settingsManagement";h.className="card";$("bo-general").appendChild(h);}
 const s=S.settings||{},w=S.systemSettings||{stationName:"Reception",printerMode:"browser",paperWidthMm:80,receiptCopies:1,cashEnabled:true,mtnEnabled:true,airtelEnabled:true,cardEnabled:false};
 h.innerHTML='<h2>Salon identity</h2><div class="grid two"><div class="field"><label>Salon name</label><input id="setSalonName" value="'+esc(s.salon_name||"Salon de Styles")+'"></div><div class="field"><label>Phone</label><input id="setPhone" value="'+esc(s.phone_number||"")+'"></div><div class="field"><label>Address</label><input id="setAddress" value="'+esc(s.address||"")+'"></div><div class="field"><label>City</label><input id="setCity" value="'+esc(s.city||"")+'"></div><div class="field"><label>Region</label><input id="setRegion" value="'+esc(s.region||"")+'"></div></div><button class="btn gold" id="saveSettings">SAVE SALON DETAILS</button><hr style="border:0;border-top:1px solid var(--line);margin:18px 0"><h2>Workstation & receipt configuration</h2><div class="grid two"><div class="field"><label>Workstation name</label><input id="setStationName" maxlength="60" value="'+esc(w.stationName)+'"></div><div class="field"><label>Printer connection</label><select id="setPrinterMode"><option value="browser" selected>Browser print dialog</option><option value="network" disabled>Network / thermal printer (not configured)</option></select></div><div class="field"><label>Receipt paper width</label><select id="setPaperWidth"><option value="58" '+(w.paperWidthMm===58?"selected":"")+'>58 mm</option><option value="80" '+(w.paperWidthMm===80?"selected":"")+'>80 mm</option></select></div><div class="field"><label>Receipt copies</label><select id="setReceiptCopies"><option value="1" '+(w.receiptCopies===1?"selected":"")+'>1 copy</option><option value="2" '+(w.receiptCopies===2?"selected":"")+'>2 copies</option><option value="3" '+(w.receiptCopies===3?"selected":"")+'>3 copies</option></select></div></div><p class="muted">Mobile money provider status: manual recording only. Provider credentials and webhook verification are not connected.</p><div class="row"><label><input type="checkbox" id="setCash" '+(w.cashEnabled?"checked":"")+'> Cash</label><label><input type="checkbox" id="setMtn" '+(w.mtnEnabled?"checked":"")+'> MTN MoMo (manual)</label><label><input type="checkbox" id="setAirtel" '+(w.airtelEnabled?"checked":"")+'> Airtel Money (manual)</label><label><input type="checkbox" id="setCard" '+(w.cardEnabled?"checked":"")+'> Card</label></div><button class="btn gold" id="saveSystemSettings" style="margin-top:12px">SAVE WORKSTATION SETTINGS</button>';
 h.innerHTML+='<hr style="border:0;border-top:1px solid var(--line);margin:18px 0"><h2>Local database protection</h2><p class="muted">Create a portable backup or restore a previously verified Salon De Styles backup. Store backups somewhere separate from this computer.</p><div class="row"><button class="btn gold" id="backupDatabase">BACK UP DATA</button><button class="btn red" id="restoreDatabase">RESTORE BACKUP</button></div>';
 $("backupDatabase").onclick=async()=>{try{if(!window.genesisDesktop?.backupDatabase)throw Error("Backup is available in the installed Windows desktop app.");const r=await window.genesisDesktop.backupDatabase();if(!r.canceled){text("backupStatus",new Date().toLocaleString());alert("Backup saved: "+r.path);}}catch(e){alert(e.message);}};
 $("restoreDatabase").onclick=async()=>{try{if(!window.genesisDesktop?.restoreDatabase)throw Error("Restore is available in the installed Windows desktop app.");const r=await window.genesisDesktop.restoreDatabase();if(r?.restored)alert("Backup restored. The app is reloading.");}catch(e){alert(e.message);}};
 $("saveSettings").onclick=async()=>{try{await api("/api/pos",{action:"update-settings",salonName:$("setSalonName").value.trim(),phoneNumber:$("setPhone").value.trim(),address:$("setAddress").value.trim(),city:$("setCity").value.trim(),region:$("setRegion").value.trim()});await bootstrap();settingsRender();alert("Salon settings saved.");}catch(e){alert(e.message);}};
 $("saveSystemSettings").onclick=async()=>{try{await api("/api/pos",{action:"update-system-settings",stationName:$("setStationName").value.trim(),printerMode:$("setPrinterMode").value,paperWidthMm:Number($("setPaperWidth").value),receiptCopies:Number($("setReceiptCopies").value),cashEnabled:$("setCash").checked,mtnEnabled:$("setMtn").checked,airtelEnabled:$("setAirtel").checked,cardEnabled:$("setCard").checked});await bootstrap();settingsRender();alert("Workstation settings saved.");}catch(e){alert(e.message);}};
 let providerPanel=$("providerStatus")?.parentElement;if(!providerPanel){providerPanel=document.createElement("div");providerPanel.className="card";providerPanel.innerHTML='<h2>Payment provider connection status</h2><div id="providerStatus" class="muted">Checking provider configuration…</div>';h.after(providerPanel);}
 api("/api/payment-status").then(result=>{const target=$("providerStatus");if(!target)return;const p=result.payments||{};target.innerHTML='<div class="sumrow"><span>Cash</span><b>Available · manual</b></div><div class="sumrow"><span>MTN MoMo</span><b>'+esc((p.mtn?.status||"unknown").replaceAll("_"," "))+'</b></div><div class="sumrow"><span>Airtel Money</span><b>'+esc((p.airtel?.status||"unknown").replaceAll("_"," "))+'</b></div><div class="sumrow"><span>Card</span><b>'+esc(p.card?.status||"unknown")+'</b></div><small>'+esc(result.note||"")+'</small>';}).catch(e=>{const target=$("providerStatus");if(target)target.textContent=e.message;});

}
async function auditRender(){
 let h=$("auditManagement");if(!h){h=document.createElement("div");h.id="auditManagement";h.className="card";$("bo-general").appendChild(h);}
 const b=await api("/api/pos?action=audit");
 h.innerHTML='<h2>Recent audit activity</h2>'+((b.events||[]).map(e=>'<div class="sumrow" style="padding:8px 0;border-bottom:1px solid var(--line)"><span><b>'+esc(e.action)+'</b><br><small>'+esc(e.actor_name_snapshot+' · '+e.entity_type+' · '+new Date(e.created_at).toLocaleString())+'</small></span><small>'+esc(e.entity_id||"")+'</small></div>').join("")||'<p class="muted">No audit events yet.</p>');
}
function servicesRender(){
 const h=$("serviceList");h.innerHTML=S.services.map(s=>'<div class="sumrow"><span>'+esc(s.name)+' · '+esc(s.category_name||"General")+'</span><b>'+cash(s.price_ugx)+'</b><span class="row"><button class="btn" data-service-edit="'+esc(s.id)+'">EDIT</button><button class="btn" data-service-remove="'+esc(s.id)+'">DEACTIVATE</button></span></div>').join("")||'<div class="empty">No services configured.</div>';
 h.querySelectorAll("[data-service-remove]").forEach(b=>b.onclick=async()=>{const s=S.services.find(x=>x.id===b.dataset.serviceRemove);try{await api("/api/pos",{action:"manage-service",id:s.id,name:s.name,categoryId:s.category_id,price:Number(s.price_ugx),promptForPrice:s.prompt_for_price,promptForQuantity:s.prompt_for_quantity,active:false});await bootstrap();servicesRender();catalog();}catch(e){alert(e.message);}});
 h.querySelectorAll("[data-service-edit]").forEach(b=>b.onclick=async()=>{const s=S.services.find(x=>x.id===b.dataset.serviceEdit);const name=prompt("Service name",s.name);if(name===null)return;const price=Number(prompt("Price in UGX (whole number)",String(s.price_ugx)));if(!Number.isSafeInteger(price)||price<0){alert("Enter a valid whole-number price.");return;}try{await api("/api/pos",{action:"manage-service",id:s.id,name,categoryId:s.category_id,price,promptForPrice:s.prompt_for_price,promptForQuantity:s.prompt_for_quantity,active:true});await bootstrap();servicesRender();catalog();}catch(e){alert(e.message);}});
}
function stylistsRender(){
 const h=$("barberList");h.innerHTML=S.stylists.map(s=>'<div class="row" style="justify-content:space-between;border:1px solid var(--line);border-radius:9px;padding:9px 10px"><span>'+esc(s.display_name)+'</span><span class="row"><button class="btn" data-stylist-edit="'+esc(s.id)+'">RENAME</button><button class="btn" data-stylist-remove="'+esc(s.id)+'">DEACTIVATE</button></span></div>').join("")||'<span class="muted">No stylists configured.</span>';
 h.querySelectorAll("[data-stylist-remove]").forEach(b=>b.onclick=async()=>{const s=S.stylists.find(x=>x.id===b.dataset.stylistRemove);try{await api("/api/pos",{action:"manage-stylist",id:s.id,name:s.display_name,active:false});await bootstrap();stylistsRender();}catch(e){alert(e.message);}});
 h.querySelectorAll("[data-stylist-edit]").forEach(b=>b.onclick=async()=>{const s=S.stylists.find(x=>x.id===b.dataset.stylistEdit);const name=prompt("Stylist name",s.display_name);if(name===null)return;try{await api("/api/pos",{action:"manage-stylist",id:s.id,name,active:true});await bootstrap();stylistsRender();}catch(e){alert(e.message);}});
}
async function employeesRender(){
 let h=$("employeeManagement");if(!h){h=document.createElement("div");h.id="employeeManagement";h.className="card";$("bo-station").appendChild(h);}
 const b=await api("/api/owner");S.employees=b.employees||[];const areas=b.areas||["backoffice","reports","cashier","orders","services","stylists","employees","settings","audit","void"];
 const labels={backoffice:"Back Office",reports:"Reports",cashier:"Cashier sessions",orders:"Orders & recall",services:"Service catalogue",stylists:"Stylists",employees:"Staff accounts",settings:"Salon & workstation settings",audit:"Audit history",void:"Void orders"};
 h.innerHTML='<h2>Administrator account & staff access</h2><p class="muted">Manage accounts, PINs, roles and every function permission here. PINs are securely hashed and never displayed.</p><div class="card"><h3>My administrator PIN</h3><div class="row"><input id="myAdminPin" type="password" inputmode="numeric" maxlength="4" placeholder="New PIN (1–4 digits)"><button class="btn gold" id="saveMyAdminPin">CHANGE MY PIN</button></div></div><h3>Create staff account</h3><div class="grid three"><div class="field"><label>First name</label><input id="newStaffFirst" maxlength="80"></div><div class="field"><label>Last name</label><input id="newStaffLast" maxlength="80"></div><div class="field"><label>Role</label><select id="newStaffRole"><option value="cashier">Staff / Cashier</option><option value="admin">Administrator · all functions</option></select></div></div><div class="field"><label>PIN (1–4 digits)</label><input id="newStaffPin" type="password" maxlength="4" inputmode="numeric"></div><div class="field"><label>Function permissions for Staff / Cashier role</label><div class="grid two">'+areas.map(a=>'<label><input type="checkbox" id="newperm-'+a+'" '+(["orders","cashier"].includes(a)?"checked":"")+'> '+esc(labels[a]||a)+'</label>').join("")+'</div></div><button class="btn gold" id="createStaff">CREATE STAFF ACCOUNT</button><h3 style="margin-top:24px">Existing accounts</h3><div id="staffRows">'+S.employees.map(e=>'<div class="card" data-employee-card="'+esc(e.id)+'"><div class="row" style="justify-content:space-between"><b>'+esc(e.first_name+" "+e.last_name)+(e.is_owner?" · PRIMARY OWNER":"")+'</b><span class="status">'+esc(e.role)+' · '+(e.active?"ACTIVE":"INACTIVE")+'</span></div><small class="muted">'+(e.has_pin?"PIN assigned":"No PIN assigned")+'</small>'+(e.id!==S.employee.id&&(!e.is_owner||S.employee.isOwner)?'<div class="grid two" style="margin-top:10px"><div class="field"><label>Role</label><select data-role="'+esc(e.id)+'"><option value="cashier" '+(e.role==="cashier"?"selected":"")+'>Staff / Cashier</option><option value="admin" '+(e.role==="admin"?"selected":"")+'>Administrator</option></select></div><button class="btn" data-active="'+esc(e.id)+'">'+(e.active?"DEACTIVATE":"REACTIVATE")+'</button></div><div class="row"><button class="btn" data-pin="'+esc(e.id)+'">ASSIGN / RESET PIN</button><button class="btn red" data-revoke="'+esc(e.id)+'">REVOKE PIN</button></div><div class="field"><label>Function permissions · apply to Staff / Cashier role</label><div class="grid two">'+areas.map(a=>'<label><input type="checkbox" data-perm-id="'+esc(e.id)+'" data-permission="'+a+'" '+(e.permissions?.[a]===true?"checked":"")+(e.role==="admin"?" disabled":"")+'> '+esc(labels[a]||a)+'</label>').join("")+'</div><button class="btn" data-save-perms="'+esc(e.id)+'">SAVE FUNCTION ACCESS</button></div>':'<p class="muted">Signed-in administrator account. Change your PIN above.</p>')+'</div>').join("")+'</div>';
 $("saveMyAdminPin").onclick=async()=>{const pin=$("myAdminPin").value;if(!/^\d{1,4}$/.test(pin)){alert("Enter 1 to 4 digits.");return;}try{await api("/api/owner",{action:"set-my-pin",pin});S.employee.mustChangePin=false;$("myAdminPin").value="";alert("Administrator PIN changed.");}catch(e){alert(e.message);}};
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
 $("saveNew").onclick=saveOrder;
 $("discountAmount")?.addEventListener("input",renderLines);$("addMen").onclick=()=>{};$("addChild").onclick=()=>{};
 $("orderBackMain").onclick=()=>{if(S.lines.length&&!confirm("Leave Order Entry? Unsaved items will be cleared."))return;S.lines=[];lines=[];if($("discountAmount"))$("discountAmount").value="0";if($("discountReason"))$("discountReason").value="";renderLines();show("main");};
 
 document.querySelectorAll("[data-goto]").forEach(b=>b.onclick=()=>show(b.dataset.goto));
 $("showPendingOrders").onclick=()=>{S.mode="pending";recall();};$("showPaidOrders").onclick=()=>{S.mode="paid";recall();};$("recallSearch").oninput=recall;
 $("openRecallFromOrder").onclick=()=>{S.mode="pending";show("recall");};$("settleBack").onclick=()=>show("recall");$("confirmSettlement").onclick=pay;
 $("cashTendered").oninput=()=>{const o=S.settlement;if(!o)return;const v=Number($("cashTendered").value)||0;text("settlePaid",cash(o.amountPaid+Math.min(v,o.balance)));text("settleBalance",cash(Math.max(0,o.balance-v)));};
 document.querySelectorAll("[data-method]").forEach(b=>b.onclick=()=>{settlementMethod=b.dataset.method;document.querySelectorAll("[data-method]").forEach(x=>x.classList.toggle("selected",x===b));updateSettlementReferenceField();});
 document.querySelectorAll("[data-quick-cash]").forEach(b=>b.onclick=()=>{$("cashTendered").value=b.dataset.quickCash;$("cashTendered").dispatchEvent(new Event("input"));});
 $("clearTender").onclick=()=>{$("cashTendered").value="";$("cashTendered").dispatchEvent(new Event("input"));};
 $("cancelOrderEntry").onclick=()=>{S.lines=[];lines=[];if($("discountAmount"))$("discountAmount").value="0";if($("discountReason"))$("discountReason").value="";renderLines();};
 $("finishReceipt").onclick=()=>{$("receiptModal").classList.remove("open");show("main");};$("closeReceipt").onclick=()=>$("receiptModal").classList.remove("open");$("printReceipt").onclick=()=>{if(lastOrder){$("receiptPrint").innerHTML=buildReceipt(lastOrder,Number(S.systemSettings?.receiptCopies||1));window.print();}};document.querySelectorAll("[data-print-copies]").forEach(b=>b.onclick=()=>{if(lastOrder){$("receiptPrint").innerHTML=buildReceipt(lastOrder,Number(b.dataset.printCopies)||1);window.print();}});
 $("cashOut").onclick=()=>$("confirmModal").classList.add("open");$("cancelClose").onclick=()=>$("confirmModal").classList.remove("open");
 $("confirmClose").onclick=async()=>{try{await api("/api/pos",{action:"close-cashier"});$("confirmModal").classList.remove("open");S.session=null;await logout();}catch(e){alert(e.message);}};
 $("exitToMain").onclick=()=>show("main");$("exitSignOut").onclick=logout;$("adminAllReports").onclick=reports;
 $("addGratuity").onclick=()=>alert("Gratuity adjustment is disabled until its audited server workflow is deployed.");$("mySplitOrder").onclick=splitOrderLive;$("myCombineOrders").onclick=combineOrdersLive;
 $("balanceSplit").onclick=()=>alert("Use Confirm Payment to record a partial payment. The remaining balance stays on the order.");
 $("modifySettledOrder").onclick=()=>alert("Order editing is disabled until its audited server workflow is deployed.");
 $("settlementReceipt").onclick=()=>{if(S.settlement){lastOrder=S.settlement;$("receiptPrint").innerHTML=buildReceipt(lastOrder,Number(S.systemSettings?.receiptCopies||1));$("receiptModal").classList.add("open");}};
 $("printClose").onclick=()=>{document.body.classList.add("print-summary");window.onafterprint=()=>document.body.classList.remove("print-summary");window.print();};
 $("addService").onclick=async()=>{const name=$("serviceName").value.trim(),price=Number($("servicePrice").value);if(!name||!Number.isSafeInteger(price)||price<1){alert("Enter a service name and whole-number UGX price.");return;}try{await api("/api/pos",{action:"manage-service",name,categoryId:$("serviceCategory").value||null,price,promptForPrice:false,promptForQuantity:false,active:true});$("serviceName").value="";$("servicePrice").value="";await bootstrap();servicesRender();catalog();alert("Service saved. It is now available in the Order Entry menu.");}catch(e){alert(e.message);}};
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
 const titles={order:"Menu",recall:"Recall / Settle",cashdrawer:"Open Cash Drawer",refund:"Refund",payout:"Pay Out",giftcard:"Gift Card",customers:"Customers",appointments:"Appointments",inventory:"Inventory",cashierin:"Cashier In",cashierout:"Cashier Out",timecard:"Time Card",reports:"Reports",backoffice:"Back Office",exit:"Exit"};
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
 const elevatingAdmin=panel==="backoffice"&&!!S.employee&&!S.employee.isOwner&&S.employee.role!=="admin";
 try{
  let a;
  if(elevatingAdmin){
   a=await api("/api/auth",{action:"admin-login",pin});
   S.adminElevated=true;
  }else{
   await api("/api/auth",{action:"logout"});
   a=await api("/api/auth",{action:"login",pin});
  }
  S.employee=a.employee;staff=a.employee.firstName+" "+a.employee.lastName;
  S.access=(await api("/api/access")).permissions||{};
  const area={order:"orders",recall:"orders",reports:"reports",cashierin:"cashier",cashierout:"cashier",cashdrawer:"cashier",refund:"void",payout:"cashier",giftcard:"orders",customers:"customers",appointments:"appointments",inventory:"inventory",timecard:"timecard",backoffice:"backoffice",exit:"cashier"}[panel];
  if(area&&!can(area))throw Error("This PIN is valid, but this account is not authorized for that panel.");
  $("panelPinModal").classList.remove("open");$("panelPinInput").value="";
  top();
  if(panel==="cashierin"){
   await bootstrap();
   if(S.session&&S.session.employee_id!==S.employee.id)throw Error("Another cashier session is already open. Ask the administrator to close it.");
   if(!S.session)S.session=(await api("/api/pos",{action:"open-cashier"})).session;
   sessionOpen=true;openedAt=new Date(S.session.started_at).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"});openedDate=new Date(S.session.started_at).toLocaleDateString();
   view("main");main();
  }else if(panel==="order")await show("order");
  else if(panel==="recall")await show("recall");
  else if(panel==="reports")await show("reports");
  else if(panel==="cashierout")await show("cashout");
  else if(panel==="backoffice")await show("backoffice");
  else if(panel==="exit")await show("exit");
  else await show(panel);
  updateMenuLocks();
 }catch(e){
  text("panelPinError",e.message);
  if(!S.adminElevated&&!elevatingAdmin){S.employee=null;S.access={};staff=null;top();try{await api("/api/auth",{action:"logout"});}catch{}}
  else if(elevatingAdmin){S.adminElevated=false;}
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
  b.addEventListener("click",e=>{e.preventDefault();e.stopPropagation();if(!b.disabled)openPanelPin(b.dataset.panel);});
 });
 $("infoSettings").onclick=()=>openPanelPin("backoffice");
 $("placeholderBack").onclick=()=>{view("main");main();};
}
async function start(){
 bind();bindPanelPin();top();view("main");updateMenuLocks();
 try{
  const me=await api("/api/auth");
  S.employee=me.employee;staff=me.employee.firstName+" "+me.employee.lastName;
  S.access=(await api("/api/access")).permissions||{};
  if(S.access.orders||S.access.cashier||S.access.backoffice)await bootstrap();
  sessionOpen=!!S.session;
  openedAt=S.session?new Date(S.session.started_at).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"}):"";
  openedDate=S.session?new Date(S.session.started_at).toLocaleDateString():"";
 }catch(e){S.employee=null;S.access={};staff=null;S.session=null;}
 try{await api("/api/health");}
 catch(e){text("trialStatus","SERVER CONNECTION UNAVAILABLE");}
 const device=navigator.userAgentData?.platform||navigator.platform||"Browser workstation";
 text("deviceName",String(device).slice(0,32));top();main();updateMenuLocks();
}
window.show=show;window.renderMain=main;window.renderLines=renderLines;window.renderRecall=recall;window.renderReports=reports;window.renderOut=cashout;window.renderBarbers=backoffice;window.openSettlement=openSettle;
start();
})();