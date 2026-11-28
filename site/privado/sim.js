/* Motor de selección de equipos: modelo por jugadora y simulación de Monte Carlo.
   No depende de la interfaz (se prueba en Node). Todo sale de los hoyos de cada vuelta:
   - Cada jugadora se modela con sus vueltas reales (remuestreo), pesando más las recientes
     si se pide y con un margen extra de incertidumbre cuando tiene pocas vueltas.
   - El campo de destino se describe por su número de pares 3, 4 y 5.
   - Las simulaciones usan una semilla fija: el mismo dato da siempre el mismo resultado. */
(function (G) {
  "use strict";
  const DAY = 86400000;
  const mean = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);

  function rng(seed) {
    let a = seed >>> 0;
    return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function gauss(r) { let u = 0; while (!u) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); }
  /* el orden de los hoyos solo importa en foursomes (quién sale en cada hoyo): se reparten 4-4-3-4-5 */
  const coursePars = c => { if (c.pars && c.pars.length) return c.pars.slice(); const q = { 3: c[3] | 0, 4: c[4] | 0, 5: c[5] | 0 }, total = q[3] + q[4] + q[5], pat = [4, 4, 3, 4, 5], res = []; for (let k = 0; res.length < total; k++) { const t = pat[k % pat.length]; if (q[t] > 0) { res.push(t); q[t]--; } } return res; };
  const coursePar = c => (c.pars && c.pars.length ? c.pars.reduce((a, b) => a + b, 0) : 3 * (c[3] | 0) + 4 * (c[4] | 0) + 5 * (c[5] | 0));
  const inRange = (d, o) => !d || ((!o.from || d >= o.from) && (!o.to || d <= o.to));

  /* ---------- modelo de una jugadora ----------
     o = { practice: peso de las vueltas de práctica (0 = no cuentan), halfLife: días (0 = todas pesan igual),
           ref: fecha de referencia ISO para la recencia, from, to, lastN } */
  function model(rounds, o = {}) {
    let use = (rounds || []).filter(r => r.complete && r.holes && r.holes.length >= 18 && (r.type === "Torneo" || o.practice > 0) && inRange(r.date, o))
      .slice().sort((a, b) => (a.date || "").localeCompare(b.date || ""));
    if (o.lastN > 0 && use.length > o.lastN) use = use.slice(-o.lastN);
    if (!use.length) return null;
    const pool = { 3: [], 4: [], 5: [] };
    const R = use.map(r => {
      const by = { 3: [], 4: [], 5: [] };
      r.holes.forEach(h => { if (by[h.par]) { by[h.par].push(h.sc - h.par); pool[h.par].push(h.sc - h.par); } });
      return { r, by, tp: r.score - r.par, par: r.par };
    });
    R.forEach(x => [3, 4, 5].forEach(t => { if (!x.by[t].length) x.by[t] = pool[t].length ? pool[t] : [t === 5 ? 0 : 0]; }));
    const ref = o.ref || use.reduce((m, r) => (r.date && r.date > m ? r.date : m), "");
    R.forEach(x => {
      const typeW = x.r.type === "Torneo" ? 1 : +o.practice || 0;
      const age = o.halfLife > 0 && x.r.date && ref ? Math.max(0, (Date.parse(ref) - Date.parse(x.r.date)) / DAY) : 0;
      x.w = typeW * (o.halfLife > 0 ? Math.pow(0.5, age / o.halfLife) : 1);
    });
    const W = R.reduce((s, x) => s + x.w, 0), W2 = R.reduce((s, x) => s + x.w * x.w, 0);
    const cum = new Float64Array(R.length); let acc = 0; R.forEach((x, i) => { acc += x.w / W; cum[i] = acc; }); cum[R.length - 1] = 1;
    const meanT = {}; [3, 4, 5].forEach(t => { meanT[t] = R.reduce((s, x) => s + x.w * mean(x.by[t]), 0) / W; });
    const tps = R.map(x => x.tp), n = R.length;
    const sd = n >= 2 ? Math.sqrt(tps.reduce((s, v) => s + (v - mean(tps)) ** 2, 0) / (n - 1)) : null;
    /* dispersión con un poco de prudencia: con pocas vueltas se mezcla con 3 golpes (valor típico de una amateur de nivel) */
    const sdUse = Math.sqrt(((n - 1) * (sd || 0) ** 2 + 2 * 9) / (n + 1));
    const effN = (W * W) / W2;
    return {
      n, nT: R.filter(x => x.r.type === "Torneo").length, nP: R.filter(x => x.r.type !== "Torneo").length,
      effN, R, cum, meanT, sd, sdUse, levelSd: sdUse / Math.sqrt(effN),
      tpMean: R.reduce((s, x) => s + x.w * x.tp, 0) / W, parMean: mean(R.map(x => x.par)),
      recent: mean(tps.slice(-5)), recentN: Math.min(5, n), from: use[0].date, to: use[use.length - 1].date,
      exp: c => [3, 4, 5].reduce((s, t) => s + (c[t] | 0) * meanT[t], 0),
    };
  }

  function pickRound(m, r) { const u = r(); const c = m.cum; let lo = 0, hi = c.length - 1; while (lo < hi) { const mid = (lo + hi) >> 1; if (c[mid] < u) lo = mid + 1; else hi = mid; } return m.R[lo]; }
  /* hoyos de una vuelta simulada en el campo de destino; off = desplazamiento de nivel (golpes por vuelta) */
  function genHoles(m, r, pars, off, out) {
    const x = pickRound(m, r), p = Math.min(1, Math.abs(off) / pars.length), sg = off > 0 ? 1 : -1;
    let s = 0;
    for (let i = 0; i < pars.length; i++) { const a = x.by[pars[i]]; let d = a[(r() * a.length) | 0]; if (p && r() < p) d += sg; if (out) out[i] = d; s += d; }
    return s;
  }

  /* número de combinaciones */
  function nCk(n, k) { if (k < 0 || k > n) return 0; let c = 1; for (let i = 1; i <= k; i++) c = (c * (n - k + i)) / i; return Math.round(c); }
  function* combos(arr, k, start = 0, pre = []) { if (pre.length === k) { yield pre.slice(); return; } for (let i = start; i <= arr.length - (k - pre.length); i++) { pre.push(arr[i]); yield* combos(arr, k, i + 1, pre); pre.pop(); } }
  function quant(sorted, q) { const i = (sorted.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i); return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo); }

  /* ---------- stroke play por equipos: N jugadoras, cuentan las K mejores en cada una de R vueltas ----------
     list: [{key, m}] · cfg: { N, K, R, S, course:{3,4,5}, forced:[keys], seed, maxCombos } */
  function strokePlay(list, cfg) {
    const N = cfg.N, K = Math.min(cfg.K, cfg.N), R = cfg.R, S = cfg.S || 2000, pars = coursePars(cfg.course), maxC = cfg.maxCombos || 1500;
    const forced = (cfg.forced || []).filter(k => list.some(p => p.key === k));
    if (list.length < N) return { error: "few", have: list.length, need: N };
    if (forced.length > N) return { error: "forced", have: forced.length, need: N };
    const r = rng(cfg.seed || 20261128);
    /* 1. simulación individual (la misma para todas las combinaciones: comparación justa) */
    const sims = list.map(p => {
      const a = new Float32Array(S * R);
      for (let s = 0; s < S; s++) { const off = gauss(r) * p.m.levelSd; for (let k = 0; k < R; k++) a[s * R + k] = genHoles(p.m, r, pars, off); }
      let sum = 0; for (let i = 0; i < a.length; i++) sum += a[i];
      const srt = Float32Array.from(a).sort();
      return { key: p.key, a, mean: sum / a.length, q10: quant(srt, 0.1), q90: quant(srt, 0.9) };
    });
    /* 2. candidatas: si hay demasiadas combinaciones se quitan las de peor media esperada (nunca las fijas) */
    let cand = sims.map((x, i) => i).sort((a, b) => sims[a].mean - sims[b].mean);
    const isF = i => forced.includes(sims[i].key);
    let pruned = [];
    while (nCk(cand.length - forced.length, N - forced.length) > maxC) { const j = [...cand].reverse().find(i => !isF(i)); pruned.push(sims[j].key); cand = cand.filter(i => i !== j); }
    const fIdx = cand.filter(isF), free = cand.filter(i => !isF(i));
    const all = [];
    const vals = new Float32Array(N), ord = new Int8Array(N);
    for (const c of combos(free, N - fIdx.length)) {
      const mem = fIdx.concat(c);
      const tot = new Float32Array(S), counted = new Float64Array(N);
      for (let s = 0; s < S; s++) {
        let t = 0;
        for (let k = 0; k < R; k++) {
          for (let j = 0; j < N; j++) { vals[j] = sims[mem[j]].a[s * R + k]; ord[j] = j; }
          for (let a = 1; a < N; a++) { const o = ord[a]; let b = a - 1; while (b >= 0 && vals[ord[b]] > vals[o]) { ord[b + 1] = ord[b]; b--; } ord[b + 1] = o; }
          for (let j = 0; j < K; j++) { t += vals[ord[j]]; counted[ord[j]]++; }
        }
        tot[s] = t;
      }
      all.push({ mem, tot, counted });
    }
    /* 3. ¿cuánto depende la elección de lo poco que sabemos de cada jugadora?
       Se repite la elección en B «mundos»: en cada uno el nivel real de cada jugadora se mueve dentro de su margen
       de incertidumbre (mayor con pocas vueltas) y se juega el torneo muchas veces. Se cuenta cuántas veces gana
       cada combinación y cuántas entra cada jugadora. La suerte de un torneo concreto no cuenta aquí: solo la duda sobre el nivel. */
    const B = cfg.worlds || 30, SI = cfg.inner || 200, rw = rng((cfg.seed || 20261128) ^ 0x9e3779b9);
    const winsBy = all.map(() => 0), inTeam = Object.fromEntries(sims.map(x => [x.key, 0]));
    const wa = list.map(() => new Float32Array(SI * R));
    for (let w = 0; w < B; w++) {
      list.forEach((p, i) => { const off = gauss(rw) * p.m.levelSd; for (let s = 0; s < SI * R; s++) wa[i][s] = genHoles(p.m, rw, pars, off); });
      let bi = -1, bv = Infinity;
      all.forEach((c, ci) => {
        let t = 0;
        for (let s = 0; s < SI * R; s++) {
          for (let j = 0; j < N; j++) { vals[j] = wa[c.mem[j]][s]; ord[j] = j; }
          for (let a = 1; a < N; a++) { const o = ord[a]; let b = a - 1; while (b >= 0 && vals[ord[b]] > vals[o]) { ord[b + 1] = ord[b]; b--; } ord[b + 1] = o; }
          for (let j = 0; j < K; j++) t += vals[ord[j]];
        }
        if (t < bv) { bv = t; bi = ci; }
      });
      winsBy[bi]++; all[bi].mem.forEach(j => (inTeam[sims[j].key] += 1 / B));
    }
    const out = all.map((c, i) => {
      let sum = 0; for (let s = 0; s < S; s++) sum += c.tot[s];
      const m = sum / S; let v = 0; for (let s = 0; s < S; s++) v += (c.tot[s] - m) ** 2;
      const srt = Float32Array.from(c.tot).sort();
      return { keys: c.mem.map(j => sims[j].key), mean: m, perRound: m / R, sd: Math.sqrt(v / (S - 1)), q10: quant(srt, 0.1), q50: quant(srt, 0.5), q90: quant(srt, 0.9), pBest: winsBy[i] / B, share: Object.fromEntries(c.mem.map((j, x) => [sims[j].key, c.counted[x] / (S * R)])), _tot: c.tot };
    }).sort((a, b) => a.mean - b.mean);
    const best = out[0];
    /* probabilidad de que cada combinación saque mejor total que la recomendada (mismos torneos simulados) */
    out.forEach(c => { if (c === best) { c.pWinVsBest = null; return; } let w = 0; for (let s = 0; s < S; s++) w += c._tot[s] < best._tot[s] ? 1 : c._tot[s] === best._tot[s] ? 0.5 : 0; c.pWinVsBest = w / S; });
    /* 4. explicación: qué aporta cada una y quién sería la primera reserva */
    const keyOf = c => c.keys.slice().sort().join("|");
    const byKey = new Map(out.map(c => [keyOf(c), c]));
    const pBeat = (a, b) => { let w = 0; for (let s = 0; s < S; s++) w += a._tot[s] < b._tot[s] ? 1 : a._tot[s] === b._tot[s] ? 0.5 : 0; return w / S; };
    const members = best.keys.map(k => {
      const without = out.find(c => !c.keys.includes(k));
      /* mejor sustituta directa: misma combinación cambiando solo a esta jugadora */
      let swap = null;
      sims.forEach(x => {
        if (best.keys.includes(x.key)) return;
        const c = byKey.get(best.keys.filter(y => y !== k).concat(x.key).sort().join("|"));
        if (c && (!swap || c.mean < swap.c.mean)) swap = { key: x.key, c };
      });
      return { key: k, share: best.share[k], without: without ? { keys: without.keys, delta: (without.mean - best.mean) / R } : null, swap: swap ? { key: swap.key, delta: (swap.c.mean - best.mean) / R, pBeat: pBeat(best, swap.c) } : null };
    });
    const outsiders = sims.filter(x => !best.keys.includes(x.key)).map(x => {
      let bestSwap = null;
      best.keys.forEach(k => { const c = byKey.get(best.keys.filter(y => y !== k).concat(x.key).sort().join("|")); if (c && (!bestSwap || c.mean < bestSwap.c.mean)) bestSwap = { out: k, c }; });
      return { key: x.key, swap: bestSwap ? { out: bestSwap.out, delta: (bestSwap.c.mean - best.mean) / R } : null, pruned: pruned.includes(x.key) };
    }).sort((a, b) => (a.swap ? a.swap.delta : 99) - (b.swap ? b.swap.delta : 99));
    const second = out[1] || null;
    const res = {
      N, K, R, S, B, par: coursePar(cfg.course), pars, total: all.length, pruned, forced,
      indiv: sims.map(x => ({ key: x.key, perRound: x.mean, q10: x.q10, q90: x.q90, inTeam: inTeam[x.key] })).sort((a, b) => a.perRound - b.perRound),
      combos: out.slice(0, 40).map(c => ({ ...c, _tot: undefined })),
      best: { ...best, _tot: undefined }, members, outsiders,
      vsSecond: second ? { delta: (second.mean - best.mean) / R, pBeat: pBeat(best, second) } : null,
      hist: out.slice(0, 3).map(c => histogram(c._tot, R)),
    };
    res.evaluate = keys => {
      const k = keys.slice().sort().join("|"), c = byKey.get(k);
      if (c) return { ...c, _tot: undefined, rank: out.indexOf(c) + 1, vsBest: (c.mean - best.mean) / R, pBeatBest: c === best ? null : 1 - pBeat(best, c) - tieRate(best, c) };
      return null;
    };
    function tieRate(a, b) { let t = 0; for (let s = 0; s < S; s++) if (a._tot[s] === b._tot[s]) t++; return t / S; }
    return res;
  }
  function histogram(tot, R) {
    const v = Array.from(tot, x => x / R), lo = Math.floor(Math.min(...v)), hi = Math.ceil(Math.max(...v));
    const w = Math.max(0.5, (hi - lo) / 28), bins = [];
    for (let x = lo; x < hi + 1e-9; x += w) bins.push({ x0: x, x1: x + w, n: 0 });
    v.forEach(x => { const i = Math.min(bins.length - 1, Math.floor((x - lo) / w)); bins[i].n++; });
    return bins.map(b => ({ x: (b.x0 + b.x1) / 2, p: b.n / v.length }));
  }

  /* ---------- formatos por parejas e individuales contra una rival de referencia ----------
     team: [{key,m}] (las que van al torneo) · pool: [{key,m}] (todas las elegibles: de ahí sale la «rival media»)
     cfg: { course, S, seed } */
  function matchPlay(team, pool, cfg) {
    const S = cfg.S || 1500, pars = coursePars(cfg.course), H = pars.length, r = rng((cfg.seed || 20261128) ^ 0x5bd1e995);
    const gen = p => { const a = new Int8Array(S * H), tot = new Float32Array(S), buf = new Int8Array(H); for (let s = 0; s < S; s++) { tot[s] = genHoles(p.m, r, pars, gauss(r) * p.m.levelSd, buf); a.set(buf, s * H); } return { key: p.key, a, tot }; };
    const T = team.map(gen);
    const ref = (pool.length >= 2 ? pool : team).map(gen);
    /* rivales de cada simulación: jugadoras de referencia al azar (dos distintas para las parejas) */
    const riv = []; for (let s = 0; s < S; s++) { const i = (r() * ref.length) | 0; let j = (r() * ref.length) | 0; if (ref.length > 1) while (j === i) j = (r() * ref.length) | 0; riv.push([i, j]); }
    const res = (mine, theirs) => { let d = 0; for (let h = 0; h < H; h++) d += mine[h] < theirs[h] ? 1 : mine[h] > theirs[h] ? -1 : 0; return d > 0 ? 1 : d < 0 ? 0 : 0.5; };
    const A = new Int8Array(H), B = new Int8Array(H);
    const fill = (dst, kind, x, y, s) => { for (let h = 0; h < H; h++) { const u = x.a[s * H + h], v = y.a[s * H + h]; dst[h] = kind === "fs" ? (h % 2 ? v : u) : Math.min(u, v); } };
    const singles = T.map(x => {
      let pts = 0, win = 0, half = 0, sc = 0;
      for (let s = 0; s < S; s++) { const o = ref[riv[s][0]]; const v = res(x.a.subarray(s * H, s * H + H), o.a.subarray(s * H, s * H + H)); pts += v; if (v === 1) win++; else if (v === 0.5) half++; sc += x.tot[s]; }
      return { key: x.key, pts: pts / S, win: win / S, half: half / S, exp: sc / S };
    });
    const pairs = [];
    for (let i = 0; i < T.length; i++) for (let j = i + 1; j < T.length; j++) {
      const x = T[i], y = T[j], o = { keys: [x.key, y.key] };
      ["fs", "fb"].forEach(kind => {
        let pts = 0, win = 0, half = 0, sc = 0;
        for (let s = 0; s < S; s++) {
          fill(A, kind, x, y, s);
          const [a, b] = riv[s]; fill(B, kind, ref[a], ref[b], s);
          const v = res(A, B); pts += v; if (v === 1) win++; else if (v === 0.5) half++;
          for (let h = 0; h < H; h++) sc += A[h];
        }
        o[kind] = { pts: pts / S, win: win / S, half: half / S, exp: sc / S };
      });
      /* en mejor bola: cuánto mejora a la mejor de las dos jugando sola */
      o.fb.gain = Math.min(mean(Array.from(x.tot)), mean(Array.from(y.tot))) - o.fb.exp;
      pairs.push(o);
    }
    return { S, singles: singles.sort((a, b) => b.pts - a.pts), pairs, refN: ref.length };
  }
  /* mejor reparto de F parejas sin repetir jugadora (máximo de puntos esperados) */
  function bestPairs(pairs, kind, F) {
    if (!F) return [];
    let best = null;
    const rec = (start, used, chosen, pts) => {
      if (chosen.length === F) { if (!best || pts > best.pts) best = { pts, chosen: chosen.slice() }; return; }
      for (let i = start; i < pairs.length; i++) { const p = pairs[i]; if (p.keys.some(k => used.has(k))) continue; p.keys.forEach(k => used.add(k)); chosen.push(p); rec(i + 1, used, chosen, pts + p[kind].pts); chosen.pop(); p.keys.forEach(k => used.delete(k)); }
    };
    rec(0, new Set(), [], 0);
    return best ? best.chosen : [];
  }

  G.GolfSim = { model, strokePlay, matchPlay, bestPairs, coursePars, coursePar, nCk, rng };
})(typeof window !== "undefined" ? window : globalThis);
