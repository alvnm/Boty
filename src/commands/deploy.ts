// ===== DESPLIEGUE DE SLASH COMMANDS =====
import 'dotenv/config';
import { REST, Routes } from 'discord.js';
import { getConfig } from '@/config/index.js';
import { musicCommandData } from './music/index.js';
import { utilityCommands } from './utility/index.js';
import { isEntryPoint } from '@/utils/entryPoint.js';

/** Definiciones que se registran: todas las de música y utilidad, sin lista aparte */
export const deployableCommandData = [...musicCommandData, ...utilityCommands.map((c) => c.data)];

export async function deployCommands(): Promise<void> {
  const config = getConfig();

  const rest = new REST({ version: '10' }).setToken(config.DISCORD_TOKEN);

  try {
    console.log(`[Deploy] Registrando ${deployableCommandData.length} slash commands...`);

    const data = (await rest.put(Routes.applicationCommands(config.DISCORD_CLIENT_ID), {
      body: deployableCommandData,
    })) as unknown[];

    console.log(`[Deploy] ✅ ${data.length} comandos registrados globalmente`);
  } catch (error) {
    console.error('[Deploy] ❌ Error registrando comandos:', error);
    throw error;
  }
}

export async function clearCommands(): Promise<void> {
  const config = getConfig();
  const rest = new REST({ version: '10' }).setToken(config.DISCORD_TOKEN);

  try {
    await rest.put(Routes.applicationCommands(config.DISCORD_CLIENT_ID), { body: [] });
    console.log('[Deploy] ✅ Todos los comandos globales eliminados');
  } catch (error) {
    console.error('[Deploy] ❌ Error eliminando comandos:', error);
    throw error;
  }
}

if (isEntryPoint(import.meta.url, process.argv[1])) {
  const action = process.argv[2] ?? 'deploy';
  if (action === 'clear') {
    await clearCommands();
  } else {
    await deployCommands();
  }
  process.exit(0);
}
