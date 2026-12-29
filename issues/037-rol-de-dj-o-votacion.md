# Rol de DJ o votación para saltar

**Type:** HITL (amplía el alcance del PRD)

## Parent PRD

`issues/prd.md`

## What to build

Cualquiera que esté en el canal del bot puede usar `/stop`, `/skip` y `/clear`. El PRD lo deja en «Out of Scope»: antes de empezar hay que decidir si se amplía el alcance.

Elegir entre un rol de DJ, una votación o ambos, y dónde se configura: hoy no hay ajustes guardados por servidor.

## Acceptance criteria

- [ ] Decidido y anotado aquí el alcance, el sistema elegido y a qué comandos afecta
- [ ] Sin configurarlo, todo funciona como ahora
- [ ] Quien está solo con el bot puede controlarlo siempre
- [ ] Quien pidió la canción actual puede saltarla
- [ ] Un rechazo explica qué hace falta
- [ ] Pruebas de estos casos y README actualizado
- [ ] `npm run test`, `npm run typecheck` y `npm run lint` pasan

## Blocked by

Nada; se puede empezar ya.

## User stories addressed

Relacionada con la 35.
