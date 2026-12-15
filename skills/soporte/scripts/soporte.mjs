#!/usr/bin/env node
// sp — tickets del helpdesk propio (soporte.easymailing.com) sobre `em-api soporte` (API de agentes v1).
// Lectura de tickets y métricas. La única escritura es `borrador`: una nota interna que el equipo
// revisa y envía desde la bandeja; nunca llega al cliente sola. Exige --confirmado.
import { spawnSync } from "node:child_process";
import { writeFileSync, readFileSync, mkdtempSync, rmSync, existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

// em-api del propio repo (bin/em-api) salvo que se indique otro: funciona sin tocar el PATH.
const EM_API = process.env.EM_API_BIN || (() => { const r = join(import.meta.dirname, "..", "..", "..", "bin", "em-api"); return existsSync(r) ? r : "em-api"; })();
const ESTADOS = { abierto: "abierto", abiertos: "abierto", esperando: "esperando-cliente", "esperando-cliente": "esperando-cliente", resuelto: "resuelto", resueltos: "resuelto" };
const USO = 'uso: sp <tickets [--estado abierto|esperando|resuelto|todos (o varios con comas)] [--buscar "texto"] [--email e] [--desde F] [--hasta F] [--creado-desde F] [--creado-hasta F] [--max N] [--pagina N] | ticket <referencia|numero> [--json] | metricas | borrador <referencia|numero> --texto "..." | --fichero f [--motivo "..."] --confirmado>';

const fallo = (m, code = 1) => { process.stderr.write(`sp: ${m}\n`); process.exit(code); };

// Traduce el error de em-api (o de la API) a un mensaje que un agente pueda seguir.
function explicar(r, metodo, ruta) {
  const err = (r.stderr || "").trim();
  if (r.status === 3) return "token no configurado: em-api no pudo leer el item «soporte-api-agentes-token» (1Password) ni hay sentinel SOPORTE_API_TOKEN (OpenClaw). Es configuración: avisa a Sergio, no pidas el token.";
  const m = err.match(/^em-api: HTTP (\d+)\n?([\s\S]*)$/);
  if (!m) return `${metodo} ${ruta} falló${err ? `: ${err}` : ""}`;
  const http = Number(m[1]); let cuerpo = {}; try { cuerpo = JSON.parse(m[2]); } catch { /* cuerpo no JSON */ }
  const det = cuerpo.detalle ? `: ${cuerpo.detalle}` : "";
  switch (http) {
    case 401: return "401 no_autorizado: el portal no reconoce el token del agente (no está dado de alta en HELPDESK_API_AGENTES o se ha rotado). Es configuración: avisa a Sergio.";
    case 503: return "503 sin_configurar: la API de agentes está desactivada en el portal (falta o no vale HELPDESK_API_AGENTES). Es configuración: avisa a Sergio.";
    case 404: return `404 no_encontrado: no existe ese ticket${det}`;
    case 409: return cuerpo.error === "ticket_interno"
      ? "409 ticket_interno: es un ticket interno, no tiene cliente al que responder; no se admiten borradores."
      : "409 ticket_resuelto: el ticket está resuelto y no admite borradores (si el cliente vuelve a escribir, se reabre solo).";
    case 429: return "429 demasiadas_peticiones: límite por hora del agente (1 200 peticiones o 120 borradores). Espera unos 5 minutos (Retry-After: 300) antes de reintentar.";
    case 400: case 413: return `${http} ${cuerpo.error || "petición no válida"}${det}`;
    default: return `HTTP ${http} en ${metodo} ${ruta}${cuerpo.error ? ` (${cuerpo.error})` : ""}${det}`;
  }
}

function api(metodo, ruta, data) {
  const args = ["soporte", metodo, ruta]; let dir;
  if (data !== undefined) { dir = mkdtempSync(join(tmpdir(), "sp-")); const f = join(dir, "b.json"); writeFileSync(f, JSON.stringify(data), { mode: 0o600 }); args.push("--data", `@${f}`); }
  const r = spawnSync(EM_API, args, { encoding: "utf8" });
  if (dir) rmSync(dir, { recursive: true, force: true });
  if (r.status !== 0) fallo(explicar(r, metodo, ruta));
  return r.stdout.trim() ? JSON.parse(r.stdout) : {};
}
const opciones = (argv) => { const o = {}; const pos = []; for (let i = 0; i < argv.length; i++) { if (argv[i].startsWith("--")) { const k = argv[i].slice(2); if (argv[i + 1] === undefined || argv[i + 1].startsWith("--")) o[k] = true; else { o[k] = argv[i + 1]; i++; } } else pos.push(argv[i]); } return { o, pos }; };
const imprimir = (x) => process.stdout.write(JSON.stringify(x, null, 2) + "\n");
// Número (1042, #1042) o referencia (K7QM-3XRP): nada que pueda cambiar la ruta.
const idTicket = (s) => { const v = String(s || "").replace(/^#/, ""); if (!/^[A-Za-z0-9-]{1,32}$/.test(v)) fallo(`ticket no válido: «${s}» (número o referencia, p. ej. K7QM-3XRP)`, 2); return encodeURIComponent(v); };
const resumen = (t) => ({
  referencia: t.referencia, numero: t.numero, asunto: t.asunto, estado: t.estado,
  pendiente_de_respuesta: t.pendiente_de_respuesta, interno: t.interno || undefined,
  cliente: t.cliente ? `${t.cliente.nombre || ""} <${t.cliente.email || ""}>`.trim() + (t.identidad_verificada === false ? " (sin verificar)" : "") : null,
  cuenta: t.cuenta ? `${t.cuenta.nombre}${t.cuenta.plan ? ` (${t.cuenta.plan})` : ""}` : null,
  asignado: t.asignado ? (t.asignado.nombre || t.asignado.id) : null,
  creado: t.creado, actualizado: t.actualizado, mensajes: t.mensajes,
});
const fecha = (f) => (f ? String(f).replace("T", " ").slice(0, 16) : "?");
const kb = (n) => (typeof n === "number" ? `${Math.max(1, Math.round(n / 1024))} KB` : "?");

function legible({ ticket: t, conversacion = [], eventos = [] }) {
  const l = [];
  l.push(`${t.referencia} (#${t.numero}) · ${t.estado}${t.pendiente_de_respuesta ? " · pendiente de respuesta" : ""}${t.interno ? " · INTERNO" : ""}`);
  l.push(`Asunto: ${t.asunto}`);
  const c = t.cliente ? `${t.cliente.nombre || ""} <${t.cliente.email || ""}>${t.identidad_verificada === false ? " (email sin verificar)" : ""}` : "—";
  l.push(`Cliente: ${c} · Cuenta: ${t.cuenta ? `${t.cuenta.nombre}${t.cuenta.plan ? ` (${t.cuenta.plan})` : ""}` : "—"} · Asignado: ${t.asignado ? (t.asignado.nombre || t.asignado.id) : "—"}`);
  l.push(`Creado ${fecha(t.creado)} · Actualizado ${fecha(t.actualizado)}${t.resuelto ? ` · Resuelto ${fecha(t.resuelto)}` : ""} · Origen ${t.origen || "?"} · Idioma ${t.idioma || "?"}`);
  for (const m of conversacion) {
    let tipo;
    if (m.tipo === "borrador") tipo = `BORRADOR (no enviado) · agente ${m.agente || m.nombre}`;
    else if (m.tipo === "nota") tipo = `NOTA INTERNA · ${m.nombre}`;
    else tipo = `${m.autor === "cliente" ? "CLIENTE" : "EQUIPO"} · ${m.nombre}${m.canal ? ` [${m.canal}${m.envio && m.envio !== "no-aplica" ? `, ${m.envio}` : ""}]` : ""}`;
    l.push("", `── ${fecha(m.fecha)} · ${tipo}${m.editada ? " (editada)" : ""}`);
    if (m.motivo) l.push(`   motivo: ${m.motivo}`);
    l.push(m.texto || "");
    if (m.adjuntos?.length) l.push(`   adjuntos: ${m.adjuntos.map((a) => `${a.nombre} (${a.tipo}, ${kb(a.tamano)})`).join("; ")}`);
  }
  if (eventos.length) {
    l.push("", "Eventos:");
    for (const e of eventos) {
      const d = e.detalle || {};
      const txt = d.de !== undefined || d.a !== undefined ? `${d.de ?? "—"} → ${d.a ?? "—"}` : d.agente ? `agente ${d.agente}` : "";
      l.push(`- ${fecha(e.fecha)} ${e.tipo}${txt ? ` ${txt}` : ""}${e.autor ? ` (${e.autor})` : ""}`);
    }
  }
  return l.join("\n") + "\n";
}

const [cmd, ...resto] = process.argv.slice(2);
const { o, pos } = opciones(resto);

switch (cmd) {
  case "tickets": {
    const p = new URLSearchParams();
    const est = o.estado === undefined ? "abierto" : String(o.estado);
    if (est !== "todos") p.set("estado", est.split(",").map((e) => ESTADOS[e.trim()] || fallo(`estado no válido: «${e}» (abierto, esperando, resuelto o todos)`, 2)).join(","));
    for (const [opt, par] of [["buscar", "q"], ["email", "email"], ["desde", "desde"], ["hasta", "hasta"], ["creado-desde", "creado_desde"], ["creado-hasta", "creado_hasta"], ["pagina", "pagina"]]) {
      if (o[opt] === true) fallo(`--${opt} necesita un valor`, 2);
      if (o[opt] !== undefined) p.set(par, String(o[opt]));
    }
    const max = o.max === undefined ? 25 : Number(o.max);
    if (!Number.isInteger(max) || max < 1 || max > 100) fallo("--max entre 1 y 100", 2);
    p.set("por_pagina", String(max));
    const r = api("GET", `/tickets?${p}`);
    imprimir({ total: r.total, pagina: r.pagina, paginas: r.paginas, tickets: (r.tickets || []).map(resumen) });
    break;
  }
  case "ticket": {
    if (!pos[0]) fallo("uso: sp ticket <referencia|numero> [--json]", 2);
    const r = api("GET", `/tickets/${idTicket(pos[0])}`);
    if (o.json) imprimir(r); else process.stdout.write(legible(r));
    break;
  }
  case "metricas": {
    imprimir(api("GET", "/metricas"));
    break;
  }
  case "borrador": {
    if (!pos[0] || (!o.texto && !o.fichero) || (o.texto && o.fichero) || o.texto === true || o.fichero === true) fallo('uso: sp borrador <referencia|numero> --texto "..." | --fichero f [--motivo "..."] --confirmado', 2);
    const id = idTicket(pos[0]);
    let texto;
    if (o.fichero) { try { texto = readFileSync(o.fichero, "utf8"); } catch { fallo(`no se puede leer ${o.fichero}`, 2); } } else texto = o.texto;
    texto = texto.replace(/\s+$/, "");
    if (!texto.trim() || texto.length > 20000) fallo("el texto debe tener entre 1 y 20 000 caracteres (texto plano: no se interpreta Markdown ni HTML)", 2);
    if (o.motivo === true || (o.motivo && o.motivo.length > 1000)) fallo("--motivo necesita un texto de hasta 1 000 caracteres", 2);
    if (!o.confirmado) fallo("borrador escribe una nota interna en el portal: añade --confirmado solo si Sergio ha pedido preparar la respuesta", 2);
    const cuerpo = { texto }; if (o.motivo) cuerpo.motivo = o.motivo;
    const b = api("POST", `/tickets/${id}/borradores`, cuerpo).borrador || {};
    imprimir({ referencia: b.ticket?.referencia, numero: b.ticket?.numero, borrador: b.id, agente: b.agente, creado: b.creado, enviado: false, aviso: "Borrador interno: el cliente no lo ve. El equipo lo revisa y lo envía desde la bandeja con «Usar como respuesta»." });
    break;
  }
  default:
    process.stderr.write(USO + "\n");
    process.exit(cmd ? 2 : 0);
}
