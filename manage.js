'use strict';
const personColors=['#2379be','#e48b30','#40a384','#aa7ebc','#dc7667','#7199c1'];
const temporarySecrets=new Map();
let editingEvent=null,managerTask=null;
function randomCode(){return Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,'0')).join('');}
function secretName(type,token){return tripPrefix+type+':'+token;}
function secret(type,token=key){
 const name=secretName(type,token);
 try{return localStorage.getItem(name)||temporarySecrets.get(name)||'';}catch{return temporarySecrets.get(name)||'';}
}
function keepSecret(type,token,value){
 const name=secretName(type,token);temporarySecrets.set(name,value);
 try{if(value)localStorage.setItem(name,value);else localStorage.removeItem(name);}catch{}
}
function accessHeaders(token){const code=secret('admin',token);return code?{'X-Admin-Key':code}:{};}
function deviceEditor(){
 let editor=secret('editor');if(!editor){editor=randomCode();keepSecret('editor',key,editor);}return editor;
}
function forgetTrip(token){
 sessionTrips.delete(token);
 const belongs=name=>name?.startsWith(tripPrefix)&&name.endsWith(':'+token);
 for(const name of temporarySecrets.keys())if(belongs(name))temporarySecrets.delete(name);
 try{
  for(let i=localStorage.length-1;i>=0;i--){const name=localStorage.key(i);if(belongs(name))localStorage.removeItem(name);}
  localStorage.removeItem(tripPrefix+token);
  for(const last of [memoryKey,memoryKey+':bills'])if(localStorage.getItem(last)===token)localStorage.removeItem(last);
 }catch{}
}
function configurePage(){
 const isBill=billsPage;
 document.body.classList.toggle('bill-site',isBill);
 $('appHome').hidden=!isBill;
 if(isBill){
  $('homeName').textContent=trip?.name||'หารบิลกับเพื่อน';
  $('homeMeta').textContent='สร้างกลุ่ม เลือกคนร่วมบิล และบันทึกการคืนเงิน';
  $('directoryTitle').textContent='กลุ่มหารบิลของฉัน';
 }
 for(const field of document.querySelectorAll('.saving-only')){
  field.hidden=isBill;field.querySelector('input').disabled=isBill;
 }
 $('setupMode').textContent=isBill?'หารบิลกับเพื่อน':'กระปุกทริป';
}
function savingsDashboard(saved,target){
 const goal=Number(target)||0,pct=goal?Math.round(saved/goal*1000)/10:0;
 const caption=goal?(saved>=goal?'ถึงเป้าหมายแล้ว':'เหลืออีก '+baht(goal-saved)):'ยังไม่ได้ตั้งเป้าหมายรวม';
 const set=trip.isAdmin?'<button data-manage="settings">ตั้งเป้าหมาย</button>':'';
 return '<section class="savings-dash card"><div class="sectionhead"><h3>แดชบอร์ดเงินออม</h3>'+set+'</div><p>ยอดออมของทุกคน</p><strong>'+baht(saved)+'</strong>'+(goal?' <span>จาก '+baht(goal)+'</span><progress aria-label="ความคืบหน้าเงินออม" value="'+Math.min(pct,100)+'" max="100"></progress><b>'+pct.toLocaleString('th-TH')+'%</b>':'')+' <span>'+caption+'</span></section>';
}
function btn(action,label,id=''){return '<button type="button" data-manage="'+action+'" data-id="'+escapeHtml(id)+'">'+label+'</button>';}
function eventButtons(e){
 let controls=trip.isAdmin?btn('edit','แก้ไขรายการ',e.id):'';
 if(trip.isAdmin||secret('own-'+e.id))controls+=btn('slip',e.hasSlip?'เปลี่ยนสลิป':'เพิ่มสลิป',e.id);
 return controls?'<div class="small-actions">'+controls+'</div>':'';
}
function splitDescription(e){
 if(e.kind!=='expense')return '';
 const split=e.split, parts=e.shares||calculateBill({type:'equal'},e.others,e.amount).shares;
 const label={amount:'ตามจำนวนเงิน',percent:'ตามเปอร์เซ็นต์',equal:'เท่ากัน',items:'ตามรายการ'}[split?.type||'equal'];
 let info='';
 if(split?.type==='items'){
  info=split.items.map(it=>row(escapeHtml(it.name)+' × '+it.qty,baht(it.price*it.qty))).join('');
  const calc=calculateBill(split,e.others,e.amount);info+=row('ส่วนลด',baht(split.discount))+row('ค่าบริการ',baht(calc.fee))+row('ภาษี',baht(calc.tax));
 }
 return '<details class="breakdown"><summary>ส่วนแบ่ง · '+label+'</summary>'+info+e.others.map((p,i)=>row(person(p),baht(parts[i]))).join('')+'</details>';
}
function drawAdmin(){
 $('tabTitle').textContent='ผู้ดูแลกลุ่ม';$('actions').innerHTML='';
 if(!trip.isAdmin){
  $('content').innerHTML=panel('เข้าสู่หน้าแอดมิน','<p>ใช้รหัสแอดมินของกลุ่มนี้เพื่อแก้ไขข้อมูล สำหรับกลุ่มรุ่นเดิมให้ใช้รหัสจากเจ้าของเว็บ</p>'+btn('login','กรอกรหัสแอดมิน'));return;
 }
 const people=trip.people.map(p=>row(person(p.id),btn('rename','แก้ชื่อ',p.id))).join('');
 const records=events.filter(e=>mode==='saving'?e.kind==='saving':e.kind!=='saving');
 $('content').innerHTML=panel('ตั้งค่ากลุ่ม',row(escapeHtml(trip.name),btn('settings','แก้ไขข้อมูลกลุ่ม'))+
   (trip.scope==='legacy'?'':btn('showCode','ดูรหัสแอดมินสำหรับเครื่องอื่น'))+btn('logout','ออกจากหน้าแอดมิน'))+
  panel('สมาชิก',people+btn('addMember','เพิ่มเพื่อน'))+panel('จัดการรายการ',historyList(records))+
  panel('ลบกลุ่ม','<p class="muted">เมื่อลบแล้ว สมาชิกจะเปิดรายการและสลิปของกลุ่มนี้ไม่ได้</p>'+btn('delete','ลบกลุ่มนี้'));
}
function openManager(title,fields,action,submit='บันทึก'){
 $('managerTitle').textContent=title;$('managerFields').innerHTML=fields;
 $('managerError').textContent='';$('managerSave').textContent=submit;$('managerSave').hidden=!action;
 managerTask=action;$('managerDialog').showModal();
}
function moneyField(name,value,caption,min='.01'){return label(caption,'<input name="'+name+'" required type="number" min="'+min+'" max="99999999.99" step=".01" value="'+(value/100)+'">');}
async function manage(action,id){
 const record=events.find(e=>e.id===id);
 if(action==='addMember'){openEntry('member');return;}
 if(action==='edit'&&record){openEntry(record.kind,record);return;}
 if(action==='login'){
  openManager('เข้าสู่หน้าแอดมิน',label('รหัสแอดมิน','<input name="code" type="password" required autocomplete="off">'),async b=>{
   const code=b.get('code').trim();await call('admin/access',{},false,key,{'X-Admin-Key':code});keepSecret('admin',key,code);
  },'เข้าสู่ระบบ');return;
 }
 if(action==='logout'){openManager('ออกจากหน้าแอดมิน','<p>เก็บรหัสแอดมินไว้สำหรับเข้าสู่ระบบครั้งถัดไป</p>',async()=>{keepSecret('admin',key,'');trip.isAdmin=false;},'ออกจากระบบ');return;}
 if(action==='showCode'){
  openManager('รหัสแอดมินของกลุ่ม',label('เก็บรหัสนี้ไว้กับผู้ดูแลเท่านั้น','<textarea readonly rows="3">'+escapeHtml(secret('admin'))+'</textarea>'),null);return;
 }
 if(action==='settings'){
  const version=trip.version;
  const fields=label('ชื่อกลุ่ม','<input required name="name" maxlength="80" value="'+escapeHtml(trip.name)+'">')+
   (!billsPage?moneyField('goal',trip.goal,'เป้าต่อคนต่อเดือน (บาท)')+moneyField('target',trip.target,'เป้าหมายรวมของทริป (บาท)','0'):'');
  openManager('แก้ไขข้อมูลกลุ่ม',fields,b=>call('admin/settings',{name:b.get('name'),goal:b.has('goal')?cents(b.get('goal')):trip.goal,target:b.has('target')?cents(b.get('target')):trip.target,version}));return;
 }
 if(action==='rename'){
  const p=trip.people.find(p=>p.id===id);
  openManager('แก้ชื่อสมาชิก',label('ชื่อเล่น','<input name="name" required maxlength="40" value="'+escapeHtml(p.name)+'">'),b=>call('admin/rename',{id,name:b.get('name'),previous:p.name}));return;
 }
 if(action==='slip'&&record){
  openManager('เปลี่ยนสลิป · '+record.title,label('เลือกรูปใหม่','<input required name="file" type="file" accept="image/jpeg,image/png,image/webp"><small>ไม่เกิน 12 MB</small>'),async b=>{
   const slip=await prepareSlip(b.get('file'));await call('slip-change',{id,version:record.version,slip},false,key,{'X-Editor-Key':deviceEditor()});
  },'บันทึกสลิป');return;
 }
 if(action==='delete')await confirmTripDeletion(key);
}
function finishTripDeletion(token){
 forgetTrip(token);
 if(token===key)location.replace(new URL(billsPage?'./bills.html':'./',location.href));
 else showTrips();
}
async function confirmTripDeletion(token){
 let selected;
 try{selected=await call('trip',null,false,token);}
 catch(err){if(err.status===410){finishTripDeletion(token);notice('ทริปนี้ถูกลบแล้ว');return;}throw err;}
 if($('managerDialog').open)return;
 const name=selected.name;
 const code=selected.isAdmin?'':label('รหัสแอดมินของทริปนี้','<input required type="password" name="adminCode" autocomplete="off">');
 openManager('ลบทริป “'+name+'”','<p>รายชื่อสมาชิก ยอดออม บิล และสลิปของทริปนี้จะถูกลบถาวรสำหรับทุกคน</p>'+code+
  label('พิมพ์ชื่อทริป “'+escapeHtml(name)+'” เพื่อยืนยัน','<input required name="confirm" autocomplete="off">'),async form=>{
   if(form.get('confirm')!==name)throw Error('กรุณาพิมพ์ชื่อทริปให้ตรง');
   const headers=selected.isAdmin?{}:{'X-Admin-Key':form.get('adminCode').trim()};
   try{await call('admin/delete',{confirm:name,version:selected.version},false,token,headers);}
   catch(err){if(err.status!==410)throw err;}
   if(token===key&&pending)await pending.catch(()=>{});
   finishTripDeletion(token);notice('ลบทริปแล้ว');return 'deleted';
  },'ยืนยันลบทริปถาวร');
}
document.addEventListener('click',async e=>{
 const button=e.target.closest('[data-remove-trip]');
 if(!button||button.disabled)return;
 button.disabled=true;
 try{await confirmTripDeletion(button.dataset.removeTrip);}catch(err){notice(err.message);}finally{button.disabled=false;}
});
document.addEventListener('click',e=>{const button=e.target.closest('[data-manage]');if(button)manage(button.dataset.manage,button.dataset.id).catch(err=>notice(err.message));});
document.getElementById('managerClose').onclick=()=>document.getElementById('managerDialog').close();
document.getElementById('managerDialog').addEventListener('cancel',e=>{if(document.getElementById('managerSave').disabled)e.preventDefault();});
document.getElementById('managerForm').onsubmit=async e=>{
 e.preventDefault();const form=e.currentTarget,data=new FormData(form);busy(form,true);
 try{const result=await managerTask(data);$('managerDialog').close();if(result==='deleted')return;if(pending)await pending.catch(()=>{});await refresh();draw();}
 catch(err){$('managerError').textContent=err.message;}finally{busy(form,false);}
};
function fillEdit(e){
 const f=$('entry').elements;
 $('modalTitle').textContent='แก้ไข'+e.title;
 if(f.title)f.title.value=e.title;f.amount.value=e.amount/100;f.person.value=e.person;f.day.value=e.day;
 if(f.month)f.month.value=e.month;if(f.recipient)f.recipient.value=e.others[0];
 for(const el of $('entry').querySelectorAll('[name=others]'))el.checked=e.others.includes(el.value);
 if(f.slip)f.slip.closest('label').hidden=true;
 if(e.kind==='expense')refreshSplit();
}
function selectedPeople(){return [...$('entry').querySelectorAll('[name=others]:checked')].map(x=>x.value);}
function itemRow(item={}){
 const to=item.to||'all',options='<option value="all">หารทุกคนที่เลือก</option>'+trip.people.map(p=>'<option value="'+p.id+'" '+(p.id===to?'selected':'')+'>'+person(p.id)+'</option>').join('');
 return '<div class="food-row"><label>รายการ<input maxlength="80" data-food="name" value="'+escapeHtml(item.name||'')+'" placeholder="เช่น ข้าวผัด"></label><label>ราคาต่อหน่วย<input type="number" min=".01" step=".01" data-food="price" value="'+(item.price?item.price/100:'')+'"></label><label>จำนวน<input type="number" min="1" step="1" data-food="qty" value="'+(item.qty||1)+'"></label><label>คนที่ร่วมจ่าย<select data-food="to">'+options+'</select></label><button type="button" data-remove-item>นำออก</button></div>';
}
function setupSplit(existing){
 const split=existing?.split||(existing?.shares?{type:'amount',values:existing.shares}:{type:'equal'});
 const options=[['equal','หารเท่ากัน'],['amount','ระบุจำนวนเงินรายคน'],['percent','แบ่งตามเปอร์เซ็นต์'],['items','แยกรายการอาหารหรือค่าใช้จ่าย']];
 const f=$('fields');f.insertAdjacentHTML('beforeend',label('วิธีแบ่งบิล','<select id="splitType">'+options.map(([v,l])=>'<option value="'+v+'" '+(v===split.type?'selected':'')+'>'+l+'</option>').join('')+'</select>')+
 '<div id="splitValues">'+trip.people.map(p=>{const idx=existing?.others.indexOf(p.id)??-1;return label(person(p.id),'<input data-weight="'+p.id+'" type="number" min="0" step=".01" value="'+(idx>=0&&split.values?split.values[idx]/100:'')+'">');}).join('')+'</div>'+
 '<div id="splitItems"><div id="foodRows">'+(split.items||[{}]).map(itemRow).join('')+'</div><button type="button" id="addItem">+ เพิ่มรายการ</button>'+
 moneyField('discount',split.discount||0,'ส่วนลดทั้งบิล (บาท)','0')+moneyField('fee',split.fee||0,'ค่าบริการ (%)','0')+moneyField('tax',split.tax||0,'ภาษีหลังค่าบริการ (%)','0')+'</div><p id="splitPreview" aria-live="polite"></p>');
 $('addItem').onclick=()=>{$('foodRows').insertAdjacentHTML('beforeend',itemRow());refreshSplit();};refreshSplit();
}
function splitSpec(others){
 const type=$('splitType').value;
 if(type==='equal')return {type};
 if(type==='items'){
  const items=[...$('foodRows').children].map(row=>{const val=k=>row.querySelector('[data-food="'+k+'"]').value;return {name:val('name').trim(),qty:Number(val('qty')),price:cents(val('price')),to:val('to')};});
  const f=$('entry').elements;return {type,items,discount:cents(f.discount.value),fee:cents(f.fee.value),tax:cents(f.tax.value)};
 }
 return {type,values:others.map(id=>cents($('splitValues').querySelector('[data-weight="'+id+'"]').value))};
}
function refreshSplit(){
 if(!$('splitType'))return;
 const type=$('splitType').value,weighted=type==='amount'||type==='percent',items=type==='items',others=selectedPeople();
 $('splitValues').hidden=!weighted;$('splitItems').hidden=!items;
 for(const el of $('splitItems').querySelectorAll('input,select'))el.disabled=!items;
 for(const el of $('splitValues').querySelectorAll('input')){el.closest('label').hidden=!others.includes(el.dataset.weight);el.disabled=!weighted||!others.includes(el.dataset.weight);}
 const amount=$('entry').elements.amount;amount.readOnly=items;
 try{const calc=calculateBill(splitSpec(others),others,cents(amount.value));if(items)amount.value=(calc.amount/100).toFixed(2);
 $('splitPreview').textContent=calc.amount?'ยอดบิล '+baht(calc.amount)+' · '+others.map((id,i)=>trip.people.find(p=>p.id===id).name+' '+baht(calc.shares[i])).join(' / '):'';
 }catch(e){if(items)amount.value='';$('splitPreview').textContent=e.message;}
}
document.getElementById('entry').addEventListener('input',()=>{if(document.getElementById('splitType'))refreshSplit();});
document.getElementById('entry').addEventListener('click',e=>{if(e.target.closest('[data-remove-item]')){e.target.closest('.food-row').remove();refreshSplit();}});
