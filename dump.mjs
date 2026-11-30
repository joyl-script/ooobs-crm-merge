const TOKEN='ooobs-task-2026';
const BASE='https://test.ooobs.ru/api/v3';
async function getAll(kind){
  let page=1, all=[], meta=null;
  while(true){
    const r=await fetch(`${BASE}/${kind}?page=${page}`,{headers:{'X-Auth-Token':TOKEN}});
    if(!r.ok) throw new Error(kind+' '+r.status+' '+await r.text());
    const j=await r.json();
    meta=j;
    all.push(...(j.items||[]));
    if(page>=(j.total_pages||1)) break;
    page++;
  }
  return {items:all, total:meta.total, total_pages:meta.total_pages};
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
(async()=>{
  const crm=await getAll('crm');
  const erp=await getAll('erp');
  console.log(JSON.stringify({crm_total:crm.total,crm_pages:crm.total_pages,crm_items:crm.items.length,erp_total:erp.total,erp_pages:erp.total_pages,erp_items:erp.items.length},null,2));
  console.log('CRM RAW');
  for(const x of crm.items) console.log(JSON.stringify(x));
  console.log('ERP RAW');
  for(const x of erp.items) console.log(JSON.stringify(x));
})().catch(e=>{console.error(e);process.exit(1)});
