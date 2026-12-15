// Tests de scripts/hc.mjs (solo ficheros locales, sin APIs). Uso: node --test skills/help-center/tests/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const AQUI = dirname(fileURLToPath(import.meta.url));
const HC = join(AQUI, "..", "scripts", "hc.mjs");

function repo() {
  const d = mkdtempSync(join(tmpdir(), "hc-"));
  const cfg = { locale_origen: "es", locales: ["es", "en"],
    categorias: [{ clave: "contactos", nombre: { es: "Contactos", en: "Contacts" }, secciones: [{ clave: "segmentos", nombre: { es: "Segmentos", en: "Segments" } }] }] };
  writeFileSync(join(d, "zendesk.json"), JSON.stringify(cfg, null, 2));
  const art = (loc, slug, fm, cuerpo) => {
    const p = join(d, "articulos", loc, "contactos", "segmentos"); mkdirSync(p, { recursive: true });
    const f = join(p, `${slug}.md`);
    writeFileSync(f, `---\n${Object.entries(fm).map(([k, v]) => `${k}: ${Array.isArray(v) ? `[${v.join(", ")}]` : v}`).join("\n")}\n---\n${cuerpo}\n`);
    return f;
  };
  const run = (...args) => spawnSync("node", [HC, ...args], { cwd: d, encoding: "utf8" });
  return { d, art, run };
}
const fmBase = { title: "Crear un segmento", seccion: "contactos/segmentos", pantallas: ["/crm/segments"], estado: "borrador" };

test("8 afectados lista artículos por pantalla", () => {
  const r = repo(); r.art("es", "crear-segmento", fmBase, "x"); r.art("es", "otro", { ...fmBase, pantallas: ["/crm/companies"] }, "y");
  const out = r.run("afectados", "/crm/segments");
  assert.equal(out.status, 0); assert.match(out.stdout, /crear-segmento/); assert.doesNotMatch(out.stdout, /otro/);
});

test("9 traducciones detecta EN desfasada", () => {
  const r = repo(); r.art("es", "crear-segmento", fmBase, "# Hola v2");
  r.art("en", "crear-segmento", { title: "Create a segment", seccion: "contactos/segmentos", estado: "borrador", traduccion_de: "hashviejo" }, "# Hello");
  const out = r.run("traducciones"); assert.equal(out.status, 0);
  assert.match(out.stdout, /crear-segmento/);
});

test("10 check detecta sección inexistente e imagen que falta", () => {
  const r = repo(); r.art("es", "malo", { ...fmBase, seccion: "nada/nada" }, "![x](../../../../imagenes/malo/no.png)");
  const out = r.run("check"); assert.notEqual(out.status, 0);
  assert.match(out.stdout + out.stderr, /sección/i); assert.match(out.stdout + out.stderr, /imagen/i);
});

test("18 check y afectados con .mdx, title, rutas entre comillas y estado esperando-app", () => {
  const r = repo(); const p = join(r.d, "articulos", "es", "contactos", "segmentos"); mkdirSync(p, { recursive: true });
  writeFileSync(join(p, "crear-segmentos.mdx"), '---\ntitle: Crea segmentos\nseccion: contactos/segmentos\npantallas: ["/contacts", "/contacts/views/[viewId]"]\nestado: esperando-app\n---\n');
  const ok = r.run("check"); assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  const af = r.run("afectados", "/contacts/views/[viewId]"); assert.match(af.stdout, /contactos\/segmentos\/crear-segmentos\.mdx/);
});

test("13 la línea zendesk_id heredada no cambia el hash: la traducción no aparece desfasada", () => {
  const r = repo(); const es = r.art("es", "crear-segmento", fmBase, "# Hola");
  const h = r.run("hash", es).stdout.trim();
  r.art("es", "crear-segmento", { ...fmBase, zendesk_id: 123 }, "# Hola");
  r.art("en", "crear-segmento", { title: "Create", seccion: "contactos/segmentos", estado: "borrador", traduccion_de: h }, "# Hi");
  const out = r.run("traducciones"); assert.equal(out.status, 0);
  assert.doesNotMatch(out.stdout, /desfasada/);
});

test("sync y estructura (escribían en Zendesk) están retirados", () => {
  const r = repo();
  for (const c of ["sync", "estructura"]) {
    const out = r.run(c); assert.notEqual(out.status, 0); assert.match(out.stderr, /retirado.*Zendesk no se publica/);
  }
});
