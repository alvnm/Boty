# Una canción solo cuenta como terminada si de verdad terminó

**Type:** AFK

## Parent PRD

`issues/prd.md`

## What to build

Que un parón de red o un audio vacío no se confundan con el final de la canción. Ver módulo 3 del PRD.

Situación actual (reproducido con el reproductor real y audio simulado el 2026-12-25):

- **Parón de red:** `createAudioPlayer()` en `src/services/VoiceConnectionManager.ts` usa el valor por defecto `maxMissedFrames: 5`, unos 100 ms. Si el audio se queda sin datos más tiempo, el reproductor pasa a `idle`. Con un parón de 400 ms, terminó antes de que llegaran los datos restantes.
- **Audio vacío:** `onIdle` en `src/services/MusicPlayer.ts` trata cualquier `idle` como final correcto: pone `failures` a cero y avanza. Con `/loop track` y un audio sin datos, abrió el audio 7 veces y envió 7 mensajes en 1 segundo, sin parar nunca.

Enfoque sugerido, sin comprobar: subir `maxMissedFrames` (por ejemplo, a 250, unos 5 s) y, en `onIdle`, tratar como fallo temporal el audio que no llegó a sonar o que se cortó sin acabar.

## Acceptance criteria

- [x] Un parón de hasta unos segundos no salta la canción: sigue donde estaba al volver los datos
- [x] Un parón más largo que el margen se trata como fallo temporal: un reintento y, si vuelve a fallar, aviso y siguiente
- [x] Un audio que termina sin haber sonado cuenta como fallo, no como final
- [x] Con `/loop track`, un audio siempre vacío no entra en un bucle sin fin ni llena el canal de mensajes
- [x] El final normal de una canción pasa a la siguiente sin añadir una espera apreciable
- [x] Una canción muy corta pero correcta no cuenta como fallo
- [x] Pruebas de estos casos sin Discord ni red
- [x] `npm run test`, `npm run typecheck` y `npm run lint` pasan

## Blocked by

Nada; se puede empezar ya.

## User stories addressed

18, 25, 38, 40, 41

## Notas al cerrar

- Verificado con pruebas sin Discord ni red (`src/services/audioEnd.test.ts`) y, aparte, con FFmpeg y audio Opus reales en una prueba desechable. No se ha probado contra Discord ni YouTube.
- Un stream que la fuente cierre antes de tiempo pero con final normal (sin error) sigue contando como terminado: no se compara con la duración anunciada.
- Si el audio nunca llega a dar su primer dato, el reproductor se queda cargando; no hay plazo para ese caso (ya era así).
