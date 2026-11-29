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

// Histórico de España en los Europeos por equipos (sale de pipeline/ega.py). Va dentro de la función, no como archivo público.
import EGA from "../../lib/ega.json";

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

async function session(env, req) {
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

async function login(env, req) {
  if (!sameOrigin(req)) return json({ error: "Origen no permitido" }, 403);
  const ip = req.headers.get("cf-connecting-ip") || "0";
  const t = now();
  const db = env.DB;
  await db.prepare("DELETE FROM attempts WHERE ts < ?").bind(t - 86400).run();
  const ipFails = (await db.prepare("SELECT COUNT(*) n, MIN(ts) f FROM attempts WHERE ip=? AND ts>?").bind(ip, t - WINDOW_MIN * 60).first()) || {};
  if (ipFails.n >= MAX_FAILS_IP) {
    const wait = Math.max(1, Math.ceil((ipFails.f + WINDOW_MIN * 60 - t) / 60));
    return json({ error: `Demasiados intentos. Espera ${wait} min y vuelve a probar.` }, 429);
  }
  const glob = (await db.prepare("SELECT COUNT(*) n FROM attempts WHERE ts>?").bind(t - 3600).first()) || {};
  if (glob.n >= MAX_FAILS_GLOBAL) return json({ error: "Acceso bloqueado temporalmente por seguridad. Prueba dentro de una hora." }, 429);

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
    await db.prepare("INSERT INTO attempts (ip,ts) VALUES (?,?)").bind(ip, t).run();
    const left = MAX_FAILS_IP - (ipFails.n || 0) - 1;
    return json({ error: left > 0 ? `Usuario o contraseña incorrectos. Te quedan ${left} intento${left === 1 ? "" : "s"}.` : `Usuario o contraseña incorrectos. Acceso bloqueado ${WINDOW_MIN} min.` }, 401);
  }
  await db.prepare("DELETE FROM attempts WHERE ip=?").bind(ip).run();
  await db.prepare("DELETE FROM sessions WHERE exp < ?").bind(t).run();
  const raw = crypto.getRandomValues(new Uint8Array(32));
  const tok = b64(raw).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const exp = t + SESSION_HOURS * 3600;
  await db.prepare("INSERT INTO sessions (id,exp,created) VALUES (?,?,?)").bind(await sha256(tok), exp, t).run();
  return json({ ok: true, exp }, 200, {
    "set-cookie": `${COOKIE}=${tok}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_HOURS * 3600}`,
  });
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

async function saveReport(env, req) {
  if (!sameOrigin(req)) return json({ error: "Origen no permitido" }, 403);
  let b;
  try { b = await readJson(req, MAX_DATA + MAX_FILE + 20000); } catch (e) { return json({ error: "El archivo es demasiado grande o no es válido" }, 413); }
  if (!okMode(b.mode) || !okPid(b.pid)) return json({ error: "Jugadora no válida" }, 400);
  const period = String(b.period || "").trim().slice(0, 80);
  if (!period) return json({ error: "Falta el nombre del periodo" }, 400);
  const data = JSON.stringify(b.data || {});
  if (data.length > MAX_DATA) return json({ error: "Demasiados datos en un solo Excel" }, 413);
  if (!Array.isArray(b.data && b.data.rounds) || !b.data.rounds.length) return json({ error: "El Excel no tiene vueltas válidas" }, 400);
  const file = typeof b.file_b64 === "string" && b.file_b64.length <= MAX_FILE && /^[A-Za-z0-9+/=]+$/.test(b.file_b64) ? b.file_b64 : null;
  const id = crypto.randomUUID();
  const warnings = JSON.stringify((Array.isArray(b.warnings) ? b.warnings : []).slice(0, 60).map(w => String(w).slice(0, 400)));
  await env.DB.prepare("INSERT INTO reports (id,mode,pid,period,source,created,data,warnings,file_name,file_b64) VALUES (?,?,?,?,?,?,?,?,?,?)")
    .bind(id, b.mode, b.pid, period, String(b.source || "").slice(0, 40), now(), data, warnings, String(b.file_name || "").slice(0, 160), file).run();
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

/* vuelve a guardar los datos de un informe leídos de nuevo de su Excel (cuando mejora el lector) */
async function updateData(env, req, id) {
  if (!sameOrigin(req)) return json({ error: "Origen no permitido" }, 403);
  if (!/^[0-9a-f-]{36}$/.test(id)) return json({ error: "Informe no válido" }, 400);
  let b; try { b = await readJson(req, MAX_DATA + 20000); } catch { return json({ error: "Demasiados datos" }, 413); }
  const data = JSON.stringify(b.data || {});
  if (data.length > MAX_DATA) return json({ error: "Demasiados datos en un solo Excel" }, 413);
  if (!Array.isArray(b.data && b.data.rounds) || !b.data.rounds.length) return json({ error: "El Excel no tiene vueltas válidas" }, 400);
  const warnings = JSON.stringify((Array.isArray(b.warnings) ? b.warnings : []).slice(0, 60).map(w => String(w).slice(0, 400)));
  const r = await env.DB.prepare("UPDATE reports SET data=?, warnings=?, source=? WHERE id=?").bind(data, warnings, String(b.source || "").slice(0, 40), id).run();
  return json({ ok: true, updated: r.meta.changes });
}

async function getFile(env, id) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return json({ error: "Informe no válido" }, 400);
  const r = await env.DB.prepare("SELECT file_name,file_b64 FROM reports WHERE id=?").bind(id).first();
  if (!r || !r.file_b64) return json({ error: "No hay archivo guardado" }, 404);
  const name = (r.file_name || "estadisticas.xlsx").replace(/[^\w.\- ()áéíóúñÁÉÍÓÚÑ]/g, "_");
  return new Response(unb64(r.file_b64), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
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

export async function onRequest(ctx) {
  const { request: req, env } = ctx;
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, "");
  try {
    if (!env.DB) return json({ error: "Base de datos no configurada" }, 500);
    if (path === "/api/login" && req.method === "POST") return await login(env, req);
    if (path === "/api/logout" && req.method === "POST") return await logout(env, req);
    const ses = await session(env, req);
    if (!ses) return json({ error: "Sesión caducada o no iniciada" }, 401);
    if (path === "/api/me") return json({ ok: true, exp: ses.exp });
    if (path === "/api/ega" && req.method === "GET") return json(EGA);
    if (path === "/api/coach" && req.method === "GET") return await listCoach(env, url);
    let mc = path.match(/^\/api\/coach\/(.+)$/);
    if (mc && req.method === "PUT") return await putCoach(env, req, decodeURIComponent(mc[1]));
    if (mc && req.method === "DELETE") return await delCoach(env, req, decodeURIComponent(mc[1]));
    if (path === "/api/reports" && req.method === "GET") return await listReports(env, url);
    if (path === "/api/reports" && req.method === "POST") return await saveReport(env, req);
    let m = path.match(/^\/api\/reports\/([0-9a-f-]+)$/);
    if (m && req.method === "DELETE") return await delReport(env, req, m[1]);
    if (m && req.method === "PATCH") return await renameReport(env, req, m[1]);
    m = path.match(/^\/api\/reports\/([0-9a-f-]+)\/data$/);
    if (m && req.method === "PUT") return await updateData(env, req, m[1]);
    m = path.match(/^\/api\/reports\/([0-9a-f-]+)\/file$/);
    if (m && req.method === "GET") return await getFile(env, m[1]);
    return json({ error: "No encontrado" }, 404);
  } catch (e) {
    return json({ error: "Error interno" }, 500);
  }
}
