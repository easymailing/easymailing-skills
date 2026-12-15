---
name: em-help-center
description: "Help Center NUEVO (portal propio soporte.easymailing.com, ya en producción): valida los artículos del repo help-center (frontmatter, secciones, imágenes, traducciones) y dice qué artículos afecta un cambio de pantalla. Usar al crear, actualizar o publicar artículos de ayuda. En Zendesk no se publica nada."
---

# Help Center nuevo (soporte.easymailing.com)

Los artículos viven en el repo `easymailing/help-center` (en el workspace: `producto/help-center/`). Lee su `AGENTS.md` (frontmatter, flujo y guía de redacción) antes de escribir. Para redactar un artículo desde cero usa también la skill `em-kb-article`.

```bash
HC="node $SKILL_DIR/scripts/hc.mjs"   # ejecutar desde la raíz del repo help-center (o HELP_CENTER_DIR=...)
$HC check                      # valida frontmatter, secciones e imágenes
$HC afectados /crm/segments    # artículos que cubren una pantalla de la app
$HC traducciones               # EN que faltan o están desfasadas
$HC hash articulos/es/...md    # valor para traduccion_de al traducir
```

- El Help Center nuevo es el portal propio `soporte.easymailing.com` (Fumadocs en el mismo repo), ya en producción. **En Zendesk no se publica nada**: ni en el Help Center antiguo (`ayuda.easymailing.com`, solo para cuentas legacy hasta que se retire) ni en la marca V2. `hc` ya no tiene comandos que escriban en Zendesk (`sync` y `estructura` se retiraron). Enlaza siempre a `soporte.easymailing.com`, nunca a `ayuda.easymailing.com`. La estructura de categorías y secciones está en `zendesk.json` del repo (el nombre es histórico).
- **Publicar** = `estado: publicado` en el frontmatter y desplegar el portal. Solo cuando Sergio lo diga.
- **OpenClaw**: ejecuta `hc` mediante `gateway_exec`. No necesita credenciales: solo lee el repo.
