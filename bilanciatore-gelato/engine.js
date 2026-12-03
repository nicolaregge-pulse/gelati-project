/* Motore di bilanciamento — replica le formule del foglio "Bilanciamento" di Bilanciali Professional 1.3.0
   più un auto-bilanciatore (minimi quadrati con vincoli, FISTA proiettato). */
(function (root) {
  const CATS = {
    lat: { nome: 'Latticini e uova', campi: ['zuc', 'gra', 'slng', 'alt', 'min', 'max'] },
    neu: { nome: 'Neutri', campi: ['zuc', 'pac', 'gra', 'slng', 'alt', 'liq', 'min', 'max'] },
    zuc: { nome: 'Zuccheri', campi: ['sol', 'pod', 'pac', 'min', 'max'] },
    pri: { nome: 'Ingredienti principali', campi: ['zuc', 'gra', 'slng', 'alt', 'pod', 'pac', 'min', 'max'] },
    fru: { nome: 'Frutta e verdura', campi: ['zuc', 'alt', 'min', 'max'] },
    alc: { nome: 'Alcolici', campi: ['zuc', 'grad', 'min', 'max'] },
    tri: { nome: 'Alimenti tritati', campi: [] },
  };
  const CAMPI = {
    zuc: { l: '% Zuccheri', pct: 1 }, gra: { l: '% Grassi', pct: 1 }, slng: { l: '% SLNG', pct: 1 },
    alt: { l: '% Altri solidi', pct: 1 }, sol: { l: '% Solidi', pct: 1 }, pod: { l: 'POD', pct: 0 },
    pac: { l: 'PAC', pct: 0 }, grad: { l: 'Gradazione', pct: 1 }, liq: { l: 'Dose sui liquidi', bool: 1 },
    min: { l: 'Min %', pct: 1 }, max: { l: 'Max %', pct: 1 },
  };
  const METRICHE = [
    ['zuc', 'Zuccheri', 1], ['gra', 'Grassi', 1], ['slng', 'SLNG', 1], ['alt', 'Altri solidi', 1],
    ['neu', 'Neutri', 1], ['sol', 'Solidi totali', 1], ['pod', 'POD', 1], ['pac', 'PAC', 0],
    ['fru', 'Frutta', 1], ['alc', 'Alcolici', 1], ['tri', 'Alimenti tritati', 1],
  ];

  // coefficienti per grammo, come le colonne H..M del bilanciatore
  function coef(ing) {
    const v = k => +(ing && ing[k]) || 0;
    switch (ing && ing.cat) {
      case 'lat': return { H: v('zuc'), I: v('gra'), J: v('slng'), K: v('alt'), L: v('zuc') * 0.1, M: v('slng') * 0.52, A: 0 };
      case 'neu': return { H: v('zuc'), I: v('gra'), J: v('slng'), K: v('alt'), L: v('zuc'), M: v('pac'), A: 0 };
      case 'zuc': return { H: v('sol'), I: 0, J: 0, K: 0, L: v('pod'), M: v('pac'), A: 0 };
      case 'pri': return { H: v('zuc'), I: v('gra'), J: v('slng'), K: v('alt'), L: v('pod'), M: v('pac'), A: 0 };
      case 'fru': return { H: v('zuc'), I: 0, J: 0, K: v('alt'), L: v('zuc'), M: v('zuc'), A: 0 };
      case 'alc': return { H: v('zuc'), I: 0, J: 0, K: 0, L: v('zuc'), M: v('grad') * 9 + v('zuc'), A: v('grad') * 0.8 };
      default: return { H: 0, I: 0, J: 0, K: 0, L: 0, M: 0, A: 0 };
    }
  }

  function rng(t) { return t && (t[0] || t[1]) ? t : null; }

  // lines: [{cat, nome, g}], find(cat,nome) -> ingrediente, prof: {id, t:{...}}
  function calcola(lines, find, prof) {
    let mix = 0, tri = 0, N = 0, O = 0, P = 0, Q = 0, S = 0, T = 0, V = 0, fru = 0, alc = 0, neuSol = 0;
    let neu = null;
    const righe = lines.map(l => {
      const g = +l.g || 0;
      if (l.cat === 'tri') { tri += g; return { l, g, ing: null, c: null }; }
      const ing = find(l.cat, l.nome);
      const c = coef(ing);
      mix += g; N += g * c.H; O += g * c.I; P += g * c.J; Q += g * c.K; S += g * c.L; T += g * c.M; V += g * c.A;
      if (l.cat === 'fru') fru += g;
      if (l.cat === 'alc') alc += g;
      if (l.cat === 'neu' && ing) { neuSol += g * (c.H + c.I + c.J + c.K); if (!neu) neu = ing; }
      return { l, g, ing, c };
    });
    const tot = mix + tri, t = prof.t, m = {};
    const div = x => (mix > 0 ? x / mix : null);
    m.zuc = div(N); m.gra = div(O); m.slng = div(P); m.alt = div(Q); m.sol = div(N + O + P + Q);
    m.pod = div(S); m.pac = mix > 0 ? (T / mix) * 100 : null;
    m.neu = neu && mix > 0 ? (neu.liq ? neuSol / ((1 - m.sol) * mix) : neuSol / mix) : null;
    m.fru = fru > 0 ? fru / mix : null;
    m.alc = alc > 0 ? alc / mix : null;
    m.tri = tri > 0 && mix > 0 ? tri / mix : null;
    const tgt = {
      zuc: rng(t.zuc), gra: rng(t.gra), slng: rng(t.slng), alt: rng(t.alt), sol: rng(t.sol), pod: rng(t.pod),
      pac: rng(t.pac), fru: rng(t.fru), alc: rng(t.alc), tri: rng(t.tri),
      neu: neu && (neu.min || neu.max) ? [neu.min || 0, neu.max || 0] : null,
    };
    const checks = METRICHE.map(([k, nome, pct]) => {
      const v = m[k], r = tgt[k];
      let stato = 'na';
      if (v != null && r) stato = v < r[0] - 1e-9 ? 'basso' : v > r[1] + 1e-9 ? 'alto' : 'ok';
      return { k, nome, pct, v, min: r ? r[0] : null, max: r ? r[1] : null, rif: r ? (r[0] + r[1]) / 2 : null, stato, liq: k === 'neu' && neu && neu.liq };
    });
    const ovr = t.ovr && (t.ovr[0] || t.ovr[1]) ? (t.ovr[0] + t.ovr[1]) / 2 : 0;
    const info = {
      mix, tri, tot,
      pesoVolume: mix / (1 + ovr),
      kcal: mix > 0 ? 400 * m.zuc + 900 * m.gra + 400 * m.slng + 400 * m.alt + (700 * V) / mix : 0,
      temp: m.pac != null ? -m.pac / (prof.id === 'Sorbetto' ? 2.5 : 2) : null,
      alcG: V,
    };
    const ingChecks = righe.map(r => {
      const pct = tot > 0 ? r.g / tot : 0;
      let stato = 'na';
      if (r.ing && (r.ing.min || r.ing.max) && r.g > 0) stato = pct < (r.ing.min || 0) - 1e-9 ? 'basso' : pct > (r.ing.max || 1) + 1e-9 ? 'alto' : 'ok';
      return { pct, stato, manca: r.l.cat !== 'tri' && !r.ing };
    });
    return { m, checks, info, ingChecks };
  }

  /* Auto-bilanciatore.
     opts: { peso (g totali incl. tritati), blocchi: Set di indici fissi, gusto: Set indici "gusto" } */
  function bilancia(lines, find, prof, opts) {
    opts = opts || {};
    const idx = [], triIdx = [];
    lines.forEach((l, i) => (l.cat === 'tri' ? triIdx.push(i) : idx.push(i)));
    const g0 = lines.map(l => Math.max(0, +l.g || 0));
    const mix0 = idx.reduce((s, i) => s + g0[i], 0);
    const tri0 = triIdx.reduce((s, i) => s + g0[i], 0);
    const peso = opts.peso || mix0 + tri0 || 1000;
    const triFrac = mix0 > 0 ? tri0 / mix0 : 0;
    const mixT = peso / (1 + triFrac);
    const n = idx.length;
    if (!n) return { lines, ok: false, msg: 'Nessun ingrediente da bilanciare' };
    const x0 = idx.map(i => (mix0 > 0 ? g0[i] / mix0 : 1 / n));
    const ings = idx.map(i => find(lines[i].cat, lines[i].nome));
    const C = ings.map(coef);
    const t = prof.t;
    const terms = [];
    const add = (key, a, w) => {
      const r = rng(t[key]);
      if (!r) return;
      const mid = (r[0] + r[1]) / 2, half = Math.max((r[1] - r[0]) / 2, Math.abs(mid) * 0.05, 1e-3);
      terms.push({ a, mid, half, w, key, r });
    };
    add('zuc', C.map(c => c.H), 1);
    add('gra', C.map(c => c.I), 1);
    add('slng', C.map(c => c.J), 1);
    add('alt', C.map(c => c.K), 0.6);
    add('sol', C.map(c => c.H + c.I + c.J + c.K), 1.4);
    add('pod', C.map(c => c.L), 1.2);
    add('pac', C.map(c => c.M * 100), 1.4);
    if (idx.some(i => lines[i].cat === 'fru')) add('fru', idx.map(i => (lines[i].cat === 'fru' ? 1 : 0)), 0.8);
    if (idx.some(i => lines[i].cat === 'alc')) add('alc', idx.map(i => (lines[i].cat === 'alc' ? 1 : 0)), 0.6);
    // neutro: dose sul totale o sui liquidi (linearizzata sul solido di riferimento)
    const kNeu = idx.findIndex(i => lines[i].cat === 'neu' && ings[idx.indexOf(i)]);
    if (kNeu >= 0) {
      const ng = ings[kNeu];
      if (ng.min || ng.max) {
        const st = rng(t.sol), sMid = st ? (st[0] + st[1]) / 2 : 0.35;
        const k = ng.liq ? 1 / (1 - sMid) : 1;
        const r = [ng.min || 0, ng.max || 0], mid = (r[0] + r[1]) / 2, half = Math.max((r[1] - r[0]) / 2, mid * 0.1, 1e-4);
        terms.push({ a: idx.map((i, j) => (lines[i].cat === 'neu' ? (C[j].H + C[j].I + C[j].J + C[j].K) * k : 0)), mid, half, w: 1, key: 'neu', r });
      }
    }
    // limiti
    const blk = opts.blocchi || new Set(), gus = opts.gusto || new Set();
    const lo = [], hi = [];
    idx.forEach((i, j) => {
      const ing = ings[j];
      if (blk.has(i)) { lo.push(x0[j]); hi.push(x0[j]); return; }
      let a = ing && ing.min ? ing.min * (1 + triFrac) : 0;
      let b = ing && ing.max ? ing.max * (1 + triFrac) : 1;
      if (gus.has(i)) { a = Math.max(a, x0[j] * 0.75); b = Math.min(1, Math.max(b, x0[j] * 1.25)); }
      // un valore di partenza già fuori dose non viene forzato: il limite impedisce solo di peggiorare
      a = Math.min(a, x0[j]); b = Math.max(b, x0[j]);
      if (a > b) a = b;
      lo.push(a); hi.push(b);
    });
    let sLo = lo.reduce((s, v) => s + v, 0), sHi = hi.reduce((s, v) => s + v, 0);
    if (sHi < 1) idx.forEach((i, j) => { if (!blk.has(i)) hi[j] = 1; });
    sHi = hi.reduce((s, v) => s + v, 0);
    if (sLo > 1 || sHi < 1) return { lines, ok: false, msg: 'Vincoli impossibili: gli ingredienti bloccati superano il 100% o non bastano' };
    // regolarizzazione verso la proposta (relativa alla quantità di partenza)
    const aiu = opts.aiuti || new Set();
    const reg = idx.map((i, j) => (aiu.has(i) ? 40 : (gus.has(i) ? 3 : 0.1) / Math.max(x0[j], 0.005) ** 2));
    // fascia neutra: dentro il 60% centrale dell'intervallo il parametro non pesa
    terms.forEach(tm => { tm.dz = 0.8 * Math.max((tm.r[1] - tm.r[0]) / 2, 0); });
    const Hm = Array.from({ length: n }, () => new Float64Array(n));
    for (const tm of terms) {
      const s = (2 * tm.w) / tm.half ** 2;
      for (let p = 0; p < n; p++) { if (!tm.a[p]) continue; for (let q = 0; q < n; q++) Hm[p][q] += s * tm.a[p] * tm.a[q]; }
    }
    for (let p = 0; p < n; p++) Hm[p][p] += 2 * reg[p];
    let v = new Float64Array(n).fill(1), Lc = 1;
    for (let it = 0; it < 60; it++) {
      const w = new Float64Array(n);
      for (let p = 0; p < n; p++) for (let q = 0; q < n; q++) w[p] += Hm[p][q] * v[q];
      Lc = Math.hypot(...w) || 1; for (let p = 0; p < n; p++) v[p] = w[p] / Lc;
    }
    const grad = y => {
      const g = new Float64Array(n);
      for (const tm of terms) {
        let val = 0; for (let p = 0; p < n; p++) val += tm.a[p] * y[p];
        const d = val - tm.mid, e = Math.abs(d) - tm.dz;
        if (e <= 0) continue;
        const s = (2 * tm.w * Math.sign(d) * e) / tm.half ** 2;
        for (let p = 0; p < n; p++) g[p] += s * tm.a[p];
      }
      for (let p = 0; p < n; p++) g[p] += 2 * reg[p] * (y[p] - x0[p]);
      return g;
    };
    const proj = y => {
      let a = -2, b = 2;
      const f = tau => y.reduce((s, yi, p) => s + Math.min(hi[p], Math.max(lo[p], yi - tau)), 0) - 1;
      while (f(a) < 0) a *= 2; while (f(b) > 0) b *= 2;
      for (let k = 0; k < 80; k++) { const m = (a + b) / 2; if (f(m) > 0) a = m; else b = m; }
      const tau = (a + b) / 2;
      return y.map((yi, p) => Math.min(hi[p], Math.max(lo[p], yi - tau)));
    };
    let x = proj(Array.from(x0)), yv = x.slice(), tk = 1;
    for (let it = 0; it < 30000; it++) {
      const gr = grad(yv);
      const xn = proj(yv.map((yi, p) => yi - gr[p] / Lc));
      const tn = (1 + Math.sqrt(1 + 4 * tk * tk)) / 2;
      yv = xn.map((xi, p) => xi + ((tk - 1) / tn) * (xi - x[p]));
      const d = xn.reduce((s, xi, p) => s + Math.abs(xi - x[p]), 0);
      x = xn; tk = tn;
      if (d < 1e-11 && it > 50) break;
    }
    const r1 = g => (g >= 20 ? Math.round(g) : Math.round(g * 10) / 10);
    const out = lines.map((l, i) => ({ ...l }));
    idx.forEach((i, j) => { out[i].g = r1(x[j] * mixT); });
    triIdx.forEach(i => { out[i].g = r1(mix0 > 0 ? (g0[i] / mix0) * mixT : g0[i]); });
    // chiude l'arrotondamento sul peso esatto usando l'ingrediente libero più grande
    const diff = Math.round((peso - out.reduce((s, l) => s + (+l.g || 0), 0)) * 10) / 10;
    if (diff) {
      let best = -1;
      idx.forEach(i => { if (!blk.has(i) && (best < 0 || out[i].g > out[best].g)) best = i; });
      if (best >= 0) out[best].g = Math.round((out[best].g + diff) * 10) / 10;
    }
    return { lines: out, ok: true };
  }

  const api = { CATS, CAMPI, METRICHE, coef, calcola, bilancia };
  if (typeof module !== 'undefined') module.exports = api; else root.Engine = api;
})(this);
