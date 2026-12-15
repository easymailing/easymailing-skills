# em-soporte en OpenClaw

- Ejecuta `node <skills>/soporte/scripts/soporte.mjs ...` (y cualquier `em-api soporte ...`) mediante `gateway_exec` con el proxy de secretos habilitado. `SOPORTE_API_TOKEN` es un sentinel ligado a `soporte.easymailing.com`; shell nativo, ACP, sandbox y nodos remotos no lo reciben. No uses `op read` ni exportes/imprimas la credencial; si falta el sentinel, informa del bloqueo de configuración.
- `borrador` escribe (una nota interna que el equipo revisa y envía; nunca llega sola al cliente): requiere approval antes de ejecutarse.
