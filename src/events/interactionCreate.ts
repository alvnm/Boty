// ===== EVENTO INTERACTION CREATE =====
import { Interaction, ChatInputCommandInteraction, AutocompleteInteraction, Client, MessageFlags } from 'discord.js';
import type { EventModule } from '@/types/event.js';
import { createMusicCommands, type MusicCommandDeps } from '@/commands/music/index.js';
import { utilityCommands } from '@/commands/utility/index.js';
import type { CommandModule } from '@/types/command.js';

export function createInteractionCreateEvent(deps: MusicCommandDeps): EventModule {
  const allCommands = [...createMusicCommands(deps), ...utilityCommands];
  const commandMap = new Map(allCommands.map((c) => [c.data.name, c]));

  return {
    name: 'interactionCreate',
    execute: async (client: Client, ...args: unknown[]) => {
      const interaction = args[0] as Interaction;
      if (interaction.isAutocomplete()) {
        await handleAutocomplete(commandMap, interaction);
        return;
      }

      if (interaction.isChatInputCommand()) {
        await handleCommand(commandMap, interaction);
        return;
      }
    },
  };
}

async function handleAutocomplete(
  commandMap: Map<string, CommandModule>,
  interaction: AutocompleteInteraction,
): Promise<void> {
  const command = commandMap.get(interaction.commandName);
  if (!command?.autocomplete) return;

  try {
    await command.autocomplete(interaction);
  } catch (error) {
    console.error(`[Autocomplete] Error en ${interaction.commandName}:`, error);
  }
}

async function handleCommand(
  commandMap: Map<string, CommandModule>,
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  const command = commandMap.get(interaction.commandName);
  if (!command) {
    console.warn(`[Command] Comando no encontrado: ${interaction.commandName}`);
    return;
  }

  const guildId = interaction.guildId;
  if (!guildId) {
    await interaction.reply({
      content: '❌ Este comando solo funciona en servidores.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  try {
    await command.execute(interaction);
  } catch (error) {
    console.error(`[Command] Error en ${command.data.name}:`, error);

    const errorMessage = '❌ Ocurrió un error al ejecutar el comando.';

    if (interaction.replied || interaction.deferred) {
      await interaction.followUp({ content: errorMessage, flags: MessageFlags.Ephemeral }).catch(() => {});
    } else {
      await interaction.reply({ content: errorMessage, flags: MessageFlags.Ephemeral }).catch(() => {});
    }
  }
}
