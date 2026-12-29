# El audio WebM/Opus se recodifica siempre

**Type:** HITL (hay que decidir si compensa y escuchar el resultado)

## Parent PRD

`issues/prd.md`

## What to build

`src/services/YTMusicService.ts` elige WebM/Opus porque «se puede enviar a Discord tal cual», pero `start` en `src/services/MusicPlayer.ts` crea el recurso con `inlineVolume: true`. Con esa opción `@discordjs/voice` decodifica el audio, aplica el volumen y lo vuelve a codificar (visto en el código; el coste de CPU no está medido).

Usar `inlineVolume` solo cuando el volumen no sea 100 % evita la recodificación, con dos límites:

- `DEFAULT_VOLUME` es 0.5, así que con la configuración por defecto no se gana nada.
- Un recurso creado sin `inlineVolume` no admite cambios de volumen: `/volume` a mitad de canción obligaría a recrear el audio, y la historia 28 exige que el cambio se note en la canción actual.

## Acceptance criteria

- [ ] Medido el consumo de CPU con y sin `inlineVolume`, y anotado aquí
- [ ] Decidido y anotado aquí si se evita la recodificación o se acepta
- [ ] Si se evita: al 100 % no se recodifica, y `/volume` sigue notándose en la canción actual y en las siguientes, con pruebas
- [ ] Si se acepta: el comentario de `AudioFormatKind` deja de decir que se envía tal cual
- [ ] `npm run test`, `npm run typecheck` y `npm run lint` pasan

## Blocked by

Nada; se puede empezar ya.

## User stories addressed

28
