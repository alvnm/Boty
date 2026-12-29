# Comprobaciones automáticas en GitHub Actions

**Type:** AFK

## Parent PRD

`issues/prd.md`

## What to build

No hay integración continua: los tipos, el lint y las pruebas solo se ejecutan a mano. Añadir un workflow que los ejecute en cada push y pull request. Las pruebas no necesitan red ni secretos.

## Acceptance criteria

- [x] Workflow en `.github/workflows/` con `npm ci`, tipos, lint, pruebas y `prettier --check src`
- [x] Usa una versión de Node admitida por `engines`
- [x] No usa ningún secreto y tiene permisos de solo lectura
- [ ] Una ejecución en GitHub termina bien
- [x] `npm run test`, `npm run typecheck` y `npm run lint` pasan

## Blocked by

Nada; se puede empezar ya.

## User stories addressed

54, 55

## Notas de implementación

- Workflow en `.github/workflows/ci.yml`: un solo job con `npm ci` y después tipos, lint, pruebas y `npx prettier --check src`. Cada comprobación usa `if: ${{ !cancelled() && steps.install.outcome == 'success' }}`, así un fallo no oculta los demás resultados.
- Node 24 (admitido por `engines`); `actions/checkout@v7` y `actions/setup-node@v7` (últimas versiones mayores publicadas), `persist-credentials: false`, caché npm, `permissions: contents: read`, sin secretos, `timeout-minutes: 20` y `concurrency` que cancela las ejecuciones anteriores de la misma ref.
- Verificado en un clon limpio (sin `.env`, `cookies.txt` ni `node_modules`): `npm ci` y las cuatro comprobaciones pasan (424 pruebas). El YAML se parsea correctamente. `actionlint` no está instalado, así que no se ha ejecutado.
- Pendiente: el criterio "Una ejecución en GitHub termina bien" solo se puede comprobar tras hacer push. Hasta entonces el issue no está completo y se mantiene en `issues/`.
