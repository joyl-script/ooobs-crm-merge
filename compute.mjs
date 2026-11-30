const TOKEN='ooobs-task-2026';
const BASE='https://test.ooobs.ru/api/v3';
async function getAll(kind){
  let page=1, all=[];
  while(true){
    const r=await fetch(`${BASE}/${kind}?page=${page}`,{headers:{'X-Auth-Token':TOKEN}});
    if(!r.ok) throw new Error(kind+' '+r.status+' '+await r.text());
    const j=await r.json();
    all.push(...(j.items||[]));
    if(page>=(j.total_pages||1)) break;
    page++;
  }
  return all;
}
function normPhone(raw){
  if(raw==null) return null;
  let d=String(raw).replace(/\D/g,'');
  if(d.length===11 && d[0]==='8') d='7'+d.slice(1);
  if(d.length===11 && d[0]==='7') return '+'+d;
  if(d.length===10 && d[0]==='9') return '+7'+d;
  return null;
}
function normEmail(raw){
  if(raw==null) return null;
  const e=String(raw).trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)?e:null;
}
function uniq(a){return [...new Set(a)]}
(async()=>{
  const crm=await getAll('crm');
  const erp=await getAll('erp');
  const records=[];
  let dropped=0;
  for(const x of crm){
    if(x.status==='spam'){ dropped++; continue; }
    const phone=normPhone(x.phone), email=normEmail(x.email);
    if(!phone && !email){ dropped++; continue; }
    records.push({source:'crm', id:x.id, name:x.name||'', phones:phone?[phone]:[], emails:email?[email]:[], amount:Number(x.amount)||0, date:x.updated_at||''});
  }
  for(const x of erp){
    const phones=uniq((x.contacts?.phones||[]).map(normPhone).filter(Boolean));
    const emails=uniq((x.contacts?.emails||[]).map(normEmail).filter(Boolean));
    if(!phones.length && !emails.length){ dropped++; continue; }
    records.push({source:'erp', id:x.code, name:x.full_name||'', phones, emails, amount:Number(x.balance)||0, date:x.changed||''});
  }
  // contact -> record indices
  const contactMap=new Map();
  records.forEach((r,i)=>{
    for(const p of r.phones) { const k='p:'+p; if(!contactMap.has(k)) contactMap.set(k,new Set()); contactMap.get(k).add(i); }
    for(const e of r.emails) { const k='e:'+e; if(!contactMap.has(k)) contactMap.set(k,new Set()); contactMap.get(k).add(i); }
  });
  // DSU
  function makeDSU(n){const p=Array.from({length:n},(_,i)=>i); const find=x=>p[x]===x?x:(p[x]=find(p[x])); const union=(a,b)=>{a=find(a);b=find(b);if(a!==b)p[b]=a;}; return {find,union};}
  function componentsExcluding(contactKey){
    const dsu=makeDSU(records.length);
    for(const [k,set] of contactMap){
      if(k===contactKey) continue;
      const arr=[...set]; for(let i=1;i<arr.length;i++) dsu.union(arr[0],arr[i]);
    }
    const roots=new Set([...contactMap.get(contactKey)].map(i=>dsu.find(i)));
    return roots.size;
  }
  // Iteratively find service contacts: >=3 records and >=3 components without it.
  const service=new Set();
  let changed=true;
  while(changed){
    changed=false;
    for(const [k,set] of contactMap){
      if(service.has(k) || set.size<3) continue;
      // count components using non-service contacts except candidate
      const dsu=makeDSU(records.length);
      for(const [k2,set2] of contactMap){
        if(k2===k || service.has(k2)) continue;
        const arr=[...set2]; for(let i=1;i<arr.length;i++) dsu.union(arr[0],arr[i]);
      }
      const roots=new Set([...set].map(i=>dsu.find(i)));
      if(roots.size>=3){ service.add(k); changed=true; }
    }
  }
  // merge using non-service contacts
  const dsu=makeDSU(records.length);
  for(const [k,set] of contactMap){
    if(service.has(k)) continue;
    const arr=[...set]; for(let i=1;i<arr.length;i++) dsu.union(arr[0],arr[i]);
  }
  const groups=new Map();
  records.forEach((r,i)=>{const root=dsu.find(i); if(!groups.has(root)) groups.set(root,[]); groups.get(root).push(r);});
  const clients=[];
  for(const arr of groups.values()){
    const phones=uniq(arr.flatMap(r=>r.phones).filter(p=>!service.has('p:'+p))).sort();
    const emails=uniq(arr.flatMap(r=>r.emails).filter(e=>!service.has('e:'+e))).sort();
    const freshest=arr.reduce((a,b)=> new Date(b.date)>new Date(a.date)?b:a, arr[0]);
    const amount=arr.reduce((s,r)=>s+r.amount,0);
    const sources=uniq(arr.map(r=>r.source)).sort();
    clients.push({name:freshest.name,phones,emails,amount,sources});
  }
  clients.sort((a,b)=>a.name.localeCompare(b.name,'ru'));
  const out={clients,stats:{crm_fetched:crm.length,erp_fetched:erp.length,records_dropped:dropped,duplicates_merged:records.length-clients.length,unique_clients:clients.length}};
  console.log(JSON.stringify(out,null,2));
  console.log('SERVICE', [...service].sort().join(', '));
  console.log('VALID_RECORDS', records.length);
})().catch(e=>{console.error(e);process.exit(1)});
