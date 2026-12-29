# Formato, nombres y código muerto

**Type:** AFK

## Parent PRD

`issues/prd.md`

## What to build

- **Formato:** `prettier --check src` señala 55 archivos y no hay configuración de Prettier. Conviene fijarla según el estilo actual (comillas simples) antes de aplicarla, en un commit aparte.
- **Métodos sin usar:** `isConnected` y `getConnectionState` en `src/services/VoiceConnectionManager.ts`, y `resetConfig` en `src/config/index.ts`.
- **Solo usados por las pruebas:** `isValidSnowflake` en `src/utils/validators.ts` y `history` en `src/structures/Queue.ts`.
- **Tipos sin usar:** `SearchOptions`, `SearchResult`, `GuildStateData`, la fuente `soundcloud` y el estado `ended`.
- **`/volume`:** Discord ya limita el nivel a un entero de 0 a 100, así que la rama «Volumen inválido» no se alcanza.
- **`LOG_LEVEL`:** `src/events/error.ts` repite la comprobación de `debug` que ya hace `src/index.ts`.
- **Nombres:** `crearApagado`, `aplicarNivelLog` y `vacioComoAusente` están en español; el resto del código, en inglés.

## Acceptance criteria

- [x] Prettier configurado y `prettier --check src` pasa
- [x] Eliminado lo que no se usa; decidido y anotado aquí si se conserva `history`
- [x] `/volume` sin la rama inalcanzable y con el mismo comportamiento
- [x] Identificadores en un solo idioma; los mensajes y comentarios siguen en español
- [x] `npm run test`, `npm run typecheck` y `npm run lint` pasan

## Blocked by

- Bloqueado por `issues/023-dependencias-sin-globales.md` (tocan los mismos archivos)

## User stories addressed

55

## Notas de implementación

- **`history` de `Queue`: eliminado.** Ningún comando lo lee y ninguna user story lo pide. La historia 14 (las ya sonadas no ocupan sitio en la cola) se cumple porque el límite cuenta solo las pendientes. En el PRD, el módulo de cola describe tres partes con historial de 50; esa parte queda sin efecto y el PRD no se ha tocado. Las pruebas: se quita la del tope de 50 (solo probaba el historial); las de saltar y reiniciar comprueban solo lo observable (pendientes y actual).
- `/volume`: sin la rama inválida; se prueba antes de tocar el código (`src/commands/music/volume.test.ts`, 0, 50 y 100 más la respuesta sin nivel). `validateVolumeInput` y sus pruebas se eliminan.
- Renombrados a inglés: `apagado.ts` → `shutdown.ts` (`createShutdown`, `ShutdownOptions`, `closeSessions`, `destroyClient`, `exit`, `limitMs`), `aplicarNivelLog` → `applyLogLevel` (`LogLevel`), `vacioComoAusente` → `emptyAsMissing`, y las variables de pruebas. Las opciones del comando (`nivel`) y los valores de categoría de error (`temporal`, `edad`, ...) se conservan: son interfaz pública o valores del PRD.
- Eliminados: `isConnected`, `getConnectionState`, `resetConfig`, `isValidSnowflake` (y sus pruebas), `SearchOptions`, `SearchResult`, `GuildStateData`, la fuente `soundcloud`, el estado `ended`, y la comprobación duplicada de `debug` en `src/events/error.ts`.
- Pruebas: 397 → 395 (5 de validadores, 1 del tope de historial eliminadas; 4 nuevas de `/volume`).
- Formato: `.prettierrc.json` con comillas simples, punto y coma, 2 espacios, comas finales (`all`) y `printWidth` 120. Con 100 el cambio afectaba a 1754 líneas (50 archivos); con 120, a 1040 (48 archivos), así que se eligió 120. Prettier también pasa a minúsculas los colores hex (`0x1DB954` → `0x1db954`).
