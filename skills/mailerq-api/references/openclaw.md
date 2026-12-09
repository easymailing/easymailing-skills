# MailerQ en OpenClaw (agentes del Mac Mini)

- Ejecuta `mq` y `em-api mailerq …` mediante `gateway_exec`. `MAILERQ_API_TOKEN` llega como sentinel ligado a `bridge-agents.easymailing.com`; `em-api` lo usa solo. No uses `op read`, no exportes ni copies la credencial y no envíes el token a HTTP:3100.
- El puente (túnel SSH restringido a `localhost:3100` de MailerQ + ngrok) corre en este mismo Mac Mini: si `mq check` falla dos veces separadas 1 min, el fallo es de ese túnel o de ngrok; si `mq check` responde y solo falla otra consulta, es una consulta pesada (acótala), no el túnel. Informa sin reintentar en bucle.
- Pausar, error forzado, supresiones y despausar (`em-api mailerq POST|DELETE /mailerq/…`) solo tras approval en Mission Control.
