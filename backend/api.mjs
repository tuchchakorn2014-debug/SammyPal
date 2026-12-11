const headers = {
  'Access-Control-Allow-Origin':'*',
  'Access-Control-Allow-Methods':'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers':'Content-Type, X-Trip-Key',
  'Cache-Control':'no-store',
  'X-Content-Type-Options':'nosniff'
};
const json = (data,status=200) => Response.json(data,{status,headers});
class Invalid extends Error {}
function check(condition, message) { if (!condition) throw new Invalid(message); }
const validId = x => typeof x === 'string' && /^[a-f0-9-]{36}$/.test(x);
const validName = (x,n) => typeof x==='string' && x.trim() && x.length<=n;
const money = x => Number.isSafeInteger(x) && x>0 && x<=9999999999;
async function tripId(key) {
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key));
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
async function body(request) {
  check((Number(request.headers.get('Content-Length'))||0)<800000,'ไฟล์ใหญ่เกินไป');
  const raw=await request.text();
  check(raw.length<800000,'ไฟล์ใหญ่เกินไป');
  try { const b=JSON.parse(raw); if(b && typeof b==='object' && !Array.isArray(b)) return b; } catch {}
  throw new Invalid('ข้อมูลไม่ถูกต้อง');
}
function photo(raw) {
  if(!raw) return null;
  check(typeof raw==='string' && raw.length<=700000 && /^[A-Za-z0-9+/]+=*$/.test(raw),'รูปสลิปไม่ถูกต้อง');
  let data; try { data=Uint8Array.from(atob(raw),x=>x.charCodeAt(0)); } catch { throw new Invalid('อ่านสลิปไม่ได้'); }
  check(data.length>4 && data[0]===255 && data[1]===216 && data.at(-2)===255 && data.at(-1)===217,'รองรับรูป JPEG');
  return data.buffer;
}
export async function api(request,env) {
 const path=new URL(request.url).pathname, method=request.method;
 if(method==='OPTIONS') return new Response(null,{status:204,headers});
 try {
  const key=request.headers.get('X-Trip-Key')||'';
  check(/^[a-f0-9]{64}$/.test(key),'ลิงก์กลุ่มไม่ถูกต้อง');
  const id=await tripId(key), db=env.DB;
  const sql=(q,...v)=>db.prepare(q).bind(...v);
  if(method==='POST' && path==='/api/create'){
   const b=await body(request);
   check(validName(b.name,80) && money(b.goal),'ตรวจสอบชื่อทริปและเป้าออมต่อเดือน');
   check(Array.isArray(b.names) && b.names.length>=2 && b.names.length<=100 && b.names.every(x=>validName(x,40)),'ใส่ชื่อเพื่อน 2–100 คน ชื่อละไม่เกิน 40 ตัวอักษร');
   const names=b.names.map(x=>x.trim());
   check(new Set(names).size===names.length,'ชื่อเพื่อนต้องไม่ซ้ำกัน');
   if(await sql('SELECT 1 FROM trips WHERE id=?',id).first()) return json({ok:true});
   await db.batch([sql('INSERT INTO trips VALUES (?,?,?,?)',id,b.name.trim(),b.goal,new Date().toISOString()),...names.map(name=>sql('INSERT INTO people VALUES (?,?,?)',id,crypto.randomUUID(),name))]);
   return json({ok:true},201);
  }
  const trip=await sql('SELECT name,goal FROM trips WHERE id=?',id).first();
  if(!trip) return json({error:'ไม่พบกลุ่มนี้ กรุณาเปิดลิงก์เชิญจากเพื่อนอีกครั้ง'},404);
  if(method==='GET' && path==='/api/trip'){
   const people=(await sql('SELECT id,name FROM people WHERE trip=? ORDER BY rowid',id).all()).results;
   return json({...trip,people});
  }
  if(method==='GET' && path==='/api/events'){
   const after=Number(new URL(request.url).searchParams.get('after')||0);
   check(Number.isSafeInteger(after)&&after>=0,'ลำดับไม่ถูกต้อง');
   const rows=(await sql('SELECT seq,id,kind,title,amount,person,others,day,month,slip IS NOT NULL AS hasSlip FROM events WHERE trip=? AND seq>? ORDER BY seq LIMIT 100',id,after).all()).results;
   return json(rows.map(r=>({...r,others:JSON.parse(r.others)})));
  }
  if(method==='GET' && path.startsWith('/api/slip/')){
   const r=await sql('SELECT slip FROM events WHERE trip=? AND id=? AND slip IS NOT NULL',id,path.slice(10)).first();
   return r ? new Response(new Uint8Array(r.slip),{headers:{...headers,'Content-Type':'image/jpeg'}}) : json({error:'ไม่พบสลิป'},404);
  }
  if(method==='POST' && path==='/api/member'){
   const b=await body(request);check(validId(b.id)&&validName(b.name,40),'กรุณาระบุชื่อเพื่อน');
   await sql('INSERT INTO people VALUES (?,?,?) ON CONFLICT(trip,id) DO NOTHING',id,b.id,b.name.trim()).run();
   return json({ok:true});
  }
  if(method==='POST' && path==='/api/event'){
   const b=await body(request);
   check(validId(b.id)&&['expense','saving','repay'].includes(b.kind)&&money(b.amount),'ตรวจสอบจำนวนเงินและประเภทรายการ');
   check(typeof b.day==='string' && /^\d{4}-\d{2}-\d{2}$/.test(b.day)&&Number.isFinite(Date.parse(b.day))&&new Date(b.day).toISOString().slice(0,10)===b.day,'วันที่ไม่ถูกต้อง');
   check(/^\d{4}-(0[1-9]|1[0-2])$/.test(b.month),'เลือกเดือนออม');
   const members=new Set((await sql('SELECT id FROM people WHERE trip=?',id).all()).results.map(r=>r.id));
   check(members.has(b.person)&&Array.isArray(b.others)&&b.others.every(v=>members.has(v))&&new Set(b.others).size===b.others.length,'ตรวจสอบรายชื่อสมาชิก');
   if(b.kind==='expense') check(validName(b.title,100)&&b.others.length,'กรอกรายการและเลือกคนร่วมจ่าย');
   if(b.kind==='repay') check(b.others.length===1 && b.others[0]!==b.person,'เลือกผู้รับเงินคนอื่น');
   if(b.kind==='saving') check(!b.others.length,'ข้อมูลเงินออมไม่ถูกต้อง');
   const slip=photo(b.slip);
   await sql('INSERT INTO events(trip,id,kind,title,amount,person,others,day,month,slip) VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(trip,id) DO NOTHING',id,b.id,b.kind,b.kind==='expense'?b.title.trim():b.kind==='saving'?'ฝากเงินออม':'คืนเงิน',b.amount,b.person,JSON.stringify(b.others),b.day,b.month,slip).run();
   return json({ok:true},201);
  }
  return json({error:'ไม่พบรายการที่เรียก'},404);
 } catch(e){
  if(e instanceof Invalid) return json({error:e.message},400);
  if(String(e).includes('UNIQUE constraint failed')) return json({error:'ชื่อนี้มีอยู่ในกลุ่มแล้ว'},409);
  console.error('Trip API failure',e.name);
  return json({error:'เชื่อมต่อฐานข้อมูลไม่สำเร็จ กรุณาลองอีกครั้ง'},503);
 }
}
