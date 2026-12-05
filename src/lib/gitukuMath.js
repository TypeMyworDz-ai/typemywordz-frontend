// Money rules for Gituku's Furniture & Woodwork. All amounts in KES.
export const SAVINGS_RATE = 0.30;
export const JAMES_SHARE = 0.35;
export const EXIT_RATE = 0.10;
export const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const sum = (arr, f) => r2(arr.reduce((a, x) => a + f(x), 0));

export const weekStart = (iso) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); // Monday
  return d.toISOString().slice(0, 10);
};
export const weekEnd = (start) => { const d = new Date(`${start}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 6); return d.toISOString().slice(0, 10); };

export const splitProfit = (profit) => {
  const savings = profit > 0 ? r2(profit * SAVINGS_RATE) : 0;
  const distributable = profit > 0 ? r2(profit - savings) : 0;
  const james = r2(distributable * JAMES_SHARE);
  return { savings, distributable, james, dennis: r2(distributable - james) };
};

// Profit recognised on a job so far. Until the customer has paid the full price,
// profit only appears once the money collected exceeds the materials cost.
// When the price is fully paid, the true result (profit or loss) is recognised.
const recognised = (price, paid, cost) => (paid >= price && price > 0 ? r2(paid - cost) : Math.max(0, r2(paid - cost)));

export const jobSummary = (job, entries) => {
  const mine = entries.filter((e) => e.jobId === job.id);
  const paid = sum(mine.filter((e) => e.type === 'payment'), (e) => e.amount);
  const cost = sum(mine.filter((e) => e.type === 'material'), (e) => e.amount);
  const price = r2(job.price);
  const expected = r2(price - cost);
  return { paid, cost, price, balance: r2(price - paid), expected, margin: price > 0 ? r2((expected / price) * 100) : 0,
    realised: recognised(price, paid, cost), status: paid >= price && price > 0 ? 'Fully paid' : paid > 0 ? 'Part paid' : 'Not paid' };
};

// Weeks run Monday to Sunday. A loss is carried forward and set against later profit.
export const weeklyStatements = (entries, jobs = []) => {
  const dated = entries.filter((e) => ['payment', 'material', 'expense'].includes(e.type));
  const starts = [...new Set(dated.map((e) => weekStart(e.date)))].sort();
  const prev = {}; let carry = 0;
  return starts.map((k) => {
    const end = weekEnd(k);
    const inWeek = (e) => weekStart(e.date) === k;
    const upTo = (e) => e.date <= end;
    let jobProfit = 0;
    jobs.forEach((j) => {
      const mine = dated.filter((e) => e.jobId === j.id && upTo(e));
      const cur = recognised(r2(j.price), sum(mine.filter((e) => e.type === 'payment'), (e) => e.amount), sum(mine.filter((e) => e.type === 'material'), (e) => e.amount));
      jobProfit = r2(jobProfit + cur - (prev[j.id] || 0)); prev[j.id] = cur;
    });
    const received = sum(dated.filter((e) => inWeek(e) && e.type === 'payment'), (e) => e.amount);
    const materials = sum(dated.filter((e) => inWeek(e) && e.type === 'material'), (e) => e.amount);
    const otherCosts = sum(dated.filter((e) => inWeek(e) && e.type === 'expense'), (e) => e.amount);
    const net = r2(jobProfit - otherCosts);
    const available = r2(net - carry);
    const out = { start: k, end, received, materials, otherCosts, jobProfit, net, carriedIn: carry, profit: available, ...splitProfit(available) };
    carry = available < 0 ? r2(-available) : 0; out.carriedOut = carry;
    return out;
  });
};

export const monthlyInterest = (entries) => {
  const m = {};
  entries.filter((e) => e.type === 'interest').forEach((e) => { const k = e.date.slice(0, 7); m[k] = r2((m[k] || 0) + e.amount); });
  return Object.keys(m).sort().map((month) => ({ month, total: m[month], james: r2(m[month] / 2), dennis: r2(m[month] - r2(m[month] / 2)) }));
};

// What each partner earns, by week and by month (a week counts in the month it starts).
export const earnings = (weeks, interest) => {
  const months = {};
  const bump = (m, f, v) => { months[m] = months[m] || { month: m, profitJames: 0, profitDennis: 0, intJames: 0, intDennis: 0 }; months[m][f] = r2(months[m][f] + v); };
  weeks.forEach((w) => { const m = w.start.slice(0, 7); bump(m, 'profitJames', w.james); bump(m, 'profitDennis', w.dennis); });
  interest.forEach((i) => { bump(i.month, 'intJames', i.james); bump(i.month, 'intDennis', i.dennis); });
  return Object.keys(months).sort().map((k) => ({ ...months[k], james: r2(months[k].profitJames + months[k].intJames), dennis: r2(months[k].profitDennis + months[k].intDennis) }));
};

export const balances = (entries, jobs = []) => {
  const weeks = weeklyStatements(entries, jobs);
  const interest = monthlyInterest(entries);
  const capital = { James: 0, Dennis: 0 }; const paid = { James: 0, Dennis: 0 };
  entries.forEach((e) => {
    if (e.type === 'capital' && capital[e.partner] !== undefined) capital[e.partner] = r2(capital[e.partner] + e.amount);
    if (e.type === 'payout' && paid[e.partner] !== undefined) paid[e.partner] = r2(paid[e.partner] + e.amount);
  });
  const savings = sum(weeks, (w) => w.savings);
  const savingsJames = r2(savings * JAMES_SHARE);
  const earned = { James: r2(sum(weeks, (w) => w.james) + sum(interest, (i) => i.james)), Dennis: r2(sum(weeks, (w) => w.dennis) + sum(interest, (i) => i.dennis)) };
  const owed = { James: r2(earned.James - paid.James), Dennis: r2(earned.Dennis - paid.Dennis) };
  const received = sum(entries.filter((e) => e.type === 'payment'), (e) => e.amount);
  const spent = sum(entries.filter((e) => ['material', 'expense'].includes(e.type)), (e) => e.amount);
  const intTotal = sum(entries.filter((e) => e.type === 'interest'), (e) => e.amount);
  const capTotal = r2(capital.James + capital.Dennis);
  const paidTotal = r2(paid.James + paid.Dennis);
  return { weeks, interest, months: earnings(weeks, interest), capital, paid, savings, savingsShare: { James: savingsJames, Dennis: r2(savings - savingsJames) }, earned, owed, received, spent, intTotal,
    expectedAccount: r2(capTotal + received - spent + intTotal - paidTotal) };
};

export const exitPayment = (partner, b) => {
  const savingsPart = partner === 'James' ? b.savingsShare.James : b.savingsShare.Dennis;
  const share = r2(b.capital[partner] + savingsPart + b.owed[partner]);
  return { capital: b.capital[partner], savingsPart, unpaid: b.owed[partner], share, payable: r2(share * EXIT_RATE), forfeited: r2(share - share * EXIT_RATE) };
};
