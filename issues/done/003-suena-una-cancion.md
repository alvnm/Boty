# Suena una canción de principio a fin

**Type:** AFK

## Parent PRD

`issues/prd.md`

## What to build

Tramo mínimo completo: `/play` con texto entra al canal, busca y reproduce una canción. E1, E2, E17, E18 y E25. Ver módulos 2 y 4 del PRD. De `/play` se adapta solo lo mínimo. Quedan fuera las playlists (008), los límites y la caché del autocompletado (009) y la cola nueva (005).

## Acceptance criteria

- [x] `@discordjs/voice` en 0.19.2 con soporte DAVE instalado; el log de desconexión incluye el código de cierre
- [x] `play-dl` eliminado de código, dependencias y plantilla; `@distube/ytdl-core` es el único cliente de YouTube
- [x] La búsqueda intenta YouTube Music (canciones) y usa YouTube como respaldo; conserva `&` y `#`. Si `ytdl-core` no ofrece búsqueda, la decisión tomada y su motivo quedan anotados aquí y en el commit
- [x] Abrir el audio devuelve también el formato: prefiere WebM/Opus y pasa cualquier otro por FFmpeg
- [x] Las cookies son opcionales y se aplican a búsqueda, metadatos y streaming; si no son válidas al arrancar, se avisa y se sigue sin ellas
- [x] Los errores de la librería se traducen a las categorías del PRD
- [x] Pruebas con cliente simulado: respaldo de búsqueda, caracteres especiales, elección de formato, categorías de error y cookies
- [x] `.env.example` actualizado

## Blocked by

- Bloqueado por `issues/002-herramientas-de-desarrollo.md`

## User stories addressed

1, 2, 3, 5, 50, 51, 52

## Decisiones y notas (al cerrar)

**Búsqueda.** `@distube/ytdl-core` 5.2.3 sí ofrece búsqueda, incluida la de canciones de
YouTube Music (`search` con `SearchType.Song` y `SearchType.Video`). Se usa esa, sin
peticiones InnerTube propias ni otra librería. Comprobado en vivo en modo anónimo: la
búsqueda de canciones, la de videos y la apertura de audio (itag 251, WebM/Opus)
respondieron sin errores.

**Cookies.** La librería nunca las envía en las búsquedas, así que el servicio se las añade
con su propio `fetch` (cabecera `SAPISIDHASH`) y repite sin ellas si YouTube responde 401
o 403. En metadatos y streaming la librería prueba primero en anónimo y usa las cookies
solo si eso falla. Al arrancar se valida el formato y que haya sesión iniciada; una cookie
caducada no se detecta hasta que se usa. No se ha probado con cookies reales.

**Errores.** La categoría sale de `YtdlError.code` (definidos en `dist/errors.js`), más
estable que el texto del mensaje. Lo desconocido es temporal.

**Sin verificar.** La conexión real a Discord y que la canción se oiga (issue 004).

**Visto y no corregido (otros issues).**
- E3: al terminar la primera canción no pasa nada, y los `/play` siguientes se encolan sin
  sonar (issue 005). Para volver a probar, usar `/stop` antes.
- Si falla el audio de una canción, se queda en la cola y el siguiente `/play` la
  reintenta primero (issues 005 y 006). `/stop` la quita.
- Dos `/play` casi simultáneos con el bot parado pueden iniciar dos cargas (issue 005).
