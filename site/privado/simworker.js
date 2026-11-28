/* Hilo aparte para las simulaciones: la página no se congela mientras calcula. */
importScripts("sim.js");
const S = self.GolfSim;
let last = null;
const summary = (key, m) => ({ key, n: m.n, nT: m.nT, nP: m.nP, nX: m.nX, nW: m.nW, effN: m.effN, sd: m.sd, levelSd: m.levelSd, tpMean: m.tpMean, parMean: m.parMean, recent: m.recent, recentN: m.recentN, from: m.from, to: m.to, shift: m.shift, ev: m.ev });
self.onmessage = ev => {
  const q = ev.data;
  try {
    if (q.cmd === "run") {
      const t0 = Date.now();
      const ref = q.players.flatMap(p => p.rounds.map(r => r.date || "")).reduce((a, b) => (b > a ? b : a), "");
      const groupPool = { 3: [], 4: [], 5: [] };
      q.players.forEach(p => p.rounds.forEach(r => { if (r.complete && r.holes && r.type === "Torneo") r.holes.forEach(h => { if (groupPool[h.par]) groupPool[h.par].push(h.sc - h.par); }); }));
      const models = q.players.map(p => ({ key: p.key, m: S.model(p.rounds, { ...q.opt, ref, groupPool, course: q.fmt.course, eventManual: p.manual }) })).filter(x => x.m);
      const eligible = models.filter(x => x.m.n >= (q.opt.minN || 1));
      const f = q.fmt;
      const out = { id: q.id, models: models.map(x => summary(x.key, x.m)), eligible: eligible.map(x => x.key), course: f.course };
      out.exp = Object.fromEntries(models.map(x => [x.key, x.m.exp(f.course)]));
      if (f.stroke) {
        const sp = S.strokePlay(eligible, { N: f.N, K: f.K, R: f.R, S: 1500, course: f.course, forced: f.forced, maxCombos: 700, worlds: 60, inner: 100 });
        if (sp.error) out.spError = sp;
        else { last = sp; const { evaluate, ...rest } = sp; out.sp = rest; }
      } else last = null;
      const teamKeys = out.sp ? out.sp.best.keys : f.manual && f.manual.length ? f.manual : null;
      if (teamKeys && (f.foursomes || f.fourball || f.singles) && teamKeys.length >= 2) {
        const team = eligible.filter(x => teamKeys.includes(x.key));
        const mp = S.matchPlay(team, eligible, { course: f.course, S: 1500 });
        out.mp = { ...mp, fsBest: S.bestPairs(mp.pairs, "fs", Math.min(f.foursomes, Math.floor(team.length / 2))), fbBest: S.bestPairs(mp.pairs, "fb", Math.min(f.fourball, Math.floor(team.length / 2))), teamKeys };
      }
      out.ms = Date.now() - t0;
      self.postMessage(out);
    } else if (q.cmd === "eval") {
      self.postMessage({ id: q.id, ev: last ? last.evaluate(q.keys) : null });
    }
  } catch (e) { self.postMessage({ id: q.id, error: String(e && e.message || e) }); }
};
