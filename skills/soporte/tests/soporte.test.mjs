// Tests de scripts/soporte.mjs con em-api simulado. Uso: node --test skills/soporte/tests/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, existsSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const SP = join(dirname(fileURLToPath(import.meta.url)), "..", "scripts", "soporte.mjs");
// resp: { "MÉTODO /ruta-sin-query": cuerpo | { __http: código, __cuerpo: {...} } | { __exit: n } }
function entorno(resp = {}) {
  const d = mkdtempSync(join(tmpdir(), "sp-")); const log = join(d, "c.log"); const r = join(d, "r.json");
  writeFileSync(r, JSON.stringify(resp));
  const fake = join(d, "em-api");
  writeFileSync(fake, `#!/usr/bin/env node
const fs=require("fs");const a=process.argv.slice(2);let data=null;const i=a.indexOf("--data");if(i>=0){const v=a[i+1];data=v.startsWith("@")?fs.readFileSync(v.slice(1),"utf8"):v;}
fs.appendFileSync(${JSON.stringify(log)},JSON.stringify({args:a.slice(0,3),data})+"\\n");
const r=JSON.parse(fs.readFileSync(${JSON.stringify(r)},"utf8"));const x=r[a[1]+" "+a[2].split("?")[0]]??{};
if(x.__exit){process.stderr.write("em-secret: no se pudo leer\\n");process.exit(x.__exit);}
if(x.__http){process.stderr.write("em-api: HTTP "+x.__http+"\\n"+JSON.stringify(x.__cuerpo||{})+"\\n");process.exit(1);}
process.stdout.write(JSON.stringify(x));`);
  chmodSync(fake, 0o755);
  const run = (...args) => spawnSync("node", [SP, ...args], { encoding: "utf8", env: { ...process.env, EM_API_BIN: fake } });
  const calls = () => (existsSync(log) ? readFileSync(log, "utf8").trim().split("\n").map((l) => JSON.parse(l)) : []);
  return { run, calls };
}
const TICKET = { numero: 1042, referencia: "K7QM-3XRP", asunto: "No llegan mis campañas", estado: "abierto", origen: "email", idioma: "es", interno: false, pendiente_de_respuesta: true,
  cliente: { email: "marta@cafebrisa.es", nombre: "Marta Ruiz" }, identidad_verificada: false, cuenta: { id: 42, nombre: "Café Brisa", plan: "Pro" }, asignado: { id: "s1", nombre: "Lucía" },
  creado: "2026-12-14T09:12:00.000Z", actualizado: "2026-12-15T08:01:00.000Z", resuelto: null, mensajes: 3 };
const qs = (c) => new URLSearchParams(c.args[2].split("?")[1] || "");

test("1 tickets por defecto: abiertos, 25 por página, salida compacta", () => {
  const e = entorno({ "GET /tickets": { total: 1, pagina: 1, por_pagina: 25, paginas: 1, tickets: [TICKET] } });
  const r = e.run("tickets");
  assert.equal(r.status, 0, r.stderr);
  const c = e.calls()[0];
  assert.deepEqual(c.args.slice(0, 2), ["soporte", "GET"]);
  assert.equal(qs(c).get("estado"), "abierto"); assert.equal(qs(c).get("por_pagina"), "25");
  const o = JSON.parse(r.stdout);
  assert.equal(o.total, 1);
  assert.equal(o.tickets[0].referencia, "K7QM-3XRP");
  assert.equal(o.tickets[0].cliente, "Marta Ruiz <marta@cafebrisa.es> (sin verificar)");
  assert.equal(o.tickets[0].cuenta, "Café Brisa (Pro)");
});

test("2 tickets: filtros a la query string", () => {
  const e = entorno({ "GET /tickets": { total: 0, tickets: [] } });
  const r = e.run("tickets", "--estado", "abiertos,esperando", "--buscar", "factura & más", "--email", "a@b.es", "--desde", "2026-12-01", "--hasta", "2026-12-10",
    "--creado-desde", "2026-11-01", "--creado-hasta", "2026-11-30", "--max", "50", "--pagina", "2");
  assert.equal(r.status, 0, r.stderr);
  const p = qs(e.calls()[0]);
  assert.equal(p.get("estado"), "abierto,esperando-cliente");
  assert.equal(p.get("q"), "factura & más");
  assert.equal(p.get("email"), "a@b.es");
  assert.equal(p.get("desde"), "2026-12-01"); assert.equal(p.get("hasta"), "2026-12-10");
  assert.equal(p.get("creado_desde"), "2026-11-01"); assert.equal(p.get("creado_hasta"), "2026-11-30");
  assert.equal(p.get("por_pagina"), "50"); assert.equal(p.get("pagina"), "2");
});

test("3 tickets --estado todos no filtra; estado o --max no válidos no llaman a la API", () => {
  const e = entorno({ "GET /tickets": { total: 0, tickets: [] } });
  assert.equal(e.run("tickets", "--estado", "todos").status, 0);
  assert.equal(qs(e.calls()[0]).has("estado"), false);
  assert.equal(e.run("tickets", "--estado", "cerrado").status, 2);
  assert.equal(e.run("tickets", "--max", "500").status, 2);
  assert.equal(e.calls().length, 1);
});

test("4 ticket: conversación legible con notas y borradores marcados", () => {
  const e = entorno({ "GET /tickets/K7QM-3XRP": { ticket: TICKET, conversacion: [
    { tipo: "mensaje", publico: true, autor: "cliente", nombre: "Marta Ruiz", texto: "no llegan", fecha: "2026-12-14T09:12:00.000Z", canal: "email", envio: "no-aplica", adjuntos: [{ nombre: "captura.png", tipo: "image/png", tamano: 48213 }] },
    { tipo: "nota", publico: false, autor: "equipo", nombre: "Lucía", texto: "miro el SPF", fecha: "2026-12-14T10:00:00.000Z", adjuntos: [] },
    { tipo: "borrador", publico: false, autor: "agente", nombre: "marcos", agente: "marcos", motivo: "SPF", texto: "Hola Marta", fecha: "2026-12-14T11:00:00.000Z", adjuntos: [] },
    { tipo: "mensaje", publico: true, autor: "equipo", nombre: "Lucía", texto: "Hecho", fecha: "2026-12-15T08:01:00.000Z", canal: "bandeja", envio: "enviado", adjuntos: [] }],
    eventos: [{ tipo: "estado", detalle: { de: "abierto", a: "esperando-cliente" }, autor: "Lucía", fecha: "2026-12-15T08:01:00.000Z" }] } });
  const r = e.run("ticket", "K7QM-3XRP");
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^K7QM-3XRP \(#1042\) · abierto · pendiente de respuesta/);
  assert.match(r.stdout, /CLIENTE · Marta Ruiz \[email\]/);
  assert.match(r.stdout, /adjuntos: captura\.png \(image\/png, 47 KB\)/);
  assert.match(r.stdout, /NOTA INTERNA · Lucía/);
  assert.match(r.stdout, /BORRADOR \(no enviado\) · agente marcos/);
  assert.match(r.stdout, /motivo: SPF/);
  assert.match(r.stdout, /EQUIPO · Lucía \[bandeja, enviado\]/);
  assert.match(r.stdout, /estado abierto → esperando-cliente \(Lucía\)/);
});

test("5 ticket por número (#1042) y --json; id con / se rechaza sin llamar", () => {
  const e = entorno({ "GET /tickets/1042": { ticket: TICKET, conversacion: [], eventos: [] } });
  const r = e.run("ticket", "#1042", "--json");
  assert.equal(r.status, 0, r.stderr);
  assert.equal(e.calls()[0].args[2], "/tickets/1042");
  assert.equal(JSON.parse(r.stdout).ticket.numero, 1042);
  assert.equal(e.run("ticket", "../metricas").status, 2);
  assert.equal(e.calls().length, 1);
});

test("6 metricas", () => {
  const e = entorno({ "GET /metricas": { por_estado: { abierto: 7 }, sin_responder: 5 } });
  const r = e.run("metricas");
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).sin_responder, 5);
  assert.equal(e.calls()[0].args[2], "/metricas");
});

test("7 borrador exige --confirmado y no escribe sin él", () => {
  const e = entorno({});
  const r = e.run("borrador", "K7QM-3XRP", "--texto", "Hola");
  assert.equal(r.status, 2);
  assert.match(r.stderr, /--confirmado/);
  assert.equal(e.calls().length, 0);
});

test("8 borrador con --confirmado hace POST con texto y motivo", () => {
  const e = entorno({ "POST /tickets/K7QM-3XRP/borradores": { borrador: { id: "6f0c", ticket: { numero: 1042, referencia: "K7QM-3XRP" }, agente: "marcos", creado: "2026-12-15T10:02:11.000Z" } } });
  const r = e.run("borrador", "K7QM-3XRP", "--texto", "Hola Marta,\n\nya está.", "--motivo", "SPF", "--confirmado");
  assert.equal(r.status, 0, r.stderr);
  const c = e.calls().find((x) => x.args[1] === "POST");
  assert.deepEqual(JSON.parse(c.data), { texto: "Hola Marta,\n\nya está.", motivo: "SPF" });
  const o = JSON.parse(r.stdout);
  assert.equal(o.borrador, "6f0c"); assert.equal(o.enviado, false);
});

test("9 borrador desde --fichero; --texto y --fichero a la vez no", () => {
  const d = mkdtempSync(join(tmpdir(), "sp-f-")); const f = join(d, "r.txt"); writeFileSync(f, "Hola desde fichero\n\n");
  const e = entorno({ "POST /tickets/1042/borradores": { borrador: { id: "x", ticket: { numero: 1042, referencia: "K7QM-3XRP" } } } });
  assert.equal(e.run("borrador", "1042", "--fichero", f, "--confirmado").status, 0);
  assert.equal(JSON.parse(e.calls()[0].data).texto, "Hola desde fichero");
  assert.equal(e.run("borrador", "1042", "--fichero", f, "--texto", "x", "--confirmado").status, 2);
  assert.equal(e.run("borrador", "1042", "--texto", "x".repeat(20001), "--confirmado").status, 2);
  assert.equal(e.calls().length, 1);
});

test("10 errores claros: 401, 503, 409 resuelto/interno, 429, 404 y token sin configurar", () => {
  const casos = [
    [{ __http: 401, __cuerpo: { error: "no_autorizado" } }, /401 no_autorizado.*HELPDESK_API_AGENTES/],
    [{ __http: 503, __cuerpo: { error: "sin_configurar" } }, /503 sin_configurar: la API de agentes está desactivada/],
    [{ __http: 409, __cuerpo: { error: "ticket_resuelto" } }, /409 ticket_resuelto/],
    [{ __http: 409, __cuerpo: { error: "ticket_interno" } }, /409 ticket_interno/],
    [{ __http: 429, __cuerpo: { error: "demasiadas_peticiones" } }, /429.*5 minutos/],
    [{ __http: 404, __cuerpo: { error: "no_encontrado", detalle: "Ticket inexistente" } }, /404 no_encontrado.*Ticket inexistente/],
    [{ __exit: 3 }, /token no configurado.*soporte-api-agentes-token/],
  ];
  for (const [resp, re] of casos) {
    const e = entorno({ "POST /tickets/K7QM-3XRP/borradores": resp });
    const r = e.run("borrador", "K7QM-3XRP", "--texto", "Hola", "--confirmado");
    assert.equal(r.status, 1);
    assert.match(r.stderr, re);
  }
});
