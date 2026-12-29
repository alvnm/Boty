# `npm run deploy:commands` no hace nada en rutas con espacios

**Type:** AFK

## Parent PRD

`issues/prd.md`

## What to build

`src/commands/deploy.ts` compara `import.meta.url` con `file://${process.argv[1]}`. La URL codifica los espacios y otros caracteres, y la ruta no, así que no coinciden y el script termina sin registrar nada ni dar error (comparación reproducida en una carpeta con espacio).

Comparar con `pathToFileURL(process.argv[1]).href`.

## Acceptance criteria

- [x] El script se ejecuta desde una ruta con espacios o acentos
- [x] Importar el módulo desde `src/events/ready.ts` sigue sin ejecutarlo
- [x] Prueba de la comparación, sin llamar a Discord
- [x] `npm run test`, `npm run typecheck` y `npm run lint` pasan

## Blocked by

Nada; se puede empezar ya.

## User stories addressed

Ninguna; es mantenimiento.
