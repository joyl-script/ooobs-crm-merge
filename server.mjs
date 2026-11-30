import http from 'node:http';
import { readFile } from 'node:fs/promises';

const TOKEN = process.env.OOOBS_TOKEN || 'ooobs-task-2026';
const BASE = process.env.OOOBS_BASE || 'https://test.ooobs.ru/api/v3';
const PORT = Number(process.env.PORT || 3000);

const normPhone = (raw) => {
  if (raw == null) return null;
  let d = String(raw).replace(/\D/g, '');
  if (d.length === 11 && d[0] === '8') d = '7' + d.slice(1);
  if (d.length === 11 && d[0] === '7') return '+' + d;
  if (d.length === 10 && d[0] === '9') return '+7' + d;
  return null;
};
const normEmail = (raw) => {
  if (raw == null) return null;
  const e = String(raw).trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null;
};
const uniq = (a) => [...new Set(a)];

async function getAll(kind) {
  const all = [];
  for (let page = 1; ; page++) {
    const r = await fetch(`${BASE}/${kind}?page=${page}`, { headers: { 'X-Auth-Token': TOKEN } });
    if (!r.ok) throw new Error(`${kind} ${r.status} ${await r.text()}`);
    const j = await r.json();
    all.push(...(j.items || []));
    if (page >= (j.total_pages || 1)) return all;
  }
}

function makeDSU(n) {
  const p = Array.from({ length: n }, (_, i) => i);
  const find = (x) => (p[x] === x ? x : (p[x] = find(p[x])));
  const union = (a, b) => { a = find(a); b = find(b); if (a !== b) p[b] = a; };
  return { find, union };
}

async function compute() {
  const [crm, erp] = await Promise.all([getAll('crm'), getAll('erp')]);
  const records = [];
  let dropped = 0;

  for (const x of crm) {
    if (x.status === 'spam') { dropped++; continue; }
    const phone = normPhone(x.phone);
    const email = normEmail(x.email);
    if (!phone && !email) { dropped++; continue; }
    records.push({
      source: 'crm', id: x.id, name: x.name || '',
      phones: phone ? [phone] : [], emails: email ? [email] : [],
      amount: Number(x.amount) || 0, date: x.updated_at || ''
    });
  }
  for (const x of erp) {
    const phones = uniq((x.contacts?.phones || []).map(normPhone).filter(Boolean));
    const emails = uniq((x.contacts?.emails || []).map(normEmail).filter(Boolean));
    if (!phones.length && !emails.length) { dropped++; continue; }
    records.push({
      source: 'erp', id: x.code, name: x.full_name || '',
      phones, emails, amount: Number(x.balance) || 0, date: x.changed || ''
    });
  }

  const contactMap = new Map();
  records.forEach((r, i) => {
    for (const p of r.phones) {
      const k = 'p:' + p;
      if (!contactMap.has(k)) contactMap.set(k, new Set());
      contactMap.get(k).add(i);
    }
    for (const e of r.emails) {
      const k = 'e:' + e;
      if (!contactMap.has(k)) contactMap.set(k, new Set());
      contactMap.get(k).add(i);
    }
  });

  // A shared/service contact is one that links 3+ otherwise unrelated records.
  // Evaluate each candidate with the other service contacts removed; iterate to stability.
  const service = new Set();
  let changed = true;
  while (changed) {
    changed = false;
    for (const [k, set] of contactMap) {
      if (service.has(k) || set.size < 3) continue;
      const dsu = makeDSU(records.length);
      for (const [k2, set2] of contactMap) {
        if (k2 === k || service.has(k2)) continue;
        const arr = [...set2];
        for (let i = 1; i < arr.length; i++) dsu.union(arr[0], arr[i]);
      }
      const roots = new Set([...set].map((i) => dsu.find(i)));
      if (roots.size >= 3) { service.add(k); changed = true; }
    }
  }

  const dsu = makeDSU(records.length);
  for (const [k, set] of contactMap) {
    if (service.has(k)) continue;
    const arr = [...set];
    for (let i = 1; i < arr.length; i++) dsu.union(arr[0], arr[i]);
  }

  const groups = new Map();
  records.forEach((r, i) => {
    const root = dsu.find(i);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(r);
  });

  const clients = [];
  for (const arr of groups.values()) {
    const phones = uniq(arr.flatMap((r) => r.phones).filter((p) => !service.has('p:' + p))).sort();
    const emails = uniq(arr.flatMap((r) => r.emails).filter((e) => !service.has('e:' + e))).sort();
    const freshest = arr.reduce((a, b) => (new Date(b.date) > new Date(a.date) ? b : a), arr[0]);
    clients.push({
      name: freshest.name,
      phones,
      emails,
      amount: arr.reduce((s, r) => s + r.amount, 0),
      sources: uniq(arr.map((r) => r.source)).sort()
    });
  }
  clients.sort((a, b) => a.name.localeCompare(b.name, 'ru'));

  return {
    clients,
    stats: {
      crm_fetched: crm.length,
      erp_fetched: erp.length,
      records_dropped: dropped,
      duplicates_merged: records.length - clients.length,
      unique_clients: clients.length
    }
  };
}

const server = http.createServer(async (req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: true }));
    return;
  }
  if (req.url === '/result' || req.url === '/result/') {
    try {
      const result = await compute();
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(result));
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: String(e) }));
    }
    return;
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end('<h1>CRM + 1C merge</h1><p><a href="/result">/result</a></p>');
});

server.listen(PORT, () => console.log(`listening on ${PORT}`));
