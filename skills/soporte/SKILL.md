---
name: em-soporte
description: "Consulta los tickets de ayuda.easymailing.com mediante la API de agentes en soporte.easymailing.com. Usar para revisar tickets abiertos, buscar conversaciones, obtener métricas de la cola y preparar borradores de respuesta para el equipo."
---

# Soporte (helpdesk del portal)

CLI `sp` sobre `em-api soporte` (API de agentes v1 de `soporte.easymailing.com`). En OpenClaw, ejecútalo mediante `gateway_exec`.

Desde el 27 de diciembre de 2026, consulta aquí también los tickets importados de Zendesk. Para buscar uno por número, usa `--buscar 3374` con el número correspondiente.

`sp` **no es un comando instalado**: invócalo siempre con `node` y la ruta del script (`SKILL_DIR` = carpeta de esta skill; en OpenClaw, `~/easymailing-skills/skills/soporte`).

```bash
SP="node $SKILL_DIR/scripts/soporte.mjs"
$SP metricas                                  # por estado, sin responder, el más antiguo esperando, creados 7/30 días
$SP tickets [--estado abierto|esperando|resuelto|todos] [--buscar "texto"] [--email e] [--desde F] [--hasta F] [--creado-desde F] [--creado-hasta F] [--max 25] [--pagina N]
$SP ticket <referencia|numero> [--json]       # ficha + conversación; notas internas y borradores marcados
$SP borrador <referencia|numero> --texto "..." | --fichero f [--motivo "..."] --confirmado   # ESCRIBE una nota interna
```

- `--estado` admite varios con comas (`abierto,esperando`); por defecto `abierto`. `--desde/--hasta` filtran por **última actividad**; `--creado-desde/--creado-hasta`, por creación. Fechas `AAAA-MM-DD` (UTC) o ISO 8601 con zona.
- `--buscar` mira asunto, nombre y email del cliente, nombre de la cuenta, referencia y número de Zendesk; **no busca dentro de los mensajes**.
- A una persona enséñale la **referencia** (`K7QM-3XRP`), no el número interno.
- `(sin verificar)` junto al cliente: el email lo escribió alguien sin iniciar sesión.

## Borradores

Úsalo **cuando Sergio pida preparar o redactar la respuesta** a un ticket, y solo entonces con `--confirmado`. El borrador **nunca se envía al cliente**: queda como nota interna «Borrador de respuesta · <agente>» y una persona lo revisa y lo envía desde la bandeja con «Usar como respuesta». Texto plano (no se interpreta Markdown ni HTML); `--motivo` explica a quien revisa por qué se propone. Cada llamada crea uno nuevo. La API no envía, no cambia estados, no asigna ni borra.

## Errores

- `token no configurado`, `401` o `503 sin_configurar`: configuración del token o de la API en el portal. Avisa a Sergio; nunca pidas el token.
- `409 ticket_resuelto` / `ticket_interno`: ese ticket no admite borradores.
- `429`: límite por hora del agente; espera unos 5 minutos.

La salida incluye datos de clientes: úsalos para responder a Sergio, **nunca** los copies al repo de conocimiento ni a ficheros (solo agregados). Los artículos de ayuda no están aquí: usa `em-help-center`.
