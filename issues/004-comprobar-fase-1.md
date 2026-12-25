# Comprobar en Discord: suena una canción

**Type:** HITL

## Parent PRD

`issues/prd.md`

## What to build

Comprobación manual de la fase 1. Decide si YouTube acepta descargas anónimas y si la librería nueva resuelve E1.

## Acceptance criteria

- [ ] El bot arranca con `npm start` y entra al canal de voz
- [ ] Una canción suena entera
- [ ] Probado sin cookies (desactivar `YTMUSIC_COOKIES_FILE` en `.env`); si falla, probado con cookies de una cuenta secundaria
- [ ] Si no conecta, el código de cierre queda anotado aquí

## Blocked by

- Bloqueado por `issues/003-suena-una-cancion.md`

## User stories addressed

1, 2, 50
