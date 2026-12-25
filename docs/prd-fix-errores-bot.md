# PRD — Corrección de errores del bot de música (Boty)

## Problem Statement

El bot de música para Discord (Boty) compila sin errores de tipos, pero en ejecución no cumple su función principal:

1. Solo reproduce la primera canción. La cola nunca avanza (`MusicPlayer` espera un `reason` de texto que `@discordjs/voice` no envía en el evento `idle`). `/skip` también falla por la misma causa.
2. La búsqueda y los metadatos de YouTube fallan. `bot.log` muestra `TypeError: Cannot read properties of undefined (reading 'browseId')` desde `play-dl` 1.9.7, que está roto contra el parser actual de YouTube.
3. El autocomplete de `/play` responde dos veces a Discord (`40060 Interaction has already been acknowledged`).
4. `/play` intenta reproducir antes de añadir la pista, y marca el estado de voz como conectado sin conectar.
5. `/clear` borra desde el índice fijo `1` y puede eliminar la canción actual.
6. Los cookies de YouTube no se aplican al cliente de streaming (`ytdl-core` se crea sin cookies).
7. El tipo de stream está fijo en `WebmOpus`, aunque el formato elegido puede ser `m4a/aac`.

Hay además errores menores de lógica y limpieza (evento de voz duplicado, `Queue.remove`/`previous`, código muerto, `ephemeral` deprecado, doble `formatDuration`).

## Solution Overview

Un plan único que:

- Reemplaza `play-dl` por `@distube/ytdl-core` para búsqueda, metadatos y streaming, con un solo cliente y cookies compartidas.
- Limita las fuentes a **YouTube y YouTube Music** (se eliminan las ramas de Spotify y SoundCloud).
- Corrige el ciclo de vida del reproductor para que la cola avance en `finished`/`skip`/`error` y termine en `stop`.
- Corrige la interacción de Discord (`/play`, autocomplete, `/clear`).
- Limpia duplicados, código muerto y avisos de deprecación.
- Añade pruebas unitarias con dobles para `Queue` y `MusicPlayer`, más chequeos manuales en Discord.

## User Stories

1. Como usuario, cuando estoy en un canal de voz y uso `/play <búsqueda>`, el bot busca en YouTube, muestra resultados en el autocomplete y añade la pista a la cola.
2. Como usuario, cuando uso `/play <URL de YouTube o YouTube Music>`, el bot resuelve la URL y añade la pista (o la playlist) sin usar el buscador de texto.
3. Como usuario, al terminar una canción, el bot reproduce automáticamente la siguiente de la cola.
4. Como usuario, al usar `/skip`, el bot salta a la siguiente canción.
5. Como usuario, al usar `/skip <posición>`, el bot salta a la posición indicada y reproduce desde ahí.
6. Como usuario, al usar `/stop`, el bot detiene la reproducción, limpia la cola y se desconecta.
7. Como usuario, al usar `/clear`, el bot elimina las canciones pendientes y **mantiene** la canción actual reproduciéndose, sin importar el índice de esa canción.
8. Como usuario, al usar `/loop track`, la canción actual se repite al terminar.
9. Como usuario, al usar `/loop queue`, al terminar la última canción vuelve la primera.
10. Como usuario, el bot muestra el "reproduciendo ahora" en el canal de texto configurado, con metadatos reales del video.
11. Como usuario, si una canción falla al reproducirse, el bot informa el error y pasa a la siguiente sin bloquear la cola.
12. Como usuario, cuando el canal de voz queda vacío o hay inactividad, el bot se desconecta y limpia el estado.
13. Como usuario, el autocomplete responde una sola vez, con opciones válidas o vacío, sin errores en el log.
14. Como usuario, las cookies configuradas en `.env` se aplican a la búsqueda, a los metadatos y al streaming.
15. Como desarrollador, `npm run build` pasa y las pruebas unitarias de `Queue` y `MusicPlayer` pasan sin red ni Discord.

## Implementation Decisions

### 1. Cliente de YouTube único (`YTMusicService`)

- **Eliminar `play-dl`** de `package.json` y de todo el código.
- Usar `@distube/ytdl-core` (`Ytdl`) para:
  - Búsqueda: `ytdl.search(query, { limit, type: SearchType.Video })`.
  - Metadatos/resolución: `ytdl.getInfo(url)` (o `getBasicInfo` según disponibilidad).
  - Streaming: `ytdl.download(url, { quality: 'highestaudio', filter: { hasAudio: true, hasVideo: false } })`.
- Crear **una sola instancia** de `Ytdl` con las cookies en el constructor (`new Ytdl({ cookie })`), para que búsqueda, metadatos y streaming usen la misma sesión.
- `initialize()` carga y parsea cookies (Netscape o estándar), construye `Ytdl` y marca `initialized`. Sin `setToken` de `play-dl`.
- `IMusicService` se mantiene como interfaz de frontera (seam) con las mismas operaciones: `initialize`, `search`, `resolveTrack`, `getStream`, `extractVideoId`, `isYTMusicUrl`.
- Mantener `extractVideoId` para URLs de YouTube y YouTube Music.
- **Spotify y SoundCloud**: se eliminan de `TrackSource`, `validators.ts`, `mapToTrack` y del comando `/play`. Una URL no-YouTube se trata como búsqueda de texto.
- **Stream**: elegir `StreamType` según el formato devuelto por `chooseFormat`/`getInfo` (`webm/opus` → `WebmOpus`, `mp4` → `Raw`/`OggOpus` según corresponda; documentar en código). No fijar `WebmOpus` a ciegas.
- Quitar la segunda llamada a `video_info` después de crear el stream; usar la info obtenida al resolver el formato o la caché de la pista.

### 2. Reproductor (`MusicPlayer`)

- Reemplazar el manejo de fin de pista: escuchar `player.once(AudioPlayerStatus.Idle, ...)` y `player.once('error', ...)`.
- No depender de un `reason` de texto inexistente. Decidir el siguiente paso con el estado real:
  - Fin natural/skip → `playNext(guildId)`.
  - Error → emitir error, avanzar a la siguiente (`playNext`), sin re-bucle infinito si falla la misma pista (límite o marcar como fallida).
  - `/stop` → no avanzar; limpiar y quedar en `idle`.
- Añadir un registro/flag por `guildId` para distinguir "parada manual" de "fin natural", porque `player.stop(true)` emite `idle` igual que el fin natural.
- `playNext` usa `queue.next()` (que ya maneja `loopMode` `track`/`queue`/`off`).
- **Inyectar `getGuild` y `getChannel`** en `MusicPlayerOptions` (como `defaultNotifyChannel`). Eliminar los métodos `private` que lanzan `not implemented` y las asignaciones `(musicPlayer as any)` de `index.ts`.
- `Queue.setCurrentIndex` se usa en `play()` en lugar de `(state.queue as any).currentIndex = ...`.

### 3. Comando `/play`

- **Orden correcto**: validar voz y permisos → resolver/buscar pistas → añadir a la cola (`addTracks` o `insertNext`) → si la cola no estaba reproduciendo, llamar a `musicPlayer.play`.
- No marcar `connected: true` antes de conectar. La conexión la hace `VoiceConnectionManager.connect` y actualiza el estado real.
- Para URL de YouTube/YouTube Music usar `resolveTrack`/metadatos directos; reservar `search` para texto.
- Autocomplete: comprobar `interaction.responded` y no responder dos veces; en `catch`, responder vacío solo si no se respondió ya.
- Reemplazar `ephemeral: true` por `flags: MessageFlags.Ephemeral` en todos los comandos e `interactionCreate`.

### 4. Cola (`Queue`)

- `clear(keepCurrent)`:
  - Si `keepCurrent` y hay pista actual, eliminar solo `tracks.slice(currentIndex + 1)` y conservar la actual y su índice.
  - Si no, vaciar todo y poner `currentIndex = -1`.
- `remove(index)`: corregir la actualización de `currentIndex` para el caso de eliminar antes de la actual, la actual y el caso de cola vacía.
- `previous()`: eliminar el `splice` sin efecto y corregir el retorno a la pista anterior.

### 5. Evento de voz y arranque

- Quitar el handler inline duplicado de `index.ts`. Registrar `voiceStateUpdateEvent` con `client.on(voiceStateUpdateEvent.name, ...)` y dejar `injectVoiceStateDeps`.
- Al desconectar el bot (`!newState.channelId`), reutilizar el uso de `musicPlayer.stop`/`destroy` y no duplicar lógica con la rama de "canal vacío".

### 6. Utilidades y limpieza

- Unificar `formatDuration`: una sola función en `utils/format.ts` (ms) y una variante clara para segundos (`formatDurationSec`); eliminar la de `structures/Track.ts` y actualizar importaciones.
- `createProgressBar`: caracteres por defecto distintos (`'━'` lleno, `'─'` vacío).
- `deploy.ts`: comparar con `pathToFileURL(process.argv[1]).href`.
- Quitar imports sin usar (`formatNumber` en varios comandos, `GuildMember` en `nowplaying`, etc.) y warnings de deprecación.
- Revisar que `bot.log`, `.env` y `cookies.txt` sigan fuera de git (ya están en `.gitignore`).

### Archivos a modificar

- `package.json` (quitar `play-dl`).
- `src/services/YTMusicService.ts` (reescribir cliente).
- `src/services/MusicPlayer.ts`, `src/services/VoiceConnectionManager.ts` (fin de pista, inyección de `getGuild`/`getChannel`).
- `src/structures/Queue.ts`, `src/structures/Track.ts` (clear/remove/previous, formatDuration).
- `src/commands/music/play.ts`, `src/commands/music/clear.ts` y demás comandos (ephemeral, orden, autocomplete).
- `src/events/voiceStateUpdate.ts`, `src/events/interactionCreate.ts`, `src/index.ts`.
- `src/utils/validators.ts`, `src/utils/format.ts`, `src/commands/deploy.ts`.

## Testing & Verification Decisions

### Pruebas unitarias (sin red ni Discord, con dobles)

- **Queue** (`src/structures/Queue.spec.ts`):
  - `clear(true)` con `currentIndex` en 0, en medio y al final conserva la actual y elimina solo las siguientes.
  - `clear(false)` vacía todo y deja `currentIndex = -1`.
  - `remove` antes de la actual, la actual y con cola vacía.
  - `next()` en modos `off`, `track` y `queue`; `previous()`.
  - `addTracks`/`insertNext` respetan `maxSize`.
- **MusicPlayer** (`src/services/MusicPlayer.spec.ts`):
  - Con dobles de `QueueManager`, `VoiceConnectionManager` y `IMusicService`, simular `idle` tras reproducir y verificar que se llama `playNext` con la siguiente pista.
  - Simular `error` de pista y verificar que avanza y emite evento de error.
  - Simular `/stop` y verificar que no avanza y queda `idle`.
  - `loop track` repite la misma pista; `loop queue` vuelve a la primera.
  - Verificar que `getGuild`/`getChannel` se usan desde las opciones inyectadas.
- **YTMusicService** (opcional, con `Ytdl` mockeado):
  - `search` mapea resultados a `QueueTrack`.
  - `getStream` elige el `StreamType` correcto según formato.
  - Cookies se aplican una vez al construir el cliente.

### Chequeos manuales en Discord

1. `/play <texto>` muestra autocomplete y añade la pista.
2. `/play <URL YouTube>` añade la pista sin buscar texto.
3. Terminar una canción avanza a la siguiente automáticamente.
4. `/skip` y `/skip <posición>` funcionan.
5. `/loop track` y `/loop queue` funcionan.
6. `/clear` mantiene la canción actual aunque no sea la primera.
7. `/stop` desconecta y limpia.
8. Sin errores `browseId`, `40060` ni avisos de `ephemeral` en `bot.log`.
9. `npm run build` y `npm test` pasan.

### Criterio de aceptación

- La cola avanza en fin natural, skip y error verificada por prueba unitaria.
- Ningún comando usa `play-dl` ni `(musicPlayer as any)`.
- Búsqueda y streaming usan el mismo cliente con cookies.
- Todos los chequeos manuales pasan.

## Out of Scope / Non-Goals

- Soporte de Spotify y SoundCloud.
- Autoplay de canciones relacionadas.
- Comandos nuevos (`/seek`, `/shuffle`, `/remove`, etc.).
- Persistencia de cola entre reinicios.
- Cambios de interfaz más allá de corregir embeds existentes.
- Despliegue o publicación.

## Open Questions

- Ninguna pendiente. Decisiones tomadas: reemplazar `play-dl` por `@distube/ytdl-core`, solo YouTube/YouTube Music, pruebas unitarias con dobles más chequeo manual.
