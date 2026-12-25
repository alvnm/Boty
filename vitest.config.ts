// ===== CONFIGURACIÓN DE PRUEBAS (VITEST) =====
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: [
      // Mismo alias que tsconfig.json ("@/*" -> "src/*")
      { find: /^@\//, replacement: `${fileURLToPath(new URL('./src', import.meta.url))}/` },
    ],
  },
  test: {
    include: ['src/**/*.test.ts'],
  },
});
