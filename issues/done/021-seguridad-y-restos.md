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

- [x] `.env` y `cookies.txt` solo los puede leer su dueño (600)
- [x] `prueba.log~` deja de estar versionado y `.gitignore` cubre los archivos acabados en `~`
- [x] Decidido y anotado aquí si se limpia también el historial de git
- [x] `zod` actualizado a una versión sin el aviso, con la validación de la configuración funcionando igual
- [x] Anotado aquí si se acepta el riesgo de `tar` o se sustituye `@discordjs/opus`
- [x] Sin `dist/` antiguo ni menciones a `play-dl` en `.env`
- [x] El README explica cómo configurar, arrancar y probar el bot
- [x] Las dos reglas de ESLint vuelven a ser error
- [x] `npm run test`, `npm run typecheck` y `npm run lint` pasan

## Blocked by

Nada; se puede empezar ya (`issues/done/020-configuracion-y-arranque.md` está terminado).

## User stories addressed

55. El resto es mantenimiento sin historia propia.

## Decisiones (2026-12-29)

- `tar` (crítica vía `@discordjs/opus`): se acepta el riesgo por ahora y se mantiene `@discordjs/opus`. No hay arreglo disponible.
- Historial de git: no se reescribe. `prueba.log~` solo deja de versionarse desde ahora (`git rm --cached`; el archivo sigue en disco).
- `zod`: pasa a la versión 4 (`^4.6.7`). Los textos de error que ve el usuario se mantienen iguales que con zod 3, fijados en `src/config/index.ts`.

## Notas de ejecución

- Permisos: `.env` y `cookies.txt` quedan en 600.
- `.env`: la única mención a `play-dl` era una línea de comentario sin `=`; se ha borrado esa línea. No se han leído ni copiado otros contenidos del archivo.
- `dist/`: no estaba versionado (`git ls-files dist` vacío); era salida de compilación antigua. Eliminado con `npm run clean`.
- Pruebas de configuración: se añadieron 11 pruebas (de 441 a 452) sobre valores por defecto, coerción y mensajes de error. Se escribieron y pasaron con zod 3, y luego pasaron con zod 4 sin cambiar las aserciones.
- `npm audit --omit=dev` (tras la actualización): 5 vulnerabilidades (1 crítica, 4 altas), todas en `tar` a través de `@discordjs/opus`, sin arreglo disponible. La de `zod` ya no aparece. Antes eran 1 crítica y 5 altas.
- Reglas de ESLint `no-unused-vars` y `no-explicit-any` vueltas a `error`; `npm run lint` no da avisos ni errores.
