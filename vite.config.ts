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
      // The shell thickens the glyph a step beyond MingCute's own weight.
      iconCustomizer: (_collection, _icon, props) => {
        props['data-icon'] = 'mingcute';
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
