import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  base: '/meshbench-workbench/',
  plugins: [react(), tailwindcss()],
  server: {
    port: 8080,
    open: true
  }
});
