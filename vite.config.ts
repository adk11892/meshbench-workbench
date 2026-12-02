import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const nodeShims = {
  name: 'node-shims',
  resolveId(id: string) {
    if (id === 'os' || id === 'path' || id === 'util') return `\0${id}`;
  },
  load(id: string) {
    if (id === '\0os') return 'export const hostname = () => "meshbench"; export default { hostname };';
    if (id === '\0path') return 'export const normalize = (p) => p; export default { normalize };';
    if (id === '\0util') return 'export const formatWithOptions = () => ""; export const types = {}; export default { formatWithOptions, types };';
  }
};

export default defineConfig({
  base: '/meshbench-workbench/',
  plugins: [nodeShims, react(), tailwindcss()],
  server: {
    port: 8080,
    open: true
  }
});
