// ===== VALIDADORES =====
/**
 * Valida que el volumen esté en rango 0-100 (para input de usuario)
 */
export function validateVolumeInput(input: string | number): number | null {
  const num = typeof input === 'string' ? parseFloat(input) : input;
  if (isNaN(num)) return null;
  return Math.max(0, Math.min(100, Math.round(num)));
}

/**
 * Valida que sea un snowflake de Discord válido (17-20 dígitos)
 */
export function isValidSnowflake(id: string): boolean {
  return /^\d{17,20}$/.test(id);
}

/**
 * Sanitiza query de búsqueda (remueve caracteres problemáticos)
 */
export function sanitizeSearchQuery(query: string): string {
  return query
    .replace(/[<>@{}]/g, '') // Caracteres que pueden causar problemas en Discord; & y # se conservan
    .trim()
    .slice(0, 200) // Límite razonable
    .trim();
}

/**
 * Valida opciones de búsqueda
 */
export function validateSearchOptions(options: { query: string; limit?: number }): { valid: boolean; error?: string } {
  if (!options.query || options.query.trim().length === 0) {
    return { valid: false, error: 'La consulta de búsqueda no puede estar vacía' };
  }

  if (options.query.length > 200) {
    return { valid: false, error: 'La consulta es demasiado larga (máx 200 caracteres)' };
  }

  if (options.limit !== undefined && (options.limit < 1 || options.limit > 25)) {
    return { valid: false, error: 'El límite debe estar entre 1 y 25' };
  }

  return { valid: true };
}