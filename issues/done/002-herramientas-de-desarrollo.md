# Pruebas, lint, tipos y arranque

**Type:** AFK

## Parent PRD

`issues/prd.md`

## What to build

Infraestructura de desarrollo: E4, E34, E35 y E36. Ver «Configuración» y «Testing Decisions» del PRD.

## Acceptance criteria

- [x] `npm run test` ejecuta Vitest una vez (sin modo watch) y hay al menos una prueba real de código existente
- [x] `npm run typecheck` existe y pasa; `npm run build` queda como comprobación de tipos, sin emitir archivos
- [x] `npm run lint` funciona con una configuración de ESLint 9 y pasa
- [x] `npm start` ejecuta `src/index.ts` con `tsx`, que pasa a `dependencies`; los alias de importación se resuelven
- [x] `engines.node` es `^22.22.2 || >=24.15.0`
- [x] Los alias de importación también funcionan en las pruebas

## Blocked by

- Bloqueado por `issues/001-guardar-estado-actual.md`

## User stories addressed

53, 54, 55

## Notas de la implementación

- Tests: `npm run test` (Vitest, `vitest run`), con alias `@/` en `vitest.config.ts`. Pruebas en `src/utils/format.test.ts` y `src/utils/validators.test.ts`; evitan E25, E32 y E33.
- Lint: `eslint.config.js` en flat config (ESLint 9). Pendientes (avisos, no errores): `no-unused-vars` y `no-explicit-any`, en `MusicPlayer`, `YTMusicService`, `index.ts` (inyección de métodos, E37), `nowplaying.ts`, `voiceStateUpdate.ts` y `types/command.ts`. Se corresponden con los issues 003-005 y deben volver a error al cerrarlos.
- `npm start` pasa a `tsx src/index.ts`; `tsx` movido a `dependencies`. Verificado con `DISCORD_TOKEN= DISCORD_CLIENT_ID= npm start`: los alias se resuelven y falla en la validación de configuración, antes de hacer login.
- `build` y `typecheck` son `tsc --noEmit`. `main` apunta a `src/index.ts`. `clean` se mantiene para borrar salidas antiguas de `dist/`.
- `engines.node` = `^22.22.2 || >=24.15.0`.
- Pendiente para siguientes issues: `play-dl` y `@discordjs/voice` (issue 003); `.env.example` sigue mencionando play-dl.
