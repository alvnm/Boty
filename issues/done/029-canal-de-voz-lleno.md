# `/play` en un canal lleno espera y da un error poco claro

**Type:** AFK

## Parent PRD

`issues/prd.md`

## What to build

`src/commands/music/play.ts` comprueba los permisos, pero no el límite de personas del canal. Con el canal lleno, el bot esperaría los 15 segundos de conexión y daría un error técnico (visto en el código, sin probar en Discord).

Comprobar también `voiceChannel.joinable`, que en discord.js tiene en cuenta el límite y el permiso «Mover miembros». Si el bot ya está en ese canal, el límite no debe impedir añadir canciones.

## Acceptance criteria

- [x] Con el canal lleno, `/play` responde al momento en efímero y explica el motivo
- [x] Con el bot ya dentro de un canal lleno, `/play` sigue añadiendo canciones
- [x] `/resume` hace la misma comprobación cuando tiene que traer al bot
- [x] Pruebas de estos casos
- [x] `npm run test`, `npm run typecheck` y `npm run lint` pasan

## Blocked by

Nada; se puede empezar ya.

## User stories addressed

12, 43
