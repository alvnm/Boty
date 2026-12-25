# Un error de red durante un corte de voz no debe cerrar la sesión

**Type:** AFK

## Parent PRD

`issues/prd.md`

## What to build

Que el margen de 20 s para recuperarse de un corte se respete aunque la conexión emita `error` mientras tanto. Ver módulo 4 del PRD.

Situación actual (reproducido con una conexión simulada el 2026-12-25):

- `recover` en `src/services/VoiceConnectionManager.ts` espera con `entersState`, que usa `once` de Node y por eso también se rechaza si la conexión emite `error`.
- El `catch` lo trata como si hubiera vencido el plazo y llama a `lose`: se cierra la sesión y se pierde la cola.
- Con un `ECONNREFUSED` en mitad del corte, la sesión se cerró a los 63 ms, aunque la conexión volvía 250 ms después. Sin ese error, se recupera bien.

Enfoque sugerido: si la espera se rechaza y ni ha vencido el plazo ni la ha cancelado `disconnect`, seguir esperando.

## Acceptance criteria

- [x] Uno o varios `error` durante el corte no cierran la sesión si la conexión vuelve dentro del margen
- [x] Si no vuelve, la sesión se cierra al vencer el margen original (los errores no lo alargan) y se avisa una sola vez
- [x] `/stop` y la expulsión durante el corte siguen cancelando la espera al momento
- [x] Una conexión destruida durante el corte no deja una espera en bucle
- [x] Pruebas de estos casos sin Discord ni red
- [x] `npm run test`, `npm run typecheck` y `npm run lint` pasan

## Blocked by

Nada; se puede empezar ya.

## User stories addressed

44
