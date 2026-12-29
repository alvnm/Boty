# Un título puede mencionar a todo el servidor

**Type:** AFK

## Parent PRD

`issues/prd.md`

## What to build

El aviso de canción fallida (`fail` en `src/services/MusicPlayer.ts`) pone el título en el texto normal del mensaje (reproducido con un título `@everyone`: el mensaje sale tal cual). Si el bot tiene permiso para mencionar, avisaría a todo el servidor.

Desactivar las menciones por defecto en el `Client` de `src/index.ts` con `allowedMentions: { parse: [] }`.

## Acceptance criteria

- [x] Ningún mensaje del bot notifica a `@everyone`, `@here`, roles ni personas, sea cual sea el título
- [x] Los embeds siguen mostrando quién pidió la canción
- [x] Prueba de que el cliente se crea con las menciones desactivadas
- [x] `npm run test`, `npm run typecheck` y `npm run lint` pasan

## Blocked by

Nada; se puede empezar ya.

## User stories addressed

40
