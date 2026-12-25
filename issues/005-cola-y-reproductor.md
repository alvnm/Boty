# La cola avanza y los saltos y bucles funcionan

**Type:** AFK

## Parent PRD

`issues/prd.md`

## What to build

Cola nueva y reproductor corregido: E3, E10 a E15, E19, E24 y E29. Ver módulos 1 y 3 del PRD, incluida la tabla de avance.

## Acceptance criteria

- [ ] Cola con actual, pendientes e historial (50), sin índice ni operaciones sin uso
- [ ] Toda la tabla de avance tiene pruebas
- [ ] `/skip <posición>` coincide con la numeración de `/queue`; una posición inexistente da error sin alterar la cola
- [ ] `/clear` conserva la canción actual; el límite cuenta solo las pendientes
- [ ] `/stop` o `/skip` durante una carga la descarta; los avisos de reproducciones anteriores se ignoran
- [ ] Las operaciones de un mismo servidor se ejecutan en orden (prueba con dos peticiones simultáneas)
- [ ] `/queue` separa la actual, numera de forma continua entre páginas y los directos muestran «En vivo»

## Blocked by

- Bloqueado por `issues/004-comprobar-fase-1.md`

## User stories addressed

13, 14, 18 a 28, 30 a 34
