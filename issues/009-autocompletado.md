# Autocompletado a tiempo y con una sola respuesta

**Type:** AFK

## Parent PRD

`issues/prd.md`

## What to build

E5 y E26. Ver módulos 2 y 7 del PRD.

## Acceptance criteria

- [ ] Responde como máximo una vez, también si la búsqueda falla o se retrasa
- [ ] Límite de unos 2 segundos, tras el que responde vacío; caché corta en memoria
- [ ] Con menos de 2 caracteres o una URL responde vacío sin buscar
- [ ] Pruebas de cada caso con reloj simulado

## Blocked by

- Bloqueado por `issues/008-play-urls-y-playlists.md`

## User stories addressed

15, 16, 17
