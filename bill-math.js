// All currency values are satang. Percentages use basis points (10000 = 100%).
function calculateBill(spec, participants, amount) {
 const fail=message=>{throw new Error(message);};
 const integer=(n,max)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
 if(!participants.length)fail('เลือกคนร่วมบิลอย่างน้อยหนึ่งคน');
 const distribute=(total,weights)=>{
  const sum=weights.reduce((a,b)=>a+b,0);
  if(!sum)return weights.map(()=>0);
  const divisor=BigInt(sum), products=weights.map(w=>BigInt(total)*BigInt(w));
  const parts=products.map(p=>Number(p/divisor));
  const order=products.map((p,i)=>({i,r:Number(p%divisor)})).sort((a,b)=>b.r-a.r||a.i-b.i);
  const extra=total-parts.reduce((a,b)=>a+b,0);
  for(let i=0;i<extra;i++)parts[order[i].i]++;
  return parts;
 };
 const n=participants.length;
 if(spec.type==='equal')return {amount,shares:distribute(amount,participants.map(()=>1))};
 if(spec.type==='amount'||spec.type==='percent'){
  const v=spec.values,percent=spec.type==='percent';
  if(!Array.isArray(v)||v.length!==n||v.some(x=>!integer(x,percent?10000:9999999999)))fail('ตรวจสอบส่วนแบ่งของทุกคน');
  if(v.reduce((a,b)=>a+b,0)!==(percent?10000:amount))fail(percent?'เปอร์เซ็นต์รวมต้องเท่ากับ 100%':'ยอดส่วนแบ่งรวมต้องเท่ากับยอดบิล');
  return {amount,shares:percent?distribute(amount,v):v};
 }
 if(spec.type!=='items'||!Array.isArray(spec.items)||!spec.items.length||spec.items.length>80)fail('กรอกรายการอาหารหรือค่าใช้จ่าย 1–80 รายการ');
 const sub=Array(n).fill(0);
 for(const it of spec.items){
  if(typeof it.name!=='string'||!it.name.trim()||it.name.length>80||!integer(it.price,9999999999)||it.price===0||!integer(it.qty,999)||it.qty===0)fail('ตรวจสอบชื่อรายการ ราคา และจำนวน');
  const recipients=it.to==='all'?participants:[it.to];
  if(!recipients.every(id=>participants.includes(id)))fail('ผู้รับส่วนแบ่งต้องอยู่ในรายชื่อคนร่วมบิล');
  distribute(it.price*it.qty,recipients.map(()=>1)).forEach((v,i)=>sub[participants.indexOf(recipients[i])]+=v);
 }
 const subtotal=sub.reduce((a,b)=>a+b,0);
 if(!integer(subtotal,9999999999)||!integer(spec.discount,subtotal)||!integer(spec.fee,10000)||!integer(spec.tax,10000))fail('ตรวจสอบยอด ส่วนลด ค่าบริการ และภาษี');
 const net=subtotal-spec.discount,fee=Math.round(net*spec.fee/10000),tax=Math.round((net+fee)*spec.tax/10000);
 const total=net+fee+tax;if(!integer(total,9999999999)||!total)fail('ยอดสุทธิต้องมากกว่าศูนย์และอยู่ในวงเงินที่บันทึกได้');
 return {amount:total,shares:distribute(total,sub),subtotal,fee,tax};
}
