import { hostname } from 'node:os';
import { defineConfig } from 'vite';

// This computer's network name (e.g. "my-mac" from "my-mac.local").
const machine = hostname().replace(/\.local$/, '');

export default defineConfig({
  // Relative asset paths so the build works from any folder or host path.
  base: './',
  // host: true listens on the local network too, so other devices can open the dev server.
  server: {
    port: 5173,
    open: false,
    host: true,
    // Vite only answers to localhost and IP addresses by default. Also allow
    // this computer's name, Bonjour (.local) names and Tailscale (.ts.net) names.
    allowedHosts: [machine, '.local', '.ts.net'],
  },
  preview: { port: 4173 },
  build: {
    target: 'es2022',
    // Phaser alone is ~1.2 MB minified; that's expected for a game engine.
    chunkSizeWarningLimit: 1600,
    rolldownOptions: {
      output: {
        // Put Phaser in its own file. It changes far less often than the game
        // code, so returning players keep it cached across updates.
        codeSplitting: {
          groups: [{ name: 'phaser', test: /node_modules[\\/]phaser/ }],
        },
      },
    },
  },
});
