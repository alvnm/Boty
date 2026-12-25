# La cola avanza y los saltos y bucles funcionan

**Type:** AFK

## Parent PRD

`issues/prd.md`

## What to build

Cola nueva y reproductor corregido: E3, E10 a E15, E19, E24 y E29. Ver módulos 1 y 3 del PRD, incluida la tabla de avance.

## Acceptance criteria

- [x] Cola con actual, pendientes e historial (50), sin índice ni operaciones sin uso
- [x] Toda la tabla de avance tiene pruebas
- [x] `/skip <posición>` coincide con la numeración de `/queue`; una posición inexistente da error sin alterar la cola
- [x] `/clear` conserva la canción actual; el límite cuenta solo las pendientes
- [x] `/stop` o `/skip` durante una carga la descarta; los avisos de reproducciones anteriores se ignoran
- [x] Las operaciones de un mismo servidor se ejecutan en orden (prueba con dos peticiones simultáneas)
- [x] `/queue` separa la actual, numera de forma continua entre páginas y los directos muestran «En vivo»
- [x] La conexión a voz y la apertura del audio se hacen a la vez; si la conexión falla, el audio abierto se descarta y la canción sigue en la cola
- [x] El audio de la siguiente canción se prepara antes de que termine la actual; se descarta si cambia la siguiente (`/skip <posición>`, `next`, `/clear`, `/stop`, bucle) y un fallo al prepararlo no interrumpe la actual
- [x] El log muestra cuánto tarda cada paso: buscar, conectar a voz, abrir el audio y empezar a sonar
- [x] Pruebas de la carga en paralelo y de la preparación de la siguiente, incluidos los descartes

## Notas: velocidad

En la prueba manual del issue 004 el bot reprodujo la canción, pero el usuario notó todo lento. Medido el 2026-12-25 en el equipo del dueño, en anónimo y sin Discord:

| Paso | 1.ª canción | 2.ª canción |
|---|---|---|
| Buscar | 1,3 s | 0,5 s |
| Abrir el audio | 1,1 s | 1,1 s |
| Primer paquete de FFmpeg | 0,4 s | 0,03 s |

La conexión a voz no está medida. Hoy `MusicPlayer.play` conecta primero y abre el audio después; en paralelo se ahorraría hasta 1 s aproximadamente. La lentitud de las sugerencias corresponde al issue 009.

## Blocked by

- Bloqueado por `issues/004-comprobar-fase-1.md`

## User stories addressed

13, 14, 18 a 28, 30 a 34
