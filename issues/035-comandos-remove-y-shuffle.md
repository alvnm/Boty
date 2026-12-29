# Comandos `/remove` y `/shuffle`

**Type:** HITL (amplía el alcance del PRD)

## Parent PRD

`issues/prd.md`

## What to build

Quitar una canción pendiente por su posición y mezclar las pendientes. El PRD lo deja en «Out of Scope»: antes de empezar hay que decidir si se amplía el alcance.

Las posiciones son las de `/queue`, donde 1 es la siguiente. Si cambia la próxima canción, hay que ajustar el audio ya preparado, como hace `clear` en `MusicPlayer`.

## Acceptance criteria

- [ ] Decidido y anotado aquí si se amplía el alcance
- [ ] `/remove <posición>` quita esa canción y dice cuál era
- [ ] Una posición inexistente da un error sin alterar la cola
- [ ] `/shuffle` mezcla solo las pendientes, sin perder ni repetir ninguna
- [ ] Ninguno corta la canción actual, y después suena la que muestra `/queue`
- [ ] Solo los puede usar quien esté en el canal del bot
- [ ] Pruebas de estos casos y README actualizado
- [ ] `npm run test`, `npm run typecheck` y `npm run lint` pasan

## Blocked by

Nada; se puede empezar ya.

## User stories addressed

Ninguna del PRD actual.
