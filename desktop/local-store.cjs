const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const initSqlJs = require("sql.js");

const AREAS = ["backoffice","reports","cashier","orders","services","stylists","employees","settings","audit","void","inventory","customers","appointments","timecard"];
const METHODS = ["Cash","MTN Mobile Money","Airtel Money","Card","Cheque","Gift Card"];
const REFUND_METHODS = METHODS.filter(method => method !== "Gift Card");
const now = () => new Date().toISOString();
const id = () => crypto.randomUUID();
const nameOf = e => [e.first_name,e.last_name].filter(Boolean).join(" ");
const safeInt = n => Number.isSafeInteger(n) && n >= 0;
const hashPin = (pin,salt=crypto.randomBytes(16)) => {
 const hash=crypto.scryptSync(String(pin),salt,64,{N:16384,r:8,p:1,maxmem:64*1024*1024});
 return salt.toString("base64url")+"$"+hash.toString("base64url");
};
const verifyPin = (pin,encoded) => {
 try { const [s,h]=String(encoded).split("$"); const expected=Buffer.from(h,"base64url");
  const actual=crypto.scryptSync(String(pin),Buffer.from(s,"base64url"),expected.length,{N:16384,r:8,p:1,maxmem:64*1024*1024});
  return actual.length===expected.length&&crypto.timingSafeEqual(actual,expected);
 } catch { return false; }
};
const schema = `
PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS employees(id TEXT PRIMARY KEY,first_name TEXT NOT NULL,last_name TEXT NOT NULL,role TEXT NOT NULL CHECK(role IN ('cashier','admin')),is_owner INTEGER NOT NULL DEFAULT 0,must_change_pin INTEGER NOT NULL DEFAULT 0,pin_hash TEXT,active INTEGER NOT NULL DEFAULT 1,permissions TEXT NOT NULL DEFAULT '{}',created_at TEXT NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS one_active_owner ON employees(is_owner) WHERE is_owner=1 AND active=1;
CREATE TABLE IF NOT EXISTS auth_sessions(token_hash TEXT PRIMARY KEY,employee_id TEXT NOT NULL REFERENCES employees(id),expires_at TEXT NOT NULL,revoked_at TEXT,created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS service_categories(id TEXT PRIMARY KEY,name TEXT NOT NULL UNIQUE,active INTEGER NOT NULL DEFAULT 1,sort_order INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS services(id TEXT PRIMARY KEY,category_id TEXT REFERENCES service_categories(id),name TEXT NOT NULL UNIQUE,price_ugx INTEGER NOT NULL CHECK(price_ugx>=0),prompt_for_price INTEGER NOT NULL DEFAULT 0,prompt_for_quantity INTEGER NOT NULL DEFAULT 0,active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS stylists(id TEXT PRIMARY KEY,display_name TEXT NOT NULL UNIQUE,active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS products(id TEXT PRIMARY KEY,name TEXT NOT NULL UNIQUE,sku TEXT UNIQUE,price_ugx INTEGER NOT NULL CHECK(price_ugx>=0),cost_ugx INTEGER NOT NULL DEFAULT 0,quantity INTEGER NOT NULL DEFAULT 0 CHECK(quantity>=0),reorder_level INTEGER NOT NULL DEFAULT 0,active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS salon_settings(singleton INTEGER PRIMARY KEY CHECK(singleton=1),salon_name TEXT NOT NULL,address TEXT,city TEXT,region TEXT,phone_number TEXT);
CREATE TABLE IF NOT EXISTS system_settings(singleton INTEGER PRIMARY KEY CHECK(singleton=1),settings TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS cashier_sessions(id TEXT PRIMARY KEY,employee_id TEXT NOT NULL REFERENCES employees(id),employee_name_snapshot TEXT NOT NULL,started_at TEXT NOT NULL,ended_at TEXT,status TEXT NOT NULL CHECK(status IN ('open','closed')));
CREATE UNIQUE INDEX IF NOT EXISTS one_open_cashier ON cashier_sessions(status) WHERE status='open';
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY,order_number TEXT NOT NULL UNIQUE,ticket_number TEXT NOT NULL UNIQUE,status TEXT NOT NULL CHECK(status IN ('pending','settled','void','combined')),cashier_employee_id TEXT REFERENCES employees(id),cashier_name_snapshot TEXT NOT NULL,cashier_session_id TEXT REFERENCES cashier_sessions(id),customer_id TEXT REFERENCES customers(id),split_from_order_id TEXT REFERENCES orders(id),combined_into_order_id TEXT REFERENCES orders(id),subtotal_ugx INTEGER NOT NULL,discount_ugx INTEGER NOT NULL DEFAULT 0,discount_reason TEXT,discounted_by_employee_id TEXT REFERENCES employees(id),gratuity_ugx INTEGER NOT NULL,total_ugx INTEGER NOT NULL,amount_paid_ugx INTEGER NOT NULL DEFAULT 0,balance_ugx INTEGER NOT NULL,change_ugx INTEGER NOT NULL DEFAULT 0,payment_summary TEXT,payment_reference TEXT,void_reason TEXT,voided_at TEXT,occurred_at TEXT NOT NULL,created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS order_items(id TEXT PRIMARY KEY,order_id TEXT NOT NULL REFERENCES orders(id),service_id TEXT REFERENCES services(id),product_id TEXT REFERENCES products(id),service_name_snapshot TEXT NOT NULL,category_name_snapshot TEXT,unit_price_ugx INTEGER NOT NULL,quantity INTEGER NOT NULL,line_total_ugx INTEGER NOT NULL,stylist_id TEXT REFERENCES stylists(id),stylist_name_snapshot TEXT);
CREATE TABLE IF NOT EXISTS payments(id TEXT PRIMARY KEY,order_id TEXT NOT NULL REFERENCES orders(id),amount_ugx INTEGER NOT NULL,tendered_ugx INTEGER NOT NULL,change_ugx INTEGER NOT NULL,method TEXT NOT NULL,reference TEXT,received_by_employee_id TEXT REFERENCES employees(id),received_by_name_snapshot TEXT,created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS refunds(id TEXT PRIMARY KEY,order_id TEXT NOT NULL REFERENCES orders(id),amount_ugx INTEGER NOT NULL,reason TEXT NOT NULL,method TEXT NOT NULL,employee_id TEXT REFERENCES employees(id),created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS gift_cards(id TEXT PRIMARY KEY,code_hash TEXT NOT NULL UNIQUE,code_last4 TEXT NOT NULL,initial_balance_ugx INTEGER NOT NULL CHECK(initial_balance_ugx>0),balance_ugx INTEGER NOT NULL CHECK(balance_ugx>=0),status TEXT NOT NULL CHECK(status IN ('active','redeemed','disabled')),created_by_employee_id TEXT REFERENCES employees(id),created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS gift_card_transactions(id TEXT PRIMARY KEY,gift_card_id TEXT NOT NULL REFERENCES gift_cards(id),transaction_type TEXT NOT NULL CHECK(transaction_type IN ('issued','redeemed','disabled')),amount_ugx INTEGER NOT NULL CHECK(amount_ugx>=0),balance_after_ugx INTEGER NOT NULL CHECK(balance_after_ugx>=0),order_id TEXT REFERENCES orders(id),employee_id TEXT REFERENCES employees(id),created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS payouts(id TEXT PRIMARY KEY,session_id TEXT NOT NULL REFERENCES cashier_sessions(id),amount_ugx INTEGER NOT NULL,reason TEXT NOT NULL,paid_to TEXT,employee_id TEXT REFERENCES employees(id),created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS commission_rules(id TEXT PRIMARY KEY,service_id TEXT NOT NULL REFERENCES services(id),stylist_id TEXT REFERENCES stylists(id),rate_basis_points INTEGER NOT NULL DEFAULT 0 CHECK(rate_basis_points BETWEEN 0 AND 10000),flat_ugx INTEGER NOT NULL DEFAULT 0 CHECK(flat_ugx>=0),active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS commission_ledger(id TEXT PRIMARY KEY,order_id TEXT NOT NULL REFERENCES orders(id),order_item_id TEXT REFERENCES order_items(id),stylist_id TEXT NOT NULL REFERENCES stylists(id),amount_ugx INTEGER NOT NULL,entry_type TEXT NOT NULL CHECK(entry_type IN ('accrual','refund_reversal')),status TEXT NOT NULL CHECK(status IN ('pending','earned')),created_at TEXT NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS commission_rule_scope_unique ON commission_rules(service_id,ifnull(stylist_id,'')) WHERE active=1;
CREATE TABLE IF NOT EXISTS commission_payments(id TEXT PRIMARY KEY,stylist_id TEXT NOT NULL REFERENCES stylists(id),amount_ugx INTEGER NOT NULL CHECK(amount_ugx>0),paid_by_employee_id TEXT REFERENCES employees(id),note TEXT,created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS inventory_items(id TEXT PRIMARY KEY,name TEXT NOT NULL UNIQUE,sku TEXT,quantity REAL NOT NULL DEFAULT 0,unit TEXT NOT NULL DEFAULT 'unit',reorder_level REAL NOT NULL DEFAULT 0,cost_ugx INTEGER NOT NULL DEFAULT 0,active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS stock_movements(id TEXT PRIMARY KEY,item_id TEXT NOT NULL REFERENCES inventory_items(id),quantity_delta REAL NOT NULL,reason TEXT NOT NULL,actor_id TEXT REFERENCES employees(id),created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS product_stock_movements(id TEXT PRIMARY KEY,product_id TEXT NOT NULL REFERENCES products(id),quantity_delta INTEGER NOT NULL,reason TEXT NOT NULL,actor_id TEXT REFERENCES employees(id),created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS customers(id TEXT PRIMARY KEY,first_name TEXT NOT NULL,last_name TEXT,phone TEXT,email TEXT,notes TEXT,created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS appointments(id TEXT PRIMARY KEY,customer_id TEXT REFERENCES customers(id),stylist_id TEXT REFERENCES stylists(id),service_id TEXT REFERENCES services(id),starts_at TEXT NOT NULL,ends_at TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'booked',notes TEXT,created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS cashier_movements(id TEXT PRIMARY KEY,session_id TEXT NOT NULL REFERENCES cashier_sessions(id),employee_id TEXT REFERENCES employees(id),movement_type TEXT NOT NULL CHECK(movement_type IN ('opening_float','cash_in','cash_out','closing_count')),amount_ugx INTEGER NOT NULL CHECK(amount_ugx>=0),reason TEXT NOT NULL,created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS timecards(id TEXT PRIMARY KEY,employee_id TEXT NOT NULL REFERENCES employees(id),clock_in TEXT NOT NULL,clock_out TEXT,notes TEXT);
CREATE UNIQUE INDEX IF NOT EXISTS one_open_timecard_per_employee ON timecards(employee_id) WHERE clock_out IS NULL;
CREATE TABLE IF NOT EXISTS audit_events(id TEXT PRIMARY KEY,actor_employee_id TEXT REFERENCES employees(id),actor_name_snapshot TEXT NOT NULL,action TEXT NOT NULL,entity_type TEXT NOT NULL,entity_id TEXT,details TEXT NOT NULL DEFAULT '{}',created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS orders_created_idx ON orders(occurred_at DESC);
CREATE INDEX IF NOT EXISTS audit_created_idx ON audit_events(created_at DESC);
`;

function createLocalStore({userDataPath}) {
 let db, databasePath, SQLCtor;
 const loginAttempts=new Map();
 const migrateDatabase=target=>{
  target.run(schema);
  const hasColumn=(table,column)=>{
   const q=target.prepare("PRAGMA table_info("+table+")");let found=false;
   try{while(q.step()){if(q.getAsObject().name===column)found=true;}}finally{q.free();}
   return found;
  };
  if(!hasColumn("employees","must_change_pin"))target.run("ALTER TABLE employees ADD COLUMN must_change_pin INTEGER NOT NULL DEFAULT 0");
  if(!hasColumn("payouts","session_id"))target.run("ALTER TABLE payouts ADD COLUMN session_id TEXT REFERENCES cashier_sessions(id)");
  if(!hasColumn("orders","customer_id"))target.run("ALTER TABLE orders ADD COLUMN customer_id TEXT REFERENCES customers(id)");
  if(!hasColumn("orders","split_from_order_id"))target.run("ALTER TABLE orders ADD COLUMN split_from_order_id TEXT REFERENCES orders(id)");
  if(!hasColumn("orders","combined_into_order_id"))target.run("ALTER TABLE orders ADD COLUMN combined_into_order_id TEXT REFERENCES orders(id)");
  if(!hasColumn("orders","discount_ugx"))target.run("ALTER TABLE orders ADD COLUMN discount_ugx INTEGER NOT NULL DEFAULT 0");
  if(!hasColumn("orders","discount_reason"))target.run("ALTER TABLE orders ADD COLUMN discount_reason TEXT");
  if(!hasColumn("orders","discounted_by_employee_id"))target.run("ALTER TABLE orders ADD COLUMN discounted_by_employee_id TEXT REFERENCES employees(id)");
  if(!hasColumn("order_items","product_id"))target.run("ALTER TABLE order_items ADD COLUMN product_id TEXT REFERENCES products(id)");
 };
 const persist=()=>{
  const bytes=db.export(),tmp=databasePath+".tmp";
  fs.writeFileSync(tmp,Buffer.from(bytes));fs.renameSync(tmp,databasePath);
 };
 const exec=(sql,params=[])=>{const s=db.prepare(sql);try{s.bind(params);const rows=[];while(s.step())rows.push(s.getAsObject());return rows;}finally{s.free();}};
 const run=(sql,params=[])=>{db.run(sql,params);};
 const audit=(actor,action,type,entityId,details={})=>run("INSERT INTO audit_events VALUES(?,?,?,?,?,?,?,?)",[id(),actor?.id||null,actor?nameOf(actor):"System",action,type,entityId||null,JSON.stringify(details),now()]);
 const actorFor=token=>{
  if(!token)return null;
  const rows=exec("SELECT e.* FROM auth_sessions s JOIN employees e ON e.id=s.employee_id WHERE s.token_hash=? AND s.revoked_at IS NULL AND s.expires_at>? AND e.active=1",[crypto.createHash("sha256").update(token).digest("hex"),now()]);
  return rows[0]||null;
 };
 const permissions=e=>{
  if(!e)return {};
  if(e.is_owner||e.role==="admin")return Object.fromEntries(AREAS.map(a=>[a,true]));
  let p={};try{p=JSON.parse(e.permissions||"{}")}catch{}
  return Object.fromEntries(AREAS.map(a=>[a,p[a]===true]));
 };
 const cashAvailable=sessionId=>{
  const m=exec("SELECT movement_type,SUM(amount_ugx) AS amount FROM cashier_movements WHERE session_id=? GROUP BY movement_type",[sessionId]);
  const amount=kind=>Number(m.find(x=>x.movement_type===kind)?.amount||0);
  const sales=Number(exec("SELECT COALESCE(SUM(p.amount_ugx),0) AS amount FROM payments p JOIN orders o ON o.id=p.order_id WHERE o.cashier_session_id=? AND p.method='Cash' AND o.status NOT IN ('void','combined')",[sessionId])[0].amount||0);
  const refunds=Number(exec("SELECT COALESCE(SUM(r.amount_ugx),0) AS amount FROM refunds r JOIN orders o ON o.id=r.order_id WHERE o.cashier_session_id=? AND r.method='Cash'",[sessionId])[0].amount||0);
  const payouts=Number(exec("SELECT COALESCE(SUM(amount_ugx),0) AS amount FROM payouts WHERE session_id=?",[sessionId])[0].amount||0);
  return amount("opening_float")+sales+amount("cash_in")-amount("cash_out")-refunds-payouts;
 };
 const result=(status,body,headers={})=>({status,body,headers});
 const fail=(status,error)=>result(status,{ok:false,error});
 const handle=async ({method,url,headers={},body={}})=>{
  const u=new URL(url,"http://127.0.0.1"),p=u.pathname,action=u.searchParams.get("action")||"bootstrap";
  const cookie=String(headers.cookie||"").split(";").map(x=>x.trim()).find(x=>x.startsWith("genesis_session="));
  const token=cookie?decodeURIComponent(cookie.slice("genesis_session=".length)):"";
  let actor=actorFor(token);
  try{
   if(p==="/api/health")return result(200,{ok:true,mode:"local",database:"ready"});
   if(p==="/api/payment-status"&&method==="GET")return result(200,{ok:true,providers:{cash:"manual",mtn:"manual",airtel:"manual",card:"disabled"}});
   if(p==="/api/auth"&&method==="POST"){
    if(body.action==="admin-login"){
     if(!actor)return fail(401,"An employee must already be signed in before administrator elevation.");
     const key=(headers.remoteAddress||"local")+":admin",attempt=loginAttempts.get(key)||{count:0,lockedUntil:0};
     if(attempt.lockedUntil>Date.now())return fail(429,"Too many incorrect administrator PIN attempts. Wait one minute and try again.");
     const pin=String(body.pin||"");if(!/^\\d{1,4}$/.test(pin))return fail(400,"Enter the administrator PIN.");
     const e=exec("SELECT * FROM employees WHERE active=1").find(row=>verifyPin(pin,row.pin_hash));
     if(!e||(!e.is_owner&&e.role!=="admin")){attempt.count++;if(attempt.count>=5){attempt.count=0;attempt.lockedUntil=Date.now()+60000;}loginAttempts.set(key,attempt);return fail(401,"Administrator PIN not recognized.");}
     loginAttempts.delete(key);
     const sessionToken=crypto.randomBytes(32).toString("base64url"),expires=new Date(Date.now()+12*3600000).toISOString();
     run("INSERT INTO auth_sessions VALUES(?,?,?,?,?)",[crypto.createHash("sha256").update(sessionToken).digest("hex"),e.id,expires,null,now()]);
     audit(e,"ADMIN_ELEVATED_ACCESS","employee",e.id,{employeeSessionActorId:actor.id,employeeSessionActor:nameOf(actor)});
     persist();
     return result(200,{ok:true,employee:{id:e.id,firstName:e.first_name,lastName:e.last_name,role:e.role,isOwner:!!e.is_owner,mustChangePin:!!e.must_change_pin}},{ "Set-Cookie":["genesis_employee_session="+encodeURIComponent(token)+"; Path=/; HttpOnly; SameSite=Strict; Max-Age=43200","genesis_session="+encodeURIComponent(sessionToken)+"; Path=/; HttpOnly; SameSite=Strict; Max-Age=43200"] });
    }
    if(body.action==="admin-logout"){
     if(!actor||(!actor.is_owner&&actor.role!=="admin"))return fail(403,"Administrator access required.");
     if(token)run("UPDATE auth_sessions SET revoked_at=? WHERE token_hash=? AND revoked_at IS NULL",[now(),crypto.createHash("sha256").update(token).digest("hex")]);
     const employeeCookie=String(headers.cookie||"").split(";").map(x=>x.trim()).find(x=>x.startsWith("genesis_employee_session="));
     const employeeToken=employeeCookie?decodeURIComponent(employeeCookie.slice("genesis_employee_session=".length)):"";
     const restored=actorFor(employeeToken);
     audit(actor,"ADMIN_ELEVATION_ENDED","employee",actor.id,{restoredEmployeeId:restored?.id||null});
     persist();
     return result(200,{ok:true,employee:restored?{id:restored.id,firstName:restored.first_name,lastName:restored.last_name,role:restored.role,isOwner:!!restored.is_owner,mustChangePin:!!restored.must_change_pin}:null},{ "Set-Cookie":["genesis_session="+encodeURIComponent(employeeToken)+"; Path=/; HttpOnly; SameSite=Strict; Max-Age="+(employeeToken?43200:0),"genesis_employee_session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0"] });
    }
   if(body.action==="login"){
     const key=headers.remoteAddress||"local",attempt=loginAttempts.get(key)||{count:0,lockedUntil:0};
     if(attempt.lockedUntil>Date.now())return fail(429,"Too many incorrect PIN attempts. Wait one minute and try again.");
     const pin=String(body.pin||"");if(!/^\d{1,4}$/.test(pin))return fail(400,"Enter your PIN");
     const e=exec("SELECT * FROM employees WHERE active=1").find(row=>verifyPin(pin,row.pin_hash));
     if(!e){attempt.count++;if(attempt.count>=5){attempt.count=0;attempt.lockedUntil=Date.now()+60000;}loginAttempts.set(key,attempt);return fail(401,"PIN not recognized");}
     loginAttempts.delete(key);
     const sessionToken=crypto.randomBytes(32).toString("base64url"),expires=new Date(Date.now()+12*3600000).toISOString();
     run("INSERT INTO auth_sessions VALUES(?,?,?,?,?)",[crypto.createHash("sha256").update(sessionToken).digest("hex"),e.id,expires,null,now()]);
     audit(e,"STAFF_LOGIN","employee",e.id);
     persist();
     return result(200,{ok:true,employee:{id:e.id,firstName:e.first_name,lastName:e.last_name,role:e.role,isOwner:!!e.is_owner,mustChangePin:!!e.must_change_pin}},{ "Set-Cookie":"genesis_session="+encodeURIComponent(sessionToken)+"; Path=/; HttpOnly; SameSite=Strict; Max-Age=43200" });
    }
    if(body.action==="logout"){
     if(token)run("UPDATE auth_sessions SET revoked_at=? WHERE token_hash=? AND revoked_at IS NULL",[now(),crypto.createHash("sha256").update(token).digest("hex")]);
     persist();return result(200,{ok:true},{"Set-Cookie":"genesis_session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0"});
    }
    return fail(400,"Unsupported authentication action");
   }
   if(p==="/api/auth"&&method==="GET"){
    if(!actor)return fail(401,"Sign-in required");
    return result(200,{ok:true,employee:{id:actor.id,firstName:actor.first_name,lastName:actor.last_name,role:actor.role,isOwner:!!actor.is_owner,mustChangePin:!!actor.must_change_pin}});
   }
   if(!actor)return fail(401,"Sign-in required");
   const perms=permissions(actor),admin=!!actor.is_owner||actor.role==="admin";
   if(p==="/api/access"&&method==="GET")return result(200,{ok:true,permissions:perms,areas:AREAS,employee:{id:actor.id,firstName:actor.first_name,lastName:actor.last_name,role:actor.role,isOwner:!!actor.is_owner}});
   if(p==="/api/owner"&&method==="GET"){
    if(!admin)return fail(403,"Administrator access required");
    return result(200,{ok:true,areas:AREAS,employees:exec("SELECT id,first_name,last_name,role,active,is_owner,(pin_hash IS NOT NULL) AS has_pin,permissions,created_at FROM employees ORDER BY is_owner DESC,created_at").map(e=>({...e,permissions:JSON.parse(e.permissions||"{}"),active:!!e.active,is_owner:!!e.is_owner,has_pin:!!e.has_pin}))});
   }
   if(p==="/api/owner"&&method==="POST"){
    if(!admin)return fail(403,"Administrator access required");
    if(body.action==="set-my-pin"||body.action==="set-pin"){
     const target=body.action==="set-my-pin"?actor.id:body.employeeId;
     if(!/^\d{1,4}$/.test(String(body.pin||"")))return fail(400,"PIN must contain 1 to 4 digits");
     const targetRow=exec("SELECT * FROM employees WHERE id=?",[target])[0];if(!targetRow)return fail(404,"Employee not found");
     if(target!==actor.id&&targetRow.is_owner&&!actor.is_owner)return fail(403,"Only the primary owner can manage the owner account");
     if(exec("SELECT id,pin_hash FROM employees WHERE active=1 AND id<>?",[target]).some(row=>verifyPin(body.pin,row.pin_hash)))return fail(409,"That PIN is already assigned");
     run("UPDATE employees SET pin_hash=?,must_change_pin=CASE WHEN id=? THEN 0 ELSE must_change_pin END WHERE id=?",[hashPin(body.pin),target,target]);audit(actor,"STAFF_PIN_CHANGED","employee",target);persist();return result(200,{ok:true});
    }
    if(body.action==="revoke-pin"){
     const target=exec("SELECT * FROM employees WHERE id=?",[body.employeeId])[0];if(!target)return fail(404,"Employee not found");
     if(target.id===actor.id||target.is_owner)return fail(403,"The owner PIN cannot be revoked here");
     run("UPDATE employees SET pin_hash=NULL WHERE id=?",[target.id]);
     run("UPDATE auth_sessions SET revoked_at=? WHERE employee_id=? AND revoked_at IS NULL",[now(),target.id]);
     audit(actor,"STAFF_PIN_REVOKED","employee",target.id);persist();return result(200,{ok:true});
    }
    if(body.action==="create-employee"){
     const first=String(body.firstName||"").trim(),last=String(body.lastName||"").trim(),pin=String(body.pin||""),role=body.role;
     if(!first||!last||!["admin","cashier"].includes(role)||!/^\d{1,4}$/.test(pin))return fail(400,"Provide names, role and a 1–4 digit PIN");
     const eid=id();if(exec("SELECT id,pin_hash FROM employees WHERE active=1").some(row=>verifyPin(pin,row.pin_hash)))return fail(409,"That PIN is already assigned");
     run("INSERT INTO employees(id,first_name,last_name,role,pin_hash,permissions,created_at) VALUES(?,?,?,?,?,?,?)",[eid,first,last,role,hashPin(pin),JSON.stringify(body.permissions||{}),now()]);
     audit(actor,"EMPLOYEE_CREATED","employee",eid);persist();return result(201,{ok:true,employee:exec("SELECT id,first_name,last_name,role,active,is_owner,permissions FROM employees WHERE id=?",[eid])[0]});
    }
    if(body.action==="update-employee"){
     const target=body.employeeId;if(!target||target===actor.id)return fail(400,"Cannot edit your own role here");
     const existing=exec("SELECT * FROM employees WHERE id=?",[target])[0];if(!existing)return fail(404,"Employee not found");
     if(existing.is_owner&&!actor.is_owner)return fail(403,"Only the primary owner can change the owner account");
     run("UPDATE employees SET role=?,active=?,permissions=? WHERE id=?",[body.role||existing.role,body.active===undefined?existing.active:(body.active?1:0),JSON.stringify(body.permissions??JSON.parse(existing.permissions||"{}")),target]);
     if(body.active===false)run("UPDATE auth_sessions SET revoked_at=? WHERE employee_id=? AND revoked_at IS NULL",[now(),target]);
     audit(actor,"EMPLOYEE_UPDATED","employee",target);persist();return result(200,{ok:true});
    }
    return fail(400,"Unsupported staff administration action");
   }
   if(p==="/api/owner-dashboard"&&method==="GET"){
    if(!admin)return fail(403,"Owner dashboard access required");
    const timezone="Africa/Kampala",currency="UGX",DAY=86400000;
    const parts=date=>Object.fromEntries(new Intl.DateTimeFormat("en-US",{timeZone:timezone,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(date).map(x=>[x.type,x.value]));
    const midnight=(year,month,day)=>{
     const target=Date.UTC(year,month-1,day);
     const p=Object.fromEntries(new Intl.DateTimeFormat("en-US",{timeZone:timezone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}).formatToParts(new Date(target)).map(x=>[x.type,x.value]));
     const localUtc=Date.UTC(Number(p.year),Number(p.month)-1,Number(p.day),Number(p.hour),Number(p.minute),Number(p.second));
     return new Date(target-(localUtc-target));
    };
    const nowDate=new Date(),todayParts=parts(nowDate),today=midnight(Number(todayParts.year),Number(todayParts.month),Number(todayParts.day));
    const tomorrow=new Date(today.getTime()+DAY),period=String(u.searchParams.get("period")||"week");
    let start,end,previousStart,previousEnd,type=period;
    if(period==="today"){start=today;end=tomorrow;previousStart=new Date(today.getTime()-DAY);previousEnd=today;}
    else if(period==="month"){
     start=midnight(Number(todayParts.year),Number(todayParts.month),1);
     previousStart=midnight(Number(todayParts.year),Number(todayParts.month)-1,1);
     end=tomorrow;previousEnd=new Date(previousStart.getTime()+end.getTime()-start.getTime());
    }else if(period==="custom"){
     const parse=value=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(String(value||"")))return null;const d=new Date(value+"T00:00:00.000Z");return Number.isNaN(d.getTime())?null:d;};
     const a=parse(u.searchParams.get("start")),b=parse(u.searchParams.get("end"));
     if(!a||!b||b<a)return fail(400,"Choose a valid custom date range");
     start=midnight(a.getUTCFullYear(),a.getUTCMonth()+1,a.getUTCDate());
     end=new Date(midnight(b.getUTCFullYear(),b.getUTCMonth()+1,b.getUTCDate()).getTime()+DAY);
     const length=end.getTime()-start.getTime();previousStart=new Date(start.getTime()-length);previousEnd=start;
    }else{
     type="week";start=new Date(today.getTime()-6*DAY);end=tomorrow;
     previousStart=new Date(start.getTime()-7*DAY);previousEnd=start;
    }
    const from=start.toISOString(),to=end.toISOString(),prevFrom=previousStart.toISOString(),prevTo=previousEnd.toISOString();
    const settledWhere="status='settled' AND amount_paid_ugx>=total_ugx";
    const summary=exec("SELECT COALESCE(SUM(total_ugx),0) AS grossSales,COUNT(*) AS orderCount,CASE WHEN COUNT(*)=0 THEN 0 ELSE CAST(ROUND(AVG(total_ugx)) AS INTEGER) END AS averageOrderValue FROM orders WHERE "+settledWhere+" AND occurred_at>=? AND occurred_at<?",[from,to])[0];
    const previous=exec("SELECT COALESCE(SUM(total_ugx),0) AS grossSales,COUNT(*) AS orderCount FROM orders WHERE "+settledWhere+" AND occurred_at>=? AND occurred_at<?",[prevFrom,prevTo])[0];
    const currentGross=Number(summary.grossSales||0),previousGross=Number(previous.grossSales||0);
    const changePercent=previousGross>0?(currentGross-previousGross)/previousGross*100:null;
    const sales=exec("SELECT CASE WHEN ?='today' THEN strftime('%Y-%m-%d %H:00',occurred_at,'+3 hours') ELSE strftime('%Y-%m-%d',occurred_at,'+3 hours') END AS day,COALESCE(SUM(total_ugx),0) AS revenue,COUNT(*) AS orders FROM orders WHERE "+settledWhere+" AND occurred_at>=? AND occurred_at<? GROUP BY day ORDER BY day",[type,from,to]);
    const services=exec("SELECT i.service_name_snapshot AS name,COALESCE(SUM(i.line_total_ugx),0) AS sales,COUNT(DISTINCT o.id) AS orders FROM order_items i JOIN orders o ON o.id=i.order_id WHERE o.status='settled' AND o.amount_paid_ugx>=o.total_ugx AND o.occurred_at>=? AND o.occurred_at<? GROUP BY i.service_name_snapshot ORDER BY sales DESC",[from,to]);
    const staffRows=exec("SELECT COALESCE(i.stylist_name_snapshot,'Unassigned') AS name,COALESCE(SUM(i.line_total_ugx),0) AS sales,COUNT(DISTINCT o.id) AS orders,COALESCE(SUM(i.quantity),0) AS services FROM order_items i JOIN orders o ON o.id=i.order_id WHERE o.status='settled' AND o.amount_paid_ugx>=o.total_ugx AND o.occurred_at>=? AND o.occurred_at<? GROUP BY i.stylist_id,i.stylist_name_snapshot ORDER BY sales DESC",[from,to]);
    const payments=exec("SELECT p.method,COALESCE(SUM(p.amount_ugx),0) AS amount FROM payments p JOIN orders o ON o.id=p.order_id WHERE o.status='settled' AND o.amount_paid_ugx>=o.total_ugx AND p.created_at>=? AND p.created_at<? GROUP BY p.method ORDER BY amount DESC",[from,to]);
    const cashierSession=exec("SELECT id,employee_name_snapshot AS name,started_at,status FROM cashier_sessions WHERE status='open' ORDER BY started_at DESC LIMIT 1")[0]||null;
    const lastOrder=exec("SELECT occurred_at FROM orders ORDER BY occurred_at DESC LIMIT 1")[0]?.occurred_at||null;
    const todayStart=today.toISOString();
    const voidToday=Number(exec("SELECT COUNT(*) AS total FROM orders WHERE status='void' AND occurred_at>=?",[todayStart])[0]?.total||0);
    const activity=exec("SELECT id,actor_name_snapshot AS actor,action,entity_type,entity_id,details,created_at FROM audit_events WHERE created_at>=? AND created_at<? ORDER BY created_at DESC LIMIT 100",[from,to]);
    const alerts=exec("SELECT id,actor_name_snapshot AS actor,action,entity_type,entity_id,details,created_at FROM audit_events WHERE created_at>=? AND created_at<? AND (action LIKE '%VOID%' OR action LIKE '%REFUND%' OR action LIKE '%DISCOUNT%' OR action LIKE '%CASH_DRAWER%' OR action LIKE '%DRAWER%') ORDER BY created_at DESC LIMIT 30",[from,to]);
    const recentOrders=exec("SELECT o.order_number,o.occurred_at,o.cashier_name_snapshot AS staff,o.payment_summary,o.total_ugx,o.amount_paid_ugx,o.status,COALESCE((SELECT group_concat(service_name_snapshot,', ') FROM (SELECT DISTINCT service_name_snapshot FROM order_items WHERE order_id=o.id)), '') AS services FROM orders o WHERE o.occurred_at>=? AND o.occurred_at<? ORDER BY o.occurred_at DESC LIMIT 100",[from,to]);
    const operations={database:"connected",lastOrderAt:lastOrder,cashierSession,printer:"Windows print dialog",lastBackup:"Not recorded",failedOrVoidedToday:voidToday};
    const dashboard={ok:true,generatedAt:now(),period:{type,start:from,end:to},timezone,currency,
     summary:{grossSales:currentGross,orderCount:Number(summary.orderCount||0),averageOrderValue:Number(summary.averageOrderValue||0),previousGrossSales:previousGross,previousOrderCount:Number(previous.orderCount||0),changePercent,cashierSession},
     sales,services,staff:staffRows,payments,activity,alerts,recentOrders,operations,exportOrders:null};
    if(u.searchParams.get("export")==="csv"){
     const rows=exec("SELECT order_number,occurred_at,cashier_name_snapshot,payment_summary,total_ugx,amount_paid_ugx,status FROM orders WHERE occurred_at>=? AND occurred_at<? ORDER BY occurred_at DESC",[from,to]);
     const cell=value=>'"'+String(value??"").replace(/"/g,'""')+'"';
     const lines=[["Order number","Timestamp","Cashier","Payment","Total ("+currency+")","Paid ("+currency+")","Status"].map(cell).join(","),...rows.map(x=>[x.order_number,x.occurred_at,x.cashier_name_snapshot,x.payment_summary,x.total_ugx,x.amount_paid_ugx,x.status].map(cell).join(","))];
     return result(200,lines.join("\r\n"),{"Content-Type":"text/csv; charset=utf-8","Content-Disposition":'attachment; filename="salon-owner-report.csv"'});
    }
    return result(200,dashboard);
   }
   if(p==="/api/pos"&&method==="GET"){
    const area=action==="reports"?"reports":action==="audit"?"audit":action==="cashier-summary"?"cashier":action==="services"?"services":action==="stylists"?"stylists":action==="customers"?"customers":action==="inventory"?"inventory":action==="appointments"?"appointments":action==="timecards"?"timecard":action==="commissions"?"reports":"orders";
    if(!perms[area])return fail(403,"You do not have access to this area");
    if(action==="bootstrap"||action==="services"){
     const services=exec("SELECT s.id,s.name,s.price_ugx,s.prompt_for_price,s.prompt_for_quantity,s.category_id,c.name AS category_name FROM services s LEFT JOIN service_categories c ON c.id=s.category_id WHERE s.active=1 ORDER BY c.sort_order,c.name,s.name");
     const stylists=exec("SELECT id,display_name FROM stylists WHERE active=1 ORDER BY display_name");
     const categories=exec("SELECT id,name,sort_order FROM service_categories WHERE active=1 ORDER BY sort_order,name");
     const cashierSession=exec("SELECT id,employee_id,employee_name_snapshot,started_at FROM cashier_sessions WHERE status='open' LIMIT 1")[0]||null;
     const salon=exec("SELECT salon_name,address,city,region,phone_number FROM salon_settings WHERE singleton=1")[0]||null;
     const system=exec("SELECT settings FROM system_settings WHERE singleton=1")[0];
     const customers=exec("SELECT id,first_name,last_name,phone FROM customers ORDER BY last_name,first_name LIMIT 1000");
     const products=exec("SELECT id,name,sku,price_ugx,quantity FROM products WHERE active=1 AND quantity>0 ORDER BY name");
     return result(200,{ok:true,services,stylists,categories,customers,products,cashierSession,settings:salon,systemSettings:system?JSON.parse(system.settings):null});
    }
    if(action==="orders"){
     const orders=exec("SELECT * FROM orders WHERE (?=1 OR cashier_employee_id=?) ORDER BY occurred_at DESC LIMIT ?",[admin?1:0,actor.id,Math.min(200,Math.max(1,Number(u.searchParams.get("limit"))||50))]);
     return result(200,{ok:true,orders:orders.map(o=>({...o,items:exec("SELECT id,service_name_snapshot AS service,quantity,line_total_ugx AS lineTotal,stylist_name_snapshot AS stylist FROM order_items WHERE order_id=?",[o.id])}))});
    }
    if(action==="cashier-summary"){
     const sessionId=u.searchParams.get("sessionId");
     const session=exec("SELECT * FROM cashier_sessions WHERE id=? AND (?=1 OR employee_id=?)",[sessionId,admin?1:0,actor.id])[0];
     if(!session)return fail(404,"Cashier session not found or not accessible");
     const totals=exec("SELECT COUNT(CASE WHEN status NOT IN ('void','combined') THEN 1 END) AS order_count,COUNT(CASE WHEN status='settled' THEN 1 END) AS paid_order_count,COUNT(CASE WHEN status='pending' THEN 1 END) AS pending_order_count,COALESCE(SUM(CASE WHEN status='settled' THEN total_ugx ELSE 0 END),0) AS sales_ugx FROM orders WHERE cashier_session_id=?",[sessionId])[0];
     const paymentMethods=exec("SELECT p.method,SUM(p.amount_ugx) AS amount_ugx FROM payments p JOIN orders o ON o.id=p.order_id WHERE o.cashier_session_id=? AND o.status NOT IN ('void','combined') GROUP BY p.method ORDER BY p.method",[sessionId]);
     const cashSales=exec("SELECT COALESCE(SUM(p.amount_ugx),0) AS amount FROM payments p JOIN orders o ON o.id=p.order_id WHERE o.cashier_session_id=? AND p.method='Cash' AND o.status NOT IN ('void','combined')",[sessionId])[0].amount;
     const cashRefunds=exec("SELECT COALESCE(SUM(r.amount_ugx),0) AS amount FROM refunds r JOIN orders o ON o.id=r.order_id WHERE o.cashier_session_id=? AND r.method='Cash'",[sessionId])[0].amount;
     const cashPayouts=exec("SELECT COALESCE(SUM(amount_ugx),0) AS amount FROM payouts WHERE session_id=?",[sessionId])[0].amount;
     const movements=exec("SELECT movement_type,SUM(amount_ugx) AS amount_ugx FROM cashier_movements WHERE session_id=? GROUP BY movement_type",[sessionId]);
     const movementAmount=kind=>Number(movements.find(x=>x.movement_type===kind)?.amount_ugx||0);
     const cashExpectedUgx=movementAmount("opening_float")+cashSales+movementAmount("cash_in")-movementAmount("cash_out")-cashRefunds-cashPayouts;
     const latestCount=exec("SELECT amount_ugx FROM cashier_movements WHERE session_id=? AND movement_type='closing_count' ORDER BY created_at DESC LIMIT 1",[sessionId])[0];
     const cashCountedUgx=latestCount?Number(latestCount.amount_ugx):null;
     const cashDiscrepancyUgx=cashCountedUgx===null?null:cashCountedUgx-cashExpectedUgx;
     const today=now().slice(0,10);
     const businessDay=exec("SELECT COUNT(CASE WHEN status NOT IN ('void','combined') THEN 1 END) AS order_count,COUNT(CASE WHEN status='settled' THEN 1 END) AS paid_order_count,COUNT(CASE WHEN status='pending' THEN 1 END) AS pending_order_count,COALESCE(SUM(CASE WHEN status='settled' THEN total_ugx ELSE 0 END),0) AS sales_ugx FROM orders WHERE substr(occurred_at,1,10)=? AND (?=1 OR cashier_employee_id=?)",[today,admin?1:0,actor.id])[0];
     const closedSessions=exec("SELECT COUNT(*) AS count FROM cashier_sessions WHERE status='closed' AND substr(ended_at,1,10)=? AND (?=1 OR employee_id=?)",[today,admin?1:0,actor.id])[0].count;
     return result(200,{ok:true,session,totals,paymentMethods,businessDay,closedSessions,cashMovements:movements,cashExpectedUgx,cashCountedUgx,cashDiscrepancyUgx,cashRefundsUgx:cashRefunds,cashPayoutsUgx:cashPayouts});
    }
    if(action==="reports"){
     const today=now().slice(0,10);
     const sums=exec("SELECT COUNT(*) AS order_count,SUM(CASE WHEN status='settled' THEN 1 ELSE 0 END) AS paid_order_count,SUM(CASE WHEN status='pending' THEN 1 ELSE 0 END) AS pending_order_count,COALESCE(SUM(CASE WHEN status NOT IN ('void','combined') THEN total_ugx ELSE 0 END),0) AS sales_ugx,COALESCE(SUM(amount_paid_ugx),0) AS collected_ugx,COALESCE(SUM(balance_ugx),0) AS outstanding_ugx FROM orders WHERE substr(occurred_at,1,10)=? AND (?=1 OR cashier_employee_id=?)",[today,admin?1:0,actor.id])[0];
     const paymentMethods=exec("SELECT p.method,SUM(p.amount_ugx) AS amount_ugx FROM payments p JOIN orders o ON o.id=p.order_id WHERE substr(p.created_at,1,10)=? AND (?=1 OR o.cashier_employee_id=?) GROUP BY p.method",[today,admin?1:0,actor.id]);
     const refundsUgx=Number(exec("SELECT COALESCE(SUM(r.amount_ugx),0) AS amount FROM refunds r JOIN orders o ON o.id=r.order_id WHERE substr(r.created_at,1,10)=? AND (?=1 OR o.cashier_employee_id=?)",[today,admin?1:0,actor.id])[0].amount||0);
     const payoutsUgx=Number(exec("SELECT COALESCE(SUM(amount_ugx),0) AS amount FROM payouts WHERE substr(created_at,1,10)=? AND (?=1 OR employee_id=?)",[today,admin?1:0,actor.id])[0].amount||0);
     sums.net_collected_ugx=Number(sums.collected_ugx||0)-refundsUgx;sums.refunds_ugx=refundsUgx;sums.payouts_ugx=payoutsUgx;
     return result(200,{ok:true,today:sums,paymentMethods,refundsUgx,payoutsUgx});
    }
    if(action==="gift-cards"){if(!admin)return fail(403,"Administrator access required");return result(200,{ok:true,giftCards:exec("SELECT id,code_last4,initial_balance_ugx,balance_ugx,status,created_at,updated_at FROM gift_cards ORDER BY created_at DESC LIMIT 500"),transactions:exec("SELECT t.id,t.transaction_type,t.amount_ugx,t.balance_after_ugx,t.order_id,t.created_at,g.code_last4 FROM gift_card_transactions t JOIN gift_cards g ON g.id=t.gift_card_id ORDER BY t.created_at DESC LIMIT 500")});}
    if(action==="customers")return result(200,{ok:true,customers:exec("SELECT c.*,COUNT(CASE WHEN o.status='settled' THEN 1 END) AS visit_count,MAX(CASE WHEN o.status='settled' THEN o.occurred_at END) AS last_visit,COALESCE(SUM(CASE WHEN o.status='settled' THEN o.total_ugx ELSE 0 END),0) AS total_spend FROM customers c LEFT JOIN orders o ON o.customer_id=c.id GROUP BY c.id ORDER BY c.last_name,c.first_name LIMIT 1000")});
    if(action==="inventory")return result(200,{ok:true,items:exec("SELECT * FROM inventory_items WHERE active=1 ORDER BY name"),products:exec("SELECT * FROM products WHERE active=1 ORDER BY name"),movements:exec("SELECT m.*,i.name AS item_name FROM stock_movements m JOIN inventory_items i ON i.id=m.item_id ORDER BY m.created_at DESC LIMIT 200"),productMovements:exec("SELECT m.*,p.name AS product_name FROM product_stock_movements m JOIN products p ON p.id=m.product_id ORDER BY m.created_at DESC LIMIT 200")});
    if(action==="appointments")return result(200,{ok:true,appointments:exec("SELECT a.*,c.first_name||' '||COALESCE(c.last_name,'') AS customer_name,s.display_name AS stylist_name,v.name AS service_name FROM appointments a LEFT JOIN customers c ON c.id=a.customer_id LEFT JOIN stylists s ON s.id=a.stylist_id LEFT JOIN services v ON v.id=a.service_id WHERE a.status<>'cancelled' ORDER BY a.starts_at LIMIT 1000")});
    if(action==="timecards")return result(200,{ok:true,timecards:exec("SELECT * FROM timecards ORDER BY clock_in DESC LIMIT 200")});
    if(action==="commissions")return result(200,{ok:true,rules:exec("SELECT r.*,s.name AS service_name,t.display_name AS stylist_name FROM commission_rules r JOIN services s ON s.id=r.service_id LEFT JOIN stylists t ON t.id=r.stylist_id WHERE r.active=1 ORDER BY s.name,t.display_name"),ledger:exec("SELECT l.*,t.display_name AS stylist_name,o.order_number FROM commission_ledger l JOIN stylists t ON t.id=l.stylist_id JOIN orders o ON o.id=l.order_id ORDER BY l.created_at DESC LIMIT 500"),payments:exec("SELECT p.*,t.display_name AS stylist_name FROM commission_payments p JOIN stylists t ON t.id=p.stylist_id ORDER BY p.created_at DESC LIMIT 200"),totals:exec("SELECT t.id AS stylist_id,t.display_name,COALESCE((SELECT SUM(l.amount_ugx) FROM commission_ledger l WHERE l.stylist_id=t.id AND l.status='earned'),0) AS earned_ugx,COALESCE((SELECT SUM(p.amount_ugx) FROM commission_payments p WHERE p.stylist_id=t.id),0) AS paid_ugx,COALESCE((SELECT SUM(l.amount_ugx) FROM commission_ledger l WHERE l.stylist_id=t.id AND l.status='earned'),0)-COALESCE((SELECT SUM(p.amount_ugx) FROM commission_payments p WHERE p.stylist_id=t.id),0) AS due_ugx FROM stylists t WHERE t.active=1")});
    if(action==="audit")return result(200,{ok:true,events:exec("SELECT * FROM audit_events ORDER BY created_at DESC LIMIT 200").map(e=>({...e,details:JSON.parse(e.details||"{}")}))});
    return fail(400,"Unsupported read action");
   }
   if(p==="/api/pos"&&method==="POST"){
    const action=body.action,area=["manage-service","manage-category"].includes(action)?"services":action==="manage-stylist"?"stylists":action==="manage-customer"?"customers":["manage-inventory-item","stock-adjust","manage-product","product-stock-adjust"].includes(action)?"inventory":action==="manage-appointment"?"appointments":["manage-commission-rule","pay-commission"].includes(action)?"reports":action==="timeclock"?"timecard":action==="create-refund"?"void":["open-cashier","close-cashier","create-payout","cash-movement"].includes(action)?"cashier":["update-settings","update-system-settings"].includes(action)?"settings":action==="void-order"?"void":"orders";
    if(!perms[area])return fail(403,"You do not have access to this area");
    if(action==="open-cashier"){
     if(exec("SELECT id FROM cashier_sessions WHERE status='open'").length)return fail(409,"A cashier session is already open");
     const sid=id();run("INSERT INTO cashier_sessions VALUES(?,?,?,?,?,?)",[sid,actor.id,nameOf(actor),now(),null,"open"]);audit(actor,"CASHIER_SESSION_OPENED","cashier_session",sid);persist();return result(201,{ok:true,session:exec("SELECT * FROM cashier_sessions WHERE id=?",[sid])[0]});
    }
    if(action==="close-cashier"){
     const s=exec("SELECT * FROM cashier_sessions WHERE status='open' LIMIT 1")[0];if(!s||(!admin&&s.employee_id!==actor.id))return fail(409,"No cashier session you can close");
     const count=exec("SELECT id FROM cashier_movements WHERE session_id=? AND movement_type='closing_count' ORDER BY created_at DESC LIMIT 1",[s.id])[0];
     if(!count)return fail(409,"Record the closing cash count before closing this session");
     run("UPDATE cashier_sessions SET status='closed',ended_at=? WHERE id=?",[now(),s.id]);audit(actor,"CASHIER_SESSION_CLOSED","cashier_session",s.id);persist();return result(200,{ok:true,sessionId:s.id});
    }
    if(action==="create-order"){
     if(!Array.isArray(body.items)||!body.items.length||body.items.length>40)return fail(400,"Add between 1 and 40 order items");
     const s=exec("SELECT id FROM cashier_sessions WHERE status='open' AND employee_id=?",[actor.id])[0];if(!s)return fail(409,"Open a cashier session before creating an order");
     let subtotal=0,prepared=[];
     for(const line of body.items){
      if(!Number.isInteger(line.quantity)||line.quantity<1||line.quantity>100)return fail(400,"Invalid quantity");
      let service=null,product=null,stylist=null,price=0;
      if(line.productId){
       product=exec("SELECT * FROM products WHERE id=? AND active=1",[line.productId])[0];
       if(!product||product.quantity<line.quantity)return fail(409,"Selected product is unavailable or has insufficient stock");
       price=product.price_ugx;
       if(line.stylistId)return fail(400,"Retail products cannot be assigned to a stylist");
       service={id:null,name:product.name,category_name:"Retail"};
      }else{
       service=exec("SELECT s.*,c.name AS category_name FROM services s LEFT JOIN service_categories c ON c.id=s.category_id WHERE s.id=? AND s.active=1",[line.serviceId])[0];
       if(!service)return fail(400,"Selected service unavailable");
       price=service.prompt_for_price?line.unitPrice:service.price_ugx;
       stylist=line.stylistId?exec("SELECT * FROM stylists WHERE id=? AND active=1",[line.stylistId])[0]:null;
       if(line.stylistId&&!stylist)return fail(400,"Selected stylist unavailable");
      }
      if(!safeInt(price)||price<1)return fail(400,"Invalid item price");
      const total=price*line.quantity;if(!Number.isSafeInteger(total)||!Number.isSafeInteger(subtotal+total))return fail(400,"Order total exceeds supported range");
      subtotal+=total;prepared.push({service,product,stylist,price,quantity:line.quantity,total});
     }
     const gratuity=body.gratuity||0;if(!safeInt(gratuity))return fail(400,"Invalid gratuity");
     const discount=body.discountUgx===undefined?0:body.discountUgx,discountReason=String(body.discountReason||"").trim();
     if(!safeInt(discount)||discount>subtotal)return fail(400,"Enter a valid discount amount");
     if(discount>0&&!admin)return fail(403,"Only an administrator can apply a discount");
     if(discount>0&&(discount>=subtotal||discountReason.length<3))return fail(400,"A discount must be less than the subtotal and include a reason");
     const oid=id(),ref="GN-"+Date.now().toString(36).toUpperCase()+"-"+crypto.randomBytes(2).toString("hex").toUpperCase(),total=subtotal-discount+gratuity;
     db.run("BEGIN IMMEDIATE");try{
     run("INSERT INTO orders(id,order_number,ticket_number,status,cashier_employee_id,cashier_name_snapshot,cashier_session_id,customer_id,subtotal_ugx,discount_ugx,discount_reason,discounted_by_employee_id,gratuity_ugx,total_ugx,balance_ugx,payment_reference,occurred_at,created_at) VALUES(?,?,?,'pending',?,?,?,?,?,?,?,?,?,?,?,?,?,?)",[oid,ref,ref,actor.id,nameOf(actor),s.id,body.customerId||null,subtotal,discount,discountReason||null,discount>0?actor.id:null,gratuity,total,total,body.paymentReference||null,now(),now()]);
     let discountAllocated=0;
     for(const [lineIndex,l] of prepared.entries()){
      const lineDiscount=lineIndex===prepared.length-1?discount-discountAllocated:Math.floor(discount*l.total/subtotal);
      discountAllocated+=lineDiscount;
      const commissionBase=Math.max(0,l.total-lineDiscount);
      const lineId=id();
      run("INSERT INTO order_items(id,order_id,service_id,product_id,service_name_snapshot,category_name_snapshot,unit_price_ugx,quantity,line_total_ugx,stylist_id,stylist_name_snapshot) VALUES(?,?,?,?,?,?,?,?,?,?,?)",[lineId,oid,l.service.id,l.product?.id||null,l.service.name,l.service.category_name,l.price,l.quantity,l.total,l.stylist?.id||null,l.stylist?.display_name||null]);
      if(l.product){
       run("UPDATE products SET quantity=quantity-? WHERE id=? AND quantity>=?",[l.quantity,l.product.id,l.quantity]);
       run("INSERT INTO product_stock_movements VALUES(?,?,?,?,?,?)",[id(),l.product.id,-l.quantity,"Sale "+ref,actor.id,now()]);
      }
      if(l.stylist){
       const rule=exec("SELECT * FROM commission_rules WHERE service_id=? AND active=1 AND (stylist_id=? OR stylist_id IS NULL) ORDER BY CASE WHEN stylist_id IS NULL THEN 1 ELSE 0 END LIMIT 1",[l.service.id,l.stylist.id])[0];
       if(rule){const commission=Math.floor(commissionBase*rule.rate_basis_points/10000)+rule.flat_ugx*l.quantity;if(commission>0)run("INSERT INTO commission_ledger VALUES(?,?,?,?,?,'accrual','pending',?)",[id(),oid,lineId,l.stylist.id,commission,now()]);}
      }
     }
     audit(actor,"ORDER_CREATED","order",oid,{orderNumber:ref,subtotalUgx:subtotal,discountUgx:discount,discountReason:discountReason||null,totalUgx:total});db.run("COMMIT");persist();return result(201,{ok:true,order:{id:oid,orderNumber:ref,ticketNumber:ref,status:"pending",subtotalUgx:subtotal,discountUgx:discount,gratuityUgx:gratuity,totalUgx:total,balanceUgx:total}});
     }catch(error){db.run("ROLLBACK");throw error;}
    }
    if(action==="add-payment"){
     const {orderId,amount,tendered,method}=body;if(!safeInt(amount)||amount<1||!safeInt(tendered)||tendered<amount||!METHODS.includes(method))return fail(400,"Invalid payment details");
     const o=exec("SELECT * FROM orders WHERE id=?",[orderId])[0];if(!o||o.status==="void"||o.balance_ugx<amount)return fail(409,"Order not found or balance changed");
     const change=method==="Cash"?tendered-amount:0,remaining=o.balance_ugx-amount;
     let giftCard=null;
     if(method==="Gift Card"){
      const code=String(body.reference||"").replace(/\\s+/g,"").toUpperCase();
      if(!/^[A-Z0-9-]{8,40}$/.test(code))return fail(400,"Enter the gift-card code");
      const codeHash=crypto.createHash("sha256").update(code).digest("hex");
      giftCard=exec("SELECT * FROM gift_cards WHERE code_hash=? AND status='active'",[codeHash])[0];
      if(!giftCard||giftCard.balance_ugx<amount)return fail(409,"Gift card is invalid, disabled or has insufficient balance");
     }
     db.run("BEGIN IMMEDIATE");try{
     if(giftCard){
      const redeemedAt=now(),balanceAfter=giftCard.balance_ugx-amount;
      run("UPDATE gift_cards SET balance_ugx=balance_ugx-?,status=CASE WHEN balance_ugx-?=0 THEN 'redeemed' ELSE 'active' END,updated_at=? WHERE id=? AND balance_ugx>=?",[amount,amount,redeemedAt,giftCard.id,amount]);
      if(exec("SELECT changes() AS changed")[0].changed!==1)throw new Error("Gift-card balance changed; retry payment");
      run("INSERT INTO gift_card_transactions VALUES(?,?,?,?,?,?,?,?)",[id(),giftCard.id,"redeemed",amount,balanceAfter,orderId,actor.id,redeemedAt]);
     }
     const paymentReference=giftCard?"Gift card ••••"+giftCard.code_last4:(body.reference||null);
     run("UPDATE orders SET amount_paid_ugx=amount_paid_ugx+?,balance_ugx=?,change_ugx=change_ugx+?,status=?,payment_summary=?,payment_reference=COALESCE(?,payment_reference) WHERE id=?",[amount,remaining,change,remaining===0?"settled":"pending",method,paymentReference,orderId]);
     run("INSERT INTO payments VALUES(?,?,?,?,?,?,?,?,?,?)",[id(),orderId,amount,tendered,change,method,paymentReference,actor.id,nameOf(actor),now()]);
     if(remaining===0)run("UPDATE commission_ledger SET status='earned' WHERE order_id=? AND status='pending'",[orderId]);
     audit(actor,"PAYMENT_RECEIVED","order",orderId,{amount,method});db.run("COMMIT");persist();return result(201,{ok:true,order:exec("SELECT * FROM orders WHERE id=?",[orderId])[0]});
     }catch(error){db.run("ROLLBACK");throw error;}
    }
    if(action==="split-order"){
     const order=exec("SELECT * FROM orders WHERE id=?",[body.orderId])[0],itemIds=Array.isArray(body.itemIds)?[...new Set(body.itemIds)]:[];
     if(!order||order.status!=="pending"||order.amount_paid_ugx>0||itemIds.length<1)return fail(409,"Only unpaid pending orders can be split");
     const lines=exec("SELECT * FROM order_items WHERE order_id=?",[order.id]),selected=lines.filter(x=>itemIds.includes(x.id)),remaining=lines.filter(x=>!itemIds.includes(x.id));
     if(selected.length!==itemIds.length||!remaining.length)return fail(400,"Choose valid items and leave at least one item on the original order");
     const selectedSubtotal=selected.reduce((n,x)=>n+x.line_total_ugx,0),remainingSubtotal=remaining.reduce((n,x)=>n+x.line_total_ugx,0),selectedDiscount=order.subtotal_ugx?Math.floor((order.discount_ugx||0)*selectedSubtotal/order.subtotal_ugx):0,remainingDiscount=(order.discount_ugx||0)-selectedDiscount;
     const newId=id(),newRef="GN-"+Date.now().toString(36).toUpperCase()+"-"+crypto.randomBytes(2).toString("hex").toUpperCase();
     db.run("BEGIN IMMEDIATE");try{
      run("INSERT INTO orders(id,order_number,ticket_number,status,cashier_employee_id,cashier_name_snapshot,cashier_session_id,customer_id,split_from_order_id,subtotal_ugx,discount_ugx,discount_reason,discounted_by_employee_id,gratuity_ugx,total_ugx,balance_ugx,occurred_at,created_at) VALUES(?,?,?,'pending',?,?,?,?,?,?,?,?,?,?,?,?,?,?)",[newId,newRef,newRef,order.cashier_employee_id,order.cashier_name_snapshot,order.cashier_session_id,order.customer_id,order.id,selectedSubtotal,selectedDiscount,order.discount_reason,order.discounted_by_employee_id,0,selectedSubtotal-selectedDiscount,selectedSubtotal-selectedDiscount,now(),now()]);
      for(const line of selected){run("UPDATE order_items SET order_id=? WHERE id=?",[newId,line.id]);run("UPDATE commission_ledger SET order_id=? WHERE order_item_id=? AND status='pending'",[newId,line.id]);}
      run("UPDATE orders SET subtotal_ugx=?,discount_ugx=?,total_ugx=?,balance_ugx=? WHERE id=?",[remainingSubtotal,remainingDiscount,remainingSubtotal-remainingDiscount+order.gratuity_ugx,remainingSubtotal-remainingDiscount+order.gratuity_ugx,order.id]);
      audit(actor,"ORDER_SPLIT","order",order.id,{newOrderId:newId,itemIds});audit(actor,"ORDER_CREATED_FROM_SPLIT","order",newId,{sourceOrderId:order.id});
      db.run("COMMIT");persist();return result(200,{ok:true,order:exec("SELECT * FROM orders WHERE id=?",[newId])[0]});
     }catch(error){db.run("ROLLBACK");throw error;}
    }
    if(action==="combine-orders"){
     const orderIds=Array.isArray(body.orderIds)?[...new Set(body.orderIds)]:[];
     if(orderIds.length<2)return fail(400,"Select at least two unpaid orders to combine");
     const placeholders=orderIds.map(()=>"?").join(",");
     const selectedRows=exec("SELECT * FROM orders WHERE id IN ("+placeholders+")",orderIds);
     const selected=orderIds.map(orderId=>selectedRows.find(o=>o.id===orderId)).filter(Boolean);
     if(selected.length!==orderIds.length||selected.some(o=>o.status!=="pending"||o.amount_paid_ugx>0))return fail(409,"Only unpaid pending orders can be combined");
     const base=selected[0];
     if(selected.some(o=>o.cashier_session_id!==base.cashier_session_id||o.cashier_employee_id!==base.cashier_employee_id||o.customer_id!==base.customer_id))return fail(409,"Orders must belong to the same cashier session and customer");
     const targetId=base.id,otherIds=selected.slice(1).map(o=>o.id),subtotal=selected.reduce((n,o)=>n+o.subtotal_ugx,0),discount=selected.reduce((n,o)=>n+(o.discount_ugx||0),0),gratuity=selected.reduce((n,o)=>n+o.gratuity_ugx,0),total=subtotal-discount+gratuity;
     db.run("BEGIN IMMEDIATE");try{
      for(const otherId of otherIds){const lines=exec("SELECT id FROM order_items WHERE order_id=?",[otherId]);for(const line of lines){run("UPDATE order_items SET order_id=? WHERE id=?",[targetId,line.id]);run("UPDATE commission_ledger SET order_id=? WHERE order_item_id=? AND status='pending'",[targetId,line.id]);}run("UPDATE orders SET status='combined',combined_into_order_id=?,balance_ugx=0 WHERE id=?",[targetId,otherId]);}
      run("UPDATE orders SET subtotal_ugx=?,discount_ugx=?,discount_reason=?,discounted_by_employee_id=?,gratuity_ugx=?,total_ugx=?,balance_ugx=? WHERE id=?",[subtotal,discount,discount?"Combined order discounts":null,discount?base.discounted_by_employee_id:null,gratuity,total,total,targetId]);
      audit(actor,"ORDERS_COMBINED","order",targetId,{combinedOrderIds:orderIds});
      db.run("COMMIT");persist();return result(200,{ok:true,order:exec("SELECT * FROM orders WHERE id=?",[targetId])[0]});
     }catch(error){db.run("ROLLBACK");throw error;}
    }
    if(action==="void-order"){
     const o=exec("SELECT * FROM orders WHERE id=?",[body.orderId])[0];if(!o||o.amount_paid_ugx>0||o.status==="void")return fail(409,"Paid orders require a recorded refund; this order cannot be voided");
     run("UPDATE orders SET status='void',void_reason=?,voided_at=? WHERE id=?",[String(body.reason||"").trim(),now(),body.orderId]);
     run("DELETE FROM commission_ledger WHERE order_id=? AND status='pending'",[body.orderId]);
     const productLines=exec("SELECT product_id,quantity FROM order_items WHERE order_id=? AND product_id IS NOT NULL",[body.orderId]);
     for(const line of productLines){run("UPDATE products SET quantity=quantity+? WHERE id=?",[line.quantity,line.product_id]);run("INSERT INTO product_stock_movements VALUES(?,?,?,?,?,?)",[id(),line.product_id,line.quantity,"Voided order "+o.order_number,actor.id,now()]);}
     audit(actor,"ORDER_VOIDED","order",body.orderId,{reason:body.reason});persist();return result(200,{ok:true});
    }
    if(action==="manage-category"){
     const n=String(body.name||"").trim();if(!n)return fail(400,"Category name required");const cid=body.id||id();
     if(body.id)run("UPDATE service_categories SET name=?,active=?,sort_order=? WHERE id=?",[n,body.active===false?0:1,body.sortOrder||0,cid]);else run("INSERT INTO service_categories VALUES(?,?,1,?)",[cid,n,body.sortOrder||0]);
     audit(actor,"CATEGORY_SAVED","category",cid);persist();return result(200,{ok:true,category:{id:cid,name:n}});
    }
    if(action==="manage-service"){
     const n=String(body.name||"").trim(),price=body.price;if(!n||!safeInt(price)||(!price&&!body.promptForPrice))return fail(400,"Valid service name and price required");const sid=body.id||id();
     if(body.id)run("UPDATE services SET category_id=?,name=?,price_ugx=?,prompt_for_price=?,prompt_for_quantity=?,active=? WHERE id=?",[body.categoryId||null,n,price,body.promptForPrice?1:0,body.promptForQuantity?1:0,body.active===false?0:1,sid]);else run("INSERT INTO services VALUES(?,?,?,?,?,?,1)",[sid,body.categoryId||null,n,price,body.promptForPrice?1:0,body.promptForQuantity?1:0]);
     audit(actor,"SERVICE_SAVED","service",sid);persist();return result(200,{ok:true,service:{id:sid,name:n,price_ugx:price}});
    }
    if(action==="manage-stylist"){
     const n=String(body.name||"").trim();if(!n)return fail(400,"Stylist name required");const sid=body.id||id();
     if(body.id)run("UPDATE stylists SET display_name=?,active=? WHERE id=?",[n,body.active===false?0:1,sid]);else run("INSERT INTO stylists VALUES(?,?,1)",[sid,n]);
     audit(actor,"STYLIST_SAVED","stylist",sid);persist();return result(200,{ok:true,stylist:{id:sid,display_name:n}});
    }
    if(action==="update-settings"){
     run("INSERT OR REPLACE INTO salon_settings VALUES(1,?,?,?,?,?)",[body.salonName||"Salon De Styles",body.address||null,body.city||null,body.region||null,body.phoneNumber||null]);persist();return result(200,{ok:true});
    }
    if(action==="update-system-settings"){
     const settings={stationName:body.stationName||"Reception",printerMode:"browser",paperWidthMm:body.paperWidthMm||80,receiptCopies:body.receiptCopies||1,cashEnabled:body.cashEnabled!==false,mtnEnabled:body.mtnEnabled!==false,airtelEnabled:body.airtelEnabled!==false,cardEnabled:!!body.cardEnabled,mobileMoneyStatus:"manual_recording_only"};
     run("INSERT OR REPLACE INTO system_settings VALUES(1,?)",[JSON.stringify(settings)]);persist();return result(200,{ok:true,settings});
    }
    if(action==="issue-gift-card"){
     if(!admin)return fail(403,"Administrator access required");
     const amount=body.amountUgx;
     if(!safeInt(amount)||amount<1000||amount>100000000)return fail(400,"Gift-card value must be between UGX 1,000 and UGX 100,000,000");
     const code="SDS-"+crypto.randomBytes(10).toString("hex").toUpperCase(),cardId=id(),created=now();
     run("INSERT INTO gift_cards VALUES(?,?,?,?,?,'active',?,?,?)",[cardId,crypto.createHash("sha256").update(code).digest("hex"),code.slice(-4),amount,amount,actor.id,created,created]);
     run("INSERT INTO gift_card_transactions VALUES(?,?,?,?,?,?,?,?)",[id(),cardId,"issued",amount,amount,null,actor.id,created]);
     audit(actor,"GIFT_CARD_ISSUED","gift_card",cardId,{initialBalanceUgx:amount,codeLast4:code.slice(-4)});persist();
     return result(201,{ok:true,giftCard:{id:cardId,code,codeLast4:code.slice(-4),initialBalanceUgx:amount,balanceUgx:amount,status:"active"},notice:"Store this code securely; it is shown only once."});
    }
    if(action==="disable-gift-card"){
     if(!admin)return fail(403,"Administrator access required");
     const card=exec("SELECT * FROM gift_cards WHERE id=?",[body.giftCardId])[0];
     if(!card)return fail(404,"Gift card not found");
     if(card.balance_ugx!==card.initial_balance_ugx)return fail(409,"A gift card with transactions cannot be disabled");
     const disabledAt=now();run("UPDATE gift_cards SET status='disabled',updated_at=? WHERE id=?",[disabledAt,card.id]);
     run("INSERT INTO gift_card_transactions VALUES(?,?,?,?,?,?,?,?)",[id(),card.id,"disabled",0,card.balance_ugx,null,actor.id,disabledAt]);
     audit(actor,"GIFT_CARD_DISABLED","gift_card",card.id,{codeLast4:card.code_last4});persist();return result(200,{ok:true});
    }
    if(action==="create-refund"){
     if(!perms.void)return fail(403,"Refund permission required");
     const order=exec("SELECT * FROM orders WHERE id=?",[body.orderId])[0],amount=body.amount,reason=String(body.reason||"").trim(),method=body.method;
     if(!order||order.amount_paid_ugx<1||!safeInt(amount)||amount<1||reason.length<3||!REFUND_METHODS.includes(method))return fail(400,"Enter a valid refund amount, reason and method");
     const paid=exec("SELECT COALESCE(SUM(amount_ugx),0) AS amount FROM payments WHERE order_id=?",[order.id])[0].amount;
     const refunded=exec("SELECT COALESCE(SUM(amount_ugx),0) AS amount FROM refunds WHERE order_id=?",[order.id])[0].amount;
     if(amount>paid-refunded)return fail(409,"Refund exceeds the amount collected less previous refunds");
     db.run("BEGIN IMMEDIATE");try{
     const rid=id();run("INSERT INTO refunds VALUES(?,?,?,?,?,?,?)",[rid,order.id,amount,reason,method,actor.id,now()]);
     const totalCommission=exec("SELECT COALESCE(SUM(amount_ugx),0) AS amount FROM commission_ledger WHERE order_id=? AND entry_type='accrual'",[order.id])[0].amount;
     const previousReversal=exec("SELECT COALESCE(SUM(-amount_ugx),0) AS amount FROM commission_ledger WHERE order_id=? AND entry_type='refund_reversal'",[order.id])[0].amount;
     const targetReversal=Math.floor(totalCommission*(refunded+amount)/Math.max(1,order.subtotal_ugx-(order.discount_ugx||0)));
     let remainingReversal=Math.max(0,targetReversal-previousReversal);
     if(remainingReversal>0){const accruals=exec("SELECT stylist_id,amount_ugx FROM commission_ledger WHERE order_id=? AND entry_type='accrual' ORDER BY id",[order.id]);for(const a of accruals){if(remainingReversal<=0)break;const part=Math.min(remainingReversal,a.amount_ugx);run("INSERT INTO commission_ledger VALUES(?,?,?,?,?,'refund_reversal','earned',?)",[id(),order.id,null,a.stylist_id,-part,now()]);remainingReversal-=part;}}
     audit(actor,"REFUND_RECORDED","order",order.id,{refundId:rid,amountUgx:amount,method,reason});db.run("COMMIT");persist();return result(201,{ok:true,refundId:rid,remainingRefundableUgx:paid-refunded-amount});
     }catch(error){db.run("ROLLBACK");throw error;}
    }
    if(action==="create-payout"){
     if(!safeInt(body.amount)||body.amount<1||String(body.reason||"").trim().length<3)return fail(400,"Enter a payout amount and reason");
     const session=exec("SELECT id FROM cashier_sessions WHERE status='open' AND employee_id=?",[actor.id])[0];if(!session)return fail(409,"Open a cashier session before recording a payout");
     if(body.amount>cashAvailable(session.id))return fail(409,"Payout exceeds the expected cash available in the drawer");
     const pid=id();run("INSERT INTO payouts VALUES(?,?,?,?,?,?,?)",[pid,session.id,body.amount,String(body.reason).trim(),String(body.paidTo||"").trim()||null,actor.id,now()]);
     audit(actor,"PAYOUT_RECORDED","payout",pid,{amountUgx:body.amount,reason:body.reason});persist();return result(201,{ok:true,payoutId:pid});
    }
    if(action==="cash-movement"){
     const session=exec("SELECT id FROM cashier_sessions WHERE status='open' AND employee_id=?",[actor.id])[0];
     if(!session)return fail(409,"Open your cashier session first");
     const kinds=["opening_float","cash_in","cash_out","closing_count"];
     if(!kinds.includes(body.movementType)||!safeInt(body.amount)||String(body.reason||"").trim().length<2)return fail(400,"Enter a valid cash movement");
     if(body.movementType==="opening_float"&&exec("SELECT id FROM cashier_movements WHERE session_id=? AND movement_type='opening_float'",[session.id]).length)return fail(409,"Opening float has already been recorded for this session");
     if(body.movementType==="cash_out"&&body.amount>cashAvailable(session.id))return fail(409,"Cash-out exceeds the expected cash available in the drawer");
     const mid=id();run("INSERT INTO cashier_movements VALUES(?,?,?,?,?,?,?)",[mid,session.id,actor.id,body.movementType,body.amount,String(body.reason).trim(),now()]);
     audit(actor,"CASH_MOVEMENT_RECORDED","cashier_session",session.id,{movementType:body.movementType,amountUgx:body.amount});persist();return result(201,{ok:true,movementId:mid});
    }
    if(action==="manage-customer"){
     const first=String(body.firstName||"").trim(),last=String(body.lastName||"").trim(),phone=String(body.phone||"").trim();
     if(!first)return fail(400,"Customer first name is required");
     const cid=body.id||id();
     if(body.id)run("UPDATE customers SET first_name=?,last_name=?,phone=?,email=?,notes=? WHERE id=?",[first,last||null,phone||null,body.email||null,body.notes||null,cid]);
     else run("INSERT INTO customers VALUES(?,?,?,?,?,?,?)",[cid,first,last||null,phone||null,body.email||null,body.notes||null,now()]);
     audit(actor,body.id?"CUSTOMER_UPDATED":"CUSTOMER_CREATED","customer",cid);persist();return result(200,{ok:true,customer:exec("SELECT * FROM customers WHERE id=?",[cid])[0]});
    }
    if(action==="manage-product"){
     const name=String(body.name||"").trim(),price=body.priceUgx,cost=body.costUgx||0,quantity=body.initialQuantity||0,reorder=body.reorderLevel||0;
     if(!name||!safeInt(price)||price<1||!safeInt(cost)||!Number.isInteger(quantity)||quantity<0||!Number.isInteger(reorder)||reorder<0)return fail(400,"Enter valid product pricing and stock values");
     const pid=body.id||id();
     if(body.id)run("UPDATE products SET name=?,sku=?,price_ugx=?,cost_ugx=?,reorder_level=?,active=? WHERE id=?",[name,body.sku||null,price,cost,reorder,body.active===false?0:1,pid]);
     else {run("INSERT INTO products VALUES(?,?,?,?,?,?,?,1)",[pid,name,body.sku||null,price,cost,0,reorder]);if(quantity>0){run("UPDATE products SET quantity=? WHERE id=?",[quantity,pid]);run("INSERT INTO product_stock_movements VALUES(?,?,?,?,?,?)",[id(),pid,quantity,"Initial stock",actor.id,now()]);}}
     audit(actor,body.id?"PRODUCT_UPDATED":"PRODUCT_CREATED","product",pid);persist();return result(200,{ok:true,product:exec("SELECT * FROM products WHERE id=?",[pid])[0]});
    }
    if(action==="product-stock-adjust"){
     const product=exec("SELECT * FROM products WHERE id=? AND active=1",[body.productId])[0],delta=Number(body.quantityDelta),reason=String(body.reason||"").trim();
     if(!product||!Number.isInteger(delta)||delta===0||reason.length<2||product.quantity+delta<0)return fail(400,"Enter a valid product stock adjustment");
     run("UPDATE products SET quantity=quantity+? WHERE id=?",[delta,product.id]);run("INSERT INTO product_stock_movements VALUES(?,?,?,?,?,?)",[id(),product.id,delta,reason,actor.id,now()]);
     audit(actor,"PRODUCT_STOCK_ADJUSTED","product",product.id,{quantityDelta:delta,reason});persist();return result(200,{ok:true,product:exec("SELECT * FROM products WHERE id=?",[product.id])[0]});
    }
    if(action==="manage-inventory-item"){
     const name=String(body.name||"").trim();if(!name||!safeInt(body.costUgx||0)||!Number.isFinite(Number(body.reorderLevel||0)))return fail(400,"Enter a valid inventory item");
     const iid=body.id||id();
     if(body.id)run("UPDATE inventory_items SET name=?,sku=?,unit=?,reorder_level=?,cost_ugx=?,active=? WHERE id=?",[name,body.sku||null,body.unit||"unit",Number(body.reorderLevel||0),body.costUgx||0,body.active===false?0:1,iid]);
     else run("INSERT INTO inventory_items(id,name,sku,quantity,unit,reorder_level,cost_ugx,active) VALUES(?,?,?,0,?,?,?,1)",[iid,name,body.sku||null,body.unit||"unit",Number(body.reorderLevel||0),body.costUgx||0]);
     audit(actor,body.id?"INVENTORY_ITEM_UPDATED":"INVENTORY_ITEM_CREATED","inventory_item",iid);persist();return result(200,{ok:true,item:exec("SELECT * FROM inventory_items WHERE id=?",[iid])[0]});
    }
    if(action==="stock-adjust"){
     const item=exec("SELECT * FROM inventory_items WHERE id=? AND active=1",[body.itemId])[0],delta=Number(body.quantityDelta),reason=String(body.reason||"").trim();
     if(!item||!Number.isFinite(delta)||delta===0||reason.length<2||item.quantity+delta<0)return fail(400,"Enter a valid stock adjustment; quantity cannot become negative");
     run("UPDATE inventory_items SET quantity=quantity+? WHERE id=?",[delta,item.id]);run("INSERT INTO stock_movements VALUES(?,?,?,?,?,?)",[id(),item.id,delta,reason,actor.id,now()]);
     audit(actor,"STOCK_ADJUSTED","inventory_item",item.id,{quantityDelta:delta,reason});persist();return result(200,{ok:true,item:exec("SELECT * FROM inventory_items WHERE id=?",[item.id])[0]});
    }
    if(action==="manage-appointment"){
     const starts=new Date(body.startsAt),ends=new Date(body.endsAt),status=body.status||"booked";
     if(!Number.isFinite(starts.getTime())||!Number.isFinite(ends.getTime())||ends<=starts||!["booked","arrived","completed","cancelled","no_show"].includes(status))return fail(400,"Enter a valid appointment time and status");
     if(body.stylistId){const conflict=exec("SELECT id FROM appointments WHERE stylist_id=? AND status IN ('booked','arrived') AND starts_at<? AND ends_at>? AND id<>?",[body.stylistId,ends.toISOString(),starts.toISOString(),body.id||""]);if(conflict.length)return fail(409,"This stylist already has an appointment during that time");}
     const aid=body.id||id();
     if(body.id)run("UPDATE appointments SET customer_id=?,stylist_id=?,service_id=?,starts_at=?,ends_at=?,status=?,notes=? WHERE id=?",[body.customerId||null,body.stylistId||null,body.serviceId||null,starts.toISOString(),ends.toISOString(),status,body.notes||null,aid]);
     else run("INSERT INTO appointments VALUES(?,?,?,?,?,?,?,?,?)",[aid,body.customerId||null,body.stylistId||null,body.serviceId||null,starts.toISOString(),ends.toISOString(),status,body.notes||null,now()]);
     audit(actor,body.id?"APPOINTMENT_UPDATED":"APPOINTMENT_CREATED","appointment",aid);persist();return result(200,{ok:true,appointment:exec("SELECT * FROM appointments WHERE id=?",[aid])[0]});
    }
    if(action==="pay-commission"){
     const stylist=exec("SELECT id FROM stylists WHERE id=? AND active=1",[body.stylistId])[0],amount=body.amount;
     if(!stylist||!safeInt(amount)||amount<1)return fail(400,"Select a stylist and enter a valid commission payment");
     const earned=Number(exec("SELECT COALESCE(SUM(amount_ugx),0) AS amount FROM commission_ledger WHERE stylist_id=? AND status='earned'",[stylist.id])[0].amount||0);
     const paid=Number(exec("SELECT COALESCE(SUM(amount_ugx),0) AS amount FROM commission_payments WHERE stylist_id=?",[stylist.id])[0].amount||0);
     if(amount>earned-paid)return fail(409,"Commission payment exceeds the earned unpaid balance");
     const paymentId=id();run("INSERT INTO commission_payments VALUES(?,?,?,?,?,?)",[paymentId,stylist.id,amount,actor.id,String(body.note||"").trim()||null,now()]);
     audit(actor,"COMMISSION_PAID","stylist",stylist.id,{amountUgx:amount,paymentId});persist();return result(201,{ok:true,paymentId,dueUgx:earned-paid-amount});
    }
    if(action==="manage-commission-rule"){
     const service=exec("SELECT id FROM services WHERE id=? AND active=1",[body.serviceId])[0],stylist=body.stylistId?exec("SELECT id FROM stylists WHERE id=? AND active=1",[body.stylistId])[0]:null;
     const rate=Number(body.ratePercent||0),flat=Number(body.flatUgx||0);
     if(!service||body.stylistId&&!stylist||!Number.isFinite(rate)||rate<0||rate>100||!safeInt(flat))return fail(400,"Enter a valid service, stylist, percentage and flat commission");
     const ruleId=body.id||id(),basis=Math.round(rate*100);
     if(body.id)run("UPDATE commission_rules SET service_id=?,stylist_id=?,rate_basis_points=?,flat_ugx=?,active=? WHERE id=?",[service.id,stylist?.id||null,basis,flat,body.active===false?0:1,ruleId]);
     else run("INSERT INTO commission_rules VALUES(?,?,?,?,?,1)",[ruleId,service.id,stylist?.id||null,basis,flat]);
     audit(actor,"COMMISSION_RULE_SAVED","commission_rule",ruleId,{serviceId:service.id,stylistId:stylist?.id||null,ratePercent:rate,flatUgx:flat});persist();return result(200,{ok:true,rule:exec("SELECT * FROM commission_rules WHERE id=?",[ruleId])[0]});
    }
    if(action==="timeclock"){
     const open=exec("SELECT * FROM timecards WHERE employee_id=? AND clock_out IS NULL",[actor.id])[0];
     if(body.actionType==="clock-in"){
      if(open)return fail(409,"You are already clocked in");const tid=id();run("INSERT INTO timecards VALUES(?,?,?,?,?)",[tid,actor.id,now(),null,null]);audit(actor,"TIME_CLOCKED_IN","timecard",tid);persist();return result(201,{ok:true,timecard:exec("SELECT * FROM timecards WHERE id=?",[tid])[0]});
     }
     if(body.actionType==="clock-out"){
      if(!open)return fail(409,"You are not clocked in");run("UPDATE timecards SET clock_out=? WHERE id=?",[now(),open.id]);audit(actor,"TIME_CLOCKED_OUT","timecard",open.id);persist();return result(200,{ok:true});
     }
     return fail(400,"Choose clock-in or clock-out");
    }
    return fail(400,"Unsupported POS action");
   }
   return fail(404,"Not found");
  }catch(error){if(/UNIQUE constraint/.test(error.message))return fail(409,"That record already exists or a cashier session is already open");return fail(500,"Local service error: "+error.message);}
 };
 const init=async()=>{
  fs.mkdirSync(userDataPath,{recursive:true});databasePath=path.join(userDataPath,"salon-de-styles.sqlite");
  const SQL=await initSqlJs({wasmBinary:fs.readFileSync(require.resolve("sql.js/dist/sql-wasm.wasm"))});
  SQLCtor=SQL;
  db=fs.existsSync(databasePath)?new SQL.Database(fs.readFileSync(databasePath)):new SQL.Database();
  migrateDatabase(db);
  if(!exec("SELECT id FROM employees LIMIT 1").length){
   const eid=id();run("INSERT INTO employees(id,first_name,last_name,role,is_owner,must_change_pin,pin_hash,active,permissions,created_at) VALUES(?,?,?,'admin',1,1,?,1,'{}',?)",[eid,"Salon","Administrator",hashPin("1"),now()]);
   audit(null,"DEFAULT_OWNER_CREATED","employee",eid,{temporaryPin:true});
  }
  run("INSERT OR IGNORE INTO system_settings VALUES(1,?)",[JSON.stringify({stationName:"Reception",printerMode:"browser",paperWidthMm:80,receiptCopies:1,cashEnabled:true,mtnEnabled:true,airtelEnabled:true,cardEnabled:false})]);
  run("INSERT OR IGNORE INTO salon_settings(singleton,salon_name) VALUES(1,'Salon De Styles')");
  persist();
 };
 const backupTo=filePath=>{
  persist();fs.copyFileSync(databasePath,filePath);
  return {path:filePath,size:fs.statSync(filePath).size};
 };
 const restoreFrom=filePath=>{
  const bytes=fs.readFileSync(filePath),restored=new SQLCtor.Database(bytes);
  try{
   migrateDatabase(restored);
   const integrity=restored.exec("PRAGMA integrity_check");
   if(integrity[0]?.values?.[0]?.[0]!=="ok")throw new Error("Backup database failed integrity verification");
   const required=["employees","orders","order_items","payments","audit_events"];
   const found=restored.exec("SELECT name FROM sqlite_master WHERE type='table'");
   const names=new Set(found[0]?.values?.map(row=>row[0])||[]);
   if(required.some(name=>!names.has(name)))throw new Error("Selected file is not a Salon De Styles backup");
   const previous=db;db=restored;persist();previous.close();
   return {restored:true};
  }catch(error){restored.close();throw error;}
 };
 return {init,handle,backupTo,restoreFrom,get databasePath(){return databasePath;}};
}
module.exports={createLocalStore};
