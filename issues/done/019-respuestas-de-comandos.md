# Respuestas incorrectas de `/queue`, `/play` y `/nowplaying`

**Type:** AFK

## Parent PRD

`issues/prd.md`

## What to build

Tres correcciones pequeñas en lo que responden los comandos:

- **`/queue` puede fallar** (reproducido): `formatQueueTracks` en `src/utils/format.ts` puede pasar de los 1024 caracteres que admite un campo de Discord. Con 10 canciones de más de 1 hora, títulos y autores largos y posiciones de tres cifras, llega a 1029 y el embed lanza un error.
- **`/play @@@` engaña** (reproducido): `src/commands/music/play.ts` valida el texto antes de limpiarlo con `sanitizeSearchQuery`. Queda vacío, la librería lo rechaza y el usuario ve "fallo temporal, inténtalo de nuevo".
- **`/nowplaying detallado` está incompleto** (visto en el código): `src/commands/music/nowplaying.ts` intenta mostrar vistas, canal y fecha, pero `toTrack` en `src/services/YTMusicService.ts` solo guarda `videoId` e `isLive`. Hay que guardar los datos que dé la librería o quitar esos campos.

## Acceptance criteria

- [x] `/queue` nunca supera el límite del campo, en ninguna página, y sigue mostrando las 10 canciones con su número
- [x] Un texto que queda vacío al limpiarlo se rechaza en efímero con un mensaje claro, sin buscar ni conectar
- [x] Las sugerencias de un texto así salen vacías sin llamar a YouTube
- [x] `/nowplaying detallado` no tiene campos que nunca puedan aparecer
- [x] Pruebas de estos casos
- [x] `npm run test`, `npm run typecheck` y `npm run lint` pasan

## Blocked by

Nada; se puede empezar ya.

## User stories addressed

11, 30, 31

## Notas de la implementación

- `/queue`: cada línea tiene un presupuesto fijo (1024 menos los saltos de línea, dividido entre las líneas), y título y autor se recortan dentro de él. Con 10 canciones de 99.999 horas, textos de 400 caracteres y posiciones de tres cifras el campo queda dentro del límite con las 10 líneas. La canción actual también se recorta (título 100, autor 50). No se escapa markdown: el límite se cumple por longitud.
- `/play`: el texto se recorta de espacios y se valida en bruto (más de 200 caracteres: rechazo efímero con el mensaje de `validateSearchOptions`). Después se limpia con `sanitizeSearchQuery`; si queda vacío, también se rechaza en efímero. Todo esto va antes del acceso al canal, de buscar y de conectar. Una URL (decidida sobre el texto recortado) se usa tal cual, sin limpiar ni cortar. El autocompletado no llama a YouTube con URL ni con texto que queda vacío.
- `/nowplaying detallado`: se quitan Canal ID, Vistas y Subido, que `toTrack` nunca guarda. Se quita también `formatNumber`, que ya no se usaba.
