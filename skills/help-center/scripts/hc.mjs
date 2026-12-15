#!/usr/bin/env node
// hc — herramientas locales del repo help-center (Help Center nuevo, soporte.easymailing.com):
// validar artículos, ver qué artículos cubren una pantalla y vigilar traducciones. No llama a ninguna API:
// el portal se despliega desde el propio repo y en Zendesk no se publica nada.
// La estructura de categorías y secciones vive en zendesk.json (nombre histórico del fichero).
import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join, relative, dirname, resolve, sep } from "node:path";
import { createHash } from "node:crypto";

const REPO = resolve(process.env.HELP_CENTER_DIR || process.cwd());
const cfgPath = join(REPO, "zendesk.json");

const fallo = (m, code = 1) => { process.stderr.write(`hc: ${m}\n`); process.exit(code); };
const sha = (s) => createHash("sha256").update(s).digest("hex").slice(0, 16);
const leerJSON = (p, def) => (existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : def);
const cfg = leerJSON(cfgPath, null) || fallo(`no hay zendesk.json en ${REPO}`);

// ---------- frontmatter ----------
function parse(file) {
  const t = readFileSync(file, "utf8");
  const m = t.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) return { fm: {}, body: t, raw: t };
  const fm = {};
  for (const l of m[1].split("\n")) {
    const k = l.match(/^([\w-]+):\s*(.*)$/); if (!k) continue;
    let v = k[2].trim();
    const sinComillas = (x) => x.trim().replace(/^(["'])(.*)\1$/, "$2");
    if (v.startsWith("[") && v.endsWith("]")) v = v.slice(1, -1).split(",").map(sinComillas).filter(Boolean);
    else if (v === "") v = null;
    else v = sinComillas(v);
    fm[k[1]] = v;
  }
  return { fm, body: m[2], raw: t };
}
// ---------- ficheros ----------
function articulos(locale) {
  const base = join(REPO, "articulos", locale); const out = [];
  const walk = (d) => { if (!existsSync(d)) return; for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (/\.mdx?$/.test(f)) out.push(p); } };
  walk(base); return out.sort();
}
const relDe = (file, locale) => relative(join(REPO, "articulos", locale), file).split(sep).join("/");
const parDe = (file, de, a) => join(REPO, "articulos", a, relDe(file, de));
const seccionesValidas = () => cfg.categorias.flatMap((c) => c.secciones.map((s) => `${c.clave}/${s.clave}`));
const imagenesDe = (file, body) => [...body.matchAll(/!\[[^\]]*\]\(([^)\s]+)\)/g)].map((m) => ({ ref: m[1], path: resolve(dirname(file), m[1]) }));
// hash para traduccion_de: el original sin la línea zendesk_id que dejó la antigua sincronización con Zendesk
const hashOrigen = (f) => sha(readFileSync(f, "utf8").replace(/^zendesk_id:.*\n/m, ""));

// ---------- comandos ----------
const [cmd, ...args] = process.argv.slice(2);

function check() {
  const errores = []; const secs = new Set(seccionesValidas());
  for (const l of cfg.locales) for (const file of articulos(l)) {
    const { fm, body } = parse(file); const rel = `${l}/${relDe(file, l)}`;
    for (const k of ["title", "seccion", "estado"]) if (!fm[k]) errores.push(`${rel}: falta '${k}'`);
    if (fm.seccion && !secs.has(fm.seccion)) errores.push(`${rel}: sección '${fm.seccion}' no existe en zendesk.json`);
    if (fm.estado && !["borrador", "publicado", "esperando-app"].includes(fm.estado)) errores.push(`${rel}: estado '${fm.estado}' inválido`);
    if (l !== cfg.locale_origen && !fm.traduccion_de) errores.push(`${rel}: falta 'traduccion_de'`);
    for (const img of imagenesDe(file, body)) if (!existsSync(img.path)) errores.push(`${rel}: falta la imagen ${img.ref}`);
  }
  if (errores.length) { process.stdout.write(errores.join("\n") + "\n"); process.exit(1); }
  process.stdout.write("check: OK\n");
}

switch (cmd) {
  case "sync": case "estructura": fallo(`'${cmd}' escribía en Zendesk y se ha retirado: en Zendesk no se publica nada. Publicar = estado: publicado y desplegar el portal.`); break;
  case "check": check(); break;
  case "afectados": {
    const ruta = args[0] || fallo("uso: hc afectados <ruta-app>");
    for (const f of articulos(cfg.locale_origen || "es")) { const p = parse(f).fm.pantallas || []; if ([].concat(p).some((x) => ruta === x || ruta.startsWith(x + "/"))) process.stdout.write(relDe(f, cfg.locale_origen || "es") + "\n"); }
    break;
  }
  case "hash": process.stdout.write(hashOrigen(resolve(args[0] || fallo("uso: hc hash <fichero>"))) + "\n"); break;
  case "traducciones": {
    const origen = cfg.locale_origen || "es";
    for (const f of articulos(origen)) {
      const h = hashOrigen(f);
      for (const l of cfg.locales.filter((x) => x !== origen)) {
        const p = parDe(f, origen, l);
        if (!existsSync(p)) process.stdout.write(`sin ${l}: ${relDe(f, origen)}\n`);
        else if (parse(p).fm.traduccion_de !== h) process.stdout.write(`desfasada ${l}: ${relDe(f, origen)}\n`);
      }
    }
    break;
  }
  default:
    process.stderr.write("uso: hc <check|afectados <ruta>|traducciones|hash <fichero>>\n");
    process.exit(cmd ? 2 : 0);
}
