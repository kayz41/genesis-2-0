(() => {
"use strict";
const root = document.getElementById("genesisBackofficeRoot");
if (!root) return;
const $ = (id) => root.querySelector("#" + id);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const money = (v) => "UGX " + Number(v || 0).toLocaleString("en-UG");
const state = { tab:"general", module:"", bootstrap:null, employees:[], configs:{}, busy:false,canManageStaff:true };
const tabs = [
  ["general","⚙","General settings"],["store","▣","Store settings"],["station","▤","Station settings"],
  ["printing","▧","Printing"],["customer-display","▣","Customer display"],
  ["payments","¤","Payment setup"],["service-queue","☷","Service queue"]
];
const modules = {
  addons:{title:"Add-on setup",noun:"Add-on",fields:[["name","Add-on name","text"],["price","Price (UGX)","number"],["allowNo","Allow no (-)","check"],["allowExtra","Allow extra (+)","check"]]},
  chairs:{title:"Chair and room setup",noun:"Chair / room",fields:[["name","Name","text"],["kind","Type","text"],["active","Active","check"]]},
  discounts:{title:"Discount setup",noun:"Discount",fields:[["name","Discount name","text"],["kind","Type (fixed / percent)","text"],["value","Value","number"],["active","Active","check"]]},
  taxes:{title:"Tax setup",noun:"Tax",fields:[["name","Tax name","text"],["rate","Rate (%)","number"],["active","Active","check"]]},
  currency:{title:"Currency setup",noun:"Denomination",fields:[["code","Currency code","text"],["symbol","Symbol","text"],["decimals","Decimal places","number"],["denomination","Denomination","number"]]},
  surcharges:{title:"Surcharge setup",noun:"Surcharge",fields:[["name","Surcharge name","text"],["kind","Type (fixed / percent)","text"],["value","Value","number"],["active","Active","check"]]},
  stock:{title:"Product stock adjust",noun:"Stock item",fields:[["name","Product name","text"],["quantity","Quantity on hand","number"],["reorderLevel","Reorder level","number"]]},
  labels:{title:"Generate labels",noun:"Label",fields:[["name","Label name","text"],["content","Label text","text"],["size","Size","text"]]},
  notes:{title:"Notes",noun:"Note",fields:[["title","Title","text"],["body","Note","text"]]}
};
async function request(url, body) {
  const opt={credentials:"same-origin",headers:{"Accept":"application/json"}};
  if(body){opt.method="POST";opt.headers["Content-Type"]="application/json";opt.body=JSON.stringify(body);}
  const r=await fetch(url,opt);let d={};try{d=await r.json();}catch{}
  if(!r.ok||d.ok===false)throw new Error(d.error||("Request failed ("+r.status+")"));
  return d;
}
function flash(message, bad=false) {
  const el=$("boMessage"); if(!el)return;
  el.textContent=message;el.className="bo-message"+(bad?" bad":"");
  clearTimeout(flash.timer);flash.timer=setTimeout(()=>{el.textContent="";el.className="bo-message";},4500);
}
function shell() {
  root.innerHTML = `
    <div class="bo-head"><div><div class="bo-eyebrow">GENESIS · ADMINISTRATION</div><h1>Back office</h1><p>Configure the salon, staff, services and workstation.</p></div><button class="bo-btn bo-danger" id="boExit">✕ Exit</button></div>
    <nav class="bo-tabs" aria-label="Back Office sections">${tabs.map(t=>`<button class="bo-tab ${state.tab===t[0]?"active":""}" data-tab="${t[0]}"><span>${t[1]}</span>${t[2]}</button>`).join("")}</nav>
    <div id="boMessage" class="bo-message" role="status"></div><div id="boContent"></div>
    <div class="bo-footer"><span>Salon de Styles · Genesis Back Office</span><button class="bo-btn" id="boSaveAll">Save current settings</button></div>`;
  root.querySelectorAll("[data-tab]").forEach(b=>b.addEventListener("click",()=>{state.tab=b.dataset.tab;render();}));
  $("boExit").onclick=()=>{if(window.show)window.show("main");};
  $("boSaveAll").onclick=()=>{const b=root.querySelector("#boContent form button[type=submit]");if(b)b.click();else flash("Open a settings panel to save it.");};
}
function css() {
 if(document.getElementById("genesis-bo-style"))return;
 const s=document.createElement("style");s.id="genesis-bo-style";s.textContent=`
 #backoffice.active{display:block!important;background:#0b0c10!important;color:#f0e6cc;padding:clamp(14px,2.5vw,30px)!important;min-height:100vh}
 #genesisBackofficeRoot{max-width:1800px;margin:0 auto;font:14px/1.45 Inter,system-ui,Arial;color:#f0e6cc}
 #genesisBackofficeRoot *{box-sizing:border-box}
 #genesisBackofficeRoot .bo-head{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:18px}
 #genesisBackofficeRoot h1{font-size:clamp(23px,2.2vw,32px);margin:2px 0;color:#d4af6a}
 #genesisBackofficeRoot h2{font-size:16px;color:#d4af6a;margin:0 0 12px}
 #genesisBackofficeRoot h3{font-size:14px;color:#d4af6a;margin:0 0 10px}
 #genesisBackofficeRoot p{color:#b9b09c;margin:4px 0 12px}
 #genesisBackofficeRoot .bo-eyebrow{font-size:10px;letter-spacing:.16em;color:#d4af6a;font-weight:800}
 #genesisBackofficeRoot .bo-tabs{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px;margin-bottom:12px}
 #genesisBackofficeRoot .bo-tab{min-height:62px;border:1px solid #5c4a22;border-radius:10px 10px 0 0;background:#14161c;color:#f0e6cc;display:flex;align-items:center;justify-content:center;gap:9px;padding:8px;cursor:pointer;font-weight:650}
 #genesisBackofficeRoot .bo-tab span{color:#d4af6a;font-size:17px}
 #genesisBackofficeRoot .bo-tab.active{background:#2a2418;border-color:#d4af6a;color:#f4dca8}
 #genesisBackofficeRoot .bo-layout{display:grid;grid-template-columns:minmax(0,1.55fr) minmax(320px,.95fr);gap:10px;border:1px solid #5c4a22;border-radius:12px;padding:12px;background:#101218;min-height:calc(100vh - 245px)}
 #genesisBackofficeRoot .bo-stack{display:grid;align-content:start;gap:10px}
 #genesisBackofficeRoot .bo-card{background:#101218;border:1px solid #5c4a22;border-radius:11px;padding:13px;min-width:0}
 #genesisBackofficeRoot .bo-tile-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
 #genesisBackofficeRoot .bo-tile{min-height:92px;border:1px solid #5c4a22;border-radius:10px;background:#14161c;color:#f0e6cc;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:7px;padding:10px;cursor:pointer;text-align:center}
 #genesisBackofficeRoot .bo-tile span{font-size:22px;color:#d4af6a}
 #genesisBackofficeRoot .bo-tile.active{border-color:#d4af6a;background:#292318}
 #genesisBackofficeRoot .bo-field{display:grid;gap:5px;margin:0 0 11px;min-width:0}
 #genesisBackofficeRoot .bo-field label{color:#c7b995;font-size:12px}
 #genesisBackofficeRoot input,#genesisBackofficeRoot select,#genesisBackofficeRoot textarea{width:100%;min-width:0;border:1px solid #5c4a22;border-radius:7px;background:#090a0d;color:#f0e6cc;padding:9px 10px;font:inherit}
 #genesisBackofficeRoot input[type=checkbox]{width:auto;accent-color:#d4af6a}
 #genesisBackofficeRoot .bo-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
 #genesisBackofficeRoot .bo-btn{border:1px solid #5c4a22;border-radius:8px;background:#14161c;color:#f0e6cc;padding:9px 13px;cursor:pointer;font-weight:650}
 #genesisBackofficeRoot .bo-btn:hover{border-color:#d4af6a}
 #genesisBackofficeRoot .bo-primary{background:#d4af6a;color:#17130b;border-color:#d4af6a}
 #genesisBackofficeRoot .bo-danger{border-color:#d9626a;color:#f0a0a4}
 #genesisBackofficeRoot .bo-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
 #genesisBackofficeRoot .bo-list{display:grid;gap:7px;margin-top:12px}
 #genesisBackofficeRoot .bo-item{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:9px 10px;border:1px solid #39301e;border-radius:8px;background:#14161c}
 #genesisBackofficeRoot .bo-item small{display:block;color:#a9a08d}
 #genesisBackofficeRoot .bo-message{min-height:18px;color:#7fd1a0;font-size:12px;padding:0 3px}
 #genesisBackofficeRoot .bo-message.bad{color:#d9626a}
 #genesisBackofficeRoot .bo-empty{border:1px dashed #5c4a22;padding:18px;border-radius:8px;text-align:center;color:#b9b09c}
 #genesisBackofficeRoot .bo-footer{display:flex;justify-content:space-between;align-items:center;gap:10px;padding-top:12px;color:#9f957f;font-size:11px}
 #genesisBackofficeRoot .bo-help{font-size:11px;color:#a9a08d}
 #genesisBackofficeRoot .bo-right{display:grid;align-content:start;gap:10px}
 @media(max-width:1050px){#genesisBackofficeRoot .bo-tabs{grid-template-columns:repeat(4,minmax(0,1fr))}#genesisBackofficeRoot .bo-layout{grid-template-columns:1fr}}
 @media(max-width:650px){#genesisBackofficeRoot .bo-tabs{grid-template-columns:repeat(2,minmax(0,1fr))}#genesisBackofficeRoot .bo-tile-grid{grid-template-columns:repeat(2,minmax(0,1fr))}#genesisBackofficeRoot .bo-fields{grid-template-columns:1fr}#genesisBackofficeRoot .bo-head{align-items:flex-start}}
 `;
 document.head.appendChild(s);
}
async function loadBase(){
 const base=await request("/api/pos?action=bootstrap");
 let staff={employees:[]};state.canManageStaff=true;
 try{staff=await request("/api/owner");}catch(e){if(!/Administrator access required|403/.test(e.message))throw e;state.canManageStaff=false;}
 state.bootstrap=base;state.employees=staff.employees||[];
}
function generalView(){
 const groups=[
  ["categories","▦","Category setup"],["categories","▧","Group setup"],["services","✂","Service and product setup"],["addons","＋","Add-on setup"],
  ["staff","♙","Staff setup"],["chairs","▣","Chair and room setup"],["discounts","％","Discount setup"],["taxes","▤","Tax setup"],
  ["currency","¤","Currency setup"],["surcharges","＋","Surcharge setup"],["stock","▥","Product stock adjust"],["labels","▤","Generate labels"],["notes","✎","Notes"]
 ];
 return `<div class="bo-layout">
  <div class="bo-stack">
   <section class="bo-card"><h2>Service menu setup</h2><div class="bo-tile-grid">${groups.slice(0,4).map((x,i)=>`<button class="bo-tile" data-open-module="${x[0]}" data-mode="${i===1?"groups":""}"><span>${x[1]}</span>${x[2]}</button>`).join("")}</div></section>
   <section class="bo-card"><h2>Salon setup</h2><div class="bo-tile-grid">${groups.slice(4).map(x=>`<button class="bo-tile" data-open-module="${x[0]}"><span>${x[1]}</span>${x[2]}</button>`).join("")}</div></section>
   <section class="bo-card"><h2>Staff accounts & permissions</h2><p>Manage employee records, their individual PINs, roles and access permissions.</p><button class="bo-btn bo-primary" data-open-module="staff">OPEN STAFF SETUP</button></section>
  </div>
  <div class="bo-right">
   <section class="bo-card"><h2>Store info</h2><form id="storeProfileForm">
    <div class="bo-field"><label>Store name</label><input name="salonName" required maxlength="120"></div>
    <div class="bo-field"><label>Address</label><input name="address"></div>
    <div class="bo-fields"><div class="bo-field"><label>City</label><input name="city"></div><div class="bo-field"><label>State / province</label><input name="region"></div></div>
    <div class="bo-field"><label>Phone number</label><input name="phoneNumber"></div>
    <div class="bo-row"><button class="bo-btn bo-primary" type="submit">SAVE STORE INFO</button></div>
   </form></section>
   <section class="bo-card"><h2>Current database catalogue</h2><div class="bo-item"><span>Service groups</span><b>${state.bootstrap?.categories?.length||0}</b></div><div class="bo-item"><span>Services / products</span><b>${state.bootstrap?.services?.length||0}</b></div><div class="bo-item"><span>Stylists</span><b>${state.bootstrap?.stylists?.length||0}</b></div><div class="bo-item"><span>Staff accounts</span><b>${state.employees.length}</b></div></section>
  </div>
 </div>`;
}
function moduleView(module){
 if(module==="categories"||module==="groups")return categoryView();
 if(module==="services")return serviceView();
 if(module==="staff")return staffView();
 if(modules[module])return listModuleView(module);
 if(["store","station","printing","customer-display","payments","service-queue"].includes(module))return settingsView(module);
 return generalView();
}
function categoryView(){
 const rows=state.bootstrap?.categories||[];
 return `<div class="bo-layout"><div class="bo-stack"><section class="bo-card"><h2>Category / group setup</h2><p>These groups appear as service groups in Order Entry. No groups are created automatically.</p>
 <form id="categoryForm"><div class="bo-fields"><div class="bo-field"><label>Category / group name</label><input name="name" required maxlength="80"></div><div class="bo-field"><label>Sort order</label><input name="sortOrder" type="number" min="0" value="0"></div></div><button class="bo-btn bo-primary">ADD GROUP</button></form>
 <div class="bo-list">${rows.map(c=>`<div class="bo-item"><span><b>${esc(c.name)}</b><small>Sort order: ${c.sort_order}</small></span><div class="bo-row"><button class="bo-btn" data-edit-category="${esc(c.id)}">EDIT</button><button class="bo-btn bo-danger" data-disable-category="${esc(c.id)}">DEACTIVATE</button></div></div>`).join("")||'<div class="bo-empty">No service groups yet.</div>'}</div></section></div><div class="bo-right"><section class="bo-card"><h2>How groups work</h2><p>Create a group here, then add services under it in Service and product setup. The Order Entry screen reads active groups from this database.</p><button class="bo-btn" data-open-module="services">OPEN SERVICES</button></section></div></div>`;
}
function serviceView(){
 const rows=state.bootstrap?.services||[],cats=state.bootstrap?.categories||[];
 return `<div class="bo-layout"><div class="bo-stack"><section class="bo-card"><h2>Service and product setup</h2><form id="serviceForm"><div class="bo-fields"><div class="bo-field"><label>Service / product name</label><input name="name" required maxlength="120"></div><div class="bo-field"><label>Group</label><select name="categoryId"><option value="">No group</option>${cats.map(c=>`<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("")}</select></div><div class="bo-field"><label>Price (UGX)</label><input name="price" type="number" min="0" step="1" required></div><div class="bo-field"><label><input type="checkbox" name="promptForPrice"> Ask price at order entry</label><label><input type="checkbox" name="promptForQuantity"> Ask quantity at order entry</label></div></div><button class="bo-btn bo-primary">ADD SERVICE / PRODUCT</button></form>
 <div class="bo-list">${rows.map(x=>`<div class="bo-item"><span><b>${esc(x.name)}</b><small>${esc(x.category_name||"No group")} · ${money(x.price_ugx)}</small></span><div class="bo-row"><button class="bo-btn" data-edit-service="${esc(x.id)}">EDIT</button><button class="bo-btn bo-danger" data-disable-service="${esc(x.id)}">DEACTIVATE</button></div></div>`).join("")||'<div class="bo-empty">No services or products yet.</div>'}</div></section></div><div class="bo-right"><section class="bo-card"><h2>Catalogue rules</h2><p>Prices are stored as whole UGX values. Deactivating an item preserves historic order records and removes it from new Order Entry tickets.</p></section></div></div>`;
}
function staffView(){
 if(!state.canManageStaff)return `<div class="bo-layout"><div class="bo-stack"><section class="bo-card"><h2>Staff accounts</h2><div class="bo-empty">Employee accounts, PIN assignment and role administration are restricted to the Owner / Administrator. You can use other Back Office modules allowed by your permissions.</div></section></div></div>`;
 const employees=state.employees, areas=["backoffice","reports","cashier","orders","services","stylists","employees","settings","audit","void"];
 const labels={backoffice:"Back Office",reports:"Reports",cashier:"Cashier sessions",orders:"Orders & recall",services:"Services",stylists:"Stylists",employees:"Staff accounts",settings:"Settings",audit:"Audit history",void:"Void orders"};
 return `<div class="bo-layout"><div class="bo-stack"><section class="bo-card"><h2>Create staff account</h2><form id="staffForm"><div class="bo-fields"><div class="bo-field"><label>First name</label><input name="firstName" required maxlength="80"></div><div class="bo-field"><label>Last name</label><input name="lastName" required maxlength="80"></div><div class="bo-field"><label>Role</label><select name="role"><option value="cashier">Staff / Cashier</option><option value="manager">Manager</option><option value="admin">Administrator</option></select></div><div class="bo-field"><label>Personal PIN (1–4 digits)</label><input name="pin" type="password" inputmode="numeric" maxlength="4" required></div></div><h3>Function permissions</h3><div class="bo-fields">${areas.map(a=>`<label><input type="checkbox" name="perm-${a}" ${["orders","cashier"].includes(a)?"checked":""}> ${labels[a]}</label>`).join("")}</div><button class="bo-btn bo-primary">CREATE STAFF ACCOUNT</button></form></section><section class="bo-card"><h2>Existing staff</h2><div class="bo-list">${employees.map(e=>`<div class="bo-item" data-staff-card="${esc(e.id)}"><span><b>${esc(e.first_name+" "+e.last_name)} ${e.is_owner?"· OWNER":""}</b><small>${esc(e.role)} · ${e.active?"Active":"Inactive"} · ${e.has_pin?"PIN assigned":"No PIN"}</small></span><div class="bo-row">${e.is_owner?"":`<button class="bo-btn" data-reset-pin="${esc(e.id)}">SET PIN</button><button class="bo-btn" data-toggle-staff="${esc(e.id)}">${e.active?"DISABLE":"ENABLE"}</button>`}</div></div>`).join("")||'<div class="bo-empty">No staff accounts found.</div>'}</div></section></div><div class="bo-right"><section class="bo-card"><h2>Owner PIN</h2><form id="ownerPinForm"><div class="bo-field"><label>New owner PIN (1–4 digits)</label><input name="pin" type="password" inputmode="numeric" maxlength="4" required></div><button class="bo-btn bo-primary">CHANGE OWNER PIN</button></form><p class="bo-help">PINs are hashed on the server and are never displayed after saving.</p></section><section class="bo-card"><h2>Permission areas</h2><p>${areas.map(a=>labels[a]).join(" · ")}</p></section></div></div>`;
}
function listModuleView(module){
 const def=modules[module],payload=state.configs[module]||{items:[]},items=Array.isArray(payload.items)?payload.items:[];
 return `<div class="bo-layout"><div class="bo-stack"><section class="bo-card"><h2>${def.title}</h2><form id="listItemForm" data-module="${module}"><div class="bo-fields">${def.fields.map(([key,label,type])=>type==="check"?`<label><input type="checkbox" name="${key}" ${key==="active"||key==="allowNo"?"checked":""}> ${label}</label>`:`<div class="bo-field"><label>${label}</label><input name="${key}" type="${type}" ${type==="number"?'step="1" min="0"':""} ${key==="name"||key==="code"?"required":""}></div>`).join("")}</div><button class="bo-btn bo-primary">ADD ${def.noun.toUpperCase()}</button></form><div class="bo-list">${items.map((it,i)=>`<div class="bo-item"><span><b>${esc(it.name||it.code||it.title||it.content||def.noun)}</b><small>${esc(Object.entries(it).filter(([k])=>k!=="name"&&k!=="active").map(([k,v])=>k+": "+v).join(" · "))}</small></span><button class="bo-btn bo-danger" data-remove-item="${i}" data-module="${module}">REMOVE</button></div>`).join("")||`<div class="bo-empty">No ${def.noun.toLowerCase()} records yet.</div>`}</div><button class="bo-btn" id="saveListModule" style="margin-top:12px">SAVE ${def.title.toUpperCase()}</button></section></div><div class="bo-right"><section class="bo-card"><h2>Module information</h2><p>Records are stored in the authenticated Back Office configuration table. They are not preloaded with sample data.</p><p class="bo-help">Last updated: ${esc(payload.updatedAt||"Not saved yet")}</p></section></div></div>`;
}
function settingsView(module){
 const titles={"store":"Store settings","station":"Station settings","printing":"Printing","customer-display":"Customer display","payments":"Payment setup","service-queue":"Service queue"};
 const p=state.configs[module]||{};
 const fields={
  store:[["currency","Currency code","text","UGX"],["timezone","Time zone","text","Africa/Kampala"],["locale","Locale","text","en-UG"]],
  station:[["stationName","Station name","text","Reception"],["stationNumber","Station number","number","0"],["defaultTicketType","Default ticket type","select","Walk-in"]],
  printing:[["printerMode","Printer mode","select","browser"],["paperWidthMm","Paper width (mm)","select","80"],["receiptCopies","Receipt copies","number","1"]],
  "customer-display":[["enabled","Enable customer display","check",true],["welcomeMessage","Welcome message","text","Welcome to Salon de Styles"]],
  payments:[["cashEnabled","Cash","check",true],["mtnEnabled","MTN Mobile Money","check",true],["airtelEnabled","Airtel Money","check",true],["cardEnabled","Card","check",false],["giftCardEnabled","Gift card","check",false]],
  "service-queue":[["enabled","Enable service queue","check",false],["showStylist","Show stylist name","check",true],["showEstimatedTime","Show estimated duration","check",true]]
 }[module]||[];
 return `<div class="bo-layout"><div class="bo-stack"><section class="bo-card"><h2>${titles[module]}</h2><form id="settingsModuleForm" data-module="${module}"><div class="bo-fields">${fields.map(([key,label,type,def])=>type==="check"?`<label><input type="checkbox" name="${key}" ${(p[key]??def)?"checked":""}> ${label}</label>`:type==="select"?`<div class="bo-field"><label>${label}</label><select name="${key}">${(key==="defaultTicketType"?["Walk-in","Appointment"]:key==="printerMode"?["browser"]:key==="paperWidthMm"?["58","80"]:["1","2","3"]).map(v=>`<option value="${v}" ${String(p[key]??def)===String(v)?"selected":""}>${v}</option>`).join("")}</select></div>`:`<div class="bo-field"><label>${label}</label><input name="${key}" type="${type}" value="${esc(p[key]??def)}"></div>`).join("")}</div><button class="bo-btn bo-primary">SAVE ${titles[module].toUpperCase()}</button></form></section></div><div class="bo-right"><section class="bo-card"><h2>Current configuration</h2><p>These settings are saved to the salon's Back Office configuration and loaded only for authenticated Owner / Manager accounts.</p></section></div></div>`;
}
async function loadConfig(module){
 const d=await request("/api/backoffice?module="+encodeURIComponent(module));
 state.configs[module]=d.payload||{};
 state.configs[module].updatedAt=d.updatedAt;
}
async function render(){
 css();shell();
 const content=$("boContent");
 try{
  if(!state.bootstrap)await loadBase();
  if(state.tab==="general"){content.innerHTML=generalView();bindGeneral();return;}
  if(state.tab==="store"||state.tab==="station"||state.tab==="printing"||state.tab==="customer-display"||state.tab==="payments"||state.tab==="service-queue"){
   await loadConfig(state.tab);
   content.innerHTML=settingsView(state.tab);bindSettings(state.tab);return;
  }
  content.innerHTML=generalView();bindGeneral();
 }catch(e){flash(e.message,true);content.innerHTML='<div class="bo-empty">Back Office could not load. Check your sign-in and Preview database connection, then retry.</div><button class="bo-btn" id="boRetry">RETRY</button>';const b=$("boRetry");if(b)b.onclick=()=>{state.bootstrap=null;render();};}
}
function bindGeneral(){

 const form=$("storeProfileForm");
 if(form){
  const s=state.bootstrap?.settings||{};
  const values={salonName:s.salon_name,address:s.address,city:s.city,region:s.region,phoneNumber:s.phone_number};Object.entries(values).forEach(([k,v])=>{if(form.elements[k])form.elements[k].value=v||"";});
  form.onsubmit=async e=>{e.preventDefault();const v=Object.fromEntries(new FormData(form));try{await request("/api/pos",{action:"update-settings",...v});await loadBase();flash("Store information saved.");}catch(err){flash(err.message,true);}};
 }
}
async function openModule(module,mode){
 state.module=module;
 try{
  if(module==="categories"||module==="groups"||module==="services"||module==="staff"){await loadBase();}
  else await loadConfig(module);
  const content=$("boContent");content.innerHTML=moduleView(module);
  bindModule(module);renderModuleBack();
 }catch(e){flash(e.message,true);}
}
function bindModule(module){
 if(module==="categories"||module==="groups"){
  const f=$("categoryForm");if(f)f.onsubmit=async e=>{e.preventDefault();const v=Object.fromEntries(new FormData(f));try{await request("/api/pos",{action:"manage-category",name:v.name,sortOrder:Number(v.sortOrder)||0,active:true});await loadBase();openModule("categories");flash("Service group saved.");}catch(err){flash(err.message,true);}};
  root.querySelectorAll("[data-edit-category]").forEach(b=>b.onclick=async()=>{const c=state.bootstrap.categories.find(x=>x.id===b.dataset.editCategory);const name=prompt("Group name",c.name);if(name===null)return;try{await request("/api/pos",{action:"manage-category",id:c.id,name,sortOrder:Number(c.sort_order)||0,active:true});await loadBase();openModule("categories");flash("Group updated.");}catch(e){flash(e.message,true);}});
  root.querySelectorAll("[data-disable-category]").forEach(b=>b.onclick=async()=>{const c=state.bootstrap.categories.find(x=>x.id===b.dataset.disableCategory);if(!confirm("Deactivate "+c.name+"?"))return;try{await request("/api/pos",{action:"manage-category",id:c.id,name:c.name,sortOrder:Number(c.sort_order)||0,active:false});await loadBase();openModule("categories");flash("Group deactivated.");}catch(e){flash(e.message,true);}});
 } else if(module==="services"){
  const f=$("serviceForm");if(f)f.onsubmit=async e=>{e.preventDefault();const v=new FormData(f);const price=Number(v.get("price"));if(!Number.isSafeInteger(price)||price<0) return flash("Enter a whole-number price.",true);try{await request("/api/pos",{action:"manage-service",name:v.get("name"),categoryId:v.get("categoryId")||null,price,promptForPrice:v.has("promptForPrice"),promptForQuantity:v.has("promptForQuantity"),active:true});await loadBase();openModule("services");flash("Service / product saved.");}catch(err){flash(err.message,true);}};
  root.querySelectorAll("[data-edit-service]").forEach(b=>b.onclick=async()=>{const x=state.bootstrap.services.find(s=>s.id===b.dataset.editService);const name=prompt("Service name",x.name);if(name===null)return;const price=Number(prompt("Price in UGX",String(x.price_ugx)));if(!Number.isSafeInteger(price)||price<0)return flash("Invalid price.",true);try{await request("/api/pos",{action:"manage-service",id:x.id,name,categoryId:x.category_id,price,promptForPrice:x.prompt_for_price,promptForQuantity:x.prompt_for_quantity,active:true});await loadBase();openModule("services");flash("Service updated.");}catch(e){flash(e.message,true);}});
  root.querySelectorAll("[data-disable-service]").forEach(b=>b.onclick=async()=>{const x=state.bootstrap.services.find(s=>s.id===b.dataset.disableService);if(!confirm("Deactivate "+x.name+"?"))return;try{await request("/api/pos",{action:"manage-service",id:x.id,name:x.name,categoryId:x.category_id,price:Number(x.price_ugx),promptForPrice:x.prompt_for_price,promptForQuantity:x.prompt_for_quantity,active:false});await loadBase();openModule("services");flash("Service deactivated.");}catch(e){flash(e.message,true);}});
 } else if(module==="staff"){
  const f=$("staffForm");if(f)f.onsubmit=async e=>{e.preventDefault();const v=new FormData(f),permissions={};["backoffice","reports","cashier","orders","services","stylists","employees","settings","audit","void"].forEach(a=>permissions[a]=v.has("perm-"+a));try{await request("/api/owner",{action:"create-employee",firstName:v.get("firstName"),lastName:v.get("lastName"),role:v.get("role"),pin:v.get("pin"),permissions});await loadBase();openModule("staff");flash("Staff account created.");}catch(err){flash(err.message,true);}};
  const p=$("ownerPinForm");if(p)p.onsubmit=async e=>{e.preventDefault();const pin=new FormData(p).get("pin");try{await request("/api/owner",{action:"set-my-pin",pin});p.reset();flash("Owner PIN changed.");}catch(err){flash(err.message,true);}};
  root.querySelectorAll("[data-reset-pin]").forEach(b=>b.onclick=async()=>{const pin=prompt("New staff PIN (1–4 digits)");if(pin===null)return;try{await request("/api/owner",{action:"set-pin",employeeId:b.dataset.resetPin,pin});await loadBase();openModule("staff");flash("Staff PIN updated.");}catch(e){flash(e.message,true);}});
  root.querySelectorAll("[data-toggle-staff]").forEach(b=>b.onclick=async()=>{const e=state.employees.find(x=>x.id===b.dataset.toggleStaff);try{await request("/api/owner",{action:"update-employee",employeeId:e.id,active:!e.active});await loadBase();openModule("staff");flash("Staff access updated.");}catch(err){flash(err.message,true);}});
  const staffAreas=["backoffice","reports","cashier","orders","services","stylists","employees","settings","audit","void"];
  const staffLabels={backoffice:"Back Office",reports:"Reports",cashier:"Cashier sessions",orders:"Orders & recall",services:"Services",stylists:"Stylists",employees:"Staff accounts",settings:"Settings",audit:"Audit history",void:"Void orders"};
  root.querySelectorAll("[data-staff-card]").forEach(card=>{
   const employee=state.employees.find(x=>x.id===card.dataset.staffCard);if(!employee||employee.is_owner)return;
   const permissions=staffAreas.map(a=>'<label><input type="checkbox" data-staff-permission="'+a+'" '+(employee.permissions?.[a]===true?'checked':'')+'> '+staffLabels[a]+'</label>').join("");
   card.insertAdjacentHTML("beforeend",'<div class="bo-fields" style="margin-top:10px"><div class="bo-field"><label>Role</label><select data-staff-role><option value="cashier" '+(employee.role==="cashier"?"selected":"")+'>Staff / Cashier</option><option value="admin" '+(employee.role==="admin"?"selected":"")+'>Administrator</option></select></div><div class="bo-field"><label>Function permissions</label><div class="bo-fields">'+permissions+'</div></div></div><button class="bo-btn" data-save-staff="'+employee.id+'">SAVE ROLE & PERMISSIONS</button>');
  });
  root.querySelectorAll("[data-save-staff]").forEach(b=>b.onclick=async()=>{const card=b.closest("[data-staff-card]"),permissions={};card.querySelectorAll("[data-staff-permission]").forEach(x=>permissions[x.dataset.staffPermission]=x.checked);try{await request("/api/owner",{action:"update-employee",employeeId:b.dataset.saveStaff,role:card.querySelector("[data-staff-role]").value,permissions});await loadBase();openModule("staff");flash("Staff role and permissions saved.");}catch(err){flash(err.message,true);}});
  const stack=$("boContent").querySelector(".bo-stack");
  if(stack){stack.insertAdjacentHTML("beforeend",'<section class="bo-card"><h2>Stylist setup</h2><form id="stylistForm"><div class="bo-field"><label>Stylist name</label><input name="name" required maxlength="100"></div><button class="bo-btn bo-primary">ADD STYLIST</button></form><div class="bo-list" id="stylistRows"></div></section>');
   const list=$("stylistRows");list.innerHTML=(state.bootstrap?.stylists||[]).map(x=>'<div class="bo-item"><b>'+esc(x.display_name)+'</b><button class="bo-btn bo-danger" data-remove-stylist="'+esc(x.id)+'">DEACTIVATE</button></div>').join("")||'<div class="bo-empty">No stylists configured.</div>';
   $("stylistForm").onsubmit=async e=>{e.preventDefault();const name=new FormData(e.currentTarget).get("name");try{await request("/api/pos",{action:"manage-stylist",name,active:true});await loadBase();openModule("staff");flash("Stylist added.");}catch(err){flash(err.message,true);}};
   list.querySelectorAll("[data-remove-stylist]").forEach(b=>b.onclick=async()=>{const st=state.bootstrap.stylists.find(x=>x.id===b.dataset.removeStylist);if(!confirm("Deactivate "+st.display_name+"?"))return;try{await request("/api/pos",{action:"manage-stylist",id:st.id,name:st.display_name,active:false});await loadBase();openModule("staff");flash("Stylist deactivated.");}catch(err){flash(err.message,true);}});
  }
 } else if(modules[module]){
  const f=$("listItemForm"),payload=state.configs[module]||{items:[]};
  if(f)f.onsubmit=e=>{e.preventDefault();const v=new FormData(f),item={};modules[module].fields.forEach(([k,,t])=>item[k]=t==="check"?v.has(k):t==="number"?(v.get(k)===""?0:Number(v.get(k))):String(v.get(k)||"").trim());payload.items=[...(payload.items||[]),item];state.configs[module]=payload;const content=$("boContent");content.innerHTML=moduleView(module);bindModule(module);flash(modules[module].noun+" added. Save to persist.");};
  root.querySelectorAll("[data-remove-item]").forEach(b=>b.onclick=()=>{payload.items.splice(Number(b.dataset.removeItem),1);state.configs[module]=payload;const c=$("boContent");c.innerHTML=moduleView(module);bindModule(module);flash("Item removed. Save to persist.");});
  const save=$("saveListModule");if(save)save.onclick=async()=>{try{await request("/api/backoffice",{module,payload:{items:payload.items||[]}});await loadConfig(module);flash(modules[module].title+" saved.");}catch(e){flash(e.message,true);}};
 }
}
function bindSettings(module){
 const f=$("settingsModuleForm");if(!f)return;
 f.onsubmit=async e=>{e.preventDefault();const fd=new FormData(f),payload={};Array.from(f.elements).forEach(el=>{if(!el.name)return;payload[el.name]=el.type==="checkbox"?el.checked:el.type==="number"?Number(el.value):el.value;});
 try{
  if(module==="printing"||module==="station"||module==="payments"){
   const old=state.bootstrap?.systemSettings||{};
   const merged={stationName:payload.stationName||old.stationName||"Reception",printerMode:payload.printerMode||old.printerMode||"browser",paperWidthMm:Number(payload.paperWidthMm||old.paperWidthMm||80),receiptCopies:Number(payload.receiptCopies||old.receiptCopies||1),cashEnabled:payload.cashEnabled??old.cashEnabled??true,mtnEnabled:payload.mtnEnabled??old.mtnEnabled??true,airtelEnabled:payload.airtelEnabled??old.airtelEnabled??true,cardEnabled:payload.cardEnabled??old.cardEnabled??false};
   await request("/api/pos",{action:"update-system-settings",...merged});
  }
  await request("/api/backoffice",{module,payload});state.configs[module]=payload;flash("Settings saved.");
 }catch(err){flash(err.message,true);}
 };
}
function renderModuleBack(){
 const content=$("boContent");if(!content)return;
 content.insertAdjacentHTML("afterbegin",'<button class="bo-btn" id="boBackGeneral">← BACK TO GENERAL SETTINGS</button>');
 $("boBackGeneral").onclick=()=>{state.tab="general";render();};
}
const originalRender=render;
async function init(){
 css();
 root.innerHTML='<div class="bo-empty">Back Office is ready. Open the Back Office tile to load settings.</div>';
 let wasActive=false;
 const section=document.getElementById("backoffice");
 const observer=new MutationObserver(()=>{
  const active=!!section?.classList.contains("active");
  if(active&&!wasActive){state.bootstrap=null;state.tab="general";render().then(()=>renderModuleBack()).catch(e=>flash(e.message,true));}
  wasActive=active;
 });
 if(section){observer.observe(section,{attributes:true,attributeFilter:["class"]});if(section.classList.contains("active")){wasActive=true;render().then(()=>renderModuleBack());}}
 root.addEventListener("click",e=>{
  const b=e.target.closest("[data-open-module]");if(b&&b.dataset.openModule){openModule(b.dataset.openModule);}
 });
 const navObserver=new MutationObserver(()=>{const sec=document.getElementById("backoffice");if(sec?.classList.contains("active")){state.bootstrap=null;render().then(()=>renderModuleBack());}});

}
init();
})();