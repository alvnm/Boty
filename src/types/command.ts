// ===== TIPOS DE COMANDOS =====
import { ChatInputCommandInteraction, AutocompleteInteraction, SlashCommandBuilder } from 'discord.js';

/** Interfaz base para un módulo de comando */
export interface CommandModule {
  data: SlashCommandBuilder | any;
  execute: (interaction: ChatInputCommandInteraction) => Promise<void>;
  autocomplete?: (interaction: AutocompleteInteraction) => Promise<void>;
}

export { SlashCommandBuilder };