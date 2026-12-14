import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { db, doc, getDoc, setDoc } from '../lib/ownstore';
import { balances, exitPayment, jobSummary, r2 } from '../lib/gitukuMath';

const OTHER = { expense: 'Other business cost (rent, tools, fuel)', interest: 'Account interest', capital: 'Capital added', payout: 'Money paid out to a partner' };
const money = (n) => `KES ${Number(n || 0).toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const today = () => new Date().toISOString().slice(0, 10);
const box = { border: '1px solid #dfe3e8', borderRadius: 8, padding: 16, background: '#fff', marginBottom: 16 };
const field = { padding: '8px 10px', border: '1px solid #cfd6d1', borderRadius: 6, font: 'inherit', width: '100%', boxSizing: 'border-box' };
const th = { textAlign: 'left', padding: '8px 10px', borderBottom: '1px solid #dfe3e8', fontWeight: 600 };
const td = { padding: '8px 10px', borderBottom: '1px solid #eef0f2', overflowWrap: 'anywhere' };
const R = { textAlign: 'right' };
const btn = { padding: '8px 14px', border: '1px solid #3a2a78', borderRadius: 6, background: '#fff', color: '#3a2a78', font: 'inherit', cursor: 'pointer' };
const grid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(190px,1fr))', gap: 12 };
const note = { color: '#555' };

const DOCS = [['partnership', 'Partnership Agreement (Word)', 'Partnership_Agreement_Gitukus_Furniture_and_Woodwork.docx'], ['termination', 'Termination Agreement (Word)', 'Termination_Agreement_Gitukus_Furniture_and_Woodwork.docx']];

export default function GitukuFurniture() {
  const [data, setData] = useState(null);
  const [tab, setTab] = useState('jobs');
  const [openJob, setOpenJob] = useState('');
  const [error, setError] = useState('');
  const [denied, setDenied] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exitWho, setExitWho] = useState('James');
  const [newJob, setNewJob] = useState({ customer: '', item: '', price: '' });
  const [pay, setPay] = useState({ amount: '', date: today() });
  const [mat, setMat] = useState({ material: '', amount: '', date: today() });
  const [other, setOther] = useState({ type: 'expense', date: today(), amount: '', partner: 'James', note: '' });
  const [docs, setDocs] = useState(null);
  const [pm, setPm] = useState({ partner: 'James', type: 'capital', date: today(), amount: '', note: '', target: '' });

  const ref = useMemo(() => doc(db, 'gituku_business', 'ledger'), []);
  const load = useCallback(async () => {
    try {
      const snap = await getDoc(ref);
      const d = snap.exists() ? snap.data() : {};
      setData({ entries: d.entries || [], jobs: d.jobs || [] });
    } catch (e) { if (e.code === 'permission-denied' || e.status === 403 || e.status === 401) setDenied(true); else setError(e.message || 'Could not load the records.'); setData({ entries: [], jobs: [] }); }
  }, [ref]);
  useEffect(() => { load(); }, [load]);

  const save = async (next) => {
    setSaving(true); setError('');
    try { await setDoc(ref, { ...next, updatedAt: new Date().toISOString() }); setData(next); return true; }
    catch (e) { setError(e.message || 'Could not save.'); return false; } finally { setSaving(false); }
  };
  const uid = () => `${Date.now()}${Math.floor(Math.random() * 1000)}`;

  const addJob = async (event) => {
    event.preventDefault();
    const price = r2(newJob.price);
    if (!newJob.customer.trim() || !newJob.item.trim()) return setError('Enter the customer and the item.');
    if (!(price > 0)) return setError('Enter the price you charged.');
    const job = { id: uid(), customer: newJob.customer.trim(), item: newJob.item.trim(), price, created: today() };
    if (await save({ ...data, jobs: [...data.jobs, job] })) { setNewJob({ customer: '', item: '', price: '' }); setOpenJob(job.id); }
  };
  const addEntry = async (entry) => save({ ...data, entries: [...data.entries, { id: uid(), ...entry }] });
  const addPay = async (event) => {
    event.preventDefault(); const amount = r2(pay.amount);
    if (!(amount > 0)) return setError('Enter the amount the customer paid.');
    if (await addEntry({ type: 'payment', jobId: openJob, date: pay.date, amount })) setPay({ ...pay, amount: '' });
  };
  const addMat = async (event) => {
    event.preventDefault(); const amount = r2(mat.amount);
    if (!mat.material.trim()) return setError('Enter what was bought, for example Timber.');
    if (!(amount > 0)) return setError('Enter what it cost.');
    if (await addEntry({ type: 'material', jobId: openJob, date: mat.date, amount, material: mat.material.trim() })) setMat({ ...mat, material: '', amount: '' });
  };
  const addOther = async (event) => {
    event.preventDefault(); const amount = r2(other.amount);
    if (!(amount > 0)) return setError('Enter an amount above zero.');
    if (await addEntry({ type: other.type, date: other.date, amount, partner: ['capital', 'payout'].includes(other.type) ? other.partner : '', note: other.note.trim() })) setOther({ ...other, amount: '', note: '' });
  };
  const addPartner = async (event) => {
    event.preventDefault(); const amount = r2(pm.amount);
    if (!(amount > 0)) return setError('Enter an amount above zero.');
    const kind = pm.type === 'capret' ? 'payout' : pm.type;
    const forKey = pm.type === 'capret' ? 'capital' : pm.type === 'payout' ? (pm.target || 'profit') : undefined;
    if (await addEntry({ type: kind, date: pm.date, amount, partner: pm.partner, note: pm.note.trim(), ...(forKey ? { for: forKey } : {}) })) setPm({ ...pm, amount: '', note: '' });
  };
  const removeEntry = async (id) => { if (window.confirm('Delete this entry? It changes the statements.')) await save({ ...data, entries: data.entries.filter((e) => e.id !== id) }); };
  const removeJob = async (id) => { if (window.confirm('Delete this job and all its payments and materials?')) { setOpenJob(''); await save({ jobs: data.jobs.filter((j) => j.id !== id), entries: data.entries.filter((e) => e.jobId !== id) }); } };

  useEffect(() => {
    if (tab !== 'documents' || docs) return;
    getDoc(doc(db, 'gituku_business', 'documents')).then((s) => setDocs(s.exists() ? s.data() : {})).catch(() => setDocs({}));
  }, [tab, docs]);
  const download = (key, name) => {
    const bytes = Uint8Array.from(atob(docs[key]), (c) => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }));
    const a = document.createElement('a'); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url);
  };

  const printWeek = (w) => {
    const win = window.open('', '_blank'); if (!win) return setError('Allow pop-ups to print the statement.');
    const m = (v) => money(v); const wk = (e) => e.date >= w.start && e.date <= w.end;
    const jn = (id) => { const j = jobs.find((x) => x.id === id); return j ? `${j.customer} - ${j.item}` : ''; };
    const rows = (type, label) => entries.filter((e) => e.type === type && wk(e)).sort((a, c) => a.date.localeCompare(c.date)).map((e) => `<tr><td>${e.date}</td><td>${label}</td><td>${[jn(e.jobId), e.material, e.partner, e.note].filter(Boolean).join(' - ')}</td><td class="r">${m(e.amount)}</td></tr>`).join('');
    const body = rows('payment', 'Customer payment') + rows('material', 'Material') + rows('expense', 'Expense') + rows('interest', 'Interest') + rows('capital', 'Capital deposit') + rows('payout', 'Payout');
    const line = (k, v, strong) => `<tr><td${strong ? ' class="b"' : ''}>${k}</td><td class="r${strong ? ' b' : ''}">${m(v)}</td></tr>`;
    win.document.write(`<!doctype html><html><head><title>Weekly statement ${w.start}</title><style>body{font-family:Arial,sans-serif;margin:32px;color:#111}h1{font-size:20px;margin:0}h2{font-size:15px;margin:22px 0 6px}table{width:100%;border-collapse:collapse}td,th{border-bottom:1px solid #dfe3e8;padding:6px 4px;text-align:left;font-size:13px}.r{text-align:right}.b{font-weight:700}p{font-size:12px;color:#555}</style></head><body><h1>Gituku's Furniture &amp; Woodwork</h1><p>Weekly statement, ${w.start} to ${w.end} (Monday to Sunday). Amounts in KES.</p>
<h2>Summary</h2><table>${line('Received from customers', w.received)}${line('Materials', w.materials)}${line('Other costs', w.otherCosts)}${w.carriedIn > 0 ? line('Loss brought forward', w.carriedIn) : ''}${line('Profit', w.profit, true)}${line('Savings (30%)', w.savings)}${line('Share for partners (70%)', w.distributable)}${line('James Gituku (35%)', w.james, true)}${line('Dennis Gituku (65%)', w.dennis, true)}</table>
<h2>Transactions this week</h2>${body ? `<table><tr><th>Date</th><th>Type</th><th>Details</th><th class="r">Amount</th></tr>${body}</table>` : '<p>No transactions recorded.</p>'}
<p>Prepared ${today()}. Signed: James ____________________  Dennis ____________________</p><script>window.onload=function(){window.print()}</script></body></html>`);
    win.document.close();
  };

  if (denied) return <section style={{ maxWidth: 560, margin: '60px auto', padding: 16 }}><h1>No access</h1><p>This section is private to the business partners.</p><Link to="/" style={{ color: '#3a2a78' }}>Back to the app</Link></section>;
  if (!data) return <section style={{ padding: 24 }}><p>Loading records...</p></section>;

  const { entries, jobs } = data;
  const b = balances(entries, jobs);
  const ex = exitPayment(exitWho, b);
  const job = jobs.find((j) => j.id === openJob);
  const js = job ? jobSummary(job, entries) : null;
  const tabs = [['jobs', 'Jobs'], ['weekly', 'Weekly statements'], ['earnings', 'What each partner earns'], ['partner', 'Partner money'], ['other', 'Other records'], ['summary', 'Summary'], ['exit', 'Exit calculator'], ['documents', 'Agreements']];
  const Row = ({ k, v, strong }) => <tr><td style={{ ...td, fontWeight: strong ? 700 : 400 }}>{k}</td><td style={{ ...td, ...R, fontWeight: strong ? 700 : 400 }}>{v}</td></tr>;
  const Head = ({ cols }) => <thead><tr>{cols.map((h, i) => <th key={h} style={{ ...th, ...(i ? R : {}) }}>{h}</th>)}</tr></thead>;
  const jobEntries = (type) => entries.filter((e) => e.jobId === openJob && e.type === type).sort((a, c) => a.date.localeCompare(c.date));

  return <section style={{ maxWidth: 1000, margin: '0 auto', padding: '24px 16px' }}>
    <Link to="/" style={{ color: '#3a2a78' }}>Back to the app</Link>
    <h1 style={{ margin: '12px 0 4px' }}>Gituku's Furniture &amp; Woodwork</h1>
    <p style={{ marginTop: 0, ...note }}>Savings 30%, then 35% James and 65% Dennis of the rest. Interest shared 50/50 each month.</p>
    {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}
    <div role="tablist" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '12px 0 16px' }}>
      {tabs.map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => { setTab(id); setError(''); }} style={{ ...btn, background: tab === id ? '#3a2a78' : '#fff', color: tab === id ? '#fff' : '#3a2a78' }}>{label}</button>)}
    </div>

    {tab === 'jobs' && !job && <>
      <form onSubmit={addJob} style={box}><h2 style={{ marginTop: 0 }}>New job</h2>
        <div style={grid}>
          <label>Customer<input style={field} value={newJob.customer} onChange={(e) => setNewJob({ ...newJob, customer: e.target.value })} placeholder="e.g. Mwangi" /></label>
          <label>Item or piece work<input style={field} value={newJob.item} onChange={(e) => setNewJob({ ...newJob, item: e.target.value })} placeholder="e.g. Dining table" /></label>
          <label>Price charged (KES)<input style={field} type="number" min="0" step="0.01" value={newJob.price} onChange={(e) => setNewJob({ ...newJob, price: e.target.value })} /></label>
        </div>
        <p style={note}>After saving, open the job to record what the customer pays and the materials you buy for it.</p>
        <button type="submit" style={btn} disabled={saving}>{saving ? 'Saving...' : 'Save job'}</button></form>
      <div style={{ ...box, overflowX: 'auto' }}><h2 style={{ marginTop: 0 }}>All jobs</h2>
        {jobs.length === 0 ? <p>No jobs yet.</p> : <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 700 }}><Head cols={['Job', 'Price', 'Paid', 'Balance', 'Materials', 'Profit or loss', 'Status']} /><tbody>
          {[...jobs].reverse().map((j) => { const s = jobSummary(j, entries); return <tr key={j.id} onClick={() => setOpenJob(j.id)} style={{ cursor: 'pointer' }}>
            <td style={td}><button type="button" onClick={() => setOpenJob(j.id)} style={{ ...btn, border: 'none', padding: 0, textAlign: 'left' }}>{j.customer} - {j.item}</button></td>
            <td style={{ ...td, ...R }}>{money(s.price)}</td><td style={{ ...td, ...R }}>{money(s.paid)}</td><td style={{ ...td, ...R }}>{money(s.balance)}</td><td style={{ ...td, ...R }}>{money(s.cost)}</td>
            <td style={{ ...td, ...R }}>{money(s.expected)} ({s.margin}%)</td><td style={{ ...td, ...R }}>{s.status}</td></tr>; })}</tbody></table>}</div></>}

    {tab === 'jobs' && job && <>
      <button type="button" style={btn} onClick={() => setOpenJob('')}>Back to all jobs</button>
      <div style={{ ...box, marginTop: 12 }}><h2 style={{ marginTop: 0 }}>{job.customer} - {job.item}</h2>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}><tbody>
          <Row k="Price charged" v={money(js.price)} /><Row k="Paid so far" v={money(js.paid)} /><Row k="Balance the customer still owes" v={money(js.balance)} />
          <Row k="Materials bought for this job" v={money(js.cost)} />
          <Row k={js.expected >= 0 ? 'Profit on this job (price less materials)' : 'Loss on this job (price less materials)'} v={`${money(js.expected)}  (${js.margin}% of the price)`} strong />
          <Row k="Profit counted in weekly statements so far" v={money(js.realised)} /></tbody></table>
        <p style={note}>Profit is counted as the customer pays: once the money collected is more than the materials, the extra is profit. When the price is paid in full, the final profit or loss is counted.</p>
        <button type="button" style={{ ...btn, padding: '4px 10px' }} onClick={() => removeJob(job.id)}>Delete job</button></div>
      <div style={box}><h3 style={{ marginTop: 0 }}>Customer payment (deposit, instalment or full amount)</h3>
        <form onSubmit={addPay} style={grid}>
          <label>Amount paid (KES)<input style={field} type="number" min="0" step="0.01" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} /></label>
          <label>Date<input style={field} type="date" value={pay.date} onChange={(e) => setPay({ ...pay, date: e.target.value })} /></label>
          <label>&nbsp;<button type="submit" style={{ ...btn, width: '100%' }} disabled={saving}>Add payment</button></label></form>
        <p style={note}>Deposit it in the joint Etica account first, then record it here.</p>
        {jobEntries('payment').length > 0 && <table style={{ width: '100%', borderCollapse: 'collapse' }}><tbody>{jobEntries('payment').map((e) => <tr key={e.id}><td style={td}>{e.date}</td><td style={{ ...td, ...R }}>{money(e.amount)}</td><td style={{ ...td, ...R }}><button type="button" style={{ ...btn, padding: '2px 8px' }} onClick={() => removeEntry(e.id)}>Delete</button></td></tr>)}</tbody></table>}</div>
      <div style={box}><h3 style={{ marginTop: 0 }}>Materials bought for this job</h3>
        <form onSubmit={addMat} style={grid}>
          <label>Material<input style={field} value={mat.material} onChange={(e) => setMat({ ...mat, material: e.target.value })} placeholder="e.g. Timber" /></label>
          <label>Cost (KES)<input style={field} type="number" min="0" step="0.01" value={mat.amount} onChange={(e) => setMat({ ...mat, amount: e.target.value })} /></label>
          <label>Date<input style={field} type="date" value={mat.date} onChange={(e) => setMat({ ...mat, date: e.target.value })} /></label>
          <label>&nbsp;<button type="submit" style={{ ...btn, width: '100%' }} disabled={saving}>Add material</button></label></form>
        {jobEntries('material').length > 0 && <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 8 }}><Head cols={['Material', 'Cost', ' ']} /><tbody>{jobEntries('material').map((e) => <tr key={e.id}><td style={td}>{e.material} <span style={note}>({e.date})</span></td><td style={{ ...td, ...R }}>{money(e.amount)}</td><td style={{ ...td, ...R }}><button type="button" style={{ ...btn, padding: '2px 8px' }} onClick={() => removeEntry(e.id)}>Delete</button></td></tr>)}</tbody></table>}</div></>}

    {tab === 'weekly' && <div style={{ ...box, overflowX: 'auto' }}><h2 style={{ marginTop: 0 }}>Weekly statements (Monday to Sunday)</h2>
      {b.weeks.length === 0 ? <p>No payments or costs recorded yet.</p> : <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 900 }}><Head cols={['Week', 'Received', 'Materials', 'Other costs', 'Profit', 'Savings 30%', 'Share 70%', 'James 35%', 'Dennis 65%', ' ']} /><tbody>
        {[...b.weeks].reverse().map((w) => <tr key={w.start}><td style={td}>{w.start} to {w.end}{w.carriedIn > 0 ? ` (loss brought forward ${money(w.carriedIn)})` : ''}</td>{[w.received, w.materials, w.otherCosts, w.profit, w.savings, w.distributable, w.james, w.dennis].map((v, i) => <td key={i} style={{ ...td, ...R }}>{money(v)}</td>)}<td style={td}><button type="button" style={{ ...btn, padding: '2px 8px' }} onClick={() => printWeek(w)}>Print / PDF</button></td></tr>)}</tbody></table>}
      <p style={{ ...note, marginBottom: 0 }}>Profit is each job's profit counted that week (see Jobs) less other business costs. A loss is carried forward and cleared by later profit before any savings or sharing. Use your browser's Print to keep a copy.</p></div>}

    {tab === 'earnings' && <>
      <div style={{ ...box, overflowX: 'auto' }}><h2 style={{ marginTop: 0 }}>Earnings per week</h2>
        {b.weeks.length === 0 ? <p>Nothing yet.</p> : <table style={{ width: '100%', borderCollapse: 'collapse' }}><Head cols={['Week', 'James Gituku', 'Dennis Gituku']} /><tbody>{[...b.weeks].reverse().map((w) => <tr key={w.start}><td style={td}>{w.start} to {w.end}</td><td style={{ ...td, ...R }}>{money(w.james)}</td><td style={{ ...td, ...R }}>{money(w.dennis)}</td></tr>)}</tbody></table>}</div>
      <div style={{ ...box, overflowX: 'auto' }}><h2 style={{ marginTop: 0 }}>Earnings per month (profit share plus interest)</h2>
        {b.months.length === 0 ? <p>Nothing yet.</p> : <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 640 }}><Head cols={['Month', 'James profit', 'James interest', 'James total', 'Dennis profit', 'Dennis interest', 'Dennis total']} /><tbody>{[...b.months].reverse().map((m) => <tr key={m.month}><td style={td}>{m.month}</td>{[m.profitJames, m.intJames, m.james, m.profitDennis, m.intDennis, m.dennis].map((v, i) => <td key={i} style={{ ...td, ...R, fontWeight: i % 3 === 2 ? 700 : 400 }}>{money(v)}</td>)}</tr>)}</tbody></table>}
        <p style={{ ...note, marginBottom: 0 }}>A week counts in the month it starts. Interest is shared 50/50 and is not part of the 30% savings.</p></div></>}

    {tab === 'partner' && <>
      <form onSubmit={addPartner} style={box}><h2 style={{ marginTop: 0 }}>Record partner money</h2>
        <p style={note}>Use this whenever a partner puts capital into the Etica account or money is paid out to a partner. Any date, as often as needed.</p>
        <div style={grid}>
          <label>Partner<select style={field} value={pm.partner} onChange={(e) => setPm({ ...pm, partner: e.target.value })}><option>James</option><option>Dennis</option></select></label>
          <label>What happened<select style={field} value={pm.type} onChange={(e) => setPm({ ...pm, type: e.target.value })}><option value="capital">Capital deposited into the account</option><option value="payout">Profit or interest paid out to the partner</option><option value="capret">Capital handed back to the partner</option></select></label>
          {pm.type === 'payout' && <label>Which profit is this for?<select style={field} value={pm.target} onChange={(e) => setPm({ ...pm, target: e.target.value })}><option value="">Not linked to a week</option>{b.rows.map((r) => <option key={r.key} value={r.key}>{r.label} (kept: {money(r[pm.partner].kept)})</option>)}</select></label>}
          <label>Date<input style={field} type="date" value={pm.date} onChange={(e) => setPm({ ...pm, date: e.target.value })} /></label>
          <label>Amount (KES)<input style={field} type="number" min="0" step="0.01" value={pm.amount} onChange={(e) => setPm({ ...pm, amount: e.target.value })} /></label>
          <label>Note (optional)<input style={field} value={pm.note} onChange={(e) => setPm({ ...pm, note: e.target.value })} /></label></div>
        <button type="submit" style={{ ...btn, marginTop: 10 }} disabled={saving}>{saving ? 'Saving...' : 'Save'}</button></form>
      <div style={{ ...box, overflowX: 'auto' }}><h2 style={{ marginTop: 0 }}>Where each partner stands</h2>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 460 }}><Head cols={['', 'James Gituku', 'Dennis Gituku']} /><tbody>
          <tr><td style={td}>Capital deposited</td><td style={{ ...td, ...R }}>{money(b.deposited.James)}</td><td style={{ ...td, ...R }}>{money(b.deposited.Dennis)}</td></tr>
          <tr><td style={td}>Capital handed back</td><td style={{ ...td, ...R }}>{money(b.capitalOut.James)}</td><td style={{ ...td, ...R }}>{money(b.capitalOut.Dennis)}</td></tr>
          <tr><td style={td}>Capital still in the account</td><td style={{ ...td, ...R }}>{money(b.capital.James)}</td><td style={{ ...td, ...R }}>{money(b.capital.Dennis)}</td></tr>
          <tr><td style={td}>Profit and interest earned</td><td style={{ ...td, ...R }}>{money(b.earned.James)}</td><td style={{ ...td, ...R }}>{money(b.earned.Dennis)}</td></tr>
          <tr><td style={td}>Paid out so far</td><td style={{ ...td, ...R }}>{money(b.paid.James)}</td><td style={{ ...td, ...R }}>{money(b.paid.Dennis)}</td></tr>
          <tr><td style={{ ...td, fontWeight: 700 }}>Profit kept in the joint account (earned, not paid out)</td><td style={{ ...td, ...R, fontWeight: 700 }}>{money(b.owed.James)}</td><td style={{ ...td, ...R, fontWeight: 700 }}>{money(b.owed.Dennis)}</td></tr></tbody></table>
        <p style={{ marginBottom: 0 }}><strong>Expected balance in the Etica account: {money(b.expectedAccount)}</strong></p>
        <p style={note}>Capital + customer payments + interest - materials - expenses - payouts. Compare this with the real Etica balance; any difference means something was not recorded.</p></div>
      <div style={{ ...box, overflowX: 'auto' }}><h2 style={{ marginTop: 0 }}>Profit paid out and kept, week by week</h2>
        <p style={note}>Each partner's share, how much has been paid to them, and how much they chose to leave in the joint account.</p>
        {b.rows.length === 0 ? <p>No profit yet.</p> : <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 720 }}><Head cols={['Period', 'James share', 'James paid', 'James kept', 'Dennis share', 'Dennis paid', 'Dennis kept']} /><tbody>
          {b.rows.map((r) => <tr key={r.key}><td style={td}>{r.label}</td>{['James', 'Dennis'].flatMap((p) => [r[p].share, r[p].paid, r[p].kept]).map((v, i) => <td key={i} style={{ ...td, ...R }}>{money(v)}</td>)}</tr>)}
          <tr><td style={{ ...td, fontWeight: 700 }}>Not linked to a week</td><td style={td} /><td style={{ ...td, ...R }}>{money(b.unlinked.James)}</td><td style={td} /><td style={td} /><td style={{ ...td, ...R }}>{money(b.unlinked.Dennis)}</td><td style={td} /></tr></tbody></table>}</div>
      <div style={{ ...box, overflowX: 'auto' }}><h2 style={{ marginTop: 0 }}>Profit by job and partner</h2>
        <p style={note}>Each job's profit so far, before shared costs and the 30 percent savings are taken. Partner figures are their 70 percent share, and the paid column follows what was paid for the weeks the job earned in.</p>
        {jobs.length === 0 ? <p>No jobs yet.</p> : <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 720 }}><Head cols={['Job', 'Profit', 'James share', 'James paid', 'Dennis share', 'Dennis paid']} /><tbody>
          {jobs.map((j) => { const o = b.jobShares[j.id] || { profit: 0, James: { share: 0, paid: 0 }, Dennis: { share: 0, paid: 0 } }; return <tr key={j.id}><td style={td}>{j.customer} - {j.item}</td>{[o.profit, o.James.share, o.James.paid, o.Dennis.share, o.Dennis.paid].map((v, i) => <td key={i} style={{ ...td, ...R }}>{money(v)}</td>)}</tr>; })}</tbody></table>}</div>
      <div style={{ ...box, overflowX: 'auto' }}><h2 style={{ marginTop: 0 }}>Capital and payout history</h2>
        {entries.filter((e) => ['capital', 'payout'].includes(e.type)).length === 0 ? <p>Nothing recorded yet.</p> : <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 560 }}><Head cols={['Date', 'Partner', 'Type', 'Note', 'Amount', ' ']} /><tbody>
          {entries.filter((e) => ['capital', 'payout'].includes(e.type)).sort((a, c) => c.date.localeCompare(a.date)).map((e) => <tr key={e.id}><td style={td}>{e.date}</td><td style={td}>{e.partner}</td><td style={td}>{e.type === 'capital' ? 'Capital deposited' : e.for === 'capital' ? 'Capital handed back' : 'Profit paid out' + (e.for && e.for !== 'profit' ? ' (' + e.for.replace('week:', 'week of ').replace('interest:', 'interest ') + ')' : '')}</td><td style={td}>{e.note}</td><td style={{ ...td, ...R }}>{money(e.amount)}</td><td style={td}><button type="button" style={{ ...btn, padding: '2px 8px' }} onClick={() => removeEntry(e.id)}>Delete</button></td></tr>)}</tbody></table>}</div></>}

    {tab === 'other' && <>
      <form onSubmit={addOther} style={box}><h2 style={{ marginTop: 0 }}>Add a record</h2>
        <div style={grid}>
          <label>Type<select style={field} value={other.type} onChange={(e) => setOther({ ...other, type: e.target.value })}>{Object.entries(OTHER).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label>Date<input style={field} type="date" value={other.date} onChange={(e) => setOther({ ...other, date: e.target.value })} /></label>
          <label>Amount (KES)<input style={field} type="number" min="0" step="0.01" value={other.amount} onChange={(e) => setOther({ ...other, amount: e.target.value })} /></label>
          {['capital', 'payout'].includes(other.type) && <label>Partner<select style={field} value={other.partner} onChange={(e) => setOther({ ...other, partner: e.target.value })}><option>James</option><option>Dennis</option></select></label>}
          <label>Note (optional)<input style={field} value={other.note} onChange={(e) => setOther({ ...other, note: e.target.value })} /></label></div>
        <p style={note}>Materials and customer payments are recorded inside each job, not here.</p>
        <button type="submit" style={btn} disabled={saving}>{saving ? 'Saving...' : 'Save record'}</button></form>
      <div style={{ ...box, overflowX: 'auto' }}><h2 style={{ marginTop: 0 }}>Records</h2>
        {entries.filter((e) => OTHER[e.type]).length === 0 ? <p>No records yet.</p> : <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 520 }}><Head cols={['Date', 'Type', 'Details', 'Amount', ' ']} /><tbody>
          {entries.filter((e) => OTHER[e.type]).sort((a, c) => c.date.localeCompare(a.date)).map((e) => <tr key={e.id}><td style={td}>{e.date}</td><td style={td}>{OTHER[e.type]}</td><td style={td}>{[e.partner, e.note].filter(Boolean).join(' - ')}</td><td style={{ ...td, ...R }}>{money(e.amount)}</td><td style={td}><button type="button" style={{ ...btn, padding: '2px 8px' }} onClick={() => removeEntry(e.id)}>Delete</button></td></tr>)}</tbody></table>}</div>
      {b.interest.length > 0 && <div style={{ ...box, overflowX: 'auto' }}><h2 style={{ marginTop: 0 }}>Monthly interest, shared 50/50</h2><table style={{ width: '100%', borderCollapse: 'collapse' }}><Head cols={['Month', 'Interest', 'James 50%', 'Dennis 50%']} /><tbody>{b.interest.map((i) => <tr key={i.month}><td style={td}>{i.month}</td><td style={{ ...td, ...R }}>{money(i.total)}</td><td style={{ ...td, ...R }}>{money(i.james)}</td><td style={{ ...td, ...R }}>{money(i.dennis)}</td></tr>)}</tbody></table></div>}</>}

    {tab === 'summary' && <>
      <div style={box}><h2 style={{ marginTop: 0 }}>Position to date</h2><table style={{ width: '100%', borderCollapse: 'collapse' }}><tbody>
        <Row k="Capital added (James)" v={money(b.capital.James)} /><Row k="Capital added (Dennis)" v={money(b.capital.Dennis)} />
        <Row k="Customer money received" v={money(b.received)} /><Row k="Materials and other costs" v={money(b.spent)} />
        <Row k="Interest earned" v={money(b.intTotal)} /><Row k="Paid out to partners" v={money(b.paid.James + b.paid.Dennis)} />
        <Row k="Expected balance in the Etica account" v={money(b.expectedAccount)} strong /></tbody></table>
        <p style={{ ...note, marginBottom: 0 }}>Compare with the real Etica statement. A difference means an entry is missing or wrong.</p></div>
      <div style={box}><h2 style={{ marginTop: 0 }}>Savings and what each partner is owed</h2><table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <Head cols={[' ', 'James Gituku', 'Dennis Gituku']} /><tbody>
        <tr><td style={td}>Share of savings reserve (total {money(b.savings)})</td><td style={{ ...td, ...R }}>{money(b.savingsShare.James)}</td><td style={{ ...td, ...R }}>{money(b.savingsShare.Dennis)}</td></tr>
        <tr><td style={td}>Profit and interest earned</td><td style={{ ...td, ...R }}>{money(b.earned.James)}</td><td style={{ ...td, ...R }}>{money(b.earned.Dennis)}</td></tr>
        <tr><td style={td}>Already paid out</td><td style={{ ...td, ...R }}>{money(b.paid.James)}</td><td style={{ ...td, ...R }}>{money(b.paid.Dennis)}</td></tr>
        <tr><td style={{ ...td, fontWeight: 700 }}>Still owed</td><td style={{ ...td, ...R, fontWeight: 700 }}>{money(b.owed.James)}</td><td style={{ ...td, ...R, fontWeight: 700 }}>{money(b.owed.Dennis)}</td></tr></tbody></table></div></>}

    {tab === 'exit' && <div style={box}><h2 style={{ marginTop: 0 }}>Exit calculator</h2>
      <p>A partner who leaves gives three months' notice and receives 10% of his Share, paid three months after the Termination Agreement is signed. Share = capital not yet returned + share of the savings reserve + profit and interest owed but unpaid.</p>
      <label>Partner leaving<select style={{ ...field, maxWidth: 240 }} value={exitWho} onChange={(e) => setExitWho(e.target.value)}><option>James</option><option>Dennis</option></select></label>
      <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 12 }}><tbody>
        <Row k="Capital not yet returned" v={money(ex.capital)} /><Row k="Share of savings reserve" v={money(ex.savingsPart)} /><Row k="Profit and interest owed but unpaid" v={money(ex.unpaid)} />
        <Row k="Total Share" v={money(ex.share)} strong /><Row k="Amount payable to the leaving partner (10%)" v={money(ex.payable)} strong /><Row k="Remains with the business (90%)" v={money(ex.forfeited)} /></tbody></table></div>}

    {tab === 'documents' && <div style={box}><h2 style={{ marginTop: 0 }}>Agreements</h2>
      <p style={note}>Word documents. Print, fill in the blanks, and sign.</p>
      {!docs ? <p>Loading...</p> : DOCS.map(([key, label, name]) => <p key={key}><button type="button" style={btn} disabled={!docs[key]} onClick={() => download(key, name)}>{docs[key] ? `Download ${label}` : `${label} - not uploaded yet`}</button></p>)}</div>}
  </section>;
}
