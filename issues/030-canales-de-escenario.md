# El bot no pide la palabra en canales de escenario

**Type:** HITL (hay que comprobarlo en Discord)

## Parent PRD

`issues/prd.md`

## What to build

`/play` acepta canales de escenario, pero nada en `src/` pide la palabra ni quita la supresión. El bot probablemente entra como público y no se le oye (visto en el código, sin probar).

Decidir entre hablar en el escenario cuando tenga permiso o rechazar esos canales con un mensaje claro.

## Acceptance criteria

- [ ] Comprobado en Discord y anotado aquí qué ocurre hoy
- [ ] Decidido y anotado aquí si se admiten o se rechazan
- [ ] Si se admiten: el bot se oye y, si le falta permiso, lo explica
- [ ] Si se rechazan: `/play` responde en efímero sin conectar
- [ ] Pruebas de lo elegido
- [ ] `npm run test`, `npm run typecheck` y `npm run lint` pasan

## Blocked by

Nada; se puede empezar ya.

## User stories addressed

1, 12
