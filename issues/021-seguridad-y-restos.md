# Permisos de secretos, dependencias vulnerables y restos

**Type:** HITL (toca archivos locales con secretos y hay que decidir sobre dependencias)

## Parent PRD

`issues/prd.md`

## What to build

- **Secretos:** `.env` y `cookies.txt` tienen permisos 664. Hoy los protege la carpeta personal (700), pero no deberían depender de ella.
- **Log en git:** `prueba.log~` está versionado porque `*.log` no cubre los archivos acabados en `~`. No contiene tokens, pero sí IDs del servidor de Discord. Seguirá en el historial aunque se quite.
- **Dependencias** (`npm audit --omit=dev`, 2026-12-25): 1 crítica y 5 altas. La crítica es `tar`, que llega por `@discordjs/opus` y no tiene arreglo disponible: `@discordjs/opus` 0.11.0 sigue dependiendo de `tar` 6 (revisado el 2026-12-29). La alternativa es `opusscript`, que admite `prism-media` pero gasta más CPU. La de `zod` exige pasar a la versión 4.
- **Restos:** `dist/` es de una versión antigua, `.env` aún menciona `play-dl` y `eslint.config.js` mantiene dos reglas en aviso «hasta cerrar los issues 003-005», ya cerrados; hoy `npm run lint` no da ningún aviso.

## Acceptance criteria

- [ ] `.env` y `cookies.txt` solo los puede leer su dueño (600)
- [ ] `prueba.log~` deja de estar versionado y `.gitignore` cubre los archivos acabados en `~`
- [ ] Decidido y anotado aquí si se limpia también el historial de git
- [ ] `zod` actualizado a una versión sin el aviso, con la validación de la configuración funcionando igual
- [ ] Anotado aquí si se acepta el riesgo de `tar` o se sustituye `@discordjs/opus`
- [ ] Sin `dist/` antiguo ni menciones a `play-dl` en `.env`
- [x] El README explica cómo configurar, arrancar y probar el bot
- [ ] Las dos reglas de ESLint vuelven a ser error
- [ ] `npm run test`, `npm run typecheck` y `npm run lint` pasan

## Blocked by

Nada; se puede empezar ya (`issues/done/020-configuracion-y-arranque.md` está terminado).

## User stories addressed

55. El resto es mantenimiento sin historia propia.
