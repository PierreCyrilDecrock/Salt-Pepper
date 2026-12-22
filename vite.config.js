import { defineConfig } from 'vite';

// Chemins relatifs : le site fonctionne sous /Salt-Pepper/ comme à la racine.
export default defineConfig({ base: './', build: { chunkSizeWarningLimit: 900 } });
