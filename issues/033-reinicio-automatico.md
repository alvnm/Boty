# El bot no se levanta solo tras una caída

**Type:** HITL (hay que elegir cómo se ejecuta)

## Parent PRD

`issues/prd.md`

## What to build

Tras una excepción no capturada el proceso sale con código 1 (`src/index.ts`), y el repositorio no incluye nada que lo vuelva a arrancar.

Elegir entre un servicio de systemd y Docker, y documentarlo. El despliegue en un VPS está en «Out of Scope» del PRD; esto se limita al equipo donde ya se ejecuta.

## Acceptance criteria

- [ ] Decidido y anotado aquí si se usa systemd o Docker
- [ ] Tras una salida con código 1, el bot vuelve a arrancar
- [ ] Una parada normal (código 0) no lo reinicia
- [ ] Un fallo permanente, como un token inválido, no lo reinicia sin fin
- [ ] No corre como root y los secretos no quedan en el repositorio ni en la imagen
- [ ] El README explica cómo instalarlo, pararlo y ver los logs
- [ ] `npm run test`, `npm run typecheck` y `npm run lint` pasan

## Blocked by

Nada; se puede empezar ya.

## User stories addressed

53
