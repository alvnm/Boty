# Boty

Bot de música para Discord que reproduce canciones, playlists y álbumes de YouTube y YouTube Music. Está escrito en TypeScript con [discord.js](https://discord.js.org) y se maneja con slash commands.

- Busca por texto, con autocompletado, o acepta enlaces directos.
- Mantiene una cola independiente por servidor, con bucle, volumen y la posibilidad de quitar o mezclar canciones.
- Prepara la siguiente canción antes de que acabe la actual para reducir la espera.
- Reintenta los fallos temporales, salta las canciones no disponibles y se recupera de los cortes de voz.
- Se pausa cuando se queda solo y sale del canal si nadie vuelve.
- Funciona sin cookies ni cuenta de YouTube.

## Requisitos

- Node.js `^22.22.2` o `>=24.15.0`, con npm.
- Una aplicación de Discord con un bot, creada en el [portal de desarrolladores](https://discord.com/developers/applications).

No hace falta instalar FFmpeg: viene con la dependencia `ffmpeg-static`.

## Puesta en marcha

1. Clona el repositorio e instala las dependencias:

   ```bash
   git clone https://github.com/alvnm/Boty.git
   cd Boty
   npm install
   ```

2. Crea tu configuración:

   ```bash
   cp .env.example .env
   chmod 600 .env
   ```

3. Rellena en `.env` los dos valores obligatorios, que están en el portal de desarrolladores:
   - `DISCORD_TOKEN`: en **Bot**, el token.
   - `DISCORD_CLIENT_ID`: en **General Information**, el Application ID.

4. Invita al bot desde **OAuth2 > URL Generator**, con los scopes `bot` y `applications.commands` y estos permisos: ver canales, enviar mensajes, insertar enlaces, conectar, hablar y usar actividad de voz. No necesita ningún intent privilegiado.

5. Arranca el bot:

   ```bash
   npm start
   ```

Al conectarse registra los slash commands de forma global. Con `NODE_ENV=production` no lo hace: ejecuta `npm run deploy:commands` la primera vez y cada vez que cambien los comandos.

## Ejecutar como servicio

Opcional. El repositorio incluye una unidad de **systemd de usuario** (`deploy/boty.service`) que arranca el bot al iniciar sesión y lo vuelve a levantar si se cae con error. No es un servicio de sistema y no necesita root ni Docker.

> **No ejecutes `npm start` mientras el servicio está activo.** Dos instancias con el mismo token se pisan entre sí en Discord y en los canales de voz.

Los secretos siguen en `.env`: la unidad no los contiene.

### Instalar

Desde la raíz del repositorio, con `.env` y las dependencias ya preparados:

```bash
PROYECTO=$(pwd | sed -e 's/[\\&|]/\\&/g' -e 's/%/%%/g')
NODE=$(command -v node | sed -e 's/[\\&|]/\\&/g')
mkdir -p ~/.config/systemd/user
sed -e "s|@PROYECTO@|$PROYECTO|" -e "s|@NODE@|$NODE|" deploy/boty.service > ~/.config/systemd/user/boty.service
systemctl --user daemon-reload
systemctl --user enable --now boty
```

El `sed` rellena la carpeta del proyecto y la ruta de Node. Las rutas con espacios funcionan. Si mueves el repositorio o cambias de versión de Node, vuelve a ejecutar el `sed` y `daemon-reload`.

### Uso diario

| Acción | Comando |
| --- | --- |
| Arrancar | `systemctl --user start boty` |
| Parar | `systemctl --user stop boty` |
| Reiniciar (tras cambiar código o dependencias) | `systemctl --user restart boty` |
| Ver el estado | `systemctl --user status boty` |
| Ver los logs | `journalctl --user -u boty` (últimas líneas: `-n 100`; en directo: `-f`) |

Parar con `stop` envía SIGTERM: el bot cierra sus canales de voz y sale con código 0. Ese código no hace que systemd lo reinicie.

### Desinstalar

```bash
systemctl --user disable --now boty
systemctl --user reset-failed boty
rm ~/.config/systemd/user/boty.service
systemctl --user daemon-reload
```

### Si deja de reintentar

Si el bot falla 5 veces en 5 minutos, systemd lo da por perdido y el estado queda en `failed` (`start-limit-hit`). Es lo esperado ante un fallo permanente, como un `DISCORD_TOKEN` inválido o una configuración mal escrita. Mira la causa antes de volver a intentarlo:

```bash
journalctl --user -u boty -n 50
```

Cuando la hayas corregido:

```bash
systemctl --user reset-failed boty
systemctl --user start boty
```

### Arranque sin red

Por defecto el servicio arranca al iniciar sesión, cuando la red suele estar lista. Si el equipo arranca sin red y el servicio se levanta antes de que haya conexión, los 5 intentos (uno cada 10 segundos) pueden agotarse en menos de un minuto: el servicio queda en `failed` y no vuelve a intentarlo solo. Systemd de usuario no puede esperar a `network-online.target`, así que no hay espera automática. Para recuperarlo, usa los dos comandos de «Si deja de reintentar».

### Sin sesión iniciada (opcional)

Por defecto el servicio solo corre mientras hay una sesión iniciada con tu usuario. Para que arranque al encender el equipo y siga activo sin sesión:

```bash
loginctl enable-linger "$USER"
```

Puede pedir autorización. Con linger activo, el arranque sin red es el caso que hay que vigilar, como se explica arriba.

## Comandos

| Comando | Qué hace |
| --- | --- |
| `/play query [next]` | Añade una canción, playlist o álbum. Con `next`, lo pone justo después de la actual. |
| `/pause` | Pausa la reproducción. |
| `/resume` | Reanuda la reproducción, también tras una parada por fallos o por un bloqueo de YouTube. |
| `/skip [position]` | Salta la canción actual, o salta a una posición de la cola (1 es la siguiente). |
| `/stop` | Detiene la música, vacía la cola y desconecta el bot. |
| `/queue [pagina]` | Muestra la cola, de 10 en 10. |
| `/nowplaying [detallado]` | Muestra la canción actual y su progreso. |
| `/volume [nivel]` | Muestra el volumen o lo cambia (0-100). |
| `/loop [modo]` | Muestra el bucle o lo cambia: apagado, pista actual o toda la cola. |
| `/clear` | Vacía la cola sin cortar la canción actual. |
| `/remove position` | Quita una canción pendiente por su posición en `/queue` (1 es la siguiente). |
| `/shuffle` | Mezcla las canciones pendientes sin cortar la actual. |
| `/ping` | Muestra la latencia del bot. |

Para controlar la música hay que estar en el mismo canal de voz que el bot. Si el bot no está en ningún canal pero conserva la cola (por ejemplo, tras un fallo al conectar), `/stop`, `/clear`, `/remove` y `/shuffle` se pueden usar desde cualquier canal de voz, sin traerlo. Consultar la cola, la canción actual, el volumen o el bucle se puede hacer desde cualquier sitio del servidor.

### Enlaces admitidos

- Videos de YouTube y YouTube Music. Si el enlace de un video incluye una playlist (`list=`), solo se añade el video.
- Páginas de playlist (`/playlist?list=...`).
- Álbumes de YouTube Music (`music.youtube.com/browse/MPREb_...`).
- El directo de un canal (`youtube.com/@canal/live`).

### Cuándo se detiene o sale solo

| Situación | Qué hace |
| --- | --- |
| No queda ninguna persona en el canal | Se pausa y sale al minuto. Si alguien vuelve antes, reanuda. |
| Lleva 15 minutos en pausa | Sale. |
| No suena nada | Sale tras `VOICE_IDLE_TIMEOUT` (5 minutos por defecto). |
| Fallan 3 canciones seguidas y quedan más | Se detiene y conserva la cola; `/resume` continúa. |
| YouTube bloquea una petición | Se detiene sin perder canciones ni insistir; `/resume` reintenta la misma. Como no suena nada, sale tras `VOICE_IDLE_TIMEOUT`. |
| Pierde la conexión de voz | Intenta recuperarla durante unos 20 segundos; si no puede, sale y avisa. |

Al salir se pierden la cola, el volumen y el bucle de ese servidor: todo se guarda solo en memoria.

## Configuración

Se lee de `.env` y se valida al arrancar. Una variable opcional vacía toma su valor por defecto.

| Variable | Por defecto | Descripción |
| --- | --- | --- |
| `DISCORD_TOKEN` | obligatoria | Token del bot. |
| `DISCORD_CLIENT_ID` | obligatoria | Application ID. |
| `YTMUSIC_COOKIES` | sin cookies | Cookies de YouTube en texto. Tiene prioridad sobre el archivo. |
| `YTMUSIC_COOKIES_FILE` | sin cookies | Ruta a un archivo de cookies, por ejemplo `./cookies.txt`. |
| `LOG_LEVEL` | `info` | `debug`, `info`, `warn` o `error`. |
| `MAX_QUEUE_SIZE` | `200` | Máximo de canciones en cola por servidor; `0` es sin límite. De las playlists y álbumes solo se lee lo que puede caber (y una canción más, para avisar si quedan fuera). |
| `VOICE_IDLE_TIMEOUT` | `300000` | Milisegundos sin nada sonando antes de salir (mínimo 1000). |
| `DEFAULT_VOLUME` | `0.5` | Volumen inicial, de `0` a `1`. |

### Cookies de YouTube

Lo recomendado es no usarlas. Solo hacen falta si YouTube bloquea las peticiones anónimas o para videos con restricción de edad.

Se admiten un export Netscape (`cookies.txt`) o el formato `nombre=valor; nombre=valor`, siempre de una sesión iniciada. Dan acceso a la cuenta, así que usa una secundaria y no compartas el archivo. Si no son válidas, el bot avisa en el log y sigue sin ellas.

## Desarrollo

| Script | Qué hace |
| --- | --- |
| `npm run dev` | Arranca el bot y lo reinicia al cambiar el código. |
| `npm start` | Arranca el bot. |
| `npm test` | Ejecuta las pruebas con Vitest. |
| `npm run typecheck` | Comprueba los tipos (`npm run build` hace lo mismo). |
| `npm run lint` | Revisa el código con ESLint. |
| `npm run format` | Da formato a `src` con Prettier. |
| `npm run deploy:commands` | Registra los slash commands; con `-- clear`, los elimina. |

No hay paso de compilación: `tsx` ejecuta el TypeScript directamente.

GitHub Actions (`.github/workflows/ci.yml`) ejecuta en cada push y pull request `npm ci`, los tipos, el lint, las pruebas y `npx prettier --check src`.

### Estructura

```text
src/
├── index.ts       Punto de entrada: crea los servicios y conecta los eventos
├── commands/      Slash commands y su registro en Discord
├── config/        Lectura y validación del entorno
├── events/        Eventos de Discord
├── services/      Reproductor, conexión de voz, presencia y YouTube
├── structures/    Cola, pista y estado de cada servidor
├── types/         Tipos compartidos
└── utils/         Formato, validadores, nivel de log y apagado
```

Las piezas principales están en `src/services/`:

- `MusicPlayer` coordina la cola, la conexión, el audio y los avisos.
- `YTMusicService` es el único módulo que habla con YouTube, mediante `@distube/ytdl-core`.
- `VoiceConnectionManager` abre la conexión de voz y la recupera tras un corte.
- `Presence` decide cuándo pausar, reanudar o salir.
- `QueueManager` guarda el estado de cada servidor.

Las pruebas están junto al código que comprueban (`*.test.ts`). Los requisitos están en `issues/prd.md`, las tareas pendientes en `issues/` y las terminadas en `issues/done/`.

## Problemas frecuentes

| Síntoma | Qué revisar |
| --- | --- |
| `Configuración inválida` al arrancar | El mensaje indica qué variable de `.env` falta o no es válida. |
| No aparecen los comandos | Que se invitó al bot con el scope `applications.commands` y, en producción, que se ejecutó `npm run deploy:commands`. |
| «No tengo permiso para entrar o hablar» | Los permisos de ver canal, conectar y hablar en ese canal de voz. |
| «Tu canal de voz está lleno» | El límite de personas del canal: haz sitio o súbelo. Con el permiso «Mover miembros» el bot entra igualmente. |
| «YouTube está limitando las peticiones» | Espera un rato; si continúa, prueba con cookies. |
| Hay que ver más detalle | Arranca con `LOG_LEVEL=debug`. |
