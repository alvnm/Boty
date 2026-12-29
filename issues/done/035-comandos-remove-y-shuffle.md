# Comandos `/remove` y `/shuffle`

**Type:** HITL (amplía el alcance del PRD)

## Parent PRD

`issues/prd.md`

## What to build

Quitar una canción pendiente por su posición y mezclar las pendientes. El PRD lo deja en «Out of Scope»: antes de empezar hay que decidir si se amplía el alcance.

Las posiciones son las de `/queue`, donde 1 es la siguiente. Si cambia la próxima canción, hay que ajustar el audio ya preparado, como hace `clear` en `MusicPlayer`.

## Decisión (2026-12-29)

El usuario decide ampliar el alcance: se incluyen `/remove <posición>` y `/shuffle`. «Out of Scope» de `issues/prd.md` queda actualizado solo para estos dos comandos.

## Decisiones de implementación

Tomadas sin el usuario:

- Mismo control de acceso que `/clear`: con el bot en un canal, solo quien esté en él; si no está en ninguno pero conserva la cola, desde cualquier canal de voz y sin traerlo.
- El audio preparado se compara por el id de la pista. Las copias de una misma pista comparten id y audio, así que no se descarta. Dos peticiones distintas del mismo video tienen ids distintos y sí se vuelve a abrir.
- Un bloqueo de YouTube descubierto al preparar la siguiente se mantiene aunque esa canción se quite o se mezcle: no se pide nada más y la reproducción se detiene en la que quede como siguiente, hasta `/resume` o `/skip`.
- `/shuffle` puede dejar el mismo orden por azar. Con 0 o 1 pendientes responde en efímero y no hace nada.

## Acceptance criteria

- [x] Decidido y anotado aquí si se amplía el alcance
- [x] `/remove <posición>` quita esa canción y dice cuál era
- [x] Una posición inexistente da un error sin alterar la cola
- [x] `/shuffle` mezcla solo las pendientes, sin perder ni repetir ninguna
- [x] Ninguno corta la canción actual, y después suena la que muestra `/queue`
- [x] Solo los puede usar quien esté en el canal del bot
- [x] Pruebas de estos casos y README actualizado
- [x] `npm run test`, `npm run typecheck` y `npm run lint` pasan

## Blocked by

Nada; se puede empezar ya.

## User stories addressed

Ninguna del PRD actual.
