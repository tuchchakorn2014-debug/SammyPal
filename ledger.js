function totals(people,events,month){
 const result=Object.fromEntries(people.map(p=>[p.id,{paid:0,share:0,balance:0,saved:0,monthly:0}]));
 let spent=0,saved=0;
 for(const e of events){
  const p=result[e.person];
  if(e.kind==='expense'){
   spent+=e.amount;p.paid+=e.amount;p.balance+=e.amount;
   const each=Math.floor(e.amount/e.others.length), extra=e.amount%e.others.length;
   e.others.forEach((id,i)=>{const part=e.shares?e.shares[i]:each+(i<extra?1:0);result[id].share+=part;result[id].balance-=part;});
  }else if(e.kind==='saving'){
   saved+=e.amount;p.saved+=e.amount;if(e.month===month)p.monthly+=e.amount;
  }else if(e.kind==='repay'){p.balance+=e.amount;result[e.others[0]].balance-=e.amount;}
 }
 const creditors=people.filter(p=>result[p.id].balance>0).map(p=>({id:p.id,left:result[p.id].balance}));
 const payments=[];let i=0;
 for(const person of people){let due=-result[person.id].balance;
  while(due>0){const c=creditors[i];const amount=Math.min(c.left,due);
   payments.push({from:person.id,to:c.id,amount});due-=amount;c.left-=amount;if(!c.left)i++;
  }
 }
 return {result,spent,saved,payments};
}
