# Configuración vacía o extrema, `LOG_LEVEL` y código de salida

**Type:** AFK

## Parent PRD

`issues/prd.md`

## What to build

Que la configuración haga lo que promete `.env.example` y que un fallo grave se note desde fuera. Ver «Configuración» del PRD.

- **Valores vacíos** (reproducido): en `src/config/index.ts`, `DEFAULT_VOLUME=` se convierte en 0 y el bot queda en silencio; `MAX_QUEUE_SIZE=` se convierte en 0, que significa sin límite.
- **`VOICE_IDLE_TIMEOUT` sin máximo** (reproducido): por encima de 2147483647 ms (unos 24,8 días), Node lo reduce a 1 ms y el bot saldría enseguida.
- **`LOG_LEVEL`** (visto en el código): solo `debug` cambia algo; `info`, `warn` y `error` se comportan igual.
- **Código de salida** (visto en el código): tras una excepción no capturada, `shutdown` en `src/index.ts` sale con código 0, así que un supervisor que reinicie solo ante fallos no lo levantaría.

## Acceptance criteria

- [x] Una variable opcional vacía equivale a no ponerla: se usa el valor por defecto
- [x] `MAX_QUEUE_SIZE=0` y `DEFAULT_VOLUME=0` escritos a propósito siguen valiendo
- [x] Un `VOICE_IDLE_TIMEOUT` demasiado grande se rechaza al arrancar con un mensaje claro
- [x] Cada nivel de `LOG_LEVEL` oculta los mensajes menos graves que él
- [x] Una excepción no capturada cierra las sesiones y sale con código distinto de 0; SIGINT y SIGTERM siguen saliendo con 0
- [x] Pruebas de la configuración y de los niveles de log
- [x] `npm run test`, `npm run typecheck` y `npm run lint` pasan

## Blocked by

Nada; se puede empezar ya.

## User stories addressed

53. El resto corresponde a «Configuración» del PRD, sin historia propia.

## Notas de implementación

- `parseConfig(env)` en `src/config/index.ts` valida un entorno dado; `loadConfig` lo llama con `process.env`. Las pruebas no leen `.env`.
- El nivel de log se aplica en `src/index.ts` con `aplicarNivelLog(console, ...)` (`src/utils/logLevel.ts`): sustituye por no-op los métodos de consola menos graves.
- El apagado (`src/utils/apagado.ts`) se usa para SIGINT/SIGTERM (código 0) y excepciones no capturadas (código 1). Tiene un límite de 10 s que fuerza la salida con código 1.
- El bot no se ha arrancado de verdad; el cableado de `src/index.ts` no tiene prueba automática.
