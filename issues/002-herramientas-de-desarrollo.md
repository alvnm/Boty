# Pruebas, lint, tipos y arranque

**Type:** AFK

## Parent PRD

`issues/prd.md`

## What to build

Infraestructura de desarrollo: E4, E34, E35 y E36. Ver «Configuración» y «Testing Decisions» del PRD.

## Acceptance criteria

- [ ] `npm run test` ejecuta Vitest una vez (sin modo watch) y hay al menos una prueba real de código existente
- [ ] `npm run typecheck` existe y pasa; `npm run build` queda como comprobación de tipos, sin emitir archivos
- [ ] `npm run lint` funciona con una configuración de ESLint 9 y pasa
- [ ] `npm start` ejecuta `src/index.ts` con `tsx`, que pasa a `dependencies`; los alias de importación se resuelven
- [ ] `engines.node` es `^22.22.2 || >=24.15.0`
- [ ] Los alias de importación también funcionan en las pruebas

## Blocked by

- Bloqueado por `issues/001-guardar-estado-actual.md`

## User stories addressed

53, 54, 55
