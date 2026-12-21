// API del área privada (Cloudflare Pages Functions + D1).
// Todo lo que no sea /api/login exige una sesión válida. La contraseña nunca está en el código:
// en la base de datos solo hay su hash PBKDF2 con sal.

const SESSION_HOURS = 12;
const MAX_FAILS_IP = 5;          // intentos fallidos por IP...
const WINDOW_MIN = 15;           // ...en esta ventana de minutos
const MAX_FAILS_GLOBAL = 40;     // freno global por hora (ataques desde muchas IP)
const MAX_DATA = 1_800_000;      // tamaño máximo del informe normalizado (bytes)
const MAX_FILE = 1_400_000;      // tamaño máximo del Excel original en base64 (bytes)
const COOKIE = "gs_ses";
const DEVICE = "gs_dev";         // navegador donde ya se ha entrado bien alguna vez: un ataque desde fuera no lo puede dejar bloqueado
const DEVICE_DAYS = 180;

// Histórico de España en los Europeos por equipos (sale de pipeline/ega.py). Va dentro de la función, no como archivo público.
import EGA from "../../lib/ega.json";
import GEO from "../../lib/meteo_geo.json";
import JUG from "../../lib/jugadoras.json";

const enc = new TextEncoder();
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const now = () => Math.floor(Date.now() / 1000);

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "x-robots-tag": "noindex",
      ...extra,
    },
  });
}

async function sha256(s) {
  return b64(await crypto.subtle.digest("SHA-256", enc.encode(s)));
}

async function pbkdf2(pass, saltB64, it) {
  const key = await crypto.subtle.importKey("raw", enc.encode(pass), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: unb64(saltB64), iterations: it }, key, 256);
  return new Uint8Array(bits);
}

function sameBytes(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}

function cookieOf(req, name) {
  const c = req.headers.get("cookie") || "";
  for (const part of c.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
  return null;
}
/* ---------- torneos detectados: ¿puntúan para la clasificación nacional? ----------
   Solo se guarda el identificador del torneo y la decisión (1 puntúa, 0 no puntúa); sin decisión = por revisar.
   La lectura es pública porque la web pública la necesita y no contiene ningún dato de las jugadoras. */
let puntReady = false;
async function puntTable(env) {
  if (puntReady) return;
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS puntua (ev TEXT PRIMARY KEY, v INTEGER NOT NULL, updated INTEGER NOT NULL)").run();
  puntReady = true;
}
const PUNT_EV = /^(nac|ncaa)_[a-z0-9]{2,30}$/; // decisión por circuito: NCAA y Nacional no se mezclan
async function listPunt(env) {
  await puntTable(env);
  const r = await env.DB.prepare("SELECT ev,v FROM puntua").all();
  const rows = r.results || [];
  return json({ si: rows.filter(x => x.v === 1).map(x => x.ev), no: rows.filter(x => x.v === 0).map(x => x.ev) }, 200,
    { "cache-control": "public, max-age=60" });
}
async function putPunt(env, req, ev) {
  if (!sameOrigin(req)) return json({ error: "Origen no permitido" }, 403);
  if (!PUNT_EV.test(ev)) return json({ error: "Torneo no válido" }, 400);
  await puntTable(env);
  let body; try { body = await readJson(req, 200); } catch (e) { return json({ error: "Datos no válidos" }, 400); }
  if (body.v === null) { await env.DB.prepare("DELETE FROM puntua WHERE ev=?").bind(ev).run(); return json({ ok: true }); }
  if (body.v !== 0 && body.v !== 1) return json({ error: "Valor no válido" }, 400);
  await env.DB.prepare("INSERT INTO puntua (ev,v,updated) VALUES (?,?,?) ON CONFLICT(ev) DO UPDATE SET v=excluded.v, updated=excluded.updated").bind(ev, body.v, Date.now()).run();
  return json({ ok: true });
}


export async function session(env, req) {
  const tok = cookieOf(req, COOKIE);
  if (!tok || !/^[A-Za-z0-9_-]{30,80}$/.test(tok)) return null;
  const row = await env.DB.prepare("SELECT exp FROM sessions WHERE id=?").bind(await sha256(tok)).first();
  return row && row.exp > now() ? row : null;
}

function sameOrigin(req) {
  // Peticiones que cambian algo: solo desde la propia web (además de SameSite=Strict en la cookie).
  const o = req.headers.get("origin");
  if (!o) return false;
  try { return new URL(o).host === new URL(req.url).host; } catch { return false; }
}

async function readJson(req, limit) {
  const len = +(req.headers.get("content-length") || 0);
  if (len > limit) throw new Error("demasiado grande");
  const txt = await req.text();
  if (txt.length > limit) throw new Error("demasiado grande");
  return JSON.parse(txt);
}

/* Solo sirve para que un ataque no bloquee a la dueña: NO da acceso, la contraseña hace falta igual */
async function knownDevice(env, req, t) {
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS devices (id TEXT PRIMARY KEY, exp INTEGER NOT NULL)").run();
  const d = cookieOf(req, DEVICE); if (!d || !/^[A-Za-z0-9_-]{30,80}$/.test(d)) return null;
  const id = await sha256(d), row = await env.DB.prepare("SELECT exp FROM devices WHERE id=?").bind(id).first();
  return row && row.exp > t ? id : null;
}

async function login(env, req) {
  if (!sameOrigin(req)) return json({ error: "Origen no permitido" }, 403);
  const ip = req.headers.get("cf-connecting-ip") || "0";
  const t = now();
  const db = env.DB;
  await db.prepare("DELETE FROM attempts WHERE ts < ?").bind(t - 86400).run();
  /* Un navegador conocido lleva su propia cuenta de fallos (5 cada 15 minutos) y no le afecta el freno global */
  const dev = await knownDevice(env, req, t), who = dev ? "dev:" + dev.slice(0, 40) : ip;
  /* Primero se apunta el intento y luego se cuenta: así, muchos a la vez no se saltan el límite */
  const mine = (await db.prepare("INSERT INTO attempts (ip,ts) VALUES (?,?)").bind(who, t).run()).meta.last_row_id;
  const undo = () => db.prepare("DELETE FROM attempts WHERE rowid=?").bind(mine).run();
  const ipFails = (await db.prepare("SELECT COUNT(*) n, MIN(ts) f FROM attempts WHERE ip=? AND ts>? AND rowid<?").bind(who, t - WINDOW_MIN * 60, mine).first()) || {};
  if (ipFails.n >= MAX_FAILS_IP) {
    await undo();
    const wait = Math.max(1, Math.ceil((ipFails.f + WINDOW_MIN * 60 - t) / 60));
    return json({ error: `Demasiados intentos. Espera ${wait} min y vuelve a probar.` }, 429);
  }
  if (!dev) {
    const glob = (await db.prepare("SELECT COUNT(*) n FROM attempts WHERE ts>? AND rowid<? AND ip NOT LIKE 'dev:%'").bind(t - 3600, mine).first()) || {};
    if (glob.n >= MAX_FAILS_GLOBAL) { await undo(); return json({ error: "Acceso bloqueado temporalmente por seguridad. Prueba dentro de una hora." }, 429); }
  }

  let body;
  try { body = await readJson(req, 2000); } catch { return json({ error: "Petición no válida" }, 400); }
  const user = String(body.user || "").trim().toLowerCase();
  const pass = String(body.pass || "");
  const cfg = Object.fromEntries((await db.prepare("SELECT k,v FROM config").all()).results.map(r => [r.k, r.v]));
  let ok = false;
  if (cfg.pw_hash && pass.length <= 200) {
    const h = await pbkdf2(pass, cfg.pw_salt, +cfg.pw_it || 100000);
    ok = sameBytes(h, unb64(cfg.pw_hash)) && user === cfg.user;
  }
  if (!ok) {
    const left = MAX_FAILS_IP - (ipFails.n || 0) - 1;
    return json({ error: left > 0 ? `Usuario o contraseña incorrectos. Te quedan ${left} intento${left === 1 ? "" : "s"}.` : `Usuario o contraseña incorrectos. Acceso bloqueado ${WINDOW_MIN} min.` }, 401);
  }
  await db.prepare("DELETE FROM attempts WHERE ip=?").bind(who).run();
  await db.prepare("DELETE FROM sessions WHERE exp < ?").bind(t).run();
  const raw = crypto.getRandomValues(new Uint8Array(32));
  const tok = b64(raw).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const exp = t + SESSION_HOURS * 3600;
  await db.prepare("INSERT INTO sessions (id,exp,created) VALUES (?,?,?)").bind(await sha256(tok), exp, t).run();
  const res = json({ ok: true, exp });
  res.headers.append("set-cookie", `${COOKIE}=${tok}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_HOURS * 3600}`);
  if (!dev) {
    const d = b64(crypto.getRandomValues(new Uint8Array(32))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    await db.prepare("DELETE FROM devices WHERE exp < ?").bind(t).run();
    await db.prepare("INSERT INTO devices (id,exp) VALUES (?,?)").bind(await sha256(d), t + DEVICE_DAYS * 86400).run();
    res.headers.append("set-cookie", `${DEVICE}=${d}; Path=/api; HttpOnly; Secure; SameSite=Strict; Max-Age=${DEVICE_DAYS * 86400}`);
  }
  return res;
}

async function logout(env, req) {
  const tok = cookieOf(req, COOKIE);
  if (tok) await env.DB.prepare("DELETE FROM sessions WHERE id=?").bind(await sha256(tok)).run();
  return json({ ok: true }, 200, { "set-cookie": `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0` });
}

const okMode = m => m === "ncaa" || m === "nac";
const okPid = p => /^[a-z0-9]{2,10}$/.test(p || "");

async function listReports(env, url) {
  const mode = url.searchParams.get("mode");
  if (mode && !okMode(mode)) return json({ error: "Modo no válido" }, 400);
  const q = mode
    ? env.DB.prepare("SELECT id,mode,pid,period,source,created,data,warnings,file_name, (file_b64 IS NOT NULL) has_file FROM reports WHERE mode=? ORDER BY created").bind(mode)
    : env.DB.prepare("SELECT id,mode,pid,period,source,created,data,warnings,file_name, (file_b64 IS NOT NULL) has_file FROM reports ORDER BY created");
  const rows = (await q.all()).results.map(r => ({ ...r, data: JSON.parse(r.data), warnings: r.warnings ? JSON.parse(r.warnings) : [] }));
  return json({ reports: rows });
}

/* Lista de jugadoras de cada circuito: solo se admite un informe de alguien que esté en la suya (NCAA y Nacional no se mezclan) */
const ROSTER = { ncaa: new Set(JUG.ncaa.map(p => p.id)), nac: new Set(JUG.nac.map(p => p.id)) };
/* Última barrera: aunque algo falle en el navegador, un dato imposible no llega a la base de datos */
function badRounds(rounds) {
  if (rounds.length > 600) return "hay demasiadas vueltas";
  const lim = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
  const int = (v, lo, hi) => v == null || (Number.isInteger(v) && v >= lo && v <= hi), num = (v, lo, hi) => v == null || (typeof v === "number" && isFinite(v) && v >= lo && v <= hi);
  const TYPES = [null, "Torneo", "Práctica", "Clasificación"];
  for (let i = 0; i < rounds.length; i++) {
    const r = rounds[i], n = `vuelta ${i + 1}: `; if (!r || typeof r !== "object") return n + "no es válida";
    if (r.date != null) { const d = typeof r.date === "string" && /^\d{4}-\d\d-\d\d$/.test(r.date) ? new Date(r.date + "T12:00:00Z") : null; if (!d || isNaN(d) || d.toISOString().slice(0, 10) !== r.date || r.date < "2000-01-01" || r.date > lim) return n + "la fecha no es posible"; }
    if (!TYPES.includes(r.type ?? null)) return n + "el tipo no es válido";
    if (r.event != null && (typeof r.event !== "string" || r.event.length > 200)) return n + "el torneo no es válido";
    if (!int(r.score, 1, 200) || !int(r.par, 3, 80) || !int(r.tp, -30, 100) || !int(r.nHoles, 1, 18) || !int(r.rnd, 1, 20)) return n + "el resultado no es posible";
    if (r.complete && ((r.score == null && r.tp == null) || (r.score != null && (r.score < 55 || r.score > 130)))) return n + "el resultado no es posible";
    if (r.score != null && r.par != null && r.tp != null && r.score - r.par !== r.tp) return n + "los golpes y el par no cuadran";
    const H = r.holes == null ? [] : r.holes; if (!Array.isArray(H) || H.length > 18) return n + "los hoyos no son válidos";
    const seen = new Set(); let sc = 0, pr = 0;
    for (const h of H) {
      if (!h || !Number.isInteger(h.h) || h.h < 1 || h.h > 18 || seen.has(h.h) || !Number.isInteger(h.par) || h.par < 3 || h.par > 6 || !Number.isInteger(h.sc) || h.sc < 1 || h.sc > 15 || !int(h.putts, 0, 7) || !int(h.pen, 0, 6) || (h.putts != null && h.putts > h.sc)) return n + "hay un hoyo con datos imposibles";
      seen.add(h.h); sc += h.sc; pr += h.par;
    }
    if (H.length && (r.score !== sc || r.par !== pr)) return n + "la suma de los hoyos no coincide con el resultado";
    const a = r.agg || {}; for (const [k, hi] of [["putts", 60], ["onep", 18], ["threep", 18], ["birdies", 18], ["eagles", 18], ["pars", 18], ["bogeys", 18], ["dbl", 18], ["triples", 18], ["pen", 20], ["gir", 18], ["fw", 18], ["fwN", 18], ["fwPct", 100], ["scr", 1]]) if (!num(a[k], 0, hi)) return n + "hay una estadística imposible";
    if (a.fw != null && a.fwN != null && a.fw > a.fwN) return n + "hay más calles acertadas que calles";
  }
  return null;
}

async function saveReport(env, req) {
  if (!sameOrigin(req)) return json({ error: "Origen no permitido" }, 403);
  let b;
  try { b = await readJson(req, MAX_DATA + MAX_FILE + 20000); } catch (e) { return json({ error: "El archivo es demasiado grande o no es válido" }, 413); }
  if (!okMode(b.mode) || !okPid(b.pid)) return json({ error: "Jugadora no válida" }, 400);
  if (!ROSTER[b.mode].has(b.pid)) return json({ error: `Esa jugadora no está en ${b.mode === "ncaa" ? "NCAA" : "Nacional"}` }, 400);
  const period = String(b.period || "").trim().slice(0, 80);
  if (!period) return json({ error: "Falta el nombre del informe" }, 400);
  const data = JSON.stringify(b.data || {});
  if (data.length > MAX_DATA) return json({ error: "Demasiados datos en un solo Excel" }, 413);
  const isPdf = b.data && b.data.kind === "rfeg";
  if (isPdf && !(b.data.sum && typeof b.data.sum === "object")) return json({ error: "El PDF no tiene estadísticas válidas" }, 400);
  if (!isPdf && (!Array.isArray(b.data && b.data.rounds) || !b.data.rounds.length)) return json({ error: "El Excel no tiene vueltas válidas" }, 400);
  const wrong = isPdf ? null : badRounds(b.data.rounds);
  if (wrong) return json({ error: `Hay un dato que no puede ser (${wrong}). No se ha guardado nada.` }, 400);
  /* informes que este sustituye: solo de la misma jugadora y circuito */
  const rep = Array.isArray(b.replaces) ? b.replaces : []; if (rep.length > 20 || !rep.every(x => typeof x === "string" && /^[0-9a-f-]{36}$/.test(x))) return json({ error: "Informe a sustituir no válido" }, 400);
  const file = typeof b.file_b64 === "string" && b.file_b64.length <= MAX_FILE && /^[A-Za-z0-9+/=]+$/.test(b.file_b64) ? b.file_b64 : null;
  const id = crypto.randomUUID();
  const warnings = JSON.stringify((Array.isArray(b.warnings) ? b.warnings : []).slice(0, 60).map(w => String(w).slice(0, 400)));
  /* guardar el nuevo y borrar el anterior van juntos: o se hacen los dos o ninguno */
  await env.DB.batch([
    env.DB.prepare("INSERT INTO reports (id,mode,pid,period,source,created,data,warnings,file_name,file_b64) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .bind(id, b.mode, b.pid, period, String(b.source || "").slice(0, 40), now(), data, warnings, String(b.file_name || "").slice(0, 160), file),
    ...rep.map(x => env.DB.prepare("DELETE FROM reports WHERE id=? AND mode=? AND pid=?").bind(x, b.mode, b.pid)),
  ]);
  return json({ ok: true, id, file_saved: !!file });
}

async function delReport(env, req, id) {
  if (!sameOrigin(req)) return json({ error: "Origen no permitido" }, 403);
  if (!/^[0-9a-f-]{36}$/.test(id)) return json({ error: "Informe no válido" }, 400);
  const r = await env.DB.prepare("DELETE FROM reports WHERE id=?").bind(id).run();
  return json({ ok: true, deleted: r.meta.changes });
}

async function renameReport(env, req, id) {
  if (!sameOrigin(req)) return json({ error: "Origen no permitido" }, 403);
  if (!/^[0-9a-f-]{36}$/.test(id)) return json({ error: "Informe no válido" }, 400);
  let b; try { b = await readJson(req, 2000); } catch { return json({ error: "Petición no válida" }, 400); }
  const period = String(b.period || "").trim().slice(0, 80);
  if (!period) return json({ error: "Falta el nombre del periodo" }, 400);
  await env.DB.prepare("UPDATE reports SET period=? WHERE id=?").bind(period, id).run();
  return json({ ok: true });
}

async function getFile(env, id) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return json({ error: "Informe no válido" }, 400);
  const r = await env.DB.prepare("SELECT file_name,file_b64 FROM reports WHERE id=?").bind(id).first();
  if (!r || !r.file_b64) return json({ error: "No hay archivo guardado" }, 404);
  const name = (r.file_name || "estadisticas.xlsx").replace(/[^\w.\- ()áéíóúñÁÉÍÓÚÑ]/g, "_");
  return new Response(unb64(r.file_b64), {
    headers: {
      "content-type": /\.pdf$/i.test(name) ? "application/pdf" : /\.(csv|txt|tsv)$/i.test(name) ? "text/csv" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
      "cache-control": "no-store",
      "x-robots-tag": "noindex",
    },
  });
}

/* ---------- entrenador: condiciones y vueltas de práctica por torneo ---------- */
const MAX_COACH = 60_000;
let coachReady = false;
async function coachTable(env) {
  if (coachReady) return;
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS coach (k TEXT PRIMARY KEY, ev TEXT NOT NULL, data TEXT NOT NULL, updated INTEGER NOT NULL)").run();
  await env.DB.prepare("CREATE INDEX IF NOT EXISTS coach_ev ON coach(ev)").run();
  coachReady = true;
}
const COACH_K = /^[a-z0-9]{2,20}\|[a-z0-9|._-]{1,80}$/i;
async function listCoach(env, url) {
  await coachTable(env);
  const ev = url.searchParams.get("ev") || "";
  if (!/^[a-z0-9]{2,20}$/i.test(ev)) return json({ error: "Torneo no válido" }, 400);
  const r = await env.DB.prepare("SELECT k,data,updated FROM coach WHERE ev=?").bind(ev).all();
  return json({ items: (r.results || []).map(x => ({ k: x.k, updated: x.updated, data: JSON.parse(x.data) })) });
}
async function putCoach(env, req, k) {
  if (!sameOrigin(req)) return json({ error: "Origen no permitido" }, 403);
  await coachTable(env);
  if (!COACH_K.test(k)) return json({ error: "Clave no válida" }, 400);
  const raw = await req.text();
  if (raw.length > MAX_COACH) return json({ error: "Demasiados datos" }, 413);
  let data; try { data = JSON.parse(raw); } catch (e) { return json({ error: "Datos no válidos" }, 400); }
  const ev = k.split("|")[0], now = Date.now();
  await env.DB.prepare("INSERT INTO coach (k,ev,data,updated) VALUES (?,?,?,?) ON CONFLICT(k) DO UPDATE SET data=excluded.data, updated=excluded.updated").bind(k, ev, JSON.stringify(data), now).run();
  return json({ ok: true, updated: now });
}
async function delCoach(env, req, k) {
  if (!sameOrigin(req)) return json({ error: "Origen no permitido" }, 403);
  await coachTable(env);
  if (!COACH_K.test(k)) return json({ error: "Clave no válida" }, 400);
  await env.DB.prepare("DELETE FROM coach WHERE k=?").bind(k).run();
  return json({ ok: true });
}

/* ---------- meteorología del campo (Open-Meteo, sin clave). Solo se envían las coordenadas del campo. ---------- */
const DAY = 86400000;
const SECT = ["N", "NE", "E", "SE", "S", "SO", "O", "NO"];
const iso = d => d.toISOString().slice(0, 10);
function playHours(h) { // horas de juego 8–19 h locales
  const out = [];
  h.time.forEach((t, i) => { const hr = +t.slice(11, 13); if (hr >= 8 && hr <= 19) out.push({ d: t.slice(0, 10), t: h.temperature_2m[i], p: h.precipitation[i] || 0, w: h.wind_speed_10m[i], dir: h.wind_direction_10m[i], g: h.wind_gusts_10m[i], pp: h.precipitation_probability ? h.precipitation_probability[i] : null }); });
  return out;
}
function windStats(H) {
  let x = 0, y = 0, w = 0; const sec = new Array(8).fill(0);
  H.forEach(o => { if (o.w == null || o.dir == null) return; const r = o.dir * Math.PI / 180; x += o.w * Math.sin(r); y += o.w * Math.cos(r); w += o.w; sec[Math.round(o.dir / 45) % 8] += 1; });
  const n = H.filter(o => o.w != null).length || 1, tot = sec.reduce((a, b) => a + b, 0) || 1;
  const dir = (Math.atan2(x, y) * 180 / Math.PI + 360) % 360, steady = Math.hypot(x, y) / (w || 1); // 1 = siempre del mismo lado
  const top = sec.indexOf(Math.max(...sec));
  return { speed: w / n, dir: Math.round(dir), main: top * 45, mainName: SECT[top], steady, rose: sec.map(v => v / tot), gust: H.reduce((a, o) => a + (o.g || 0), 0) / n };
}
async function om(url) {
  const cache = caches.default, key = new Request(url);
  let r = await cache.match(key);
  if (!r) {
    r = await fetch(url, { headers: { "user-agent": "golf-espanolas (area privada)" } });
    if (!r.ok) throw new Error("meteo " + r.status);
    r = new Response(r.body, r); r.headers.set("cache-control", url.includes("archive") ? "max-age=604800" : "max-age=3600");
    await cache.put(key, r.clone());
  }
  return r.json();
}
async function meteo(url) {
  const ev = GEO.events[url.searchParams.get("ev") || ""]; if (!ev) return json({ error: "Torneo no válido" }, 400);
  const c = GEO.courses[ev.course]; if (!c) return json({ error: "Campo sin ubicación" }, 404);
  const H = "temperature_2m,precipitation,wind_speed_10m,wind_direction_10m,wind_gusts_10m";
  const a = new Date(ev.a + "T12:00:00Z"), b = new Date(ev.b + "T12:00:00Z"), now = new Date();
  const base = { course: ev.course, lat: c.lat, lon: c.lon, a: ev.a, b: ev.b, source: "Open-Meteo" };
  if (a - now < 15 * DAY && b - now > -DAY) { // previsión real: hasta 16 días
    const j = await om(`https://api.open-meteo.com/v1/forecast?latitude=${c.lat}&longitude=${c.lon}&hourly=${H},precipitation_probability&timezone=auto&forecast_days=16&wind_speed_unit=kmh`);
    const P = playHours(j.hourly), days = [];
    for (let d = new Date(a); d <= b; d = new Date(+d + DAY)) {
      const k = iso(d), hs = P.filter(o => o.d === k); if (!hs.length) continue;
      days.push({ date: k, tmin: Math.min(...hs.map(o => o.t)), tmax: Math.max(...hs.map(o => o.t)), temp: hs.reduce((s, o) => s + o.t, 0) / hs.length, rain: hs.reduce((s, o) => s + o.p, 0), prob: Math.max(...hs.map(o => o.pp || 0)), gustMax: Math.max(...hs.map(o => o.g || 0)), ...windStats(hs) });
    }
    return json({ ...base, mode: "forecast", days }, 200, { "cache-control": "private, max-age=1800" });
  }
  // lo normal en esas fechas: los últimos 10 años, del día antes al día después del torneo
  const y1 = now.getUTCFullYear() - 1, ys = Array.from({ length: 10 }, (_, i) => y1 - i);
  const md = d => iso(d).slice(5), sa = md(new Date(+a - DAY)), sb = md(new Date(+b + DAY));
  const res = await Promise.all(ys.map(y => om(`https://archive-api.open-meteo.com/v1/archive?latitude=${c.lat}&longitude=${c.lon}&start_date=${y}-${sa}&end_date=${y}-${sb}&hourly=${H}&timezone=auto&wind_speed_unit=kmh`).catch(() => null)));
  const P = res.filter(Boolean).flatMap(j => playHours(j.hourly));
  if (!P.length) return json({ error: "Sin datos de meteorología" }, 502);
  const byDay = {}; P.forEach(o => { (byDay[o.d] = byDay[o.d] || []).push(o); });
  const D = Object.values(byDay), wet = D.filter(h => h.reduce((s, o) => s + o.p, 0) >= 1).length, windy = D.filter(h => h.reduce((s, o) => s + o.w, 0) / h.length >= 20).length;
  return json({ ...base, mode: "climate", years: [ys[ys.length - 1], ys[0]], days: D.length, temp: P.reduce((s, o) => s + o.t, 0) / P.length, tmax: D.reduce((s, h) => s + Math.max(...h.map(o => o.t)), 0) / D.length, wetDays: wet / D.length, windyDays: windy / D.length, ...windStats(P) }, 200, { "cache-control": "private, max-age=86400" });
}


/* ---------- Documentos subidos a mano: circulares, reglamentos, fotos de cromos ---------- */
const DOC_PART = 1_500_000;        // trozo de base64 por fila (D1 admite filas de hasta 2 MB)
const MAX_DOC = 14_000_000;        // ~10 MB de archivo
const DOC_G = /^[a-z0-9_]{2,20}$/;
async function ensureDocs(env) {
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS docs (id TEXT PRIMARY KEY, g TEXT NOT NULL, title TEXT NOT NULL, note TEXT, url TEXT, file_name TEXT, mime TEXT, size INTEGER, parts INTEGER, created INTEGER NOT NULL)").run();
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS doc_parts (id TEXT NOT NULL, i INTEGER NOT NULL, b64 TEXT NOT NULL, PRIMARY KEY (id, i))").run();
}
async function listDocs(env) {
  await ensureDocs(env);
  const r = await env.DB.prepare("SELECT id,g,title,note,url,file_name,mime,size,created FROM docs ORDER BY created DESC").all();
  return json({ docs: r.results || [] });
}
async function saveDoc(env, req) {
  if (!sameOrigin(req)) return json({ error: "Origen no permitido" }, 403);
  await ensureDocs(env);
  let b; try { b = await readJson(req, MAX_DOC + 20000); } catch { return json({ error: "El archivo es demasiado grande (máximo unos 10 MB)" }, 413); }
  const g = String(b.g || ""), title = String(b.title || "").trim().slice(0, 160);
  if (!DOC_G.test(g) || !title) return json({ error: "Faltan el apartado o el título" }, 400);
  const url = typeof b.url === "string" && /^https:\/\/[^\s"<>]{4,600}$/.test(b.url) ? b.url : null;
  const f = typeof b.file_b64 === "string" && b.file_b64.length <= MAX_DOC && /^[A-Za-z0-9+/=]+$/.test(b.file_b64) ? b.file_b64 : null;
  if (!url && !f) return json({ error: "Sube un archivo o pon un enlace" }, 400);
  const mime = f ? (/^image\/(jpeg|png|webp)$/.test(b.mime) ? b.mime : "application/pdf") : null;
  const id = crypto.randomUUID(), parts = f ? Math.ceil(f.length / DOC_PART) : 0;
  const st = [env.DB.prepare("INSERT INTO docs (id,g,title,note,url,file_name,mime,size,parts,created) VALUES (?,?,?,?,?,?,?,?,?,?)")
    .bind(id, g, title, String(b.note || "").slice(0, 400), url, f ? String(b.file_name || "documento.pdf").slice(0, 160) : null, mime, f ? Math.floor(f.length * 3 / 4) : null, parts, now())];
  for (let i = 0; i < parts; i++) st.push(env.DB.prepare("INSERT INTO doc_parts (id,i,b64) VALUES (?,?,?)").bind(id, i, f.slice(i * DOC_PART, (i + 1) * DOC_PART)));
  await env.DB.batch(st);
  return json({ ok: true, id });
}
async function delDoc(env, req, id) {
  if (!sameOrigin(req)) return json({ error: "Origen no permitido" }, 403);
  if (!/^[0-9a-f-]{36}$/.test(id)) return json({ error: "Documento no válido" }, 400);
  await ensureDocs(env);
  await env.DB.batch([env.DB.prepare("DELETE FROM doc_parts WHERE id=?").bind(id), env.DB.prepare("DELETE FROM docs WHERE id=?").bind(id)]);
  return json({ ok: true });
}
async function getDoc(env, id) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return json({ error: "Documento no válido" }, 400);
  await ensureDocs(env);
  const d = await env.DB.prepare("SELECT file_name,mime FROM docs WHERE id=?").bind(id).first();
  if (!d || !d.file_name) return json({ error: "No hay archivo" }, 404);
  const r = await env.DB.prepare("SELECT b64 FROM doc_parts WHERE id=? ORDER BY i").bind(id).all();
  const bytes = unb64((r.results || []).map(x => x.b64).join(""));
  const name = d.file_name.replace(/[^\w.\- ()áéíóúñÁÉÍÓÚÑ]/g, "_");
  return new Response(bytes, { headers: { "content-type": d.mime || "application/pdf", "content-disposition": `inline; filename*=UTF-8''${encodeURIComponent(name)}`, "cache-control": "private, no-store", "x-robots-tag": "noindex", "x-content-type-options": "nosniff" } });
}

export async function onRequest(ctx) {
  const { request: req, env } = ctx;
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, "");
  try {
    if (!env.DB) return json({ error: "Base de datos no configurada" }, 500);
    if (path === "/api/login" && req.method === "POST") return await login(env, req);
    if (path === "/api/logout" && req.method === "POST") return await logout(env, req);
    if (path === "/api/puntuan" && req.method === "GET") return await listPunt(env);
    const ses = await session(env, req);
    if (!ses) return json({ error: "Sesión caducada o no iniciada" }, 401);
    if (path === "/api/me") return json({ ok: true, exp: ses.exp });
    if (path === "/api/ega" && req.method === "GET") return json(EGA);
    if (path === "/api/meteo" && req.method === "GET") return await meteo(url);
    if (path === "/api/coach" && req.method === "GET") return await listCoach(env, url);
    let mc = path.match(/^\/api\/coach\/(.+)$/);
    if (mc && req.method === "PUT") return await putCoach(env, req, decodeURIComponent(mc[1]));
    if (mc && req.method === "DELETE") return await delCoach(env, req, decodeURIComponent(mc[1]));
    const mp = path.match(/^\/api\/puntuan\/([a-z0-9_]+)$/);
    if (mp && req.method === "PUT") return await putPunt(env, req, mp[1]);
    if (path === "/api/docs" && req.method === "GET") return await listDocs(env);
    if (path === "/api/docs" && req.method === "POST") return await saveDoc(env, req);
    const md = path.match(/^\/api\/docs\/([0-9a-f-]+)(\/file)?$/);
    if (md && md[2] && req.method === "GET") return await getDoc(env, md[1]);
    if (md && !md[2] && req.method === "DELETE") return await delDoc(env, req, md[1]);
    if (path === "/api/reports" && req.method === "GET") return await listReports(env, url);
    if (path === "/api/reports" && req.method === "POST") return await saveReport(env, req);
    let m = path.match(/^\/api\/reports\/([0-9a-f-]+)$/);
    if (m && req.method === "DELETE") return await delReport(env, req, m[1]);
    if (m && req.method === "PATCH") return await renameReport(env, req, m[1]);
    m = path.match(/^\/api\/reports\/([0-9a-f-]+)\/file$/);
    if (m && req.method === "GET") return await getFile(env, m[1]);
    return json({ error: "No encontrado" }, 404);
  } catch (e) {
    return json({ error: "Error interno" }, 500);
  }
}
