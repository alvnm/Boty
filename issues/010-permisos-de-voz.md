# Solo controla la música quien la escucha

**Type:** AFK

## Parent PRD

`issues/prd.md`

## What to build

E23 y E31. Ver módulo 6 del PRD.

## Acceptance criteria

- [ ] Una única comprobación compartida en `/play`, `/skip`, `/stop`, `/pause`, `/resume`, `/clear`, `/loop` y `/volume`
- [ ] Consultar volumen o bucle, `/queue` y `/nowplaying` queda abierto a todos
- [ ] `/play` trae al bot solo si no está en ningún canal
- [ ] El rechazo explica el motivo y usa la forma vigente de respuesta efímera
- [ ] Pruebas: mismo canal, otro canal, sin canal y bot desconectado

## Blocked by

- Bloqueado por `issues/009-autocompletado.md`

## User stories addressed

32, 35, 36, 37
