#!/usr/bin/env node
// em-api simulado para Zendesk Help Center con estado en $FAKE_ZD (JSON). Registra llamadas.
import fs from "node:fs";
const st = JSON.parse(fs.readFileSync(process.env.FAKE_ZD, "utf8"));
const a = process.argv.slice(2);
const [svc, metodo, rutaQ] = a; const ruta = rutaQ.split("?")[0];
let data = null; const i = a.indexOf("--data"); if (i >= 0) { const v = a[i + 1]; data = JSON.parse(v.startsWith("@") ? fs.readFileSync(v.slice(1), "utf8") : v); }
const form = a.includes("--form") ? a[a.indexOf("--form") + 1] : null;
st.calls.push({ metodo, ruta, data, form, sub: process.env.ZENDESK_SUBDOMAIN });
const out = (o) => { fs.writeFileSync(process.env.FAKE_ZD, JSON.stringify(st)); process.stdout.write(JSON.stringify(o)); process.exit(0); };
const err = (c) => { fs.writeFileSync(process.env.FAKE_ZD, JSON.stringify(st)); process.stderr.write(`HTTP ${c}`); process.exit(1); };
let m;
const nid = () => ++st.seq;
if (metodo === "POST" && (m = ruta.match(/^\/help_center\/sections\/(\d+)\/articles\.json$/))) {
  const id = nid(); const art = data.article;
  st.articles[id] = { id, section_id: +m[1], translations: { [art.locale]: { title: art.title, body: art.body, draft: art.draft } } };
  out({ article: { id, section_id: +m[1] } });
}
if (metodo === "GET" && (m = ruta.match(/^\/help_center\/articles\/(\d+)\.json$/))) {
  const art = st.articles[m[1]]; if (!art) err(404); out({ article: { id: art.id, section_id: art.section_id } });
}
if (metodo === "GET" && (m = ruta.match(/^\/help_center\/articles\/(\d+)\/translations\.json$/))) {
  const art = st.articles[m[1]]; if (!art) err(404); out({ translations: Object.keys(art.translations).map((l) => ({ locale: l })) });
}
if ((metodo === "PUT") && (m = ruta.match(/^\/help_center\/articles\/(\d+)\/translations\/(\w+)\.json$/))) {
  st.articles[m[1]].translations[m[2]] = { ...st.articles[m[1]].translations[m[2]], ...data.translation }; out({ translation: data.translation });
}
if (metodo === "POST" && (m = ruta.match(/^\/help_center\/articles\/(\d+)\/translations\.json$/))) {
  st.articles[m[1]].translations[data.translation.locale] = data.translation; out({ translation: data.translation });
}
if (metodo === "POST" && (m = ruta.match(/^\/help_center\/articles\/(\d+)\/attachments\.json$/))) {
  const id = nid(); out({ article_attachment: { id, content_url: `https://${process.env.ZENDESK_SUBDOMAIN}.zendesk.com/hc/article_attachments/${id}` } });
}
// Estructura: st.categories / st.sections = { id: { position, category_id?, translations: { locale: título } } }
st.categories ??= {}; st.sections ??= {};
const coleccion = (t) => (t === "categories" ? st.categories : st.sections);
if (metodo === "POST" && ruta === "/help_center/categories.json") {
  const id = nid(); const c = data.category; st.categories[id] = { position: c.position ?? 0, translations: { [c.locale]: c.name } }; out({ category: { id } });
}
if (metodo === "POST" && (m = ruta.match(/^\/help_center\/categories\/(\d+)\/sections\.json$/))) {
  const id = nid(); const s = data.section; st.sections[id] = { category_id: +m[1], position: s.position ?? 0, translations: { [s.locale]: s.name } }; out({ section: { id } });
}
if (metodo === "POST" && (m = ruta.match(/^\/help_center\/(categories|sections)\/(\d+)\/translations\.json$/))) {
  const it = coleccion(m[1])[m[2]]; if (it) it.translations[data.translation.locale] = data.translation.title; out({ translation: {} });
}
if (metodo === "PUT" && (m = ruta.match(/^\/help_center\/(categories|sections)\/(\d+)\/translations\/([\w-]+)\.json$/))) {
  const it = coleccion(m[1])[m[2]]; if (!it || !(m[3] in it.translations)) err(404); it.translations[m[3]] = data.translation.title; out({ translation: {} });
}
if (metodo === "PUT" && (m = ruta.match(/^\/help_center\/(categories|sections)\/(\d+)\.json$/))) {
  const it = coleccion(m[1])[m[2]]; if (!it) err(404); Object.assign(it, data.category || data.section); out({});
}
if (metodo === "DELETE" && (m = ruta.match(/^\/help_center\/(categories|sections)\/(\d+)\.json$/))) {
  delete coleccion(m[1])[m[2]];
  if (m[1] === "categories") for (const [id, s] of Object.entries(st.sections)) if (String(s.category_id) === m[2]) delete st.sections[id];
  out({});
}
if (metodo === "GET" && (m = ruta.match(/^\/help_center\/([\w-]+)\/(categories|sections)\.json$/))) {
  const items = Object.entries(coleccion(m[2])).filter(([, x]) => m[1] in x.translations)
    .map(([id, x]) => ({ id: +id, name: x.translations[m[1]], position: x.position, category_id: x.category_id }));
  out({ [m[2]]: items, next_page: null });
}
if (metodo === "GET" && (m = ruta.match(/^\/help_center\/sections\/(\d+)\/articles\.json$/))) {
  const n = Object.values(st.articles).filter((a) => String(a.section_id) === m[1]).length; out({ articles: [], count: n });
}
err(400);
