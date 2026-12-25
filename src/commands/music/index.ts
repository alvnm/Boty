// ===== COMANDOS DE MÚSICA - EXPORTS =====
import { playCommand } from './play.js';
import { pauseCommand } from './pause.js';
import { resumeCommand } from './resume.js';
import { skipCommand } from './skip.js';
import { stopCommand } from './stop.js';
import { queueCommand } from './queue.js';
import { nowPlayingCommand } from './nowplaying.js';
import { volumeCommand } from './volume.js';
import { loopCommand } from './loop.js';
import { clearCommand } from './clear.js';

export {
  playCommand,
  pauseCommand,
  resumeCommand,
  skipCommand,
  stopCommand,
  queueCommand,
  nowPlayingCommand,
  volumeCommand,
  loopCommand,
  clearCommand,
};

export const musicCommands = [
  playCommand,
  pauseCommand,
  resumeCommand,
  skipCommand,
  stopCommand,
  queueCommand,
  nowPlayingCommand,
  volumeCommand,
  loopCommand,
  clearCommand,
];