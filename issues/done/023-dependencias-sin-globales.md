# Dependencias de los comandos sin variables globales

**Type:** AFK

## Parent PRD

`issues/prd.md`

## What to build

Los 10 comandos de música y `src/events/voiceStateUpdate.ts` repiten el mismo patrón: `let deps!:` a nivel de módulo y una función `injectXDeps`. `src/index.ts` las llama una a una, con un `import()` dinámico por comando. Olvidar una llamada no lo detecta TypeScript: falla al usar el comando.

Sustituirlo por fábricas que reciban las dependencias, por ejemplo `createMusicCommands(deps)`. `src/commands/deploy.ts` necesita las definiciones sin arrancar los servicios, así que `data` debe seguir disponible sin dependencias.

## Acceptance criteria

- [x] No quedan funciones `inject*Deps` ni `let deps!:` en `src/`
- [x] Olvidar una dependencia es un error de compilación
- [x] `npm run deploy:commands` sigue sin necesitar los servicios
- [x] Las pruebas que usan `inject*Deps` pasan a las fábricas sin perder casos
- [x] `npm run test`, `npm run typecheck` y `npm run lint` pasan

## Blocked by

Nada; se puede empezar ya.

## User stories addressed

54
