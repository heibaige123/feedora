import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import Icons from 'unplugin-icons/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  clearScreen: false,
  plugins: [
    react(),
    tailwindcss(),
    Icons({
      compiler: 'jsx',
      jsx: 'react',
      autoInstall: false,
      // Tagging the collection lets styles.css thicken MingCute's filled-outline
      // glyphs without touching stroke-based sets (tabler and friends).
      iconCustomizer: (collection, _icon, props) => {
        props['data-icon'] = collection;
      },
    }),
  ],
  resolve: {
    alias: { '@': '/src' },
  },
  test: {
    include: ['tests/src/**/*.test.ts'],
    environment: 'node',
  },
  server: {
    port: 1420,
    strictPort: true,
    watch: { ignored: ['**/src-tauri/**'] },
  },
});
