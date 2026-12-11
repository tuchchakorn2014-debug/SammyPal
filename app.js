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
const memoryKey='trip-pocket:last:'+new URL('./',location.href).pathname;
function remember(value){try{localStorage.setItem(memoryKey,value);}catch{}}
if(!key && !location.hash && !new URLSearchParams(location.search).has('new')){
 try{key=localStorage.getItem(memoryKey)||'';}catch{}
 if(key)history.replaceState(null,'','#trip='+key);
}
let mode=menuNames[history.state?.mode]?history.state.mode:'';
tab=history.state?.tab==='people'?'people':mode;
function route(next='',detail=next,record=true){
 mode=next;tab=detail;
 if(record)history.pushState({mode,tab},'',location.href);
 renderRoute();
 if(record)window.scrollTo(0,0);
}
function renderRoute(){
 document.body.dataset.mode=mode;
 const loading=Boolean(key&&!trip);
 $('home').hidden=loading||Boolean(mode);
 $('start').hidden=loading||!mode||Boolean(trip);
 $('dash').hidden=!trip||!mode;
 if(loading)return;
 $('setupMode').textContent=menuNames[mode]||'';
 if(trip)draw();
}
const notice=msg=>{clearTimeout(toastTimer);$('notice').textContent=msg;$('notice').hidden=false;toastTimer=setTimeout(()=>$('notice').hidden=true,6000);};
async function call(path,data,asImage=false){
 const opt={method:data?'POST':'GET',headers:{'X-Trip-Key':key},cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(20000)};
 if(data){opt.headers['Content-Type']='application/json';opt.body=JSON.stringify(data);}
 let r;try{r=await fetch(service+'/api/'+path,opt);}catch{throw Error('ติดต่อเว็บกลางไม่ได้ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองอีกครั้ง');}
 if(!r.ok){let problem;try{problem=(await r.json()).error;}catch{}throw Error(problem||'ยังเชื่อมต่อกลุ่มไม่ได้');}
 if(asImage)return r.blob();return r.json();
}
const person=id=>escapeHtml(trip.people.find(p=>p.id===id)?.name||'สมาชิก');
const row=(a,b)=>'<div class="row"><div>'+a+'</div><div class="amount">'+b+'</div></div>';
const panel=(title,content)=>'<section class="card"><h3>'+title+'</h3>'+content+'</section>';
const empty=t=>'<p class="empty">'+t+'</p>';
function historyList(list){
 return list.length?list.slice().reverse().map(e=>{
  const description=e.kind==='expense'?'จ่ายโดย '+person(e.person)+' · หาร '+e.others.map(person).join(', '):e.kind==='repay'?person(e.person)+' คืนให้ '+person(e.others[0]):'ฝากโดย '+person(e.person);
  return '<div class="item">'+row('<strong>'+escapeHtml(e.title)+'</strong><small>'+description+'</small><small>'+dayText(e.day)+'</small>','<strong>'+baht(e.amount)+'</strong>'+(e.hasSlip?'<button data-slip="'+escapeHtml(e.id)+'">ดูสลิป</button>':''))+'</div>';
 }).join(''):empty('ยังไม่มีรายการ');
}
function draw(){
 if(!trip)return;
 const t=totals(trip.people,events,month);
 $('homeName').textContent=trip.name;$('homeMeta').textContent='สมาชิก '+trip.people.length+' คน';
 $('share').hidden=false;$('newTrip').hidden=false;
 $('saveMetric').textContent='ออมสะสม '+baht(t.saved);$('billMetric').textContent='ค่าใช้จ่ายรวม '+baht(t.spent);
 if(!mode)return;
 $('tripName').textContent=trip.name;$('modeName').textContent=menuNames[mode];
 $('groupMeta').textContent=mode==='saving'?'ออมสะสมทั้งกลุ่ม '+baht(t.saved):'ค่าใช้จ่ายรวม '+baht(t.spent);
 $('modeArt').src=mode==='saving'?'./trip-case.png':'./trip-bill.png';
 $('modeArt').parentElement.classList.toggle('bill',mode==='expense');
 $('overview').textContent=mode==='saving'?'เงินออมรายเดือน':'บิลและยอดค้าง';
 const act=(id,label,primary=false)=>'<button data-action="'+id+'" class="'+(primary?'primary':'')+'">'+label+'</button>';
 document.querySelectorAll('[data-tab]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tab==='overview'?tab===mode:tab==='people')));
 if(tab==='expense'){
  $('tabTitle').textContent='บิลของทริป';$('actions').innerHTML=act('repay','บันทึกการคืนเงิน')+act('expense','+ เพิ่มบิล',true);
  const balances=t.payments.length?t.payments.map(p=>row(person(p.from)+' <small>โอนคืนให้ '+person(p.to)+'</small>','<b>'+baht(p.amount)+'</b>')).join(''):empty(events.some(e=>e.kind==='expense')?'ทุกคนคืนเงินครบแล้ว':'เพิ่มบิลแรกเพื่อดูว่าใครต้องโอนให้ใคร');
  $('content').innerHTML=panel('ยอดที่ต้องโอนคืน',balances)+panel('บิลและการคืนเงินที่ผ่านมา',historyList(events.filter(e=>e.kind!=='saving')));
 }else if(tab==='saving'){
  $('tabTitle').textContent='เงินออมรายเดือน';$('actions').innerHTML=act('saving','+ เพิ่มเงินออม',true);
  const overview=trip.people.map(p=>{const n=t.result[p.id].monthly;return row('<strong>'+person(p.id)+'</strong><small>'+(n>=trip.goal?'ครบเป้าแล้ว':'อีก '+baht(trip.goal-n)+' ถึงเป้า')+'</small>','<b>'+baht(n)+'</b>');}).join('');
  $('content').innerHTML='<label class="month">เดือนที่แสดง<input id="monthFilter" type="month" value="'+escapeHtml(month)+'"></label>'+panel('เป้าออมคนละ '+baht(trip.goal)+' / เดือน',overview)+panel('รายการฝาก · '+monthText(month),historyList(events.filter(e=>e.kind==='saving'&&e.month===month)));
 }else{
  $('tabTitle').textContent='สรุปรายคน';$('actions').innerHTML=act('member','+ เพิ่มเพื่อน',true);
  $('content').innerHTML='<div class="people">'+trip.people.map(p=>{const a=t.result[p.id];const line=(k,v)=>'<p><span>'+k+'</span><b>'+baht(v)+'</b></p>';return panel(person(p.id),line('จ่ายแทนกลุ่ม',a.paid)+line('ส่วนแบ่งค่าใช้จ่าย',a.share)+line(a.balance>=0?'รอรับคืน':'ต้องโอนคืน',Math.abs(a.balance))+line('เงินออมสะสม',a.saved));}).join('')+'</div>';
 }
}
function sync(){
 if(pending)return pending;
 pending=(async()=>{
  let info=await call('trip');const fresh=[];let after=events.at(-1)?.seq||0;
  for(;;){const page=await call('events?after='+after);fresh.push(...page);if(page.length<100)break;after=page.at(-1).seq;}
  if(fresh.some(e=>[e.person,...e.others].some(id=>!info.people.some(p=>p.id===id))))info=await call('trip');
  const changed=!trip||fresh.length||JSON.stringify(info)!==JSON.stringify(trip);
  trip=info;events.push(...fresh);
  $('recovery').hidden=true;remember(key);
  if(changed)renderRoute();$('sync').textContent='อัปเดตล่าสุด '+new Date().toLocaleTimeString('th-TH')+' · ซิงก์ทุก 10 วินาที';
 })().finally(()=>{pending=null;});return pending;
}
async function refresh(){try{await sync();}catch(e){if(trip){$('sync').textContent='ยังอัปเดตไม่ได้ · '+e.message;}else{
 $('home').hidden=true;$('start').hidden=true;$('recovery').hidden=false;$('recoveryText').textContent=e.message;
 if(location.origin!==online){$('direct').hidden=false;$('direct').href=online+'/'+location.hash;}
}}}
function busy(form,on){form.querySelectorAll('button,input,textarea,select').forEach(el=>el.disabled=on);}
let creatingKey='';
$('create').onsubmit=async event=>{
 event.preventDefault();const form=event.currentTarget,b=new FormData(form),names=b.get('names').split(/[,\n]/).map(s=>s.trim()).filter(Boolean);
 if(!creatingKey)creatingKey=Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,'0')).join('');
 key=creatingKey;busy(form,true);
 try{await call('create',{name:b.get('name'),goal:cents(b.get('goal')),names});const url=new URL(location.href);url.searchParams.delete('new');url.hash='trip='+key;history.replaceState({mode,tab},'',url);await refresh();}catch(e){notice(e.message);key='';}finally{busy(form,false);}
};
function newTrip(){const url=new URL(location.href);url.hash='';url.searchParams.set('new','1');location.assign(url);}
$('fresh').onclick=newTrip;$('newTrip').onclick=newTrip;
$('retry').onclick=refresh;
$('share').onclick=async()=>{const url=(location.protocol==='file:'?online+'/':location.href.split('#')[0])+'#trip='+key;
 try{await navigator.clipboard.writeText(url);notice('คัดลอกแล้ว ส่งให้เพื่อนในกลุ่มเพื่อดูยอด สลิป และบันทึกรายการร่วมกัน');}catch{prompt('ส่งลิงก์นี้ให้สมาชิกกลุ่มเท่านั้น',url);}
};
const label=(name,field)=>'<label>'+name+field+'</label>';
const dateInput=(type,name,value)=>'<input required type="'+type+'" name="'+name+'" value="'+value+'">';
function openEntry(kind){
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
 if(kind==='repay')$('entry').elements.recipient.selectedIndex=1;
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
   await call('event',{id:entryId,kind:dialogKind,title:b.get('title'),amount:cents(b.get('amount')),person:b.get('person'),others,day:b.get('day'),month:b.get('month')||b.get('day').slice(0,7),slip});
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
 if(b.dataset.menu)route(b.dataset.menu);
 if(b.dataset.tab)route(mode,b.dataset.tab==='overview'?mode:'people');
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
renderRoute();
if(key){$('start').hidden=true;$('recovery').hidden=false;$('recoveryText').textContent='กำลังโหลดข้อมูลกลุ่ม…';refresh();}
setInterval(()=>{if(trip&&!document.hidden)refresh();},10000);
document.addEventListener('visibilitychange',()=>{if(trip&&!document.hidden)refresh();});
window.addEventListener('popstate',()=>{
 const linked=new URLSearchParams(location.hash.slice(1)).get('trip')||'';
 if(linked!==key){location.reload();return;}
 const m=menuNames[history.state?.mode]?history.state.mode:'';
 route(m,history.state?.tab==='people'?'people':m,false);
});
window.addEventListener('hashchange',()=>{const linked=new URLSearchParams(location.hash.slice(1)).get('trip')||'';if(linked!==key)location.reload();});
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

