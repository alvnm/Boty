// ===== PUNTO DE ENTRADA =====
// Indica si un módulo es el script que se ha ejecutado directamente.

import { pathToFileURL } from 'node:url';

/**
 * Compara la URL del módulo con la ruta del script (process.argv[1]) convertida a URL.
 * Se usa pathToFileURL porque la URL codifica espacios y acentos y la ruta no.
 */
export function isEntryPoint(moduleUrl: string, argv1: string | undefined): boolean {
  if (argv1 === undefined) return false;
  return moduleUrl === pathToFileURL(argv1).href;
}
