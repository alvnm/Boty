// ===== PRUEBAS: CLIENTE DE DISCORD =====
import { describe, it, expect } from 'vitest';
import { createClient } from '@/client/createClient.js';

describe('createClient', () => {
  it('crea el cliente con todas las menciones desactivadas por defecto', () => {
    const client = createClient();

    expect(client.options.allowedMentions).toEqual({ parse: [] });
  });
});
