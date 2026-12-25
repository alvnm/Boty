# Solo controla la música quien la escucha

**Type:** AFK

## Parent PRD

`issues/prd.md`

## What to build

E23 y E31. Ver módulo 6 del PRD.

## Acceptance criteria

- [x] Una única comprobación compartida en `/play`, `/skip`, `/stop`, `/pause`, `/resume`, `/clear`, `/loop` y `/volume`
- [x] Consultar volumen o bucle, `/queue` y `/nowplaying` queda abierto a todos
- [x] `/play` trae al bot solo si no está en ningún canal
- [x] El rechazo explica el motivo y usa la forma vigente de respuesta efímera
- [x] Pruebas: mismo canal, otro canal, sin canal y bot desconectado

## Blocked by

- Bloqueado por `issues/009-autocompletado.md`

## User stories addressed

32, 35, 36, 37

## Notas de implementación

- Comprobación única en `src/commands/music/voiceAccess.ts` (decisión pura `decideVoiceAccess` y `guardVoiceAccess`, que responde en efímero).
- El canal del bot: conectado, o conectándose, o con una búsqueda pendiente de /play. Un `channelId` de una conexión fallida no cuenta.
- `/resume` también puede traer al bot, para continuar la cola tras un fallo de conexión (decisión del código, no del criterio).
