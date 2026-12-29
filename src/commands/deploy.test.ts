// ===== PRUEBAS: CONTEXTO DE LOS COMANDOS DESPLEGADOS (SIN DISCORD NI .ENV) =====
import { describe, it, expect } from 'vitest';
import { InteractionContextType } from 'discord.js';
import { deployableCommandData } from '@/commands/deploy.js';

describe('contexto de los comandos desplegados', () => {
  it('hay comandos que desplegar', () => {
    expect(deployableCommandData.length).toBeGreaterThan(0);
  });

  it('todos los comandos desplegados solo funcionan en servidores', () => {
    for (const data of deployableCommandData) {
      const json = data.toJSON();
      expect(json.contexts, `/${json.name} debe declarar solo el contexto de servidor`).toEqual([
        InteractionContextType.Guild,
      ]);
    }
  });
});
