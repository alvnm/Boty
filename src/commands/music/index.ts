// ===== COMANDOS DE MÚSICA - EXPORTS =====
import type { CommandModule } from '@/types/command.js';
import { playData, createPlayCommand, type PlayCommandDeps } from './play.js';
import { pauseData, createPauseCommand } from './pause.js';
import { resumeData, createResumeCommand } from './resume.js';
import { skipData, createSkipCommand } from './skip.js';
import { stopData, createStopCommand } from './stop.js';
import { queueData, createQueueCommand } from './queue.js';
import { nowPlayingData, createNowPlayingCommand } from './nowplaying.js';
import { volumeData, createVolumeCommand } from './volume.js';
import { loopData, createLoopCommand } from './loop.js';
import { clearData, createClearCommand } from './clear.js';
import { removeData, createRemoveCommand } from './remove.js';
import { shuffleData, createShuffleCommand } from './shuffle.js';

/** /play es el que más pide: con sus dependencias se crean todos los demás */
export type MusicCommandDeps = PlayCommandDeps;

/** Cada comando una sola vez: de aquí salen el despliegue y el bot */
const COMMANDS = [
  { data: playData, create: createPlayCommand },
  { data: pauseData, create: createPauseCommand },
  { data: resumeData, create: createResumeCommand },
  { data: skipData, create: createSkipCommand },
  { data: stopData, create: createStopCommand },
  { data: queueData, create: createQueueCommand },
  { data: nowPlayingData, create: createNowPlayingCommand },
  { data: volumeData, create: createVolumeCommand },
  { data: loopData, create: createLoopCommand },
  { data: clearData, create: createClearCommand },
  { data: removeData, create: createRemoveCommand },
  { data: shuffleData, create: createShuffleCommand },
];

/** Definiciones para registrar los slash commands, sin arrancar ningún servicio */
export const musicCommandData = COMMANDS.map(({ data }) => data);

export function createMusicCommands(deps: MusicCommandDeps): CommandModule[] {
  return COMMANDS.map(({ create }) => create(deps));
}
