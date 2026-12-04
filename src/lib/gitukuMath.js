// Money rules for Gituku's Furniture & Woodwork. All amounts in KES.
export const SAVINGS_RATE = 0.30;
export const JAMES_SHARE = 0.35;
export const EXIT_RATE = 0.10;
export const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

export const weekStart = (iso) => {
  const d = new Date(`${iso}T00:00:00Z`);
  const day = (d.getUTCDay() + 6) % 7; // Monday = 0
  d.setUTCDate(d.getUTCDate() - day);
  return d.toISOString().slice(0, 10);
};
export const weekEnd = (start) => { const d = new Date(`${start}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 6); return d.toISOString().slice(0, 10); };

export const splitProfit = (profit) => {
  const savings = profit > 0 ? r2(profit * SAVINGS_RATE) : 0;
  const distributable = profit > 0 ? r2(profit - savings) : 0;
  const james = r2(distributable * JAMES_SHARE);
  return { savings, distributable, james, dennis: r2(distributable - james) };
};

// Weeks run Monday to Sunday. A loss is carried forward and set against later profit.
export const weeklyStatements = (entries) => {
  const weeks = {};
  entries.forEach((e) => {
    if (!['payment', 'expense'].includes(e.type)) return;
    const k = weekStart(e.date);
    weeks[k] = weeks[k] || { start: k, end: weekEnd(k), received: 0, costs: 0 };
    if (e.type === 'payment') weeks[k].received = r2(weeks[k].received + e.amount);
    else weeks[k].costs = r2(weeks[k].costs + e.amount);
  });
  let carry = 0;
  return Object.values(weeks).sort((a, b) => a.start.localeCompare(b.start)).map((w) => {
    const net = r2(w.received - w.costs);
    const available = r2(net - carry);
    const out = { ...w, net, carriedIn: carry, ...splitProfit(available) };
    out.profit = available;
    carry = available < 0 ? r2(-available) : 0;
    out.carriedOut = carry;
    return out;
  });
};

export const monthlyInterest = (entries) => {
  const m = {};
  entries.filter((e) => e.type === 'interest').forEach((e) => { const k = e.date.slice(0, 7); m[k] = r2((m[k] || 0) + e.amount); });
  return Object.keys(m).sort().map((month) => ({ month, total: m[month], james: r2(m[month] / 2), dennis: r2(m[month] - r2(m[month] / 2)) }));
};

export const balances = (entries) => {
  const weeks = weeklyStatements(entries);
  const interest = monthlyInterest(entries);
  const sum = (arr, f) => r2(arr.reduce((a, x) => a + f(x), 0));
  const capital = { James: 0, Dennis: 0 }; const paid = { James: 0, Dennis: 0 };
  entries.forEach((e) => {
    if (e.type === 'capital' && capital[e.partner] !== undefined) capital[e.partner] = r2(capital[e.partner] + e.amount);
    if (e.type === 'payout' && paid[e.partner] !== undefined) paid[e.partner] = r2(paid[e.partner] + e.amount);
  });
  const savings = sum(weeks, (w) => w.savings);
  const savingsJames = r2(savings * JAMES_SHARE);
  const earned = { James: sum(weeks, (w) => w.james) + sum(interest, (i) => i.james), Dennis: sum(weeks, (w) => w.dennis) + sum(interest, (i) => i.dennis) };
  const owed = { James: r2(earned.James - paid.James), Dennis: r2(earned.Dennis - paid.Dennis) };
  const received = sum(entries.filter((e) => e.type === 'payment'), (e) => e.amount);
  const spent = sum(entries.filter((e) => e.type === 'expense'), (e) => e.amount);
  const intTotal = sum(entries.filter((e) => e.type === 'interest'), (e) => e.amount);
  const capTotal = r2(capital.James + capital.Dennis);
  const paidTotal = r2(paid.James + paid.Dennis);
  return { weeks, interest, capital, paid, savings, savingsShare: { James: savingsJames, Dennis: r2(savings - savingsJames) }, earned, owed, received, spent, intTotal,
    expectedAccount: r2(capTotal + received - spent + intTotal - paidTotal) };
};

export const exitPayment = (partner, b) => {
  const savingsPart = partner === 'James' ? b.savingsShare.James : b.savingsShare.Dennis;
  const share = r2(b.capital[partner] + savingsPart + b.owed[partner]);
  return { capital: b.capital[partner], savingsPart, unpaid: b.owed[partner], share, payable: r2(share * EXIT_RATE), forfeited: r2(share - share * EXIT_RATE) };
};
