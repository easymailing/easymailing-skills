#!/usr/bin/env node
// kb — búsqueda semántica en la Knowledge Base pública de Easymailing (OpenAI Vector Store)
// sobre `em-api openai-kb`. Solo lectura. Sin dependencias.
import { spawnSync } from "node:child_process";
import { writeFileSync, mkdtempSync, existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const EM_API = process.env.EM_API_BIN || (() => { const r = join(import.meta.dirname, "..", "..", "..", "bin", "em-api"); return existsSync(r) ? r : "em-api"; })();
// Dos almacenes: el general (web, blog, API, precios, legal) y el del Help Center nuevo
// (ayuda.easymailing.com), la única ayuda que se usa. El general todavía guarda los artículos de la
// ayuda antigua de Zendesk (type "help_center"): están retirados y se excluyen siempre.
const VECTOR_STORE_ID = process.env.EASYMAILING_KB_VECTOR_STORE_ID || "vs_697921a6ab408191bfb8c96447b733da";
const HELP_VECTOR_STORE_ID = process.env.EASYMAILING_KB_HELP_VECTOR_STORE_ID || "vs_6b0024d872648191ba3f877cdab47366";
const TIPO_AYUDA_NUEVA = "customer_app_help";
const TIPO_ZENDESK = "help_center";
const TIPOS = [TIPO_AYUDA_NUEVA, "api_docs", "prices", "legal", "integrations", "guides", "blog"];

function fallo(msg) { process.stderr.write(`kb: ${msg}\n`); process.exit(1); }
const AYUDA = `Uso: kb buscar "<consulta>" [--max N] [--type TIPO] [--full]
  --max N | --limit N      resultados (por defecto 5)
  --type TIPO | --filtro TIPO   ${TIPOS.join(", ")}
  --full | --completo      contenido completo de cada resultado`;

const [cmd, ...resto] = process.argv.slice(2);
if (cmd !== "buscar") { process.stdout.write(AYUDA + "\n"); process.exit(cmd === undefined || cmd === "--help" || cmd === "-h" ? 0 : 1); }

let consulta = "", tipo = "", max = 5, completo = false;
for (let i = 0; i < resto.length; i++) {
  const a = resto[i];
  if (a === "--max" || a === "--limit") max = resto[++i];
  else if (a === "--type" || a === "--filtro") tipo = resto[++i] ?? "";
  else if (a === "--full" || a === "--completo") completo = true;
  else if (a === "--help" || a === "-h") { process.stdout.write(AYUDA + "\n"); process.exit(0); }
  else consulta = a;
}
if (!consulta) fallo(`consulta requerida.\n${AYUDA}`);
if (!/^\d+$/.test(String(max)) || Number(max) < 1) fallo("--max debe ser un entero positivo");
if (tipo === TIPO_ZENDESK) fallo(`la ayuda antigua de Zendesk está retirada. Busca con --type ${TIPO_AYUDA_NUEVA} en ayuda.easymailing.com.`);
if (tipo && !TIPOS.includes(tipo)) fallo(`tipo '${tipo}' no válido. Tipos: ${TIPOS.join(" ")}`);

const dir = mkdtempSync(join(tmpdir(), "kb-"));
function buscarEn(almacen, filtros, n) {
  const body = { query: consulta, max_num_results: Number(max) };
  if (filtros) body.filters = filtros;
  const f = join(dir, `body-${n}.json`);
  writeFileSync(f, JSON.stringify(body));
  const r = spawnSync(EM_API, ["openai-kb", "POST", `/vector_stores/${almacen}/search`, "--data", `@${f}`], { encoding: "utf8" });
  if (r.status !== 0) return { error: `la búsqueda falló${r.stderr ? `: ${r.stderr.trim()}` : ""}` };
  try { return { datos: JSON.parse(r.stdout).data || [] }; } catch { return { error: "respuesta no válida de OpenAI" }; }
}

let datos;
if (tipo === TIPO_AYUDA_NUEVA) {
  const a = buscarEn(HELP_VECTOR_STORE_ID, null, 1);
  if (a.error) fallo(a.error);
  datos = a.datos;
} else if (tipo) {
  const g = buscarEn(VECTOR_STORE_ID, { type: "eq", key: "type", value: tipo }, 1);
  if (g.error) fallo(g.error);
  datos = g.datos;
} else {
  // Sin tipo: los dos almacenes (el general sin Zendesk), mezclados por puntuación. Si el de la ayuda nueva falla, se avisa y se sigue.
  const g = buscarEn(VECTOR_STORE_ID, { type: "ne", key: "type", value: TIPO_ZENDESK }, 1);
  if (g.error) fallo(g.error);
  const a = buscarEn(HELP_VECTOR_STORE_ID, null, 2);
  if (a.error) process.stderr.write(`kb: aviso: no se pudo consultar el Help Center nuevo (${a.error})\n`);
  datos = [...g.datos, ...(a.datos || [])].sort((x, y) => (y.score ?? 0) - (x.score ?? 0)).slice(0, Number(max));
}
// Algunas referencias indexadas aún usan el alias. Solo cambiamos la cita pública del artículo.
function urlDeCita({ type, url }) {
  if (type !== TIPO_AYUDA_NUEVA || typeof url !== "string") return url;
  return url.replace(
    /^https:\/\/soporte\.easymailing\.com\/(es|en)\/(?!mis-tickets\b|equipo\b|contacto\b)/,
    "https://ayuda.easymailing.com/$1/",
  );
}

for (const x of datos) {
  const a = x.attributes || {};
  const texto = x.content?.[0]?.text ?? "";
  const score = Math.floor((x.score ?? 0) * 100) / 100;
  process.stdout.write(`---\n${a.title}\nType: ${a.type}  Score: ${score}\nURL: ${urlDeCita(a)}\n${completo ? texto : [...texto].slice(0, 300).join("") + "..."}\n\n`);
}
process.stdout.write(`--- ${datos.length} resultado(s) encontrado(s) ---\n`);
