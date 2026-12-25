# Reconexión de voz y cierre único de sesión

**Type:** AFK

## Parent PRD

`issues/prd.md`

## What to build

E20, E27 y E28. Ver módulo 4 y «Ciclo de vida» del PRD.

## Acceptance criteria

- [ ] Un corte breve se recupera; si no, se limpia la sesión y se avisa
- [ ] Un único camino de cierre para `/stop`, inactividad, canal vacío, expulsión y apagado, que borra cola, volumen, bucle y temporizadores
- [ ] Un solo manejador de cambios de voz; mover o expulsar al bot deja un estado coherente
- [ ] Pruebas de recuperación, corte definitivo y cierre

## Blocked by

- Bloqueado por `issues/011-comprobar-fase-3.md`

## User stories addressed

29, 44, 49
