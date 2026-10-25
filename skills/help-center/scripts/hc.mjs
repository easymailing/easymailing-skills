#!/usr/bin/env node
// hc — sincroniza el repo help-center (Markdown) con la marca NUEVA del Help Center de Zendesk.
// Todas las llamadas van por `em-api zendesk` con ZENDESK_SUBDOMAIN = subdominio de la marca nueva
// (la API del Help Center es por marca). Nunca escribe en un artículo cuya sección no sea nuestra.
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync, mkdtempSync } from "node:fs";
import { join, relative, dirname, resolve, sep } from "node:path";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";

const REPO = resolve(process.env.HELP_CENTER_DIR || process.cwd());
// em-api del propio repo (bin/em-api) salvo que se indique otro: funciona sin tocar el PATH.
const EM_API = process.env.EM_API_BIN || (() => { const r = join(import.meta.dirname, "..", "..", "..", "bin", "em-api"); return existsSync(r) ? r : "em-api"; })();
const cfgPath = join(REPO, "zendesk.json");
const estPath = join(REPO, ".sync-estado.json");

const fallo = (m, code = 1) => { process.stderr.write(`hc: ${m}\n`); process.exit(code); };
const sha = (s) => createHash("sha256").update(s).digest("hex").slice(0, 16);
const leerJSON = (p, def) => (existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : def);
const cfg = leerJSON(cfgPath, null) || fallo(`no hay zendesk.json en ${REPO}`);
const estado = leerJSON(estPath, {});
const zl = (l) => (cfg.locales_zendesk || {})[l] || l; // carpeta → locale de Zendesk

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
function setFm(file, clave, valor) {
  const t = readFileSync(file, "utf8");
  const m = t.match(/^---\n([\s\S]*?)\n---/);
  const lineas = m[1].split("\n"); const i = lineas.findIndex((l) => l.startsWith(`${clave}:`));
  if (i >= 0) lineas[i] = `${clave}: ${valor}`; else lineas.push(`${clave}: ${valor}`);
  writeFileSync(file, t.replace(m[0], `---\n${lineas.join("\n")}\n---`));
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
const claveImg = (p) => (existsSync(p) ? `${p}#${sha(readFileSync(p))}` : p);
// hash para traduccion_de: el original sin las líneas que escribe hc (zendesk_id)
const hashOrigen = (f) => sha(readFileSync(f, "utf8").replace(/^zendesk_id:.*\n/m, ""));

// ---------- API ----------
function api(metodo, ruta, data, form) {
  const args = ["zendesk", metodo, ruta];
  if (data !== undefined) { const f = join(mkdtempSync(join(tmpdir(), "hc-")), "b.json"); writeFileSync(f, JSON.stringify(data)); args.push("--data", `@${f}`); }
  if (form) args.push("--form", form);
  const r = spawnSync(EM_API, args, { encoding: "utf8", env: { ...process.env, ZENDESK_SUBDOMAIN: cfg.subdominio } });
  return { ok: r.status === 0, json: r.status === 0 && r.stdout.trim() ? JSON.parse(r.stdout) : null, err: r.stderr };
}
const apiOk = (...a) => { const r = api(...a); if (!r.ok) fallo(`${a[0]} ${a[1]} falló: ${r.err.trim()}`); return r.json; };

// ---------- render ----------
let md;
async function render(file, body, locale, adjuntos) {
  if (!md) {
    try { md = (await import("markdown-it")).default({ html: false, linkify: true }); }
    catch { fallo(`falta markdown-it: ejecuta 'npm install' en ${dirname(dirname(new URL(import.meta.url).pathname))}`); }
  }
  let html = md.render(body.replace(/^#\s+.*\n+/, ""));
  for (const img of imagenesDe(file, body)) {
    const url = adjuntos[claveImg(img.path)];
    html = html.split(`src="${img.ref}"`).join(url ? `src="${url}"` : `src="" data-pendiente="${img.ref}"`);
  }
  html = html.replace(/<blockquote>\s*<p>\[!(INFO|AVISO)\]\s*([\s\S]*?)<\/p>\s*<\/blockquote>/g,
    (_, t, txt) => `<div class="alert alert-${t === "INFO" ? "info" : "warning"}">${txt.trim()}</div>`);
  html = html.replace(/href="([^"#]+\.md)(#[^"]*)?"/g, (m, ref, ancla = "") => {
    const destino = resolve(dirname(file), ref);
    if (!existsSync(destino)) return m;
    const id = parse(destino).fm.zendesk_id;
    return id ? `href="https://${cfg.subdominio}.zendesk.com/hc/${zl(locale)}/articles/${id}${ancla}"` : m;
  });
  return html;
}

// ---------- comandos ----------
const [cmd, ...args] = process.argv.slice(2);
const dry = args.includes("--dry-run");

async function sync() {
  if (!cfg.subdominio) fallo("marca no configurada: falta 'subdominio' en zendesk.json");
  const origen = cfg.locale_origen || "es";
  const plan = [];
  for (const file of articulos(origen)) {
    const { fm, body } = parse(file);
    const rel = relDe(file, origen);
    const secId = cfg.ids.secciones[fm.seccion];
    if (!secId) fallo(`${rel}: la sección '${fm.seccion}' no tiene id (ejecuta 'hc estructura')`);
    const imgs = imagenesDe(file, body);
    const firma = (b, f) => sha(JSON.stringify([f.title, f.estado, b, imgs.map((i) => existsSync(i.path) ? sha(readFileSync(i.path)) : "x")]));
    const loc = { [origen]: { file, fm, body, hash: firma(body, fm) } };
    for (const l of cfg.locales.filter((x) => x !== origen)) {
      const p = parDe(file, origen, l);
      if (existsSync(p)) { const t = parse(p); loc[l] = { file: p, fm: t.fm, body: t.body, hash: firma(t.body, t.fm) }; }
    }
    const prev = estado[rel] || {};
    const id = fm.zendesk_id ? Number(fm.zendesk_id) : null;
    const cambios = Object.entries(loc).filter(([l, v]) => prev[l] !== v.hash).map(([l]) => l);
    if (!id) plan.push({ accion: "crear", rel, secId, loc, imgs });
    else if (cambios.length) plan.push({ accion: "actualizar", rel, id, secId, loc, imgs, cambios });
  }
  const n = (a) => plan.filter((p) => p.accion === a).length;
  process.stdout.write(`Plan: crear ${n("crear")}, actualizar ${n("actualizar")}${plan.length ? "\n" + plan.map((p) => `  ${p.accion} ${p.rel}${p.cambios ? ` [${p.cambios.join(",")}]` : ""}`).join("\n") : ""}\n`);
  if (dry || !plan.length) return;

  // 1) Verificar pertenencia ANTES de escribir nada
  const nuestras = new Set(Object.values(cfg.ids.secciones).map(Number));
  for (const p of plan.filter((x) => x.accion === "actualizar")) {
    const r = api("GET", `/help_center/articles/${p.id}.json`);
    if (!r.ok || !nuestras.has(Number(r.json.article.section_id))) fallo(`${p.rel}: el artículo ${p.id} no pertenece a la marca nueva (otra marca o sección ajena); no se escribe nada`);
  }
  // 2) Aplicar
  for (const p of plan) {
    const adjuntos = (estado._adjuntos ||= {});
    const draft = (f) => f.estado !== "publicado";
    let id = p.id;
    if (p.accion === "crear") {
      const es = p.loc[cfg.locale_origen || "es"];
      const html = await render(es.file, es.body, "es", adjuntos);
      const r = apiOk("POST", `/help_center/sections/${p.secId}/articles.json`, { article: {
        title: es.fm.title, body: html, locale: zl(cfg.locale_origen || "es"), draft: draft(es.fm),
        permission_group_id: cfg.permission_group_id, user_segment_id: cfg.user_segment_id,
        label_names: es.fm.etiquetas || [] } });
      id = r.article.id; setFm(es.file, "zendesk_id", id);
    }
    // imágenes pendientes → adjuntos del artículo
    let subidas = false;
    for (const img of p.imgs) {
      if (adjuntos[claveImg(img.path)] || !existsSync(img.path)) continue;
      const r = apiOk("POST", `/help_center/articles/${id}/attachments.json`, undefined, `file=@${img.path}`);
      adjuntos[claveImg(img.path)] = r.article_attachment.content_url; subidas = true;
      writeFileSync(estPath, JSON.stringify(estado, null, 2) + "\n"); // persistir ya: evita duplicados si algo falla después
    }
    const existentes = new Set((apiOk("GET", `/help_center/articles/${id}/translations.json`).translations || []).map((t) => t.locale.toLowerCase()));
    for (const [l, v] of Object.entries(p.loc)) {
      const nuevo = p.accion === "crear" && l === (cfg.locale_origen || "es") && !subidas;
      if (nuevo) continue;
      if (p.accion === "actualizar" && !p.cambios.includes(l) && !subidas) continue;
      const translation = { title: v.fm.title, body: await render(v.file, v.body, l, adjuntos), draft: draft(v.fm) };
      if (existentes.has(zl(l).toLowerCase())) apiOk("PUT", `/help_center/articles/${id}/translations/${zl(l)}.json`, { translation });
      else apiOk("POST", `/help_center/articles/${id}/translations.json`, { translation: { locale: zl(l), ...translation } });
    }
    estado[p.rel] = Object.fromEntries(Object.entries(p.loc).map(([l, v]) => [l, v.hash]));
    writeFileSync(estPath, JSON.stringify(estado, null, 2) + "\n");
    process.stdout.write(`  ok ${p.accion} ${p.rel} (id ${id})\n`);
  }
}

// Lista categorías o secciones de la marca en cada locale: { es: {id: item}, en: {...} }.
function listar(tipo) {
  const porLocale = {};
  for (const l of cfg.locales) {
    const items = [];
    for (let page = 1; ; page++) {
      const j = apiOk("GET", `/help_center/${zl(l)}/${tipo}.json?per_page=100&page=${page}`);
      items.push(...(j[tipo] || []));
      if (!j.next_page) break;
    }
    porLocale[l] = Object.fromEntries(items.map((x) => [x.id, x]));
  }
  return porLocale;
}
const articulosEn = (secId) => { const j = apiOk("GET", `/help_center/sections/${secId}/articles.json?per_page=1`); return j.count ?? (j.articles || []).length; };

// Deja la estructura de la marca igual que zendesk.json: crea lo que falta, renombra (por locale) y ordena
// lo existente (posición = orden en zendesk.json). Lo que hay en Zendesk y no en zendesk.json solo se borra
// con --borrar y si no tiene artículos (borrar una categoría en Zendesk borra sus secciones y artículos).
function estructura() {
  if (!cfg.subdominio) fallo("marca no configurada: falta 'subdominio' en zendesk.json");
  const borrar = args.includes("--borrar");
  const cats = listar("categories"); const secs = listar("sections");
  const origen = cfg.locale_origen || "es";
  const plan = []; const nombreDe = (x) => x?.name ?? x?.title;
  const renombres = (remoto, nombre) => cfg.locales.filter((l) => nombre[l] && nombreDe(remoto[l]) !== nombre[l]);
  const conocidosCat = new Set(Object.values(cfg.ids.categorias).map(String));
  const conocidosSec = new Set(Object.values(cfg.ids.secciones).map(String));

  cfg.categorias.forEach((c, pos) => {
    const id = cfg.ids.categorias[c.clave];
    if (!id) {
      plan.push({ op: "crear", tipo: "categoría", clave: c.clave, c, pos, txt: `crear categoría ${c.clave} «${c.nombre.es}»` });
      c.secciones.forEach((s, spos) => plan.push({ op: "crear", tipo: "sección", clave: `${c.clave}/${s.clave}`, c, s, pos: spos, txt: `crear sección ${c.clave}/${s.clave} «${s.nombre.es}»` }));
      return;
    }
    const r = Object.fromEntries(cfg.locales.map((l) => [l, cats[l][id]]));
    if (!r[origen]) fallo(`la categoría ${c.clave} (id ${id}) no existe en la marca: quita su id de zendesk.json para crearla`);
    for (const l of renombres(r, c.nombre)) plan.push({ op: "renombrar", ruta: `categories/${id}`, l, titulo: c.nombre[l], txt: `renombrar categoría ${c.clave} (${l}): «${nombreDe(r[l]) ?? "—"}» → «${c.nombre[l]}»` });
    if (r[origen].position !== pos) plan.push({ op: "ordenar", ruta: `categories/${id}`, cuerpo: { category: { position: pos } }, txt: `ordenar categoría ${c.clave}: ${r[origen].position} → ${pos}` });
    c.secciones.forEach((s, spos) => {
      const k = `${c.clave}/${s.clave}`; const sid = cfg.ids.secciones[k];
      if (!sid) return plan.push({ op: "crear", tipo: "sección", clave: k, c, s, pos: spos, txt: `crear sección ${k} «${s.nombre.es}»` });
      const rs = Object.fromEntries(cfg.locales.map((l) => [l, secs[l][sid]]));
      if (!rs[origen]) fallo(`la sección ${k} (id ${sid}) no existe en la marca: quita su id de zendesk.json para crearla`);
      if (String(rs[origen].category_id) !== String(id)) fallo(`la sección ${k} está en otra categoría de Zendesk: mover secciones no está soportado`);
      for (const l of renombres(rs, s.nombre)) plan.push({ op: "renombrar", ruta: `sections/${sid}`, l, titulo: s.nombre[l], txt: `renombrar sección ${k} (${l}): «${nombreDe(rs[l]) ?? "—"}» → «${s.nombre[l]}»` });
      if (rs[origen].position !== spos) plan.push({ op: "ordenar", ruta: `sections/${sid}`, cuerpo: { section: { position: spos } }, txt: `ordenar sección ${k}: ${rs[origen].position} → ${spos}` });
    });
  });

  // Sobrantes: secciones primero (las de una categoría sobrante también), luego categorías.
  const sobrantes = [];
  for (const s of Object.values(secs[origen])) if (!conocidosSec.has(String(s.id))) {
    const n = articulosEn(s.id);
    if (n) fallo(`la sección «${s.name}» (id ${s.id}) no está en zendesk.json y tiene ${n} artículo(s): no se toca. Añádela a zendesk.json o mueve sus artículos.`);
    sobrantes.push({ op: "borrar", ruta: `sections/${s.id}`, txt: `borrar sección «${s.name}» (id ${s.id}, vacía)` });
  }
  for (const c of Object.values(cats[origen])) if (!conocidosCat.has(String(c.id))) {
    if (Object.values(secs[origen]).some((s) => String(s.category_id) === String(c.id) && conocidosSec.has(String(s.id)))) fallo(`la categoría «${c.name}» (id ${c.id}) no está en zendesk.json pero contiene secciones que sí: no se borra`);
    sobrantes.push({ op: "borrar", ruta: `categories/${c.id}`, txt: `borrar categoría «${c.name}» (id ${c.id}, vacía)` });
  }

  const todos = [...plan, ...sobrantes];
  const lineas = todos.map((p) => `  ${p.txt}${p.op === "borrar" && !borrar ? " [necesita --borrar]" : ""}`);
  process.stdout.write(`Estructura de ${cfg.subdominio}: ${todos.length} cambio(s)${lineas.length ? "\n" + lineas.join("\n") : ""}\n`);
  if (dry || !todos.length) return;

  const guardar = () => writeFileSync(cfgPath, JSON.stringify(cfg, null, 2) + "\n");
  for (const p of plan) {
    if (p.op === "crear" && p.tipo === "categoría") {
      const id = apiOk("POST", "/help_center/categories.json", { category: { name: p.c.nombre[origen], locale: zl(origen), position: p.pos } }).category.id;
      cfg.ids.categorias[p.clave] = id; guardar();
      for (const l of cfg.locales.filter((x) => x !== origen && p.c.nombre[x])) apiOk("POST", `/help_center/categories/${id}/translations.json`, { translation: { locale: zl(l), title: p.c.nombre[l] } });
    } else if (p.op === "crear") {
      const id = apiOk("POST", `/help_center/categories/${cfg.ids.categorias[p.c.clave]}/sections.json`, { section: { name: p.s.nombre[origen], locale: zl(origen), position: p.pos } }).section.id;
      cfg.ids.secciones[p.clave] = id; guardar();
      for (const l of cfg.locales.filter((x) => x !== origen && p.s.nombre[x])) apiOk("POST", `/help_center/sections/${id}/translations.json`, { translation: { locale: zl(l), title: p.s.nombre[l] } });
    } else if (p.op === "renombrar") {
      // Sin traducción en ese locale el PUT falla: entonces se crea.
      if (!api("PUT", `/help_center/${p.ruta}/translations/${zl(p.l)}.json`, { translation: { title: p.titulo } }).ok)
        apiOk("POST", `/help_center/${p.ruta}/translations.json`, { translation: { locale: zl(p.l), title: p.titulo } });
    } else if (p.op === "ordenar") apiOk("PUT", `/help_center/${p.ruta}.json`, p.cuerpo);
    process.stdout.write(`  ok ${p.txt}\n`);
  }
  if (borrar) for (const p of sobrantes) { apiOk("DELETE", `/help_center/${p.ruta}.json`); process.stdout.write(`  ok ${p.txt}\n`); }
  guardar();
}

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
  case "sync": await sync(); break;
  case "estructura": estructura(); break;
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
    process.stderr.write("uso: hc <check|estructura [--dry-run] [--borrar]|sync [--dry-run]|afectados <ruta>|traducciones|hash <fichero>>\n");
    process.exit(cmd ? 2 : 0);
}
