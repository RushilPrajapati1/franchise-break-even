// The Analyze tab: pick a dataset, one measure (bars) or two (dots), read the findings, filter, export, or load your own table.
// index.html passes in the shared data and helpers as `A`.
const Analyze = (() => {
  const $ = s => document.querySelector(s);
  let A, BT, own = null, rows = [], cur = null, sortBy = null, showAll = false;
  const num = v => v === null || v === undefined || !isFinite(v) ? null : v;
  const sgn = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(Math.round(v)) + '%';
  const FMT = { usd: v => A.big(v), int: v => Math.round(v).toLocaleString('en-US'), dec: v => v.toLocaleString('en-US', { maximumFractionDigits: Math.abs(v) < 10 ? 2 : 1 }), pct: v => +v.toFixed(1) + '%', diff: sgn,
    hour: v => '$' + v.toFixed(2), x: v => '$' + v.toFixed(2), yrs: v => v.toFixed(1) + ' years' };
  const show = (m, v) => v === null ? 'no data' : FMT[m.f](v);

  // ---- datasets: each gives measures (key, label, format, get) and rows (name, group, plus values) ----
  const metros = () => A.D.places.filter(p => p.id.length === 5);
  const typeRow = (t, id) => { const [n, e, pay] = t.in[id] || [0, 0, null], [un, ue, up] = t.in.US, h = BT.homes, per = n / h[id] * 1e4, uper = un / h.US * 1e4;
    return { firms: n, per, vs: (per / uper - 1) * 100, size: n ? num(e / n) : null, pay: num(pay), payvs: pay ? (pay / up - 1) * 100 : null }; };
  const TYPE_M = [['vs', 'Firms per household vs. the U.S.', 'diff'], ['per', 'Firms per 10,000 households', 'dec'], ['firms', 'Number of firms', 'int'], ['size', 'Employees per firm', 'dec'], ['pay', 'Average yearly pay', 'usd'], ['payvs', 'Pay vs. the U.S.', 'diff']];
  const SETS = {
    types: { label: 'Business types in one metro', place: 'metro', m: TYPE_M, x: 'vs', rows: s => BT.types.map(t => ({ name: t.name, group: t.group, ...typeRow(t, s.place) })), title: s => 'in ' + A.the(s.place),
      note: 'Firms with employees, 2023 (US Census). One-person firms with no employees are not counted. Few firms can mean room for you or little demand.' },
    across: { label: 'One business type, every metro', type: true, m: TYPE_M, x: 'vs', rows: s => { const t = BT.types.find(q => q.code === s.type); return metros().map(p => ({ name: p.name, group: p.st, ...typeRow(t, p.id) })); }, title: s => 'for ' + BT.types.find(q => q.code === s.type).name.toLowerCase(),
      note: 'Firms with employees, 2023 (US Census). One-person firms with no employees are not counted.' },
    brands: { label: 'Franchise brands', place: 'any', x: 'ratio', title: s => s.place === 'US' ? 'at U.S. average costs' : 'at costs in ' + A.the(s.place),
      m: [['ratio', 'Average sales per $1 to open', 'x'], ['sales', 'Average yearly sales', 'usd'], ['open', 'Cost to open, middle of range', 'usd'], ['fees', 'Royalty and ads, share of sales', 'pct'], ['left', 'Left a year if you buy one', 'usd'], ['back', 'Years to earn back its price', 'yrs'], ['us', 'Stores in the U.S.', 'int'], ['here', 'Stores in this place', 'int']],
      rows: s => A.D.brands.map(b => { const mid = (b.lo + b.hi) / 2, ok = b.sales && b.roy != null && b.name !== 'Chick-fil-A', v = ok ? A.defaults(b, 'buy', {}, A.placeOf(s.place)) : null, p = A.placeOf(s.place);
        return { name: b.name, group: A.D.categories[b.cat].label, ratio: b.sales ? b.sales / mid : null, sales: num(b.sales), open: mid, fees: b.roy == null || (b.roy === 0 && b.fixed) ? null : b.roy + (b.ad || 0), left: v ? Calc.run(v).profit : null, back: v ? Calc.fullPayback(v) : null, us: A.storeN(b.name, A.D.places[0]), here: A.storeN(b.name, p) }; }),
      note: '“Left a year” and “years to earn back” use our guessed price and cost estimates, not real listings. Brands without published sales are left out of those measures.' },
    metros: { label: 'Metro areas', x: 'fast', title: () => '', m: [['fast', 'Fast food pay, an hour', 'hour'], ['aide', 'Home care aide pay, an hour', 'hour'], ['clean', 'Cleaner pay, an hour', 'hour'], ['mech', 'Mechanic pay, an hour', 'hour'], ['personal', 'Personal service pay, an hour', 'hour'], ['hvac', 'HVAC technician pay, an hour', 'hour'], ['price', 'Local prices vs. the U.S.', 'diff'], ['rent', 'Housing rents vs. the U.S.', 'diff'], ['homes', 'Households', 'int'], ['min', 'State minimum wage, 2027', 'hour']],
      rows: () => { const u = A.D.places[0]; return metros().map(p => ({ name: p.name, group: p.st, fast: p.fast, aide: p.aide, clean: p.clean, mech: p.mech, personal: p.personal, hvac: num(A.HV?.metros.find(m => m.id === p.id)?.pay), price: (p.all / u.all - 1) * 100, rent: (p.rent / u.rent - 1) * 100, homes: BT ? BT.homes[p.id] : null, min: p.min })); },
      note: 'Pay: BLS, May 2025. Prices and rents: BEA, 2025. Households: Census, 2025.' },
    own: { label: 'My own data', own: true, title: () => own ? 'in ' + own.name : '', get m() { return own ? own.m : []; }, get x() { return own ? own.m[0][0] : ''; }, rows: () => own ? own.rows : [], note: 'Your file stays in this browser tab. It is not uploaded or saved, and it goes away when you reload.' },
  };
  const ASK = [['What is scarce in my area?', { ds: 'types', x: 'vs', y: '', dir: 'low' }], ['Where is competition light and pay low?', { ds: 'types', x: 'vs', y: 'payvs' }], ['Which brands sell the most per dollar?', { ds: 'brands', x: 'ratio', y: '', dir: 'high' }],
    ['Do costlier brands leave you more?', { ds: 'brands', x: 'open', y: 'left' }], ['Where are prices high but pay low?', { ds: 'metros', x: 'price', y: 'fast' }], ['Which metros lack senior care?', { ds: 'across', type: '624120', x: 'vs', y: '', dir: 'low' }]];

  // ---- the person's own table ----
  const toNum = t => { const m = String(t).trim().match(/^\(?([−-]?)\s*\$?\s*([−-]?)([\d,]*\.?\d+)\s*([kmb%]?)\)?$/i); if (!m) return null; const v = +m[3].replace(/,/g, '') * ({ k: 1e3, m: 1e6, b: 1e9 }[m[4].toLowerCase()] || 1); return m[1] || m[2] || /^\(.*\)$/.test(String(t).trim()) ? -v : v; };
  function parse(text, name) {
    const first = text.slice(0, text.search(/\r?\n|$/)), sep = ['\t', ';', ','].sort((a, b) => first.split(b).length - first.split(a).length)[0], out = []; let row = [], c = '', q = false;
    for (let i = 0; i < text.length; i++) { const ch = text[i]; if (q) { if (ch === '"') { if (text[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; } else if (ch === '"' && !c) q = true; else if (ch === sep) { row.push(c); c = ''; } else if (ch === '\n') { row.push(c.replace(/\r$/, '')); out.push(row); row = []; c = ''; } else c += ch; }
    if (c || row.length) { row.push(c.replace(/\r$/, '')); out.push(row); }
    const T = out.filter(r => r.some(x => x.trim())); if (T.length < 3) throw 'It needs a header row and at least two rows of data.';
    const H = T[0].map((h, i) => h.replace(/^\uFEFF/, '').trim() || 'Column ' + (i + 1)), B = T.slice(1, 20001), col = i => B.map(r => (r[i] ?? '').trim());
    const kind = H.map((_, i) => { const v = col(i).filter(Boolean); return v.length && v.filter(x => toNum(x) !== null).length >= .8 * v.length ? 'n' : 't'; });
    const nums = H.map((h, i) => i).filter(i => kind[i] === 'n'), text1 = H.findIndex((_, i) => kind[i] === 't'); if (!nums.length) throw 'I couldn\'t find a column of numbers.';
    const g = H.findIndex((_, i) => { if (kind[i] !== 't' || i === text1) return false; const u = new Set(col(i)).size; return u > 1 && u <= 30 && u < B.length / 2; });
    const f = i => { const v = col(i).filter(Boolean); return v.some(x => x.includes('$')) ? 'usd' : v.every(x => x.endsWith('%')) ? 'pct' : 'dec'; };
    own = { name, m: nums.map(i => ['c' + i, H[i], f(i)]), group: g >= 0 ? H[g] : '', cut: T.length - 1 > 20000, rows: B.map((r, k) => ({ name: (text1 >= 0 && (r[text1] || '').trim()) || 'Row ' + (k + 1), group: g >= 0 ? (r[g] || '').trim() || 'Blank' : '', ...Object.fromEntries(nums.map(i => ['c' + i, toNum(r[i] ?? '')])) })) };
  }

  // ---- statistics ----
  const sorted = a => [...a].sort((x, y) => x - y), q = (a, p) => { const s = sorted(a), i = (s.length - 1) * p, l = Math.floor(i); return s[l] + (s[Math.ceil(i)] - s[l]) * (i - l); };
  function fit(P) { const n = P.length, mx = P.reduce((s, p) => s + p[0], 0) / n, my = P.reduce((s, p) => s + p[1], 0) / n; let xy = 0, xx = 0, yy = 0; for (const [x, y] of P) { xy += (x - mx) * (y - my); xx += (x - mx) ** 2; yy += (y - my) ** 2; } const b = xx ? xy / xx : 0; return { r: xx && yy ? xy / Math.sqrt(xx * yy) : 0, at: x => my + b * (x - mx) }; }
  // rank correlation, so one extreme value can't create or hide a link
  const ranks = a => { const s = sorted(a); return a.map(v => (s.indexOf(v) + s.lastIndexOf(v)) / 2); };
  const link = P => { const x = ranks(P.map(p => p[0])), y = ranks(P.map(p => p[1])); return fit(x.map((v, i) => [v, y[i]])).r; };
  const far = (R, k) => { const v = R.map(r => r[k]), a = q(v, .25), b = q(v, .75), d = 4 * (b - a); return r => d > 0 && (r[k] < a - d || r[k] > b + d); };

  function findings(m, m2, R, s) {
    const N = r => `<b>${A.esc(r.name)}</b>`, list = L => L.map(r => `${N(r)} (${show(m, r[m.k])})`).join(', '), out = [];
    const v = R.map(r => r[m.k]), by = [...R].sort((a, b) => b[m.k] - a[m.k]), k = Math.min(3, Math.floor(R.length / 2));
    if (!m2) {
      out.push(`Highest: ${list(by.slice(0, k))}.`, `Lowest: ${list(by.slice(-k).reverse())}.`, `The middle value is ${show(m, q(v, .5))}, and half of them fall between ${show(m, q(v, .25))} and ${show(m, q(v, .75))}.`);
      const G = {}; for (const r of R) if (r.group) (G[r.group] ??= []).push(r[m.k]); const g = Object.entries(G).filter(([, a]) => a.length >= 3).map(([n, a]) => [n, q(a, .5)]).sort((a, b) => b[1] - a[1]);
      if (g.length > 1) out.push(`By ${s.ds === 'metros' || s.ds === 'across' ? 'state' : 'group'}, <b>${A.esc(g[0][0])}</b> is highest (middle value ${show(m, g[0][1])}) and <b>${A.esc(g.at(-1)[0])}</b> is lowest (${show(m, g.at(-1)[1])}).`);
    } else {
      const F = fit(R.map(r => [r[m.k], r[m2.k]])), c = link(R.map(r => [r[m.k], r[m2.k]])), a = Math.abs(c), up = c > 0, ct = (c < 0 ? '−' : '') + a.toFixed(2);
      out.push(R.length < 8 ? 'Too few points to say whether the two are linked.' : a < .3 ? `There is little or no link between the two (rank correlation ${ct}).` : `Where the first is higher, the second tends to be ${up ? 'higher' : 'lower'} too. The link is ${a > .7 ? 'strong' : 'moderate'} (rank correlation ${ct}, where 1 is a perfect match). That doesn't show that one causes the other.`);
      const res = R.map(r => [r, r[m2.k] - F.at(r[m.k])]).sort((x, y) => y[1] - x[1]);
      if (R.length >= 8) out.push(`Furthest above the pattern: ${N(res[0][0])} and ${N(res[1][0])}. Furthest below: ${N(res.at(-1)[0])} and ${N(res.at(-2)[0])}.`);
      const mx = q(v, .5), my = q(R.map(r => r[m2.k]), .5), LL = R.filter(r => r[m.k] < mx && r[m2.k] < my).sort((x, y) => (x[m.k] - mx) / (Math.abs(mx) || 1) - (y[m.k] - mx) / (Math.abs(mx) || 1));
      if (LL.length) out.push(`Low on both: ${LL.slice(0, 4).map(N).join(', ')}${LL.length > 4 ? ` and ${LL.length - 4} more` : ''}.`);
    }
    return out;
  }

  // ---- charts ----
  const hit = r => { const t = cur.find.trim().toLowerCase(); return t && r.name.toLowerCase().includes(t); };
  function bars(m, R) {
    const S = [...R].sort((a, b) => cur.dir === 'low' ? a[m.k] - b[m.k] : b[m.k] - a[m.k]), top = S.slice(0, 20); for (const r of S.slice(20)) if (hit(r) && top.length < 26) top.push(r);
    const lo = Math.min(0, ...top.map(r => r[m.k])), hi = Math.max(0, ...top.map(r => r[m.k])), sp = hi - lo || 1, z = -lo / sp * 100;
    $('#anChart').innerHTML = `<div class="anb" role="img" aria-label="Bar chart of ${A.esc(m.l)}">` + top.map(r => { const v = r[m.k], w = Math.abs(v) / sp * 100; return `<div class="${hit(r) ? 'hl' : ''}" data-i="${rows.indexOf(r)}"><span>${A.esc(r.name)}</span><span class="t"><i class="${v < 0 ? 'n' : ''}" style="left:${v < 0 ? z - w : z}%;width:${w}%"></i>${lo < 0 ? `<u style="left:${z}%"></u>` : ''}</span><span class="r num">${show(m, v)}</span></div>`; }).join('') + '</div>';
    $('#anCap').textContent = S.length > 20 ? `The ${cur.dir === 'low' ? 'lowest' : 'highest'} 20 of ${S.length}. The table below has all of them.` : '';
  }
  const ticks = (lo, hi, n) => { const raw = (hi - lo) / n || 1, p = 10 ** Math.floor(Math.log10(raw)), st = [1, 2, 2.5, 5, 10].map(k => k * p).find(k => k >= raw), o = []; for (let t = Math.ceil(lo / st) * st; t <= hi + st * 1e-6; t += st) o.push(Math.abs(t) < st * 1e-6 ? 0 : t); return o; };
  function dots(m, m2, All) {
    const fx = far(All, m.k), fy = far(All, m2.k); let off = All.filter(r => (fx(r) || fy(r)) && !hit(r)); if (off.length > .1 * All.length) off = []; const R = All.filter(r => !off.includes(r));
    const box = $('#anChart'), W = box.clientWidth || 800, H = W < 600 ? 380 : 480, L = 70, B = 52, T = 14, Rt = 18, pad = (a, b) => { const d = (b - a || Math.abs(a) || 1) * .05; return [a - d, b + d]; };
    const [x0, x1] = pad(Math.min(...R.map(r => r[m.k])), Math.max(...R.map(r => r[m.k]))), [y0, y1] = pad(Math.min(...R.map(r => r[m2.k])), Math.max(...R.map(r => r[m2.k])));
    const X = v => L + (v - x0) / (x1 - x0) * (W - L - Rt), Y = v => H - B - (v - y0) / (y1 - y0) * (H - B - T), P = R.map(r => [X(r[m.k]), Y(r[m2.k]), r]);
    const mx = X(q(R.map(r => r[m.k]), .5)), my = Y(q(R.map(r => r[m2.k]), .5));
    // name the dots furthest from the middle, skipping names that would overlap
    const placed = [], label = []; const order = [...P].sort((a, b) => (hit(b[2]) ? 1e9 : 0) + Math.hypot((b[0] - mx) / W, (b[1] - my) / H) - (hit(a[2]) ? 1e9 : 0) - Math.hypot((a[0] - mx) / W, (a[1] - my) / H));
    for (const [px, py, r] of order) { if (label.length >= (W < 600 ? 7 : 14)) break; const nm = r.name.length > 26 ? r.name.slice(0, 25) + '…' : r.name, w = nm.length * 7.3, right = px + 10 + w < W - 4, bx = right ? px + 10 : px - 10 - w, b = [bx, py - 9, bx + w, py + 9]; if (bx < L || placed.some(o => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]) || P.some(([ox, oy, o]) => o !== r && ox > b[0] - 5 && ox < b[2] + 5 && oy > b[1] && oy < b[3])) continue; placed.push(b); label.push(`<text x="${right ? px + 10 : px - 10}" y="${py + 4.5}" text-anchor="${right ? 'start' : 'end'}" font-size="13" fill="var(--ink)" stroke="var(--bg)" stroke-width="4" paint-order="stroke">${A.esc(nm)}</text>`); }
    const tx = ticks(x0, x1, W < 600 ? 3 : 6), ty = ticks(y0, y1, 5);
    box.innerHTML = `<p style="font-size:14px;font-weight:700;margin-bottom:4px">↑ ${A.esc(m2.l)}</p><svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="Dot chart of ${A.esc(m2.l)} against ${A.esc(m.l)}">` + ty.map(t => `<line x1="${L}" x2="${W - Rt}" y1="${Y(t)}" y2="${Y(t)}" stroke="var(--rule)"/><text x="${L - 8}" y="${Y(t) + 4}" text-anchor="end" font-size="13" fill="var(--mute)">${A.esc(show(m2, t))}</text>`).join('') +
      tx.map(t => `<text x="${X(t)}" y="${H - B + 20}" text-anchor="middle" font-size="13" fill="var(--mute)">${A.esc(show(m, t))}</text>`).join('') + `<line x1="${mx}" x2="${mx}" y1="${T}" y2="${H - B}" stroke="var(--mute)" stroke-dasharray="4 4"/><line x1="${L}" x2="${W - Rt}" y1="${my}" y2="${my}" stroke="var(--mute)" stroke-dasharray="4 4"/>` +
      P.sort((a, b) => hit(a[2]) - hit(b[2])).map(([px, py, r]) => `<circle cx="${px}" cy="${py}" r="${hit(r) ? 8 : 5.5}" fill="var(--${hit(r) ? 'slab' : 'slate'})" stroke="var(--${hit(r) ? 'ink' : 'bg'})" stroke-width="2"/>`).join('') + label.join('') + P.map(([px, py, r]) => `<circle class="hz" data-i="${rows.indexOf(r)}" cx="${px}" cy="${py}" r="13" fill="transparent"/>`).join('') +
      `<text x="${L + (W - L - Rt) / 2}" y="${H - 8}" text-anchor="middle" font-size="14" font-weight="700" fill="var(--ink)">${A.esc(m.l)} →</text></svg>`;
    $('#anCap').textContent = `Dashed lines mark the middle values.${off.length ? ` Too extreme to fit on the chart: ${off.slice(0, 6).map(r => `${r.name} (${show(m, r[m.k])}, ${show(m2, r[m2.k])})`).join('; ')}${off.length > 6 ? ` and ${off.length - 6} more` : ''}. They still count in the findings and the table.` : ''}`;
  }

  function csv() { const S = SETS[cur.ds], c = t => /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t, safe = t => /^[=+\-@]/.test(t) ? "'" + t : t; return [['Name', 'Group', ...S.m.map(m => m[1])], ...view().map(r => [safe(r.name), safe(r.group || ''), ...S.m.map(m => r[m[0]] === null ? '' : String(+(+r[m[0]]).toFixed(4)))])].map(r => r.map(c).join(',')).join('\n'); }
  const view = () => rows.filter(r => !cur.g || r.group === cur.g);

  function table(ms) {
    const S = SETS[cur.ds], M = S.m.map(([k, l, f]) => ({ k, l, f })), sb = sortBy && (sortBy.k === 'name' || M.some(m => m.k === sortBy.k)) ? sortBy : { k: cur.x, d: cur.dir === 'low' ? 1 : -1 };
    const R = view().sort((a, b) => sb.k === 'name' ? sb.d * a.name.localeCompare(b.name) : (a[sb.k] === null) - (b[sb.k] === null) || sb.d * (a[sb.k] - b[sb.k])), cap = showAll ? 2000 : 15;
    const th = (k, l, c) => `<th class="${c}" aria-sort="${sb.k === k ? (sb.d > 0 ? 'ascending' : 'descending') : 'none'}"><button data-k="${k}">${A.esc(l)}${sb.k === k ? (sb.d > 0 ? ' ↑' : ' ↓') : ''}</button></th>`;
    $('#anTbl').innerHTML = `<thead><tr>${th('name', 'Name', '')}${rows.some(r => r.group) ? '<th>Group</th>' : ''}${M.map(m => th(m.k, m.l, 'r')).join('')}</tr></thead><tbody>` + R.slice(0, cap).map(r => `<tr class="${hit(r) ? 'hl' : ''}"><td><b>${A.esc(r.name)}</b></td>${rows.some(q => q.group) ? `<td>${A.esc(r.group)}</td>` : ''}${M.map(m => `<td class="r num">${r[m.k] === null ? '<span class="mute">no data</span>' : A.esc(show(m, r[m.k]))}</td>`).join('')}</tr>`).join('') + '</tbody>';
    $('#anMore').hidden = R.length <= cap; $('#anMore').textContent = `Show ${R.length > 2000 ? 'the first 2,000' : 'all ' + R.length} rows`;
  }

  const opt = (v, l, s) => `<option value="${A.esc(v)}" ${v === s ? 'selected' : ''}>${A.esc(l)}</option>`;
  function draw() {
    const S = SETS[cur.ds], ms = S.m.map(([k, l, f]) => ({ k, l, f }));
    if (!ms.some(m => m.k === cur.x)) cur.x = S.x; if (!ms.some(m => m.k === cur.y) || cur.y === cur.x) cur.y = '';
    rows = S.rows(cur); const groups = [...new Set(rows.map(r => r.group).filter(Boolean))].sort(); if (!groups.includes(cur.g)) cur.g = '';
    $('#an-ds').innerHTML = Object.entries(SETS).map(([k, x]) => opt(k, x.label, cur.ds)).join('');
    $('#an-pl').hidden = !S.place; $('#an-tl').hidden = !S.type; $('#anOwn').hidden = !S.own; const has = !S.own || own; $('#anOut').hidden = !has; $('#an-gl').hidden = groups.length < 2; $('#an-dl').hidden = !!cur.y;
    for (const id of ['#an-xl', '#an-yl', '#an-fl']) $(id).hidden = !has;
    if (S.place) $('#an-p').innerHTML = (S.place === 'any' ? opt('US', 'Anywhere in the U.S.', cur.place) : '') + `<optgroup label="Metro areas">${metros().sort((a, b) => a.name.localeCompare(b.name)).map(p => opt(p.id, p.name, cur.place)).join('')}</optgroup>` + (S.place === 'any' ? `<optgroup label="States">${A.D.places.filter(p => p.id.length === 2 && p.id !== 'US').sort((a, b) => a.name.localeCompare(b.name)).map(p => opt(p.id, p.name, cur.place)).join('')}</optgroup>` : '');
    if (S.type) $('#an-t').innerHTML = [...new Set(BT.types.map(t => t.group))].map(g => `<optgroup label="${A.esc(g)}">${BT.types.filter(t => t.group === g).map(t => opt(t.code, t.name, cur.type)).join('')}</optgroup>`).join('');
    if (!has) { A.keep(cur); $('#anHead').textContent = 'Analyze your own data'; return; }
    $('#an-x').innerHTML = ms.map(m => opt(m.k, m.l, cur.x)).join(''); $('#an-y').innerHTML = opt('', 'Nothing, just rank it', cur.y) + ms.filter(m => m.k !== cur.x).map(m => opt(m.k, m.l, cur.y)).join('');
    $('#an-g').innerHTML = opt('', 'All groups', cur.g) + groups.map(g => opt(g, g, cur.g)).join(''); $('#an-d').value = cur.dir;
    const m = ms.find(q => q.k === cur.x), m2 = ms.find(q => q.k === cur.y), all = view(), R = all.filter(r => r[m.k] !== null && (!m2 || r[m2.k] !== null));
    $('#anHead').textContent = m2 ? `${m.l} and ${m2.l[0].toLowerCase() + m2.l.slice(1)} ${S.title(cur)}` : `${m.l} ${S.title(cur)}`;
    if (R.length < 2) { $('#anFind').innerHTML = '<li>Not enough data for this choice. Pick another measure or group.</li>'; $('#anChart').innerHTML = $('#anCap').textContent = ''; }
    else { $('#anFind').innerHTML = findings(m, m2, R, S).map(t => `<li>${t}</li>`).join(''); m2 ? dots(m, m2, R) : bars(m, R); }
    $('#anNote').textContent = `${all.length - R.length ? `${all.length - R.length} of ${all.length} left out because data is missing. ` : ''}${S.own && own.cut ? 'Only the first 20,000 rows are used. ' : ''}${S.note}`;
    table(ms); A.keep(cur);
  }

  const jump = p => { if (!p) return; Object.assign(cur, { y: '', g: '', find: '' }, p); if (SETS[cur.ds]?.place === 'metro' && cur.place.length !== 5) cur.place = '41940'; $('#an-f').value = cur.find; sortBy = null; showAll = false; };
  function start(app, saved, preset) {
    if (A) { A = app; jump(preset); if (SETS[cur.ds]) draw(); return; }
    A = app; cur = { ds: 'types', place: '41940', type: '624120', x: 'vs', y: '', g: '', dir: 'low', find: '', ...saved, find: '' };
    if (cur.ds === 'own' || !SETS[cur.ds]) cur.ds = 'types'; jump(preset);
    fetch('data/business_types.json').then(r => { if (!r.ok) throw 0; return r.json(); }).then(d => { BT = d; }).catch(() => { delete SETS.types; delete SETS.across; if (!SETS[cur.ds]) cur.ds = 'brands'; }).finally(() => {
      const ask = ASK.filter(a => SETS[a[1].ds]);
      $('#anAsk').innerHTML = ask.map(([l], i) => `<button data-q="${i}">${l}</button>`).join('');
      $('#anAsk').onclick = e => { const a = ask[e.target.dataset.q]; if (!a) return; const keepPlace = cur.place; Object.assign(cur, { g: '', find: '' }, a[1]); if (cur.ds === 'types' && keepPlace.length !== 5) cur.place = '41940'; $('#an-f').value = ''; sortBy = null; showAll = false; draw(); };
      for (const [id, k] of [['ds', 'ds'], ['p', 'place'], ['t', 'type'], ['x', 'x'], ['y', 'y'], ['g', 'g'], ['d', 'dir']]) $('#an-' + id).onchange = e => { cur[k] = e.target.value; if (k === 'ds') { cur.x = SETS[cur.ds].x; cur.y = cur.g = ''; showAll = false; if (SETS[cur.ds].place === 'metro' && cur.place.length !== 5) cur.place = '41940'; } sortBy = null; draw(); };
      $('#an-f').oninput = e => { cur.find = e.target.value; draw(); };
      $('#anTbl').onclick = e => { const k = e.target.closest('button')?.dataset.k; if (!k) return; const now = sortBy || { k: cur.x, d: cur.dir === 'low' ? 1 : -1 }; sortBy = { k, d: now.k === k ? -now.d : k === 'name' ? 1 : -1 }; table(); };
      $('#anMore').onclick = () => { showAll = true; table(); };
      $('#anDown').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\uFEFF' + csv()], { type: 'text/csv' })); a.download = `${cur.ds}-${cur.ds === 'across' ? cur.type : cur.place}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
      $('#anCopy').onclick = async () => { try { await navigator.clipboard.writeText(csv().replace(/^/, '')); $('#anCopy').textContent = 'Copied'; } catch { $('#anCopy').textContent = 'Copying is blocked here'; } setTimeout(() => $('#anCopy').textContent = 'Copy as CSV', 2000); };
      const take = (t, n) => { try { parse(t, n); cur.ds = 'own'; cur.x = own.m[0][0]; cur.y = cur.g = ''; $('#anErr').textContent = `Loaded ${own.rows.length.toLocaleString()} rows and ${own.m.length} number ${own.m.length === 1 ? 'column' : 'columns'}.`; draw(); } catch (e) { $('#anErr').textContent = typeof e === 'string' ? e : 'I couldn\'t read that. Save the sheet as CSV and try again.'; } };
      $('#anFile').onchange = async e => { const f = e.target.files[0]; if (!f) return; if (/\.(xlsx?|numbers|pdf)$/i.test(f.name)) { $('#anErr').textContent = 'That file type isn\'t supported. In your spreadsheet app, export or save it as CSV first.'; return; } if (f.size > 1e7) { $('#anErr').textContent = 'That file is over 10 MB. Try a smaller one.'; return; } take(await f.text(), f.name); };
      $('#anUse').onclick = () => take($('#anPaste').value, 'your pasted table');
      const tip = $('#anTip'), over = e => { const i = e.target.closest?.('[data-i]')?.dataset.i, r = rows[i]; if (!r) { tip.hidden = true; return; } const M = SETS[cur.ds].m.map(([k, l, f]) => ({ k, l, f })), pick = [cur.x, cur.y, ...M.map(m => m.k)].filter((k, j, a) => k && a.indexOf(k) === j).slice(0, 5).map(k => M.find(m => m.k === k)); tip.innerHTML = `<b>${A.esc(r.name)}</b>${pick.map(m => `<span>${A.esc(m.l)}<b>${A.esc(show(m, r[m.k]))}</b></span>`).join('')}`; tip.hidden = false; const b = tip.getBoundingClientRect(); tip.style.left = Math.max(8, Math.min(innerWidth - b.width - 8, e.clientX + 14)) + 'px'; tip.style.top = (e.clientY + b.height + 20 > innerHeight ? e.clientY - b.height - 10 : e.clientY + 14) + 'px'; };
      $('#anChart').onpointermove = $('#anChart').onpointerdown = over; $('#anChart').onpointerleave = () => tip.hidden = true;
      let w = 0; new ResizeObserver(() => { const n = $('#anChart').clientWidth; if (cur.y && n && n !== w) { w = n; draw(); } }).observe($('#anChart'));
      draw();
    });
  }
  return { start };
})();
