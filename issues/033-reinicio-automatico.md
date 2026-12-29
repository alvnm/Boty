# El bot no se levanta solo tras una caída

**Type:** HITL (hay que elegir cómo se ejecuta)

## Parent PRD

`issues/prd.md`

## Decisión (2026-12-29)

Se usa un **servicio de systemd de usuario**, no Docker ni un servicio de sistema. Corre con el usuario que ya ejecuta el bot, sin root, y los secretos siguen en `.env`.

Archivos: `deploy/boty.service` (unidad versionada) y la sección «Ejecutar como servicio» del README.

## What to build

Tras una excepción no capturada el proceso sale con código 1 (`src/index.ts`), y el repositorio no incluye nada que lo vuelva a arrancar.

Elegir entre un servicio de systemd y Docker, y documentarlo. El despliegue en un VPS está en «Out of Scope» del PRD; esto se limita al equipo donde ya se ejecuta.

## Acceptance criteria

- [x] Decidido y anotado aquí si se usa systemd o Docker (systemd de usuario, ver arriba)
- [ ] Tras una salida con código 1, el bot vuelve a arrancar (comprobado con un dummy y la misma configuración de reinicio; pendiente con el bot real)
- [ ] Una parada normal (código 0) no lo reinicia (comprobado con un dummy; pendiente con el bot real)
- [ ] Un fallo permanente, como un token inválido, no lo reinicia sin fin (límite comprobado con un dummy; pendiente con un token inválido real)
- [x] No corre como root y los secretos no quedan en el repositorio ni en la imagen (unidad de usuario, sin secretos; `.env` sigue ignorado por git)
- [x] El README explica cómo instalarlo, pararlo y ver los logs
- [x] `npm run test`, `npm run typecheck` y `npm run lint` pasan

## Blocked by

Nada; se puede empezar ya.

## User stories addressed

53

## Notas de implementación

- Comando de arranque: `node --import tsx src/index.ts` con `WorkingDirectory` en la carpeta del proyecto. Se evita `npm start` para que SIGTERM llegue al bot y el código de salida se conserve. Comprobado: sin proceso hijo, SIGTERM da código 0, un error no capturado da código 1, y el alias `@/` resuelve.
- Límite de arranques: `StartLimitBurst=5` en `StartLimitIntervalSec=300` con `RestartSec=10`. Son unos 50 s para los 5 intentos, dentro de la ventana.
- Verificado con una unidad temporal `boty-prueba-033` (intervalos más cortos, mismo mecanismo) y un script dummy: código 1 reinicia hasta `start-limit-hit`; código 0 no reinicia; `systemctl stop` da código 0 sin reinicio. Ruta de trabajo con espacios, `&` y `%` parseada bien. `systemd-analyze --user verify` pasa en la unidad generada.
- No verificado: el bot real (arranque, `systemctl --user enable`, linger, token inválido, arranque sin red). No se instaló ni arrancó el servicio.
- Pendiente de decidir: arranque sin red. Con los parámetros actuales los reintentos se agotan en menos de un minuto; ver «Arranque sin red» en el README.
