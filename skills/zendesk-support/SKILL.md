---
name: em-zendesk-support
description: "Referencia histórica de Zendesk Support, retirado en diciembre de 2026. Para los tickets actuales y los importados de Zendesk usa em-soporte en el portal de ayuda."
---

# Zendesk Support (tickets)

**Desde el 27 de diciembre de 2026, usa `em-soporte` para los tickets de `ayuda.easymailing.com`.** Esta guía se conserva como referencia histórica. Responder tickets requiere autorización expresa de Sergio.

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
