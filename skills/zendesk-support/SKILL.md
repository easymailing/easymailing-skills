---
name: em-zendesk-support
description: "Tickets de soporte de Easymailing en Zendesk (lectura): tickets abiertos o pendientes, detalle de un ticket con su conversación, búsqueda y métricas de la cola. Usar cuando pregunten «¿qué tickets hay abiertos?», «¿cómo va soporte?», «¿qué dijo el cliente X?», «busca tickets sobre …», o antes de responder sobre incidencias de clientes. Responder tickets solo con el sí explícito de Sergio. A partir del corte de Zendesk (fin de semana 19-20 dic 2026) los tickets están en el portal soporte.easymailing.com: usa em-soporte."
---

# Zendesk Support (tickets)

**A partir del corte de Zendesk (fin de semana 19-20 dic 2026) los tickets están en el helpdesk del portal `soporte.easymailing.com`: usa `em-soporte`.** Esta skill solo sirve hasta el corte.

CLI `zs` sobre `em-api zendesk` (cuenta principal `easymailing`). En OpenClaw, ejecútalo mediante `gateway_exec`.

`zs` **no es un comando instalado**: invócalo siempre con `node` y la ruta del script (`SKILL_DIR` = carpeta de esta skill; en OpenClaw, `~/easymailing-skills/skills/zendesk-support`).

```bash
ZS="node $SKILL_DIR/scripts/zs.mjs"
$ZS metricas                                   # tickets por estado y abiertos con más de 7 días
$ZS tickets [--estado abiertos|pendientes|nuevos|espera|resueltos] [--desde AAAA-MM-DD] [--max 25]
$ZS ticket <id>                                # ticket + conversación completa
$ZS buscar "texto"                             # búsqueda en tickets
$ZS responder <id> --interno|--publico --texto "..." --confirmado   # ESCRIBE: solo con el sí de Sergio
$ZS borrador <id> --texto "..." --confirmado                       # ESCRIBE una nota interna marcada como borrador
```

- **Borradores**: la API de Zendesk no tiene borradores de respuesta. Cuando Sergio pida «prepara/crea la respuesta sin enviarla», usa `borrador`: deja una nota **interna** (el cliente no la ve) encabezada «BORRADOR DE RESPUESTA — no enviado al cliente» para que la revise y la envíe él desde Zendesk. Nunca uses `responder --publico` para un borrador.

- La salida incluye datos de clientes: úsalos para responder a Sergio, **nunca** los copies al repo de conocimiento ni a ficheros (solo agregados).
- Para métricas históricas o informes de satisfacción, di que esta skill no los cubre.
- Los artículos de ayuda no están aquí: usa `em-help-center`.
