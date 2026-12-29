# Los comandos aparecen en mensajes directos, donde no funcionan

**Type:** AFK

## Parent PRD

`issues/prd.md`

## What to build

Ningún comando limita dónde se puede usar, y `src/events/interactionCreate.ts` rechaza todo lo que llega de fuera de un servidor. Declarar el contexto de servidor con `setContexts(InteractionContextType.Guild)` en todos, incluido `/ping`.

## Acceptance criteria

- [x] Todos los comandos registrados llevan solo el contexto de servidor
- [x] Un comando nuevo sin contexto hace fallar una prueba
- [x] Se mantiene la respuesta actual como protección
- [x] `npm run test`, `npm run typecheck` y `npm run lint` pasan

## Blocked by

Nada; se puede empezar ya.

## User stories addressed

Ninguna; es una mejora de uso.
