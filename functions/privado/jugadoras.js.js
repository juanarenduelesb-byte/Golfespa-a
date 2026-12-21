// La lista de jugadoras del área privada solo se entrega con la sesión iniciada.
// Los datos están en lib/, fuera de la carpeta pública: sin sesión no hay ninguna dirección que los devuelva.
import JUG from "../../lib/jugadoras.json";
import { session } from "../api/[[path]].js";
const TXT = "window.JUG=" + JSON.stringify(JUG).replace(/</g, "\\u003c") + ";";
export async function onRequest({ request, env }) {
  let ok = false; try { ok = !!(await session(env, request)); } catch (e) {}
  return new Response(ok ? TXT : "/* hace falta iniciar sesión */", { headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex", "x-content-type-options": "nosniff" } });
}
