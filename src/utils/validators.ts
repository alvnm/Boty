// ===== VALIDADORES =====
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
