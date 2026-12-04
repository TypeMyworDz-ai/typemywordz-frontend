import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { db, doc, getDoc, setDoc } from '../lib/ownstore';
import { balances, exitPayment, r2 } from '../lib/gitukuMath';

const TYPES = {
  payment: 'Customer payment (money in)', expense: 'Expense (materials, transport, other)', interest: 'Account interest',
  capital: 'Capital added', payout: 'Money paid out to a partner',
};
const money = (n) => `KES ${Number(n || 0).toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const today = () => new Date().toISOString().slice(0, 10);
const box = { border: '1px solid #dfe3e8', borderRadius: 8, padding: 16, background: '#fff', marginBottom: 16 };
const field = { padding: '8px 10px', border: '1px solid #cfd6d1', borderRadius: 6, font: 'inherit', width: '100%', boxSizing: 'border-box' };
const th = { textAlign: 'left', padding: '8px 10px', borderBottom: '1px solid #dfe3e8', fontWeight: 600 };
const td = { padding: '8px 10px', borderBottom: '1px solid #eef0f2', overflowWrap: 'anywhere' };
const btn = { padding: '8px 14px', border: '1px solid #3a2a78', borderRadius: 6, background: '#fff', color: '#3a2a78', font: 'inherit', cursor: 'pointer' };

export default function GitukuFurniture() {
  const [entries, setEntries] = useState(null);
  const [tab, setTab] = useState('summary');
  const [form, setForm] = useState({ type: 'payment', date: today(), amount: '', order: '', note: '', partner: 'James' });
  const [error, setError] = useState('');
  const [denied, setDenied] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exitWho, setExitWho] = useState('James');

  const ref = useMemo(() => doc(db, 'gituku_business', 'ledger'), []);
  const load = useCallback(async () => {
    try {
      const snap = await getDoc(ref);
      setEntries(snap.exists() ? (snap.data().entries || []) : []);
    } catch (e) { if (e.code === 'permission-denied' || e.status === 403 || e.status === 401) setDenied(true); else setError(e.message || 'Could not load the records.'); setEntries([]); }
  }, [ref]);
  useEffect(() => { load(); }, [load]);

  const save = async (next) => {
    setSaving(true); setError('');
    try { await setDoc(ref, { entries: next, updatedAt: new Date().toISOString() }); setEntries(next); }
    catch (e) { setError(e.message || 'Could not save.'); }
    finally { setSaving(false); }
  };
  const add = async (event) => {
    event.preventDefault();
    const amount = r2(form.amount);
    if (!(amount > 0)) return setError('Enter an amount above zero.');
    if (!form.date) return setError('Choose a date.');
    if (['payment', 'expense'].includes(form.type) && !form.order.trim()) return setError('Enter the customer or order name.');
    const entry = { id: `${Date.now()}`, type: form.type, date: form.date, amount, order: form.order.trim(), note: form.note.trim(), partner: ['capital', 'payout'].includes(form.type) ? form.partner : '' };
    await save([...(entries || []), entry]);
    setForm({ ...form, amount: '', order: '', note: '' });
  };
  const remove = async (id) => { if (window.confirm('Delete this entry? This changes every statement.')) await save(entries.filter((e) => e.id !== id)); };

  if (denied) return <section style={{ maxWidth: 560, margin: '60px auto', padding: 16 }}><h1>No access</h1><p>This section is private to the business partners.</p><Link to="/" style={{ color: '#3a2a78' }}>Back to the app</Link></section>;
  if (!entries) return <section style={{ padding: 24 }}><p>Loading records...</p></section>;
  const b = balances(entries);
  const ex = exitPayment(exitWho, b);
  const tabs = [['summary', 'Summary'], ['entries', 'Enter and view records'], ['weekly', 'Weekly statements'], ['interest', 'Monthly interest'], ['exit', 'Exit calculator']];
  const Row = ({ k, v, strong }) => <tr><td style={{ ...td, fontWeight: strong ? 700 : 400 }}>{k}</td><td style={{ ...td, textAlign: 'right', fontWeight: strong ? 700 : 400 }}>{v}</td></tr>;

  return <section style={{ maxWidth: 1000, margin: '0 auto', padding: '24px 16px' }}>
    <Link to="/" style={{ color: '#3a2a78' }}>Back to the app</Link>
    <h1 style={{ margin: '12px 0 4px' }}>Gituku's Furniture &amp; Woodwork</h1>
    <p style={{ marginTop: 0, color: '#555' }}>Business records and money calculations. Savings 30%, then 35% James and 65% Dennis of the rest. Interest shared 50/50 each month.</p>
    {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}
    <div role="tablist" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '12px 0 16px' }}>
      {tabs.map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} style={{ ...btn, background: tab === id ? '#3a2a78' : '#fff', color: tab === id ? '#fff' : '#3a2a78' }}>{label}</button>)}
    </div>

    {tab === 'summary' && <>
      <div style={box}><h2 style={{ marginTop: 0 }}>Position to date</h2><table style={{ width: '100%', borderCollapse: 'collapse' }}><tbody>
        <Row k="Capital added (James)" v={money(b.capital.James)} /><Row k="Capital added (Dennis)" v={money(b.capital.Dennis)} />
        <Row k="Customer money received" v={money(b.received)} /><Row k="Costs and expenses" v={money(b.spent)} />
        <Row k="Interest earned" v={money(b.intTotal)} /><Row k="Paid out to partners" v={money(b.paid.James + b.paid.Dennis)} />
        <Row k="Expected balance in the Etica account" v={money(b.expectedAccount)} strong />
      </tbody></table><p style={{ color: '#555', marginBottom: 0 }}>Compare the expected balance with the real Etica statement. A difference means an entry is missing or wrong.</p></div>
      <div style={box}><h2 style={{ marginTop: 0 }}>Savings and what each partner is owed</h2><table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead><tr><th style={th}> </th><th style={{ ...th, textAlign: 'right' }}>James Gituku</th><th style={{ ...th, textAlign: 'right' }}>Dennis Gituku</th></tr></thead><tbody>
        <tr><td style={td}>Share of savings reserve (total {money(b.savings)})</td><td style={{ ...td, textAlign: 'right' }}>{money(b.savingsShare.James)}</td><td style={{ ...td, textAlign: 'right' }}>{money(b.savingsShare.Dennis)}</td></tr>
        <tr><td style={td}>Profit and interest earned</td><td style={{ ...td, textAlign: 'right' }}>{money(b.earned.James)}</td><td style={{ ...td, textAlign: 'right' }}>{money(b.earned.Dennis)}</td></tr>
        <tr><td style={td}>Already paid out</td><td style={{ ...td, textAlign: 'right' }}>{money(b.paid.James)}</td><td style={{ ...td, textAlign: 'right' }}>{money(b.paid.Dennis)}</td></tr>
        <tr><td style={{ ...td, fontWeight: 700 }}>Still owed</td><td style={{ ...td, textAlign: 'right', fontWeight: 700 }}>{money(b.owed.James)}</td><td style={{ ...td, textAlign: 'right', fontWeight: 700 }}>{money(b.owed.Dennis)}</td></tr></tbody></table></div>
    </>}

    {tab === 'entries' && <>
      <form onSubmit={add} style={box}><h2 style={{ marginTop: 0 }}>Add a record</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 12 }}>
          <label>Type<select style={field} value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>{Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label>Date<input style={field} type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></label>
          <label>Amount (KES)<input style={field} type="number" min="0" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></label>
          {['payment', 'expense'].includes(form.type) && <label>Customer or order<input style={field} value={form.order} onChange={(e) => setForm({ ...form, order: e.target.value })} placeholder="e.g. Mwangi dining table" /></label>}
          {['capital', 'payout'].includes(form.type) && <label>Partner<select style={field} value={form.partner} onChange={(e) => setForm({ ...form, partner: e.target.value })}><option>James</option><option>Dennis</option></select></label>}
          <label>Note (optional)<input style={field} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></label>
        </div>
        <p style={{ color: '#555' }}>Customer money is deposited in the joint account before any purchase. Record it here the same day.</p>
        <button type="submit" style={btn} disabled={saving}>{saving ? 'Saving...' : 'Save record'}</button></form>
      <div style={{ ...box, overflowX: 'auto' }}><h2 style={{ marginTop: 0 }}>All records</h2>
        {entries.length === 0 ? <p>No records yet.</p> : <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 560 }}><thead><tr><th style={th}>Date</th><th style={th}>Type</th><th style={th}>Details</th><th style={{ ...th, textAlign: 'right' }}>Amount</th><th style={th}> </th></tr></thead><tbody>
          {[...entries].sort((a, c) => c.date.localeCompare(a.date)).map((e) => <tr key={e.id}><td style={td}>{e.date}</td><td style={td}>{TYPES[e.type]}</td><td style={td}>{[e.order, e.partner, e.note].filter(Boolean).join(' · ')}</td><td style={{ ...td, textAlign: 'right' }}>{money(e.amount)}</td><td style={td}><button type="button" style={{ ...btn, padding: '4px 10px' }} onClick={() => remove(e.id)}>Delete</button></td></tr>)}</tbody></table>}</div></>}

    {tab === 'weekly' && <div style={{ ...box, overflowX: 'auto' }}><h2 style={{ marginTop: 0 }}>Weekly statements (Monday to Sunday)</h2>
      {b.weeks.length === 0 ? <p>No customer payments or expenses recorded yet.</p> : <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 760 }}><thead><tr>{['Week', 'Received', 'Costs', 'Profit', 'Savings 30%', 'Share 70%', 'James 35%', 'Dennis 65%'].map((h, i) => <th key={h} style={{ ...th, textAlign: i ? 'right' : 'left' }}>{h}</th>)}</tr></thead><tbody>
        {[...b.weeks].reverse().map((w) => <tr key={w.start}><td style={td}>{w.start} to {w.end}{w.carriedIn > 0 ? ` (loss brought forward ${money(w.carriedIn)})` : ''}</td>{[w.received, w.costs, w.profit, w.savings, w.distributable, w.james, w.dennis].map((v, i) => <td key={i} style={{ ...td, textAlign: 'right' }}>{money(v)}</td>)}</tr>)}</tbody></table>}
      <p style={{ color: '#555', marginBottom: 0 }}>A loss in a week is carried forward and cleared by later profit before any savings or sharing. Use your browser's Print to keep a copy of the statement.</p></div>}

    {tab === 'interest' && <div style={{ ...box, overflowX: 'auto' }}><h2 style={{ marginTop: 0 }}>Monthly interest, shared 50/50</h2>
      {b.interest.length === 0 ? <p>No interest recorded. Add the month's interest from the Etica statement as an "Account interest" record.</p> : <table style={{ width: '100%', borderCollapse: 'collapse' }}><thead><tr><th style={th}>Month</th><th style={{ ...th, textAlign: 'right' }}>Interest</th><th style={{ ...th, textAlign: 'right' }}>James 50%</th><th style={{ ...th, textAlign: 'right' }}>Dennis 50%</th></tr></thead><tbody>
        {b.interest.map((i) => <tr key={i.month}><td style={td}>{i.month}</td><td style={{ ...td, textAlign: 'right' }}>{money(i.total)}</td><td style={{ ...td, textAlign: 'right' }}>{money(i.james)}</td><td style={{ ...td, textAlign: 'right' }}>{money(i.dennis)}</td></tr>)}</tbody></table>}</div>}

    {tab === 'exit' && <div style={box}><h2 style={{ marginTop: 0 }}>Exit calculator</h2>
      <p>A partner who leaves gives three months' notice and receives 10% of his Share, paid three months after the Termination Agreement is signed. Share = capital not yet returned + share of the savings reserve + profit and interest owed but unpaid.</p>
      <label>Partner leaving<select style={{ ...field, maxWidth: 240 }} value={exitWho} onChange={(e) => setExitWho(e.target.value)}><option>James</option><option>Dennis</option></select></label>
      <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 12 }}><tbody>
        <Row k="Capital not yet returned" v={money(ex.capital)} /><Row k="Share of savings reserve" v={money(ex.savingsPart)} /><Row k="Profit and interest owed but unpaid" v={money(ex.unpaid)} />
        <Row k="Total Share" v={money(ex.share)} strong /><Row k="Amount payable to the leaving partner (10%)" v={money(ex.payable)} strong /><Row k="Remains with the business (90%)" v={money(ex.forfeited)} /></tbody></table></div>}
  </section>;
}
