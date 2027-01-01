---
name: em-help-center
description: "Valida los artículos de ayuda.easymailing.com (metadatos, secciones, imágenes y traducciones) e identifica las guías afectadas por un cambio de pantalla. Usar al crear, actualizar o publicar artículos del repo help-center."
---

# Centro de ayuda (ayuda.easymailing.com)

Los artículos viven en el repo `easymailing/help-center` (en el workspace: `producto/help-center/`). Lee su `AGENTS.md` (frontmatter, flujo y guía de redacción) antes de escribir. Para redactar un artículo desde cero usa también la skill `em-kb-article`.

```bash
HC="node $SKILL_DIR/scripts/hc.mjs"   # ejecutar desde la raíz del repo help-center (o HELP_CENTER_DIR=...)
$HC check                      # valida frontmatter, secciones e imágenes
$HC afectados /crm/segments    # artículos que cubren una pantalla de la app
$HC traducciones               # EN que faltan o están desfasadas
$HC hash articulos/es/...md    # valor para traduccion_de al traducir
```

- Enlaza las guías en `https://ayuda.easymailing.com/es/` o `https://ayuda.easymailing.com/en/`, según el idioma. Comprueba el destino final de los enlaces antiguos.
- El portal usa Fumadocs. La estructura de categorías y secciones está en `zendesk.json` por razones históricas. No se publica en Zendesk y los comandos `sync` y `estructura` están retirados.
- **Publicar** = `estado: publicado` en el frontmatter y desplegar el portal. Solo cuando Sergio lo diga.
- **OpenClaw**: ejecuta `hc` mediante `gateway_exec`. No necesita credenciales: solo lee el repo.
