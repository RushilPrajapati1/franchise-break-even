// The break-even math. No page code here, so it can be tested on its own.
// Percent inputs are whole numbers (32.4 means 32.4%). Money is US dollars a year unless noted.
const Calc = (() => {
  const loanPayment = (loan, ratePct, years) => {          // monthly payment, level-payment loan
    const n = Math.round(years * 12), r = ratePct / 1200;
    if (loan <= 0 || n <= 0) return 0;
    return r === 0 ? loan / n : loan * r / (1 - Math.pow(1 + r, -n));
  };

  function run(v) {
    const project = v.price + v.transfer + v.extra;        // everything the purchase costs
    const cashIn = project * v.down / 100, loan = project - cashIn;
    const monthly = loanPayment(loan, v.rate, v.term), debt = monthly * 12;
    const laborFixed = v.sales * v.labor / 100 * v.laborFixed / 100;
    const varPct = v.cogs + v.labor * (1 - v.laborFixed / 100) + v.varo + v.roy + v.ad;
    const keep = 1 - varPct / 100;                         // kept from each extra $1 of sales
    const fixed = laborFixed + v.rent + v.other + v.fixed + v.owner;
    const be = keep > 0 ? (fixed + debt) / keep : Infinity;      // covers every bill, loan included
    const beNoLoan = keep > 0 ? fixed / keep : Infinity;
    const cash = s => s * keep - fixed - debt;             // cash left in a year at sales s

    // month by month, up to 30 years
    let bal = -cashIn, payback = cashIn <= 0 ? 0 : null, low = bal;
    const years = [bal], cost = Math.pow(1 + v.inflation / 100, 1), grow = 1 + v.growth / 100;
    for (let m = 0; m < 360; m++) {
      const y = Math.floor(m / 12);
      const s = v.sales / 12 * Math.pow(grow, y) * (y === 0 ? v.ramp / 100 : 1);
      const f = fixed / 12 * Math.pow(cost, y);
      const flow = s * keep - f - (m < v.term * 12 ? monthly : 0), before = bal;
      bal += flow; low = Math.min(low, bal);
      if (payback === null && bal >= 0) payback = (m + (-before / flow)) / 12;
      if ((m + 1) % 12 === 0) years.push(bal);
    }
    return { project, cashIn, loan, monthly, debt, laborFixed, keep, fixed, be, beNoLoan, cash, profit: cash(v.sales),
             storeCash: v.sales * keep - fixed, payback, years, low };
  }

  // years for the store to earn back its full cost, as if you paid all cash
  const fullPayback = v => run({ ...v, down: 100 }).payback;

  // highest price the store can earn back in full within `target` years
  function maxPrice(v) {
    const ok = p => { const y = fullPayback({ ...v, price: p }); return y !== null && y <= v.target; };
    if (!ok(0)) return 0;
    let lo = 0, hi = 1e5;
    while (ok(hi) && hi < 1e9) hi *= 2;
    for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; ok(m) ? lo = m : hi = m; }
    return lo;
  }
  // Can this buyer afford it? me = { deal: cash for the deal, need: yearly pay the store must provide }
  const COVER = 1.25, MAX_LOAN = 5e6;                      // store cash should be 1.25x loan payments; SBA 7(a) cap
  function afford(v, me) {
    const at = down => { const x = { ...v, down, owner: me.need }, r = run(x);
      const cover = r.debt > 0 ? r.storeCash / r.debt : r.storeCash >= 0 ? Infinity : -1;
      return { down, r, cover, cashOk: r.cashIn <= me.deal && r.loan <= MAX_LOAN, storeOk: cover >= COVER }; };
    const a = at(v.down), b = v.down > 10 ? at(10) : a;
    if (a.cashOk && a.storeOk) return { ...a, status: 'fits' };
    if (b.cashOk && b.storeOk) return { ...b, status: 'tight' };
    if (a.cashOk) return { ...a, status: 'weak' };
    return { ...a, status: 'short', gap: Math.max(a.r.cashIn, a.r.project - MAX_LOAN) - me.deal };
  }
  // Red / yellow / green. Each check scores 2 good, 1 caution, 0 bad; the deal is only as good as its worst check.
  function rate(v) {
    const r = run(v), full = fullPayback(v), cover = r.debt > 0 ? r.storeCash / r.debt : r.storeCash > 0 ? Infinity : -1;
    const cushion = isFinite(r.be) && v.sales > 0 ? 1 - r.be / v.sales : -1, you = r.profit + v.owner;
    const score = (x, good, ok) => x >= good ? 2 : x >= ok ? 1 : 0;
    const checks = [
      { key: 'loan', value: cover, score: score(cover, COVER, 1) },
      { key: 'cushion', value: cushion, score: score(cushion, .15, .05) },
      { key: 'payback', value: full, score: full === null ? 0 : score(-full, -v.target, -2 * v.target) },
      { key: 'you', value: you, score: score(you, 5e4, 2e4) }];
    const worst = Math.min(...checks.map(c => c.score));
    return { checks, level: ['bad', 'caution', 'good'][worst] };
  }
  // Local starting costs, as multipliers on the national ones. p = place, us = national row, job = the wage column to use.
  // Customers pay local prices, stock costs local goods prices, labor follows local wages for that kind of job.
  // Our rent data is for housing, which varies more than store rent, so only half of the gap is counted.
  const RENT_SHARE = 0.5;
  function local(p, us, job) {
    const price = p.all / us.all, wage = p[job] / us[job], rent = 1 + RENT_SHARE * (p.rent / us.rent - 1);
    return { price, wage, rent, cogs: p.goods / us.goods / price, labor: wage / price };
  }
  return { run, local, rate, afford, COVER, MAX_LOAN, maxPrice, fullPayback, loanPayment };
})();
if (typeof module !== 'undefined') module.exports = Calc;
