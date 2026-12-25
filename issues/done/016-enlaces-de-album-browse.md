# /play con enlaces de álbum `/browse/`

**Type:** AFK

## Parent PRD

`issues/prd.md`

## What to build

Que `/play` acepte los enlaces de álbum `https://music.youtube.com/browse/MPREb_…` y añada todas sus canciones, igual que con una playlist.

Situación actual:

- `urlKind` en `src/services/YTMusicService.ts` no reconoce esa ruta y `resolveUrl` responde "URL no admitida".
- El mismo álbum como `playlist?list=OLAK5uy_…` sí funciona (comprobado contra YouTube el 2026-12-25: 15 canciones y audio correcto).

Enfoque sugerido, sin comprobar: obtener el ID de playlist (`OLAK5uy_…`) a partir del `MPREb_…` y reutilizar `getPlaylist`. `@distube/ytdl-core` no ofrece esa conversión en su `getPlaylist`, así que hace falta una petición propia. Debe quedarse dentro de `YTMusicService` y usar el `fetch` inyectable de sus opciones.

## Acceptance criteria

- [x] Un enlace `music.youtube.com/browse/MPREb_…` añade el álbum entero y en orden, con o sin parámetros extra (`?si=…`) y con o sin `https://`
- [x] Un álbum inexistente o no disponible da un mensaje claro, no un error interno
- [x] Un fallo de red se trata como temporal, no como álbum inexistente
- [x] Otras rutas `/browse/` (artistas, por ejemplo) y otros dominios siguen dando "URL no admitida"
- [x] Videos, playlists y enlaces `playlist?list=OLAK5uy_…` siguen funcionando igual
- [x] Pruebas de estos casos con `fetch` y cliente simulados, sin red
- [x] Comprobado una vez contra YouTube con un álbum real; si no hay red, queda anotado aquí
- [x] `npm run test`, `npm run typecheck` y `npm run lint` pasan

## Blocked by

Nada; se puede empezar ya.

## User stories addressed

Amplía el soporte de URLs de `issues/done/008-play-urls-y-playlists.md`; el PRD no menciona los enlaces `/browse/`.

## Notas de implementación

- El ID `OLAK5uy_…` sale de `microformat.microformatDataRenderer.urlCanonical` de la consulta
  `youtubei/v1/browse` de YouTube Music (cliente `WEB_REMIX`, anónima). Un álbum inexistente
  contesta 200 sin esa dirección.
- Comprobado contra YouTube el 2026-12-25: `music.youtube.com/browse/MPREb_7ltM34kr0mH?si=x`
  (Daft Punk, Discovery) devolvió 14 canciones en orden; `MPREb_aaaaaaaaaaa` dio el mensaje de
  álbum no disponible. No se probó en Discord ni se abrió el audio de estas pistas.
- La versión del cliente `WEB_REMIX` está fija en `YTMusicService.ts`; si YouTube dejara de
  aceptarla, habrá que actualizarla.
