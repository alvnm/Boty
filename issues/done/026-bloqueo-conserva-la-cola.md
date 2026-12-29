# Un bloqueo de YouTube gasta canciones de la cola

**Type:** HITL (cambia una decisión del PRD)

## Parent PRD

`issues/prd.md`

## What to build

Con un error de categoría `bloqueo`, `fail` en `src/services/MusicPlayer.ts` descarta la canción y prueba la siguiente (reproducido: de 5 canciones quedan 2 al detenerse). Las canciones no tienen ningún problema y cada salto hace otra petición a YouTube.

El PRD pide «Saltar sin reintentar, porque insistir lo empeora». Propuesta: detenerse al primer bloqueo, conservar la canción como actual y avisar de que `/resume` continúa.

## Acceptance criteria

- [x] Decidido y anotado aquí si se cambia el tratamiento del PRD
- [x] Con un bloqueo, la reproducción se detiene sin perder ninguna canción y sin más peticiones
- [x] El aviso explica el bloqueo y que `/resume` continúa
- [x] `/resume` vuelve a intentar la misma canción
- [x] Un bloqueo al preparar la siguiente no corta la actual
- [x] Pruebas de estos casos
- [x] `npm run test`, `npm run typecheck` y `npm run lint` pasan

## Blocked by

Nada; se puede empezar ya.

## User stories addressed

40, 41, 42

## Decisión (2026-12-29)

El dueño acepta la propuesta y cambia el tratamiento del PRD. Al primer error de categoría `bloqueo` se detiene la reproducción, la canción se queda como actual, no se pierde ninguna, no se hacen más peticiones a YouTube y se avisa explicando el bloqueo y que `/resume` continúa. `/resume` reintenta la misma canción. Un bloqueo al preparar la siguiente no corta la actual.

## Decisiones de implementación

- Bloqueo al preparar la siguiente: no hay aviso en ese momento; la parada y el aviso llegan cuando a esa canción le toca, sin volver a pedirla.
- Con un bloqueo pendiente, un corte de la actual no se reintenta: se detiene y la conserva.
- `/skip` es una petición expresa y vuelve a intentar con la canción a la que salta.
- `/play` solo añade a la cola y su respuesta recuerda usar `/resume`. Buscar la canción sí consulta YouTube.
- Un bloqueo al buscar en `/play` solo lo dice la respuesta del comando; no detiene la reproducción.
- La parada cuenta como «sin nada sonando»: pasado `VOICE_IDLE_TIMEOUT` el bot sale y la cola se pierde, igual que tras tres fallos.
- No suma al contador de fallos seguidos.
