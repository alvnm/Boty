# Un bloqueo de YouTube gasta canciones de la cola

**Type:** HITL (cambia una decisión del PRD)

## Parent PRD

`issues/prd.md`

## What to build

Con un error de categoría `bloqueo`, `fail` en `src/services/MusicPlayer.ts` descarta la canción y prueba la siguiente (reproducido: de 5 canciones quedan 2 al detenerse). Las canciones no tienen ningún problema y cada salto hace otra petición a YouTube.

El PRD pide «Saltar sin reintentar, porque insistir lo empeora». Propuesta: detenerse al primer bloqueo, conservar la canción como actual y avisar de que `/resume` continúa.

## Acceptance criteria

- [ ] Decidido y anotado aquí si se cambia el tratamiento del PRD
- [ ] Con un bloqueo, la reproducción se detiene sin perder ninguna canción y sin más peticiones
- [ ] El aviso explica el bloqueo y que `/resume` continúa
- [ ] `/resume` vuelve a intentar la misma canción
- [ ] Un bloqueo al preparar la siguiente no corta la actual
- [ ] Pruebas de estos casos
- [ ] `npm run test`, `npm run typecheck` y `npm run lint` pasan

## Blocked by

Nada; se puede empezar ya.

## User stories addressed

40, 41, 42
