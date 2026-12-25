# Las canciones que fallan se avisan y se saltan

**Type:** AFK

## Parent PRD

`issues/prd.md`

## What to build

Tratamiento de fallos: E16. Ver las categorías del módulo 2 y los reintentos del módulo 3 del PRD.

## Acceptance criteria

- [ ] Fallo temporal: un solo reintento a los 2 segundos; las demás categorías se saltan sin reintento
- [ ] El canal de texto recibe qué canción falló y por qué
- [ ] Al tercer fallo seguido se detiene y conserva las pendientes; `/resume` continúa y reinicia el contador
- [ ] Un fallo al conectar a voz se explica y no gasta canciones ni suma fallos
- [ ] Pruebas con reloj simulado para todo lo anterior

## Blocked by

- Bloqueado por `issues/005-cola-y-reproductor.md`

## User stories addressed

38 a 43
