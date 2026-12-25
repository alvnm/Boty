# Presencia e inactividad

**Type:** AFK

## Parent PRD

`issues/prd.md`

## What to build

E21 y E22. Ver módulo 5 del PRD.

## Acceptance criteria

- [x] Módulo que no conoce Discord y decide pausar, reanudar o salir
- [x] Canal sin humanos: pausa y 1 minuto; sin nada sonando: 5 minutos configurables; en pausa: 15 minutos; gana el plazo que venza antes
- [x] Solo reanuda si pausó el propio bot
- [x] La parada por tres fallos cuenta como «sin nada sonando»
- [x] Pruebas de cada plazo, regreso a tiempo, pausa manual y plazos simultáneos

## Blocked by

- Bloqueado por `issues/012-reconexion-y-cierre.md`

## User stories addressed

45 a 48

## Notas de implementación

- Módulo: `src/services/Presence.ts`, una instancia por sesión de `MusicPlayer`.
- El margen sin nada sonando es `VOICE_IDLE_TIMEOUT`; 1 minuto sin personas y 15 en pausa son fijos.
- Sin probar en Discord real (issue 015).
