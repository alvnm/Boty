# Las playlists se descargan enteras aunque no quepan

**Type:** AFK

## Parent PRD

`issues/prd.md`

## What to build

`resolveUrl` en `src/services/YTMusicService.ts` llama a `getPlaylist` sin opciones (reproducido), y la librería recorre todas las páginas. Con el límite de cola por defecto, 200, una lista de miles de canciones se descarga para descartar casi todo.

Pasar `limit` según `MAX_QUEUE_SIZE`. Con el límite, `total` dejaría de ser el tamaño real de la lista: la librería lo da aparte en `videoCount`, pero puede faltar e incluir videos no disponibles, así que el texto de «Han entrado X de Y» debe tenerlo en cuenta.

## Acceptance criteria

- [x] Con `MAX_QUEUE_SIZE` mayor que 0, no se piden más canciones de las que pueden caber (la actual no cuenta para el límite)
- [x] Con `MAX_QUEUE_SIZE=0` se sigue leyendo la lista entera
- [x] Si no entran todas, el aviso lo dice y no da un total falso
- [x] Se aplica igual a los álbumes
- [x] Pruebas de estos casos
- [x] `npm run test`, `npm run typecheck` y `npm run lint` pasan

Nota sobre el primer criterio: con límite se lee una canción más de las que caben (`MAX_QUEUE_SIZE + 2`). No entra en la cola; solo sirve para saber que la lista sigue, porque la librería no lo indica y `videoCount` no es fiable.

## Blocked by

Nada; se puede empezar ya.

## User stories addressed

7, 9
