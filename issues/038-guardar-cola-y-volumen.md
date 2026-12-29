# La cola y el volumen se pierden al reiniciar

**Type:** HITL (amplía el alcance del PRD)

## Parent PRD

`issues/prd.md`

## What to build

Todo el estado está en memoria (`src/services/QueueManager.ts`). El PRD lo deja en «Out of Scope»: antes de empezar hay que decidir si se amplía el alcance.

La historia 29 pide que cada sesión empiece con el volumen por defecto y sin bucle. Propuesta compatible: recuperar solo lo que se perdió por un reinicio o una caída, no lo de una sesión que se cerró con `/stop` o por inactividad.

## Acceptance criteria

- [ ] Decidido y anotado aquí el alcance, qué se guarda y dónde
- [ ] Tras un reinicio se recuperan la canción actual, las pendientes, el volumen y el bucle
- [ ] Decidido si el bot vuelve solo al canal o espera a `/resume`
- [ ] Una sesión cerrada con `/stop` o por inactividad no se recupera
- [ ] Un archivo dañado se avisa en el log y no impide arrancar
- [ ] Los datos guardados no se versionan en git
- [ ] Pruebas de estos casos y README actualizado
- [ ] `npm run test`, `npm run typecheck` y `npm run lint` pasan

## Blocked by

Nada; se puede empezar ya.

## User stories addressed

29 (puede cambiarla)
