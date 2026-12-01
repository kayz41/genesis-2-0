(() => {
"use strict";
const $=s=>document.querySelector(s),$$=s=>Array.from(document.querySelectorAll(s));
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const money=n=>"UGX "+Number(n||0).toLocaleString("en-UG");
let DATA={orders:[],report:null,methods:[],audit:[],employee:null,session:null};
async function get(url){const r=await fetch(url,{credentials:"same-origin",headers:{Accept:"application/json"}});let d={};try{d=await r.json()}catch{}if(!r.ok||d.ok===false)throw Error(d.error||"Access denied");return d;}
function mapOrder(o){return {id:o.order_number,time:new Date(o.occurred_at).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"}),date:new Date(o.occurred_at),cashier:o.cashier_name_snapshot,payment:o.payment_summary||"Unpaid",amount:Number(o.total_ugx),paid:Number(o.amount_paid_ugx),status:o.status,items:o.items||[]};}
function renderKPIs(range){
 const now=new Date(),cut=new Date(now);
 if(range==="today")cut.setHours(0,0,0,0);else if(range==="week")cut.setDate(now.getDate()-6);else cut.setDate(now.getDate()-29);
 const rows=DATA.orders.filter(o=>o.date>=cut&&o.status!=="void"&&o.status!=="combined");
 const total=rows.reduce((n,o)=>n+o.amount,0),count=rows.length,avg=count?Math.round(total/count):0;
 $("#gross").textContent=money(range==="today"&&DATA.report?DATA.report.today.sales_ugx:total);
 $("#orders").textContent=range==="today"&&DATA.report?DATA.report.today.order_count:count;
 $("#average").textContent=money(avg);
 const sessionValue=$(".kpis .card:nth-child(4) .value"),sessionStatus=$(".kpis .card:nth-child(4) .delta");
 if(sessionValue)sessionValue.textContent=DATA.session?.employee_name_snapshot||"No cashier";
 if(sessionStatus)sessionStatus.innerHTML=DATA.session?'<span class="status">OPEN · LIVE</span>':'<span class="status void">CLOSED</span>';
}
function renderRecent(rows){
 $("#recent").innerHTML=rows.slice(0,12).map(o=>{
  const item=o.items[0]||{},service=o.items.map(i=>i.service).join(", ");
  return '<tr><td>'+esc(o.id)+'</td><td>'+esc(o.time)+'</td><td>'+esc(item.stylist||"Unassigned")+'</td><td>'+esc(service||"—")+'</td><td>'+esc(o.payment)+'</td><td>'+money(o.amount)+'</td><td><span class="status">'+esc(o.status.toUpperCase())+'</span></td></tr>';
 }).join("")||'<tr><td colspan="7">No orders recorded in this period.</td></tr>';
}
function chart(id,values,previous){
 const svg=document.getElementById(id);if(!svg)return;
 const W=700,H=220,L=42,R=12,T=12,B=28,max=Math.max(1,...values,...previous)*1.18;
 const pts=a=>a.map((v,i)=>[L+i*(W-L-R)/(a.length-1),T+(H-T-B)*(1-v/max)]);
 const p=pts(values),q=pts(previous),path=a=>a.map((v,i)=>(i?"L":"M")+v[0]+","+v[1]).join(" ");
 let grid="";for(let i=0;i<4;i++){const y=T+i*(H-T-B)/3;grid+='<line x1="'+L+'" y1="'+y+'" x2="'+(W-R)+'" y2="'+y+'" stroke="#2a2d34" stroke-dasharray="3 5"/>';}
 const labels=["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];
 svg.innerHTML=grid+'<path d="'+path(q)+'" fill="none" stroke="#738097" stroke-width="2.5" stroke-dasharray="5 5"/><path d="'+path(p)+'" fill="none" stroke="#d9b46b" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>'+p.map(v=>'<circle cx="'+v[0]+'" cy="'+v[1]+'" r="4" fill="#f0d49b"/>').join("")+labels.map((l,i)=>'<text x="'+p[i][0]+'" y="210" text-anchor="middle" fill="#818896" font-size="11">'+l+'</text>').join("");
}
function renderCharts(){
 const values=Array(7).fill(0),labels=[];
 for(let i=6;i>=0;i--){const d=new Date();d.setDate(d.getDate()-i);d.setHours(0,0,0,0);labels.push(d.toLocaleDateString("en",{weekday:"short"}));}
 DATA.orders.forEach(o=>{const age=Math.floor((new Date().setHours(0,0,0,0)-new Date(o.date).setHours(0,0,0,0))/86400000);if(age>=0&&age<7)values[6-age]+=o.amount;});
 const prev=Array(7).fill(0);chart("salesChart",values,prev);chart("salesChart2",values,prev);
}
function renderTeam(){
 const groups={};DATA.orders.forEach(o=>o.items.forEach(i=>{const name=i.stylist||"Unassigned";groups[name]??={orders:new Set(),services:0,sales:0};groups[name].orders.add(o.id);groups[name].services+=Number(i.quantity||0);groups[name].sales+=Number(i.lineTotal||0);}));
 const list=Object.entries(groups).map(([name,v])=>({name,orders:v.orders.size,services:v.services,sales:v.sales})).sort((a,b)=>b.sales-a.sales);
 const total=list.reduce((n,x)=>n+x.sales,0);
 const body=$("#team tbody");if(body)body.innerHTML=list.map(x=>'<tr><td>'+esc(x.name)+'</td><td>'+x.orders+'</td><td>'+x.services+'</td><td>'+money(x.sales)+'</td><td>'+(total?((x.sales/total)*100).toFixed(1):"0.0")+'%</td></tr>').join("")||'<tr><td colspan="5">No stylist-attributed sales yet.</tr>';
 const overview=$("#overview .barlist");if(overview)overview.innerHTML=list.slice(0,5).map(x=>'<div class="barrow"><span class="name">'+esc(x.name)+'</span><div class="track"><div class="fill" style="width:'+(total?x.sales/total*100:0)+'%"></div></div><b>'+money(x.sales)+'</b></div>').join("")||'<div class="sub">No stylist sales recorded</div>';
}
function renderServiceMix(){
 const groups={};DATA.orders.forEach(o=>o.items.forEach(i=>{const name=i.service||"Other";groups[name]=(groups[name]||0)+Number(i.lineTotal||0);}));
 const list=Object.entries(groups).sort((a,b)=>b[1]-a[1]).slice(0,3),total=list.reduce((n,x)=>n+x[1],0);
 const center=$("#overview .ringcenter b");if(center)center.textContent=DATA.orders.length;
 const key=$("#overview .key");if(key)key.innerHTML=list.map((x,i)=>'<div class="keyrow"><span><i style="background:'+(["var(--gold)","var(--blue)","var(--green)"][i])+'"></i>'+esc(x[0])+'</span><b>'+(total?(x[1]/total*100).toFixed(1):"0.0")+'%</b></div>').join("")||'<div class="keyrow"><span>No services recorded</span><b>0%</b></div>';
 const ring=$("#overview .ring");if(ring){let p=0;const stops=list.map((x,i)=>{const start=p;p+=total?x[1]/total*100:0;return ["var(--gold)","var(--blue)","var(--green)"][i]+" "+start+"% "+p+"%";});ring.style.background="conic-gradient("+stops.join(",")+")";}
}
function renderSalesObservations(){
 const host=$("#sales .activity");if(!host)return;
 const days={};DATA.orders.forEach(o=>{const k=o.date.toLocaleDateString("en",{weekday:"long"});days[k]=(days[k]||0)+o.amount;});
 const peak=Object.entries(days).sort((a,b)=>b[1]-a[1])[0];
 const services={};DATA.orders.forEach(o=>o.items.forEach(i=>services[i.service]=(services[i.service]||0)+Number(i.quantity||0)));
 const top=Object.entries(services).sort((a,b)=>b[1]-a[1])[0];
 const total=DATA.orders.reduce((n,o)=>n+o.amount,0),avg=DATA.orders.length?Math.round(total/DATA.orders.length):0;
 host.innerHTML='<div class="event"><div class="eventico">↗</div><div><b>Peak day: '+esc(peak?.[0]||"No sales yet")+'</b><small>'+(peak?money(peak[1])+" recorded in the last 200 orders":"No order history yet")+'</small></div></div><div class="event"><div class="eventico">◉</div><div><b>Top service: '+esc(top?.[0]||"No services yet")+'</b><small>'+(top?top[1]+" units recorded":"No services recorded yet")+'</small></div></div><div class="event"><div class="eventico">▤</div><div><b>Average order: '+money(avg)+'</b><small>Based on the recent order history</small></div></div>';
}
function renderPayments(){
 const methods=DATA.methods||[],host=$("#payments .grid.threecol");if(!host)return;
 const names=["Cash","MTN Mobile Money","Airtel Money"],labels=["Cash collected","MTN Mobile Money","Airtel Money"],total=methods.reduce((a,x)=>a+Number(x.amount_ugx||0),0);
 host.innerHTML=names.map((name,i)=>{const n=Number(methods.find(x=>x.method===name)?.amount_ugx||0);return '<div class="card"><div class="kpihead">'+labels[i]+'</div><div class="value">'+money(n)+'</div><div class="sub">'+(total?(n/total*100).toFixed(1):"0.0")+'% of today&#39;s recorded payments</div></div>';}).join("");
 const ring=$("#payments .ring");if(ring){let p=0;const stops=names.map((name,i)=>{const v=Number(methods.find(x=>x.method===name)?.amount_ugx||0),start=p;p+=total?v/total*100:0;return ["var(--gold)","var(--blue)","var(--green)"][i]+" "+start+"% "+p+"%";});ring.style.background="conic-gradient("+stops.join(",")+")";}
 const bars=$("#overview .barlist");if(bars[1])bars[1].innerHTML=names.map((name,i)=>{const n=Number(methods.find(x=>x.method===name)?.amount_ugx||0);return '<div class="barrow"><span class="name">'+esc(name)+'</span><div class="track"><div class="fill" style="width:'+(total?n/total*100:0)+'%;background:'+["var(--gold)","var(--blue)","var(--green)"][i]+'"></div></div><b>'+money(n)+'</b></div>';}).join("");
}
function renderAudit(){
 const body=$("#logs");if(!body)return;
 body.innerHTML=DATA.audit.map(e=>'<tr><td>'+esc(new Date(e.created_at).toLocaleString())+'</td><td>'+esc(e.actor_name_snapshot)+'</td><td>'+esc(e.action)+'</td><td>'+esc(e.entity_type+" "+(e.entity_id||""))+'</td><td>PREVIEW</td></tr>').join("")||'<tr><td colspan="5">No audit events recorded.</td></tr>';
}
function hideDemo(){
 $$(".demo").forEach(x=>{if(!x.textContent.includes("Important"))x.style.display="none";});
 const foot=$(".footnote");if(foot)foot.textContent="PROJECT GENESIS · SALON DE STYLES · LIVE PREVIEW DATA";
 const notice=$(".demo");if(notice&&notice.textContent.includes("Important"))notice.innerHTML="<strong>Payment verification</strong> — Cashier-entered payment methods are recorded. MTN and Airtel provider confirmation is not connected yet.";
 const side=$(".sidefoot");if(side)side.innerHTML="<strong>LIVE GENESIS PREVIEW</strong>Authenticated management dashboard · database-backed records";
 const pill=$(".topright .pill");if(pill)pill.textContent="● LIVE PREVIEW";
}
function exportLive(){
 const rows=DATA.orders.map(o=>[o.id,o.date.toISOString(),o.cashier,o.payment,o.amount,o.paid,o.status].join(","));
 const csv=["Order ID,Timestamp,Cashier,Payment,Total UGX,Paid UGX,Status",...rows].join("\n");
 const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([csv],{type:"text/csv"}));a.download="genesis-live-orders.csv";a.click();URL.revokeObjectURL(a.href);
}
async function start(){
 const shell=$(".shell");if(shell)shell.style.visibility="hidden";
 try{
  const me=await get("/api/auth");
  const access=await get("/api/access");
  if(!access.permissions?.reports&&!access.permissions?.backoffice){location.replace("/pos.html");return;}
  DATA.employee=me.employee;
  const [report,orders,boot,audit]=await Promise.all([
   get("/api/pos?action=reports"),get("/api/pos?action=orders&limit=200"),get("/api/pos?action=bootstrap"),access.permissions.audit?get("/api/pos?action=audit"):Promise.resolve({events:[]})
  ]);
  DATA.report=report;DATA.orders=(orders.orders||[]).map(mapOrder);DATA.methods=report.paymentMethods||[];DATA.session=boot.cashierSession;DATA.audit=audit.events||[];
  const title=$(".heading h1");if(title)title.textContent="Good day, "+me.employee.firstName;
  const crumb=$(".crumb");if(crumb)crumb.textContent="Salon de Styles / Management / "+me.employee.role;
  const avatar=$(".avatar");if(avatar)avatar.textContent=(me.employee.firstName[0]||"G").toUpperCase();
  $(".nav button").forEach(b=>b.addEventListener("click",()=>{$(".nav button").forEach(x=>x.classList.remove("active"));$(".page").forEach(x=>x.classList.remove("active"));b.classList.add("active");$("#"+b.dataset.page)?.classList.add("active");window.scrollTo({top:0,behavior:"smooth"});}));
  hideDemo();renderKPIs($("#range").value);renderRecent(DATA.orders);renderCharts();renderTeam();renderServiceMix();renderPayments();renderAudit();renderSalesObservations();if(shell)shell.style.visibility="visible";
  $("#range").onchange=e=>{renderKPIs(e.target.value);renderRecent(DATA.orders);};
  $("#export").onclick=exportLive;
  $("#search").oninput=e=>{$$("#logs tr").forEach(r=>r.style.display=r.textContent.toLowerCase().includes(e.target.value.toLowerCase())?"":"none");};
 }catch(e){location.replace("/pos.html");}
}
start();
})();