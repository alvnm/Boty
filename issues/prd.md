# PRD: Boty, corrección completa del bot de música

> Sustituye al PRD anterior de corrección de errores. Donde se contradigan (cola, playlists, formato de audio, cookies, orden de entrega), vale este.

## Problem Statement

Boty es un bot de música para un servidor privado de Discord. Compila sin errores, pero no cumple su función: no llega a sonar y, aunque sonara, no pasaría de la primera canción.

Lo que sufre quien lo usa:

- El bot no consigue conectarse al canal de voz.
- Buscar una canción falla casi siempre, y el autocompletado de `/play` da errores.
- La cola no avanza al terminar una canción ni con `/skip`.
- Si una canción falla, la música se para y nadie recibe un aviso.
- `/clear` puede borrar la canción que está sonando.
- Cualquiera puede parar la música, aunque no esté en el canal de voz.
- Un corte breve de conexión de la única persona que escucha borra toda la cola.

### Inventario de errores

**Prueba** indica cómo se comprobó: *log* (aparece en el registro del bot), *ejecución* (se reprodujo) o *código* (se deduce al leerlo, sin haberlo reproducido).

#### Críticos: impiden que el bot funcione

| ID | Error | Causa | Prueba |
|---|---|---|---|
| E1 | El bot no entra al canal de voz | La librería de voz instalada (0.17.0) no soporta DAVE, el cifrado que Discord exige en canales de voz normales desde el 2 de marzo de 2026. El log muestra el timeout, pero no el código de cierre, así que la causa es muy probable, no segura | log + código |
| E2 | La búsqueda falla | `play-dl` ya no entiende las respuestas de YouTube (`browseId` de `undefined`) | log |
| E3 | La cola no avanza y `/skip` no pasa de canción | El reproductor espera un motivo de fin que la librería de voz no envía | código |
| E4 | La versión compilada no arranca con `npm start` | La compilación no traduce los alias de importación | ejecución |

#### Graves: comportamiento incorrecto

| ID | Error | Causa | Prueba |
|---|---|---|---|
| E5 | El autocompletado responde dos veces (40060) o fuera de plazo (10062) | Si la respuesta falla, se vuelve a responder; además no hay límite de tiempo | log |
| E6 | `/play` también agota a veces el plazo de Discord (10062) | La confirmación inicial llega tarde. Causa exacta sin determinar | log |
| E7 | `/play` intenta reproducir antes de añadir la canción y se marca como conectado sin estarlo | Orden incorrecto de los pasos | código |
| E8 | `/play` con texto añade hasta 10 canciones | Encola todos los resultados de la búsqueda | código |
| E9 | Las URL de playlist no se resuelven como playlist | Se tratan como una búsqueda de texto | código |
| E10 | Al terminar la cola, el siguiente `/play` vuelve a la primera canción de la sesión | Las canciones ya sonadas nunca salen de la lista | código |
| E11 | La cola se llena de canciones ya sonadas | Cuentan para el límite | código |
| E12 | `/skip <posición>` salta a otra canción o falla | El salto borra también la de destino; además la numeración no coincide con su descripción | código |
| E13 | Tras `/skip <posición>`, el fin de la canción se puede procesar varias veces | Se acumulan avisos de fin de canción | código |
| E14 | `/skip` con `/loop track` repite la misma canción | El bucle se aplica también al salto manual | código |
| E15 | `/clear` puede borrar la canción actual | Borra desde una posición fija | código |
| E16 | Si una canción falla, la cola se queda parada y no se avisa | El error solo se escribe en el log | código |
| E17 | El audio que no sea WebM/Opus suena mal o falla | El formato está fijado sin comprobar cuál llega | código |
| E18 | Las cookies no se aplican al streaming | Solo se entregan a `play-dl` | código |
| E19 | `/stop` mientras carga una canción puede no evitar que suene | La carga en curso no se cancela | código |
| E20 | Tras un corte de voz, el bot no se reconecta | La reconexión solo escribe un mensaje en el log | código |
| E21 | El canal vacío provoca la salida inmediata y borra la cola | No hay margen de espera | código |
| E22 | En pausa, el bot no se va nunca mientras haya alguien | El temporizador solo cuenta cuando no hay nada sonando | código |
| E23 | Cualquiera controla la música desde fuera del canal | Los comandos no lo comprueban | código |

#### Menores y limpieza

| ID | Error | Prueba |
|---|---|---|
| E24 | `/queue` muestra la canción actual y las ya sonadas como "Próximas", y reinicia la numeración en cada página | código |
| E25 | La búsqueda elimina `&` y `#`, y altera nombres como "Simon & Garfunkel" | código |
| E26 | El autocompletado no responde con menos de 2 caracteres y busca como texto las URL pegadas | código |
| E27 | El volumen y el bucle se conservan tras `/stop`, pero se pierden al salir por inactividad | código |
| E28 | La lógica del evento de voz está duplicada | código |
| E29 | Quitar una canción o volver a la anterior descoloca la posición actual | código |
| E30 | Se pide el permiso privilegiado de leer mensajes sin usarlo | código |
| E31 | La opción de respuesta efímera usa una forma obsoleta | código |
| E32 | Hay dos funciones con el mismo nombre para formatear duraciones, una en segundos y otra en milisegundos | código |
| E33 | La barra de progreso usa por defecto el mismo carácter para lleno y vacío | código |
| E34 | `npm run lint` falla: falta la configuración de ESLint | ejecución |
| E35 | No hay forma de ejecutar pruebas | ejecución |
| E36 | La versión mínima de Node declarada (20) es menor que la que exigen las dependencias | código |
| E37 | Hay importaciones sin usar, métodos sustituidos desde fuera y textos que anuncian Spotify | código |

## Solution

Boty entra en el canal de voz, encuentra la canción que se le pide y reproduce la cola entera sin intervención. En concreto:

- Con texto, `/play` busca primero en YouTube Music y, si no hay resultados, en YouTube. Añade una sola canción.
- Con una URL, añade el video o la playlist que corresponda.
- La cola avanza sola, y los saltos y bucles hacen lo que dicen.
- Si una canción falla, el bot lo avisa y sigue. Si fallan tres seguidas, se detiene sin perder la cola.
- Solo controla la música quien está escuchándola.
- El bot espera un margen razonable antes de irse.

## User Stories

### Reproducir

1. Como oyente, quiero que el bot entre a mi canal de voz al usar `/play`, para escuchar música sin pasos previos.
2. Como oyente, quiero escribir el nombre de una canción y que se añada la mejor coincidencia de YouTube Music, para oír la versión de estudio.
3. Como oyente, quiero que se busque en YouTube si YouTube Music no da resultados, para encontrar también lo que solo existe como video.
4. Como oyente, quiero que una búsqueda de texto añada una sola canción, para no llenar la cola sin querer.
5. Como oyente, quiero que se respeten caracteres como `&` y `#`, para encontrar artistas cuyo nombre los lleva.
6. Como oyente, quiero pegar una URL de YouTube o YouTube Music, para añadir exactamente ese video.
7. Como oyente, quiero que una URL de playlist añada todas sus canciones, para no hacerlo una a una.
8. Como oyente, quiero que la URL de un video abierto desde una lista añada solo ese video, para que no entre la lista entera por sorpresa.
9. Como oyente, quiero saber cuántas canciones de una playlist han entrado si no caben todas, para entender qué falta.
10. Como oyente, quiero usar la opción `next`, para que mi canción suene después de la actual.
11. Como oyente, quiero un mensaje claro si no hay resultados o la URL no sirve, para poder corregirlo.
12. Como oyente, quiero un aviso si el bot no tiene permiso para entrar o hablar, para pedir que se corrija.
13. Como oyente, quiero que `/play` tras terminar la cola reproduzca lo que acabo de pedir, para no volver a oír canciones antiguas.
14. Como oyente, quiero poder añadir canciones durante sesiones largas, sin que las ya sonadas ocupen sitio.

### Autocompletado

15. Como oyente, quiero ver sugerencias mientras escribo en `/play`, para elegir la canción correcta.
16. Como oyente, quiero que las sugerencias lleguen a tiempo o salgan vacías, para no ver errores de Discord.
17. Como oyente, quiero que al pegar una URL no se hagan búsquedas inútiles, para que el comando responda rápido.

### Controlar la cola

18. Como oyente, quiero que al terminar una canción empiece la siguiente, para no tener que intervenir.
19. Como oyente, quiero que `/skip` pase a la siguiente canción, para saltar la que no me gusta.
20. Como oyente, quiero que `/skip` avance aunque esté activo `/loop track`, para que el comando haga lo que dice.
21. Como oyente, quiero que `/skip <posición>` salte a esa posición tal como la muestra `/queue`, donde 1 es la siguiente.
22. Como oyente, quiero que una posición inexistente dé un mensaje de error sin alterar la cola.
23. Como oyente, quiero que `/clear` quite solo las pendientes, para que la actual siga sonando.
24. Como oyente, quiero que `/stop` detenga la música, vacíe la cola y saque al bot, incluso si una canción está cargando.
25. Como oyente, quiero que `/loop track` repita la canción cuando termina sola.
26. Como oyente, quiero que `/loop queue` repita toda la cola en orden.
27. Como oyente, quiero pausar y reanudar, para atender otra cosa sin perder el punto.
28. Como oyente, quiero cambiar el volumen y que se note en la canción actual y en las siguientes.
29. Como oyente, quiero que cada sesión empiece con el volumen por defecto y sin bucle, para que no me sorprenda lo de la anterior.

### Consultar

30. Como miembro del servidor, quiero ver con `/queue` la canción actual separada de las pendientes, con numeración continua entre páginas.
31. Como miembro del servidor, quiero ver con `/nowplaying` el título, el progreso y quién la pidió.
32. Como miembro del servidor, quiero usar `/queue` y `/nowplaying` sin estar en el canal de voz.
33. Como oyente, quiero un aviso en el canal de texto cuando empieza cada canción.
34. Como oyente, quiero que un directo se muestre como "En vivo" en lugar de con duración 0:00.

### Permisos

35. Como oyente, quiero que solo quien esté en el canal del bot pueda cambiar la reproducción, para que nadie la corte desde fuera.
36. Como miembro que no está en el canal, quiero que se me explique por qué no puedo usar el comando.
37. Como oyente, quiero que el bot no abandone un canal en uso si alguien pide música desde otro.

### Fallos

38. Como oyente, quiero que un fallo temporal se reintente una vez, para no perder la canción por un corte puntual.
39. Como oyente, quiero que un video privado, borrado o bloqueado se salte sin esperar.
40. Como oyente, quiero que se me avise de qué canción ha fallado y por qué.
41. Como oyente, quiero que el bot se detenga tras tres canciones fallidas seguidas, o al primer bloqueo de YouTube, y conserve la cola.
42. Como oyente, quiero continuar con `/resume` tras esa parada o tras un bloqueo de YouTube, para no volver a añadir las canciones.
43. Como oyente, quiero que un fallo al conectar a voz se explique y no gaste canciones de la cola.
44. Como oyente, quiero que el bot se recupere de un corte breve de voz, para que la música continúe.

### Desconexión

45. Como oyente único, quiero que el bot espere un minuto si me desconecto, para seguir donde estaba al volver.
46. Como oyente, quiero que la música se pause mientras no hay nadie, para no perderme parte de la canción.
47. Como oyente, quiero que siga en pausa al volver si la había pausado una persona.
48. Como dueño del bot, quiero que salga a los 5 minutos sin nada sonando y a los 15 en pausa.
49. Como moderador, quiero poder mover o desconectar al bot desde Discord sin que quede en un estado incoherente.

### Mantenimiento

50. Como dueño del bot, quiero que funcione sin cookies, para no exponer mi cuenta.
51. Como dueño del bot, quiero poder configurar cookies que se apliquen a búsqueda, metadatos y streaming.
52. Como dueño del bot, quiero un aviso claro si las cookies han caducado, para renovarlas.
53. Como dueño del bot, quiero arrancarlo con `npm start`.
54. Como desarrollador, quiero ejecutar pruebas sin red ni Discord, para cambiar el código con confianza.
55. Como desarrollador, quiero que lint y comprobación de tipos pasen, para detectar errores pronto.

## Implementation Decisions

### Contexto

- Bot privado, en el equipo del dueño, para uno o pocos servidores. No hay base de datos.
- Fuentes admitidas: YouTube y YouTube Music. Cualquier otra URL se rechaza con un mensaje que lo explica.

### Módulos

**1. Cola (se rediseña, módulo profundo)**
- Tres partes: canción actual, pendientes e historial (últimas 50). Desaparece el índice.
- Operaciones: añadir al final, añadir como siguiente, avanzar, saltar a una posición, vaciar pendientes y reiniciar.
- Avanzar distingue el motivo:

| Motivo | Sin bucle | Bucle de canción | Bucle de cola |
|---|---|---|---|
| Termina sola | Siguiente | Repite la misma | Siguiente; la terminada va al final |
| Salto manual | Siguiente | Siguiente | Siguiente; la saltada va al final |
| Fallo | Siguiente | Siguiente | Siguiente; la fallida se descarta |

- Al saltar a una posición, las intermedias pasan al historial. Con bucle de cola van al final, en orden.
- El límite de tamaño cuenta solo las pendientes; 0 significa sin límite. Si algo no cabe, se devuelve cuántas entraron.
- Se eliminan las operaciones que ningún comando usa: anterior, mover, mezclar y reproducción automática.

**2. Servicio de música (se reescribe, módulo profundo)**
- Un solo cliente, `@distube/ytdl-core`. Se elimina `play-dl`.
- Operaciones: buscar una canción, sugerir, resolver una URL (video o playlist) y abrir el audio de una canción.
- Una URL de página de playlist se resuelve entera. Una URL de video se resuelve como video aunque incluya una lista.
- Las sugerencias tienen un límite de unos 2 segundos y una caché corta en memoria.
- Abrir el audio devuelve también el formato. Se prefiere WebM/Opus; cualquier otro pasa por FFmpeg, ya incluido en el proyecto.
- Traduce los errores de la librería a categorías propias, para que el reproductor no dependa de ella:

| Categoría | Casos | Tratamiento |
|---|---|---|
| Temporal | Fallo de red, corte del audio, error desconocido | Un reintento a los 2 segundos |
| Definitivo | Privado, no encontrado, región, miembros, Premium, no estrenado, sin formato | Saltar |
| Edad | Requiere una cuenta verificada | Saltar e indicar que harían falta cookies |
| Bloqueo | Comprobación antibots o límite de peticiones | Detenerse al primero sin reintentar ni saltar, porque insistir lo empeora. La canción sigue como actual y `/resume` la reintenta |
| Cookies | YouTube considera cerrada la sesión | Avisar en el log y saltar |

**3. Reproductor (se corrige)**
- Decide qué hacer al terminar una canción a partir del estado real del reproductor de audio y de un motivo que registra él mismo (fin, salto, parada o fallo).
- Cada reproducción tiene un identificador. Los avisos de una reproducción anterior se ignoran, y una carga que termina después de `/stop` o `/skip` se descarta.
- Las operaciones de un mismo servidor se ejecutan en orden, para que dos `/play` simultáneos no inicien dos canciones.
- Un reintento empieza la canción desde el principio.
- El contador de fallos seguidos vuelve a cero cuando una canción empieza a sonar correctamente y termina sin error. Los reintentos no suman; `/resume` también lo reinicia.
- Al tercer fallo seguido, se detiene, conserva las pendientes y lo comunica.
- Con un bloqueo no se pide nada más a YouTube hasta que alguien use `/resume` o `/skip`; `/play` solo añade a la cola. Si el bloqueo llega al preparar la siguiente, la actual no se corta y la parada ocurre cuando a aquella le toca.
- El acceso a servidores y canales de Discord se recibe al construirlo, sin sustituir métodos desde fuera.

**4. Conexión de voz (se corrige)**
- Se actualiza la librería de voz a la versión 0.19.2, con soporte para DAVE.
- Ante un corte, espera unos segundos a que se recupere. Si no lo hace, limpia la sesión y avisa.
- Un fallo al conectar no cuenta como fallo de canción. La canción sigue en la cola.
- El log incluye el código de cierre, para poder diagnosticar problemas como E1.

**5. Presencia e inactividad (módulo nuevo, profundo)**
- Recibe cambios de estado (hay oyentes, suena, en pausa) y decide entre pausar, reanudar o salir. No conoce Discord.
- Canal sin humanos: pausa y 1 minuto de margen.
- Sin nada sonando: 5 minutos, configurable con la variable que ya existe.
- En pausa: 15 minutos.
- Si coinciden varios plazos, se aplica el que venza antes.
- Solo reanuda si fue el propio bot quien pausó.
- Una parada por tres fallos o por un bloqueo cuenta como "sin nada sonando".

**6. Permisos (módulo nuevo)**
- Una única comprobación compartida: la persona debe estar en el canal de voz del bot.
- Se aplica a `/play`, `/skip`, `/stop`, `/pause`, `/resume`, `/clear`, `/loop` y `/volume`. Consultar el volumen o el bucle sin cambiarlos queda abierto.
- `/play` puede traer al bot si no está en ningún canal.

**7. Comandos**
- Orden de `/play`: confirmar a Discord, validar canal y permisos, resolver, añadir y, solo si no hay nada sonando, reproducir.
- El autocompletado responde como máximo una vez y siempre dentro del plazo. Con menos de 2 caracteres o con una URL, responde vacío.
- `/queue` separa la actual de las pendientes y numera igual que `/skip`.

### Ciclo de vida

- Hay un único camino de cierre de sesión para `/stop`, inactividad, canal vacío, expulsión del bot y apagado. Detiene el audio, desconecta, cancela los temporizadores y borra la cola, el volumen y el bucle.
- Queda un solo manejador de cambios de voz.

### Configuración

- `npm start` ejecuta el código TypeScript con `tsx`, que pasa a ser dependencia normal. `npm run build` queda como comprobación de tipos.
- La versión mínima de Node se ajusta a la que exigen las dependencias: 22.22.2 o superior dentro de la 22, o 24.15 o superior.
- Se deja de pedir el permiso privilegiado de leer mensajes.
- Las cookies son opcionales. Si no son válidas al arrancar, se avisa y se continúa sin ellas.
- La plantilla de variables de entorno se actualiza con todo lo anterior.

### Entrega por fases

| Fase | Contenido | Errores | Comprobación en Discord |
|---|---|---|---|
| 0 | Guardar en git el estado actual, sin secretos | – | – |
| 1 | Que suene una canción: voz, cliente de YouTube, audio, arranque y herramienta de pruebas | E1, E2, E4, E17, E18, E35, E36 | El bot entra y una canción suena entera |
| 2 | Cola y reproductor | E3, E10–E16, E19, E29 | La cola avanza; saltos, bucles y fallos |
| 3 | Comandos, playlists, autocompletado y permisos | E5–E9, E23–E26, E31 | Texto, URL y playlist; control desde fuera del canal |
| 4 | Presencia, reconexión, ciclo de vida y limpieza | E20–E22, E27, E28, E30, E32–E34, E37 | Salir y volver; pausa larga; expulsar al bot |

No se pasa de fase hasta que sus pruebas y su comprobación en Discord salgan bien. En la fase 1 se adapta solo lo mínimo de `/play` para poder probar.

## Testing Decisions

**Qué es una buena prueba aquí:** comprueba lo que se observa desde fuera (qué canción suena, qué queda en la cola, qué se comunica), no métodos internos. No usa red, Discord ni esperas reales.

**Herramienta:** Vitest, con reloj simulado para reintentos y plazos.

**Módulos con pruebas:**

- **Cola:** toda la tabla de avance, saltos a la primera, a una intermedia, a la última y a una posición inexistente, vaciado, límite de tamaño y reutilización tras terminar.
- **Reproductor**, con dobles del servicio de música, la voz y las notificaciones: avance automático, salto, parada durante la carga, avisos atrasados, dos peticiones simultáneas, reintento único, fallo definitivo sin reintento, parada al tercer fallo, parada al primer bloqueo sin más peticiones, reinicio del contador, `/resume` posterior y fallo de conexión sin gastar canciones.
- **Presencia e inactividad:** cada plazo, regreso antes del minuto, pausa manual respetada y plazos simultáneos.
- **Servicio de música**, con un cliente simulado: canciones primero y videos como respaldo, tipos de URL, categorías de error, límite de tiempo, caché y elección de formato.
- **Permisos:** mismo canal, otro canal, sin canal y bot desconectado.
- **Autocompletado de `/play`:** una sola respuesta, también cuando la búsqueda falla o se retrasa.

**Sin pruebas automáticas:** la conexión real a Discord y YouTube, y el aspecto de los mensajes. Se comprueban a mano en cada fase.

**Referencias previas:** no hay pruebas en el proyecto; estas fijan el estilo.

### Criterios de aceptación

1. Una playlist de al menos 5 canciones suena entera sin intervención.
2. Tras una sesión manual completa, el log no contiene errores `browseId`, 40060 ni 10062.
3. Pruebas, lint y comprobación de tipos pasan.
4. No queda rastro de `play-dl` ni de métodos sustituidos desde fuera.
5. Cada error del inventario está corregido o descartado con una explicación.

## Out of Scope

- Spotify, SoundCloud y otras fuentes.
- Comandos nuevos: mover, avanzar dentro de la canción, letras. Quitar (`/remove`) y mezclar (`/shuffle`) entran en el alcance desde el 2026-12-29 (issue 035).
- Reproducción automática de canciones relacionadas.
- Rol de DJ y votaciones.
- Botones o mensajes interactivos.
- Guardar la cola, el volumen o el bucle entre sesiones.
- Retomar una canción fallida en el segundo exacto.
- Despliegue en un VPS, uso público y sharding.

## Further Notes

- **Riesgo principal:** YouTube puede rechazar las descargas anónimas. Se sabrá en la fase 1. La primera alternativa son las cookies de una cuenta secundaria.
- **Cookies activas hoy:** la configuración local ya apunta a un archivo de cookies. Para empezar en modo anónimo hay que desactivar esa variable; si no, el nuevo cliente las usará.
- **E1 se confirma en la fase 1.** Si el bot sigue sin conectar con la librería actualizada, el código de cierre del log indicará por dónde seguir (red, cortafuegos o permisos).
- **E6 puede tener otra causa**, como dos copias del bot en marcha a la vez o lentitud de red. Si reaparece tras la fase 3, se investiga aparte.
- **Dependencia frágil:** YouTube cambia con frecuencia. Por eso todo lo relativo a su cliente queda dentro de un solo módulo.
