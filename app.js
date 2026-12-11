'use strict';
const $=id=>document.getElementById(id);
const base=window.TRIP_API_ORIGIN || location.origin;
const online=new URL(base).origin;
const service=location.hostname.endsWith('.chatgpt.site') ? location.origin : online;
const currency=new Intl.NumberFormat('th-TH',{style:'currency',currency:'THB',minimumFractionDigits:0,maximumFractionDigits:2});
const baht=n=>currency.format(n/100);
const escapeHtml=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Bangkok'}).format(new Date());
const dayText=d=>new Intl.DateTimeFormat('th-TH',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Bangkok'}).format(new Date(d+'T05:00:00Z'));
const monthText=m=>new Intl.DateTimeFormat('th-TH',{month:'long',year:'numeric',timeZone:'Asia/Bangkok'}).format(new Date(m+'-01T05:00:00Z'));
const cents=s=>{const parts=String(s).split('.');return Number(parts[0])*100+Number((parts[1]||'').padEnd(2,'0'));};
let key=new URLSearchParams(location.hash.slice(1)).get('trip')||'',trip=null,events=[],tab='expense',month=today().slice(0,7),pending=null,dialogKind,entryId,toastTimer,slipUrl;
const menuNames={saving:'กระปุกทริป',expense:'หารบิลกับเพื่อน'};
const billsPage=location.pathname.endsWith('/bills.html');
const memoryKey='trip-pocket:last:'+new URL('./',location.href).pathname;
// Separate entries keep simultaneous visits to different trips from overwriting each other.
const lastKey=memoryKey+(billsPage?':bills':'');
const tripPrefix=memoryKey+':trip:';
const sessionTrips=new Map();
const validKey=value=>typeof value==='string' && /^[a-f0-9]{64}$/.test(value);
function saveTrip(token,info,opened=true){
 if(!validKey(token))return;
 let previous=sessionTrips.get(token);
 try{previous=JSON.parse(localStorage.getItem(tripPrefix+token))||previous;}catch{}
 const record={scope:info.scope||previous?.scope||'legacy',name:info.name,members:info.people?.length||0,visited:opened?Date.now():previous?.visited||0};
 sessionTrips.set(token,record);
 try{
  localStorage.setItem(tripPrefix+token,JSON.stringify(record));
  if(opened)localStorage.setItem(lastKey,token);
 }catch{}
}
function savedTrips(){
 const all=new Map(sessionTrips);
 try{
  for(let i=0;i<localStorage.length;i++){
   const entry=localStorage.key(i);
   if(!entry?.startsWith(tripPrefix))continue;
   const token=entry.slice(tripPrefix.length);
   if(!validKey(token))continue;
   try{
    const record=JSON.parse(localStorage.getItem(entry));
    if(typeof record?.name==='string')all.set(token,record);
   }catch{}
  }
 }catch{}
 return [...all].sort((a,b)=>b[1].visited-a[1].visited);
}
function tripUrl(token,scope){
 const url=scope==='expense'?new URL('./bills.html',location.href):scope==='saving'?new URL('./',location.href):new URL(location.href);url.searchParams.delete('new');url.hash='trip='+token;return url;
}
function showTrips(){
 const rows=savedTrips().filter(([,r])=>!billsPage||r.scope!=='saving');
 $('directoryHint').hidden=rows.length>0;
 $('tripList').innerHTML=rows.map(([token,record])=>{
  const current=token===key&&Boolean(trip);
  const count=record.members?'สมาชิก '+record.members+' คน':'แตะเพื่อเปิดทริป';
  return '<li><a class="trip-choice" href="'+escapeHtml(tripUrl(token,record.scope).href)+'"'+(current?' aria-current="true"':'')+'><span><strong>'+escapeHtml(record.name)+'</strong><small>'+count+'</small></span>'+(current?'<b>กำลังเปิด</b>':'<i class="chevron" aria-hidden="true"></i>')+'</a><button type="button" class="delete-trip" data-remove-trip="'+token+'" aria-label="ลบทริป '+escapeHtml(record.name)+'">ลบทริป</button></li>';
 }).join('');
}
let last='';
try{last=localStorage.getItem(lastKey)||'';}catch{}
// Carry the previous version's last trip forward even on arrival through a different invite.
if(validKey(last)&&!savedTrips().some(([token])=>token===last))saveTrip(last,{name:'ทริปล่าสุดจากเวอร์ชันเดิม'},false);
if(!key&&!location.hash&&validKey(last)){key=last;history.replaceState(history.state,'',tripUrl(key));}
let creating=Boolean(history.state?.creating)||new URLSearchParams(location.search).has('new');
let mode=menuNames[history.state?.mode]?history.state.mode:(billsPage&&key&&!history.state?'expense':'');
tab=['admin','people'].includes(history.state?.tab)?history.state.tab:mode;
function route(next='',detail=next,record=true,create=false){
 creating=create;
 mode=next;tab=detail;
 if(record){const url=new URL(location.href);url.searchParams.delete('new');history.pushState({mode,tab,creating},'',url);}
 renderRoute();
 if(record)window.scrollTo(0,0);
}
function renderRoute(){
 document.body.dataset.mode=mode;
 const loading=Boolean(key&&!trip);
 $('home').hidden=loading||creating||Boolean(mode);
 $('directory').hidden=creating||Boolean(mode)&&!loading;
 $('start').hidden=!creating;
 $('dash').hidden=creating||!trip||!mode;
 $('recovery').hidden=!loading||creating;
 showTrips();
 if(loading&&!creating)return;
 configurePage();
 $('setupMode').textContent=menuNames[mode]||(billsPage?'หารบิลกับเพื่อน':'กระปุกทริป');
 if(trip)draw();
}
const notice=msg=>{clearTimeout(toastTimer);$('notice').textContent=msg;$('notice').hidden=false;toastTimer=setTimeout(()=>$('notice').hidden=true,6000);};
async function call(path,data,asImage=false,token=key,extra={}){
 const opt={method:data?'POST':'GET',headers:{'X-Trip-Key':token,...accessHeaders(token),...extra},cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(20000)};
 if(data){opt.headers['Content-Type']='application/json';opt.body=JSON.stringify(data);}
 let r;try{r=await fetch(service+'/api/'+path,opt);}catch{throw Error('ติดต่อเว็บกลางไม่ได้ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองอีกครั้ง');}
 if(!r.ok){let problem;try{problem=(await r.json()).error;}catch{}const error=Error(problem||'ยังเชื่อมต่อกลุ่มไม่ได้');error.status=r.status;throw error;}
 if(asImage)return r.blob();return r.json();
}
const person=id=>escapeHtml(trip.people.find(p=>p.id===id)?.name||'สมาชิก');
const row=(a,b)=>'<div class="row"><div>'+a+'</div><div class="amount">'+b+'</div></div>';
const panel=(title,content)=>'<section class="card"><h3>'+title+'</h3>'+content+'</section>';
const empty=t=>'<p class="empty">'+t+'</p>';
function historyList(list){
 return list.length?list.slice().reverse().map(e=>{
  const description=e.kind==='expense'?'จ่ายโดย '+person(e.person)+' · หาร '+e.others.map(person).join(', '):e.kind==='repay'?person(e.person)+' คืนให้ '+person(e.others[0]):'ฝากโดย '+person(e.person);
  const controls=eventButtons(e);
  return '<div class="item">'+row('<strong>'+escapeHtml(e.title)+'</strong><small>'+description+'</small><small>'+dayText(e.day)+'</small>','<strong>'+baht(e.amount)+'</strong>'+(e.hasSlip?'<button data-slip="'+escapeHtml(e.id)+'">ดูสลิป</button>':''))+splitDescription(e)+controls+'</div>';
 }).join(''):empty('ยังไม่มีรายการ');
}
function draw(){
 if(!trip)return;
 const t=totals(trip.people,events,month);
 $('homeName').textContent=trip.name;$('homeMeta').textContent='สมาชิก '+trip.people.length+' คน';
 $('share').hidden=false;
 $('saveMetric').textContent='ออมสะสม '+baht(t.saved);$('billMetric').textContent=trip.scope==='saving'?'เปิดเว็บหารบิล':'ค่าใช้จ่ายรวม '+baht(t.spent);
 if(!mode)return;
 $('tripName').textContent=trip.name;$('modeName').textContent=menuNames[mode];
 $('groupMeta').textContent=mode==='saving'?'ออมสะสมทั้งกลุ่ม '+baht(t.saved):'ค่าใช้จ่ายรวม '+baht(t.spent);
 $('modeArt').src=mode==='saving'?'./trip-case.png':'./trip-bill.png';
 $('modeArt').parentElement.classList.toggle('bill',mode==='expense');
 $('overview').textContent=mode==='saving'?'เงินออมรายเดือน':'บิลและยอดค้าง';
 const act=(id,label,primary=false)=>'<button data-action="'+id+'" class="'+(primary?'primary':'')+'">'+label+'</button>';
 document.querySelectorAll('[data-tab]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tab==='overview'?tab===mode:tab===b.dataset.tab)));
 if(tab==='admin'){drawAdmin();return;}
 if(tab==='expense'){
  $('tabTitle').textContent='บิลของทริป';$('actions').innerHTML=act('repay','บันทึกการคืนเงิน')+act('expense','+ เพิ่มบิล',true);
  const balances=t.payments.length?t.payments.map(p=>row(person(p.from)+' <small>โอนคืนให้ '+person(p.to)+'</small>','<b>'+baht(p.amount)+'</b>')).join(''):empty(events.some(e=>e.kind==='expense')?'ทุกคนคืนเงินครบแล้ว':'เพิ่มบิลแรกเพื่อดูว่าใครต้องโอนให้ใคร');
  $('content').innerHTML=panel('ยอดที่ต้องโอนคืน',balances)+panel('บิลและการคืนเงินที่ผ่านมา',historyList(events.filter(e=>e.kind!=='saving')));
 }else if(tab==='saving'){
  $('tabTitle').textContent='เงินออมรายเดือน';$('actions').innerHTML=act('saving','+ เพิ่มเงินออม',true);
  const overview=trip.people.map(p=>{const n=t.result[p.id].monthly;return row('<strong>'+person(p.id)+'</strong><small>'+(n>=trip.goal?'ครบเป้าแล้ว':'อีก '+baht(trip.goal-n)+' ถึงเป้า')+'</small>','<b>'+baht(n)+'</b>');}).join('');
  $('content').innerHTML=savingsDashboard(t.saved,trip.target)+'<label class="month">เดือนที่แสดง<input id="monthFilter" type="month" value="'+escapeHtml(month)+'"></label>'+panel('เป้าออมคนละ '+baht(trip.goal)+' / เดือน',overview)+panel('รายการฝาก · '+monthText(month),historyList(events.filter(e=>e.kind==='saving'&&e.month===month)));
 }else{
  $('tabTitle').textContent='สรุปรายคน';$('actions').innerHTML=act('member','+ เพิ่มเพื่อน',true);
  $('content').innerHTML='<div class="people">'+trip.people.map(p=>{const a=t.result[p.id];const line=(k,v)=>'<p><span>'+k+'</span><b>'+baht(v)+'</b></p>';return '<div class="person-band" style="--band:'+personColors[trip.people.indexOf(p)%personColors.length]+'">'+panel(person(p.id),mode==='saving'?line('ออมเดือน '+monthText(month),a.monthly)+line('เงินออมสะสม',a.saved):line('จ่ายแทนกลุ่ม',a.paid)+line('ส่วนแบ่งค่าใช้จ่าย',a.share)+line(a.balance>=0?'รอรับคืน':'ต้องโอนคืน',Math.abs(a.balance)))+'</div>';}).join('')+'</div>';
 }
}
function sync(){
 if(pending)return pending;
 pending=(async()=>{
  let info=await call('trip');if((info.scope==='expense'&&!billsPage)||(info.scope==='saving'&&billsPage)){location.replace(tripUrl(key,info.scope));return;}
  const reset=!!trip&&info.version!==trip.version;
  const fresh=[];let after=reset?0:events.at(-1)?.seq||0;
  for(;;){const page=await call('events?after='+after);fresh.push(...page);if(page.length<100)break;after=page.at(-1).seq;}
  if(fresh.some(e=>[e.person,...e.others].some(id=>!info.people.some(p=>p.id===id))))info=await call('trip');
  const changed=!trip||fresh.length||JSON.stringify(info)!==JSON.stringify(trip);
  const firstVisit=!trip;
  trip=info;if(reset)events=[];events.push(...fresh);
  if(changed)saveTrip(key,info,firstVisit);
  $('recovery').hidden=true;
  if(changed)renderRoute();$('sync').textContent='อัปเดตล่าสุด '+new Date().toLocaleTimeString('th-TH')+' · ซิงก์ทุก 10 วินาที';
 })().finally(()=>{pending=null;});return pending;
}
async function refresh(){try{await sync();}catch(e){if(e.status===410){forgetTrip(key);location.replace(new URL(billsPage?'./bills.html':'./',location.href));return;}if(trip){$('sync').textContent='ยังอัปเดตไม่ได้ · '+e.message;}else{
 renderRoute();$('recoveryText').textContent=e.message;
 if(location.origin!==online){$('direct').hidden=false;$('direct').href=online+'/'+location.hash;}
}}}
function busy(form,on){form.querySelectorAll('button,input,textarea,select').forEach(el=>el.disabled=on);}
let creatingKey='',creatingAdmin='';
function prepareAdminCode(){if(!creatingAdmin)creatingAdmin=randomCode();$('newAdminCode').value=creatingAdmin;}
$('create').onsubmit=async event=>{
 event.preventDefault();const form=event.currentTarget,b=new FormData(form),names=b.get('names').split(/[,\n]/).map(s=>s.trim()).filter(Boolean);
 if(!creatingKey)creatingKey=Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,'0')).join('');
 busy(form,true);$('start').querySelector('[data-home]').disabled=true;$('createError').textContent='';
 try{
  const scope=billsPage?'expense':'saving';
  prepareAdminCode();
  const info={name:b.get('name'),goal:billsPage?1:cents(b.get('goal')),target:billsPage?0:cents(b.get('target')),names,scope};
  keepSecret('admin',creatingKey,creatingAdmin);
  await call('create',info,false,creatingKey,{'X-Admin-Key':creatingAdmin});
  saveTrip(creatingKey,{name:b.get('name').trim(),people:names,scope});
  history.pushState({mode:scope,tab:scope},'',tripUrl(creatingKey,scope));
  location.reload();
 }catch(e){$('createError').textContent=e.message;}
 finally{busy(form,false);$('start').querySelector('[data-home]').disabled=false;}
};
function newTrip(selected=''){
 creatingKey='';creatingAdmin='';$('create').reset();$('createError').textContent='';
 prepareAdminCode();route(selected,selected,true,true);
}
$('newTrip').onclick=()=>newTrip();
$('retry').onclick=refresh;
$('share').onclick=async()=>{const url=(location.protocol==='file:'?online+'/':location.href.split('#')[0])+'#trip='+key;
 try{await navigator.clipboard.writeText(url);notice('คัดลอกแล้ว ส่งให้เพื่อนในกลุ่มเพื่อดูยอด สลิป และบันทึกรายการร่วมกัน');}catch{prompt('ส่งลิงก์นี้ให้สมาชิกกลุ่มเท่านั้น',url);}
};
const label=(name,field)=>'<label>'+name+field+'</label>';
const dateInput=(type,name,value)=>'<input required type="'+type+'" name="'+name+'" value="'+value+'">';
function openEntry(kind,existing=null){
 editingEvent=existing;
 dialogKind=kind;entryId=crypto.randomUUID();$('formError').textContent='';
 const options=trip.people.map(p=>'<option value="'+p.id+'">'+person(p.id)+'</option>').join('');
 $('modalTitle').textContent={expense:'เพิ่มค่าใช้จ่าย',repay:'บันทึกการคืนเงิน',saving:'บันทึกเงินออม',member:'เพิ่มเพื่อนในกลุ่ม'}[kind];
 $('submitEntry').textContent={expense:'บันทึกบิล',saving:'บันทึกเงินออม',repay:'บันทึกการคืนเงิน',member:'เพิ่มเพื่อน'}[kind];
 let html='';
 if(kind==='member')html=label('ชื่อเล่น','<input required maxlength="40" name="name">');
 else{
  if(kind==='expense')html+=label('ชื่อรายการ','<input required maxlength="100" name="title" placeholder="เช่น ค่าอาหารเย็น">');
  html+=label(kind==='saving'?'คนที่ออมเงิน':kind==='expense'?'คนที่จ่ายก่อน':'ผู้โอนคืน','<select name="person">'+options+'</select>');
  if(kind==='repay')html+=label('ผู้รับเงินคืน','<select name="recipient">'+options+'</select>');
  if(kind==='expense')html+='<fieldset><legend>เลือกคนที่ร่วมบิล</legend>'+trip.people.map(p=>'<label class="tick"><input type="checkbox" checked name="others" value="'+p.id+'">'+person(p.id)+'</label>').join('')+'</fieldset>';
  html+=label('จำนวนเงิน (บาท)','<input required name="amount" type="number" inputmode="decimal" min=".01" max="99999999.99" step=".01" placeholder="0.00">')+label('วันที่ทำรายการ',dateInput('date','day',today()));
  if(kind==='saving')html+=label('ออมสำหรับเดือน',dateInput('month','month',month));
  if(kind!=='expense')html+=label('สลิปการโอน (ถ้ามี)','<input type="file" name="slip" accept="image/png,image/jpeg,image/webp"><small>JPG, PNG หรือ WebP ไม่เกิน 12 MB</small>');
 }
 $('fields').innerHTML=html;
 if(kind==='expense')setupSplit(existing);
 if(existing)fillEdit(existing);
 if(kind==='repay'&&!existing)$('entry').elements.recipient.selectedIndex=1;
 $('modal').showModal();
}
async function prepareSlip(file){
 if(!file?.size)return null;
 if(file.size>12*1024*1024)throw Error('เลือกรูปขนาดไม่เกิน 12 MB');
 const url=URL.createObjectURL(file);try{
 const im=new Image();im.src=url;await im.decode().catch(()=>{throw Error('เปิดรูปไม่ได้ กรุณาเลือก JPG, PNG หรือ WebP');});
 const canvas=document.createElement('canvas');let side=1600;
 while(side>=600){
  const scale=Math.min(1,side/Math.max(im.width,im.height));canvas.width=Math.max(1,Math.round(im.width*scale));canvas.height=Math.max(1,Math.round(im.height*scale));
  const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(im,0,0,canvas.width,canvas.height);
  const raw=canvas.toDataURL('image/jpeg',.84).split(',')[1];if(raw.length<=700000)return raw;side=Math.round(side*.78);
 }throw Error('รูปมีรายละเอียดมากเกินไป กรุณาครอปเฉพาะส่วนสลิป');
 }finally{URL.revokeObjectURL(url);}
}
$('entry').onsubmit=async ev=>{
 ev.preventDefault();const form=ev.currentTarget,b=new FormData(form);busy(form,true);$('formError').textContent='';
 try{
  if(dialogKind==='member')await call('member',{id:entryId,name:b.get('name')});
  else{const others=dialogKind==='expense'?b.getAll('others'):dialogKind==='repay'?[b.get('recipient')]:[];
   if(dialogKind==='expense'&&!others.length)throw Error('เลือกคนร่วมจ่ายอย่างน้อยหนึ่งคน');
   if(dialogKind==='repay'&&others[0]===b.get('person'))throw Error('ผู้โอนและผู้รับต้องเป็นคนละคน');
   const slip=await prepareSlip(b.get('slip'));
   const split=dialogKind==='expense'?splitSpec(others):null;
   if(split)calculateBill(split,others,cents(b.get('amount')));
   const editor=deviceEditor();
   await call(editingEvent?'admin/event':'event',{id:editingEvent?.id||entryId,version:editingEvent?.version,split,kind:dialogKind,title:b.get('title'),amount:cents(b.get('amount')),person:b.get('person'),others,day:b.get('day'),month:b.get('month')||b.get('day').slice(0,7),slip},false,key,{'X-Editor-Key':editor});
   if(!editingEvent)keepSecret('own-'+entryId,key,'1');
   if(dialogKind==='saving')month=b.get('month');
  }
  $('modal').close();notice('บันทึกแล้ว');if(pending)await pending.catch(()=>{});await refresh();draw();
 }catch(e){$('formError').textContent=e.message;}finally{busy(form,false);}
};
$('modal').addEventListener('cancel',e=>{if($('submitEntry').disabled)e.preventDefault();});
$('close').onclick=()=>$('modal').close();$('closePicture').onclick=()=>$('picture').close();$('picture').onclose=()=>{URL.revokeObjectURL(slipUrl);$('slipImage').removeAttribute('src');};
document.addEventListener('click',async e=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.hasAttribute('data-home'))route();
 if(b.dataset.menu==='expense'&&!billsPage){const dest=new URL('./bills.html',location.href);if(trip?.scope==='legacy')dest.hash='trip='+key;location.assign(dest);return;}
 if(b.dataset.menu){if(trip)route(b.dataset.menu);else newTrip(b.dataset.menu);}
 if(b.dataset.tab)route(mode,b.dataset.tab==='overview'?mode:b.dataset.tab);
 if(b.dataset.action)openEntry(b.dataset.action);
 if(b.dataset.slip){b.disabled=true;try{slipUrl=URL.createObjectURL(await call('slip/'+b.dataset.slip,null,true));$('slipImage').src=slipUrl;$('picture').showModal();}catch(err){notice(err.message);}finally{b.disabled=false;}}
});
document.addEventListener('change',e=>{if(e.target.id==='monthFilter'&&e.target.value){month=e.target.value;draw();}});
$('join').onclick=()=>$('joinHelp').showModal();
$('closeJoin').onclick=()=>$('joinHelp').close();
$('joinForm').onsubmit=e=>{
 e.preventDefault();
 const invite=new URL(e.currentTarget.elements.url.value);
 const token=new URLSearchParams(invite.hash.slice(1)).get('trip');
 if(!/^[a-f0-9]{64}$/.test(token||'')){$('joinError').textContent='กรุณาวางลิงก์กลุ่มแบบเต็มที่มี #trip=';return;}
 const dest=new URL(location.href);dest.searchParams.delete('new');dest.hash='trip='+token;location.assign(dest);
};
if(creating)prepareAdminCode();
renderRoute();
if(key){$('recoveryText').textContent='กำลังโหลดข้อมูลกลุ่ม…';refresh();}
setInterval(()=>{if(trip&&!document.hidden)refresh();},10000);
document.addEventListener('visibilitychange',()=>{if(trip&&!document.hidden)refresh();});
window.addEventListener('popstate',()=>{
 const linked=new URLSearchParams(location.hash.slice(1)).get('trip')||'';
 if(linked!==key){location.reload();return;}
 const m=menuNames[history.state?.mode]?history.state.mode:'';
 route(m,history.state?.tab==='people'?'people':history.state?.tab==='admin'?'admin':m,false,Boolean(history.state?.creating));
});
window.addEventListener('hashchange',()=>{const linked=new URLSearchParams(location.hash.slice(1)).get('trip')||'';if(linked!==key)location.reload();});
window.addEventListener('storage',event=>{if(event.key?.startsWith(tripPrefix))showTrips();});
let installPrompt;
function installed(){return matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;}
$('install').hidden=installed();
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;});
window.addEventListener('appinstalled',()=>{installPrompt=null;$('install').hidden=true;});
$('install').onclick=async()=>{
 if(installPrompt){const prompt=installPrompt;installPrompt=null;await prompt.prompt();await prompt.userChoice;}
 else $('installHelp').showModal();
};
$('closeHelp').onclick=()=>$('installHelp').close();
if('serviceWorker' in navigator && location.protocol==='https:')navigator.serviceWorker.register('./sw.js').catch(()=>{});

