import { build } from 'vite';
await build({
  configFile: false, logLevel: 'warn', publicDir: false,
  ssr: { noExternal: true, target: 'node' },
  build: { ssr: 'server/app.ts', outDir: 'server/dist', target: 'node22', emptyOutDir: true, rollupOptions: { output: { entryFileNames: 'app.mjs' } } },
});
