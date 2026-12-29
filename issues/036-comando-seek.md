# Comando `/seek`

**Type:** HITL (amplía el alcance del PRD)

## Parent PRD

`issues/prd.md`

## What to build

Ir a un punto de la canción actual. El PRD lo deja en «Out of Scope»: antes de empezar hay que decidir si se amplía el alcance.

Hoy el audio siempre se abre desde el principio, así que es bastante más que un comando: hay que elegir cómo saltar (por ejemplo, con FFmpeg) y sumar el desplazamiento al progreso, que sale de `playbackDuration`.

## Acceptance criteria

- [ ] Decidido y anotado aquí si se amplía el alcance y cómo se salta
- [ ] `/seek` lleva a la posición pedida y `/nowplaying` muestra el progreso correcto
- [ ] Un directo o un tiempo fuera de la canción se rechaza sin cortar la música
- [ ] La siguiente canción se sigue preparando a tiempo
- [ ] Conserva el volumen y la pausa
- [ ] Pruebas de estos casos y README actualizado
- [ ] `npm run test`, `npm run typecheck` y `npm run lint` pasan

## Blocked by

- Bloqueado por `issues/022-opus-sin-recodificar.md` (los dos cambian cómo se crea el audio)

## User stories addressed

Ninguna del PRD actual.
