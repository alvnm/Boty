# Suena una canción de principio a fin

**Type:** AFK

## Parent PRD

`issues/prd.md`

## What to build

Tramo mínimo completo: `/play` con texto entra al canal, busca y reproduce una canción. E1, E2, E17, E18 y E25. Ver módulos 2 y 4 del PRD. De `/play` se adapta solo lo mínimo. Quedan fuera las playlists (008), los límites y la caché del autocompletado (009) y la cola nueva (005).

## Acceptance criteria

- [ ] `@discordjs/voice` en 0.19.2 con soporte DAVE instalado; el log de desconexión incluye el código de cierre
- [ ] `play-dl` eliminado de código, dependencias y plantilla; `@distube/ytdl-core` es el único cliente de YouTube
- [ ] La búsqueda intenta YouTube Music (canciones) y usa YouTube como respaldo; conserva `&` y `#`. Si `ytdl-core` no ofrece búsqueda, la decisión tomada y su motivo quedan anotados aquí y en el commit
- [ ] Abrir el audio devuelve también el formato: prefiere WebM/Opus y pasa cualquier otro por FFmpeg
- [ ] Las cookies son opcionales y se aplican a búsqueda, metadatos y streaming; si no son válidas al arrancar, se avisa y se sigue sin ellas
- [ ] Los errores de la librería se traducen a las categorías del PRD
- [ ] Pruebas con cliente simulado: respaldo de búsqueda, caracteres especiales, elección de formato, categorías de error y cookies
- [ ] `.env.example` actualizado

## Blocked by

- Bloqueado por `issues/002-herramientas-de-desarrollo.md`

## User stories addressed

1, 2, 3, 5, 50, 51, 52
