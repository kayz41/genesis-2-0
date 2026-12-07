(() => {
"use strict";
const $=s=>document.querySelector(s), $$=s=>Array.from(document.querySelectorAll(s));
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let state={data:null,period:"week",start:"",end:"",timer:null,offline:false,refreshing:false,idleTimer:null,lastTouch:0,locked:true};
const money=n=>(state.data?.currency||"UGX")+" "+Number(n||0).toLocaleString("en-UG");
const dateText=v=>v?new Date(v).toLocaleString(undefined,{dateStyle:"medium",timeStyle:"short"}):"Not recorded";
async function request(url){
 const r=await fetch(url,{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});
 if(r.status===401){const e=Error("Authentication required");e.status=401;throw e;}
 if(r.status===403){const e=Error("Your account does not have Owner Dashboard permission.");e.status=403;throw e;}
 const type=r.headers.get("content-type")||"";
 if(type.includes("text/csv"))return r.text();
 let d={};try{d=await r.json();}catch{}
 if(!r.ok)throw Error(d.error||("Dashboard request failed ("+r.status+")"));
 if(!d.ok)throw Error(d.error||"Dashboard data unavailable");return d;
}
function setLive(ok,reason,denied=false){
 const pill=$("#live-status"),updated=$("#last-updated");
 if(pill){pill.textContent=ok?"● LIVE":denied?"● ACCESS DENIED":"● OFFLINE, RETRYING";pill.title=ok?"Dashboard connected":(reason||"Dashboard request failed");pill.style.color=ok?"var(--green)":(denied?"var(--gold)":"var(--red)");}
 if(updated)updated.textContent=ok?"Last updated "+new Date().toLocaleTimeString():"Last successful update "+(state.data?new Date(state.data.generatedAt).toLocaleTimeString():"—")+(reason?" · "+reason:"");
}
function changeLabel(id,value){
 const el=$("#"+id);if(!el)return;
 if(value===null||!Number.isFinite(value)){el.textContent="— vs previous period";el.className="delta neutral";return;}
 el.textContent=(value>0?"↗ ":"")+(value<0?"↘ ":"")+Math.abs(value).toFixed(1)+"% vs previous period";
 el.className="delta "+(value>0?"":"neutral");
}
function renderKpis(d){
 const s=d.summary;
 $("#gross").textContent=money(s.grossSales);$("#orders").textContent=Number(s.ordersRecorded??s.orderCount??0).toLocaleString();
 $("#average").textContent=money(s.averageOrderValue);
 changeLabel("gross-change",s.previousGrossSales>0?Number(s.changePercent):null);
 const orderChange=s.previousOrderCount>0?((s.orderCount-s.previousOrderCount)/s.previousOrderCount)*100:null;
 changeLabel("orders-change",orderChange);
 const session=s.cashierSession;
 $("#cashier-name").textContent=session?.name||"No active session";
 $("#cashier-state").innerHTML=session?'<span class="status">OPEN · LIVE</span>':'<span class="status void">CLOSED</span>';
 $("#sales-currency").textContent="Revenue · "+d.currency;
}
function renderChart(d){
 for(const id of ["salesChart","salesChart2"]){
  const svg=$("#"+id);if(!svg)continue;
  const rows=d.sales||[];
  if(!rows.length){svg.innerHTML='<text x="350" y="108" text-anchor="middle" fill="#9299a7" font-size="14">No sales recorded yet</text>';continue;}
  const W=700,H=220,L=45,R=14,T=16,B=38,max=Math.max(1,...rows.map(x=>Number(x.revenue)));
  let grid="";for(let i=0;i<4;i++){const y=T+i*(H-T-B)/3;grid+='<line x1="'+L+'" y1="'+y+'" x2="'+(W-R)+'" y2="'+y+'" stroke="#2a2d34" stroke-dasharray="3 5"/>';}
  const pts=rows.map((x,i)=>[L+(rows.length===1?0:i*(W-L-R)/(rows.length-1)),T+(H-T-B)*(1-Number(x.revenue)/max)]);
  const path=pts.map((p,i)=>(i?"L":"M")+p[0]+","+p[1]).join(" ");
  const labels=rows.map((x,i)=>'<text x="'+pts[i][0]+'" y="210" text-anchor="middle" fill="#818896" font-size="10">'+esc(new Date(x.day).toLocaleDateString(undefined,{month:"short",day:"numeric"}))+'</text>').join("");
  svg.innerHTML=grid+'<path d="'+path+'" fill="none" stroke="#d9b46b" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>'+pts.map(p=>'<circle cx="'+p[0]+'" cy="'+p[1]+'" r="4" fill="#f0d49b"/>').join("")+labels;
 }
}
function renderServices(d){
 const rows=d.services||[],total=Number(d.summary.orderCount||0);
 $("#service-count").textContent=Number(d.summary.orderCount||0).toLocaleString();
 $("#service-key").innerHTML=rows.length?rows.slice(0,5).map((x,i)=>'<div class="keyrow"><span><i style="background:'+["var(--gold)","var(--blue)","var(--green)"][i%3]+'"></i>'+esc(x.name)+'</span><b>'+(total?(Number(x.orders)/total*100).toFixed(1):"0.0")+'%</b></div>').join(""):'<div class="sub">No services sold yet</div>';
 const ring=$("#overview .ring");if(ring){let p=0;const colors=["var(--gold)","var(--blue)","var(--green)"];const stops=rows.slice(0,5).map((x,i)=>{const start=p;p+=total?Number(x.sales)/total*100:0;return colors[i%3]+" "+start+"% "+p+"%";});ring.style.background=stops.length?"conic-gradient("+stops.join(",")+")":"#292d35";}
}
function renderStaff(d){
 const sales=d.staff||[],rows=(d.stylists||[]).map(st=>{const sale=sales.find(x=>String(x.name).toLowerCase()===String(st.name).toLowerCase());return sale||{name:st.name,orders:0,services:0,sales:0};});for(const sale of sales){if(!rows.some(x=>x.name===sale.name))rows.push(sale);}const total=rows.reduce((n,x)=>n+Number(x.sales),0);
 const html=rows.map(x=>'<tr><td>'+esc(x.name)+'</td><td>'+Number(x.orders)+'</td><td>'+Number(x.services)+'</td><td>'+money(x.sales)+'</td><td>'+(total?(Number(x.sales)/total*100).toFixed(1):"0.0")+'%</td></tr>').join("");
 $("#team-rows").innerHTML=html||'<tr><td colspan="5">No staff sales yet</td></tr>';
 $("#top-staff").innerHTML=rows.length?rows.slice(0,5).map(x=>'<div class="barrow"><span class="name">'+esc(x.name)+'</span><div class="track"><div class="fill" style="width:'+(total?Number(x.sales)/total*100:0)+'%"></div></div><b>'+money(x.sales)+'</b></div>').join(""):'<div class="sub">No staff sales yet</div>';
}
function renderPayments(d){
 const rows=d.payments||[],total=rows.reduce((n,x)=>n+Number(x.amount),0);
 const names={"Cash":"Cash","MTN Mobile Money":"MTN Mobile Money","Airtel Money":"Airtel Money","Card":"Card","Cheque":"Cheque","Gift Card":"Gift Card"};
 const html=rows.map((x,i)=>'<div class="barrow"><span class="name">'+esc(names[x.method]||x.method)+'</span><div class="track"><div class="fill" style="width:'+(total?Number(x.amount)/total*100:0)+'%;background:'+["var(--gold)","var(--blue)","var(--green)"][i%3]+'"></div></div><b>'+money(x.amount)+'</b></div>').join("");
 const empty='<div class="sub">No payments yet</div>';
 $("#payment-channels").innerHTML=html||empty;$("#payment-breakdown").innerHTML=html||empty;
 $("#payment-kpis").innerHTML=rows.length?rows.map(x=>'<div class="card"><div class="kpihead">'+esc(names[x.method]||x.method)+'</div><div class="value">'+money(x.amount)+'</div><div class="sub">'+(total?(Number(x.amount)/total*100).toFixed(1):"0.0")+'% of settled payments</div></div>').join(""):'<div class="card"><div class="sub">No payments yet</div></div>';
 const ring=$("#payments .ring");if(ring){let p=0;const stops=rows.map((x,i)=>{const start=p;p+=total?Number(x.amount)/total*100:0;return ["var(--gold)","var(--blue)","var(--green)"][i%3]+" "+start+"% "+p+"%";});ring.style.background=stops.length?"conic-gradient("+stops.join(",")+")":"#292d35";}
}
function renderActivity(d){
 const rows=d.activity||[];
 $("#logs").innerHTML=rows.map(x=>'<tr><td>'+esc(dateText(x.created_at))+'</td><td>'+esc(x.actor||"System")+'</td><td>'+esc(x.action)+'</td><td>'+esc(x.entity_type+" "+(x.entity_id||""))+'</td><td>LIVE</td></tr>').join("")||'<tr><td colspan="5">No activity yet</td></tr>';
 const alertRows=d.alerts||[];
 $("#pending-alerts").innerHTML=alertRows.map(x=>'<div class="event"><div class="eventico">!</div><div><b>'+esc(x.action.replaceAll("_"," "))+'</b><small>'+esc(x.actor||"System")+' · '+esc(dateText(x.created_at))+'</small></div></div>').join("")||'<div class="sub">No pending alerts</div>';
}
function renderObservations(d){
 const host=$("#sales-observations");if(!host)return;
 const peak=(d.sales||[]).slice().sort((a,b)=>Number(b.revenue)-Number(a.revenue))[0];
 const top=(d.services||[])[0];
 const total=Number(d.summary.grossSales||0),count=Number(d.summary.orderCount||0);
 host.innerHTML=count?'<div class="event"><div class="eventico">↗</div><div><b>Highest revenue interval: '+esc(peak?.day||"—")+'</b><small>'+money(peak?.revenue||0)+'</small></div></div><div class="event"><div class="eventico">◉</div><div><b>Leading service: '+esc(top?.name||"—")+'</b><small>'+money(top?.sales||0)+' in paid orders</small></div></div><div class="event"><div class="eventico">▤</div><div><b>Average order value: '+money(d.summary.averageOrderValue)+'</b><small>'+count+' paid and settled orders</small></div></div>':'<div class="sub">No sales recorded yet</div>';
}
function renderRecent(d){
 const rows=d.recentOrders||[];
 $("#recent").innerHTML=rows.map(x=>'<tr><td>'+esc(x.order_number)+'</td><td>'+esc(new Date(x.occurred_at).toLocaleTimeString())+'</td><td>'+esc(x.staff||"Unassigned")+'</td><td>'+esc(x.services||"—")+'</td><td>'+esc(x.payment_summary||"—")+'</td><td>'+money(x.total_ugx)+'</td><td><span class="status">'+esc(String(x.status||"pending").toUpperCase())+'</span></td></tr>').join("")||'<tr><td colspan="7">No sales recorded yet</td></tr>';
}
function renderOperations(d){
 const o=d.operations,session=o.cashierSession;
 const items=[
  ["Database",o.database==="connected"?"Connected":"Unavailable"],
  ["Last order received",o.lastOrderAt?dateText(o.lastOrderAt):"No orders received yet"],
  ["Open tickets",Number(o.openTickets||0)+" open · "+money(o.openTicketValue||0)+" total value"],
  ["Cashier session",session?"Open · "+session.name:"Closed · No active session"],
  ["Last backup",o.lastBackup||"Not recorded"],
  ["Printer",o.printer||"Not configured"],
  ["Failed / voided today",String(o.failedOrVoidedToday||0)+" voided · failed states not stored"]
 ];
 $("#operations").innerHTML=items.map((x,i)=>'<div class="event"><div class="eventico">'+(i===0&&o.database==="connected"?"✓":"·")+'</div><div><b>'+esc(x[0])+'</b><small>'+esc(x[1])+'</small></div></div>').join("");
}
function render(d){
 state.data=d;renderKpis(d);renderChart(d);renderServices(d);renderStaff(d);renderPayments(d);renderActivity(d);renderRecent(d);renderOperations(d);renderObservations(d);
 const title=$(".heading h1");if(title&&!title.dataset.personalized){title.textContent="Owner dashboard";title.dataset.personalized="1";}
 const foot=$(".sidefoot");if(foot)foot.innerHTML="<strong>GENESIS LIVE</strong>Authenticated Owner Dashboard · Neon records";
}
function query(){
 const params=new URLSearchParams({period:state.period});
 if(state.period==="custom"){params.set("start",state.start);params.set("end",state.end);}
 return params.toString();
}
async function refresh(){
 if(state.refreshing||state.locked||document.visibilityState==="hidden")return;
 state.refreshing=true;
 try{const d=await request("/api/owner-dashboard?"+query());render(d);state.offline=false;setLive(true);}
 catch(e){if(e.status===401){lockDashboard("Your dashboard session expired. Enter your PIN again.");return;}if(e.status===403){state.offline=false;setLive(false,e.message,true);return;}state.offline=true;setLive(false,e.message||"Network or server request failed");}
 finally{state.refreshing=false;}
}
function exportReport(){const a=document.createElement("a");a.href="/api/owner-dashboard?"+query()+"&export=csv";a.download="genesis-owner-report.csv";document.body.appendChild(a);a.click();a.remove();}
function bindDashboard(){
 const shell=$(".shell");if(shell)shell.style.visibility="visible";
 const title=$(".heading h1");if(title)title.textContent="Owner dashboard";
 const crumb=$(".crumb");if(crumb)crumb.textContent="Salon de Styles / Management / "+(state.employee?.role||"Owner");
 const avatar=$(".avatar");if(avatar)avatar.textContent=(state.employee?.firstName||"O")[0].toUpperCase();

 // Keep navigation responsive even when dashboard data APIs are unavailable.
 const nav=$(".nav");
 if(nav&&!nav.dataset.genesisBound){
  nav.dataset.genesisBound="1";
  nav.addEventListener("click",event=>{
   const button=event.target.closest("button[data-page]");
   if(!button||!nav.contains(button))return;
   const page=$("#"+button.dataset.page);
   if(!page)return;
   nav.querySelectorAll("button[data-page]").forEach(item=>item.classList.toggle("active",item===button));
   document.querySelectorAll(".page").forEach(item=>item.classList.toggle("active",item===page));
  });
 }
 const range=$("#range");
 if(range)range.addEventListener("change",event=>{
  state.period=event.target.value;
  const custom=state.period==="custom";
  const from=$("#start-date"),to=$("#end-date");
  if(from)from.hidden=!custom;if(to)to.hidden=!custom;
  if(!custom)refresh();
 });
 const from=$("#start-date"),to=$("#end-date");
 if(from)from.addEventListener("change",event=>{state.start=event.target.value;if(state.end)refresh();});
 if(to)to.addEventListener("change",event=>{state.end=event.target.value;if(state.start)refresh();});
 const exportButton=$("#export");if(exportButton)exportButton.addEventListener("click",exportReport);
 const search=$("#search");
 if(search)search.addEventListener("input",event=>{
  document.querySelectorAll("#logs tr").forEach(row=>row.style.display=row.textContent.toLowerCase().includes(event.target.value.toLowerCase())?"":"none");
 });
}
function clearTimers(){if(state.timer){clearInterval(state.timer);state.timer=null;}if(state.idleTimer){clearTimeout(state.idleTimer);state.idleTimer=null;}}
async function logoutDashboard(){try{await fetch("/api/dashboard-auth",{method:"POST",credentials:"same-origin",keepalive:true,headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"logout"})});}catch{}}
function showOwnerLogin(message){
 clearTimers();state.locked=true;state.employee=null;
 const overlay=$("#owner-auth"),form=$("#owner-auth-form"),pin=$("#owner-pin"),error=$("#owner-auth-error"),shell=$(".shell");
 if(shell)shell.style.visibility="hidden";overlay.hidden=false;error.textContent=message||"";pin.value="";pin.focus();
 form.onsubmit=async e=>{
  e.preventDefault();error.textContent="";const value=pin.value.trim();
  if(!/^[0-9]{1,4}$/.test(value)){error.textContent="Enter your 1 to 4 digit PIN.";return;}
  const submit=$("#owner-auth-submit");submit.disabled=true;submit.textContent="VERIFYING…";
  try{
   const r=await fetch("/api/dashboard-auth",{method:"POST",credentials:"same-origin",cache:"no-store",headers:{"Content-Type":"application/json","Accept":"application/json"},body:JSON.stringify({action:"login",pin:value})});
   const data=await r.json();if(!r.ok||!data.ok)throw Error(data.error||"PIN not recognized.");
   state.employee=data.employee;state.locked=false;overlay.hidden=true;if(shell)shell.style.visibility="visible";
   bindDashboard();await refresh();state.timer=setInterval(refresh,15000);armIdleTimer();touchDashboard(true);
  }catch(err){error.textContent=err.message||"Unable to sign in.";pin.value="";pin.focus();}
  finally{submit.disabled=false;submit.textContent="OPEN LIVE DASHBOARD";}
 };
}
function armIdleTimer(){if(state.idleTimer)clearTimeout(state.idleTimer);state.idleTimer=setTimeout(async()=>{await logoutDashboard();showOwnerLogin("Automatically signed out after 20 minutes of inactivity.");},20*60*1000);}
function touchDashboard(force=false){if(state.locked)return;armIdleTimer();const now=Date.now();if(!force&&now-state.lastTouch<60000)return;state.lastTouch=now;fetch("/api/dashboard-auth",{method:"POST",credentials:"same-origin",cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"activity"})}).catch(()=>{});}
function lockDashboard(message){if(state.locked)return;logoutDashboard();showOwnerLogin(message||"Dashboard locked. Enter your PIN to continue.");}
async function start(){
 const shell=$(".shell");if(shell)shell.style.visibility="hidden";showOwnerLogin("");
 ["pointerdown","keydown","touchstart","click","scroll"].forEach(name=>document.addEventListener(name,()=>touchDashboard(),{passive:true}));
 window.addEventListener("pagehide",()=>{if(!state.locked)logoutDashboard();});
 window.addEventListener("pageshow",event=>{if(event.persisted)showOwnerLogin("Enter your PIN to reopen the dashboard.");});
 document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible"&&!state.locked)refresh();});
}
start();
})();