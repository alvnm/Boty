# La cola queda atrapada si falla la conexión de voz

**Type:** AFK

## Parent PRD

`issues/prd.md`

## What to build

Tras un fallo de conexión la cola se conserva, como pide el PRD, pero `/stop` responde «No estoy en ningún canal de voz» (reproducido, con 2 canciones guardadas). `/skip` y `/clear` pasan por el mismo control, `guardVoiceAccess` en `src/commands/music/voiceAccess.ts`. Solo sirven `/play` y `/resume`.

Permitir `/stop` y `/clear` cuando el bot no está en ningún canal pero hay cola, a quien esté en un canal de voz. No deben traer al bot.

## Acceptance criteria

- [x] Tras un fallo de conexión, `/stop` vacía la cola y cierra la sesión
- [x] Tras un fallo de conexión, `/clear` quita las pendientes y conserva la actual
- [x] Ninguno de los dos conecta al bot ni fija su canal
- [x] Sin cola ni conexión, se responde como hasta ahora
- [x] Con el bot en un canal, solo lo controla quien esté en él
- [x] Pruebas de estos casos
- [x] `npm run test`, `npm run typecheck` y `npm run lint` pasan

## Blocked by

Nada; se puede empezar ya.

## User stories addressed

24, 35, 43
