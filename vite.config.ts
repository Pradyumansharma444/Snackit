import fs from 'node:fs';
import { createHash } from 'node:crypto';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'snackit-offline',
        apply: 'build',
        writeBundle(options, bundle) {
          const root = options.dir!;
          const files = [
            '/index.html',
            '/mark.svg',
            '/mumbai.svg',
            '/manifest.webmanifest',
            '/icon-192.png',
            '/icon-512.png',
            ...fs.readdirSync('public/food').map((file) => '/food/' + file),
            ...Object.keys(bundle)
              .filter(
                (name) => name.startsWith('assets/') && !name.endsWith('.map')
              )
              .map((name) => '/' + name),
          ];
          const worker = fs.readFileSync('src/service-worker.js', 'utf8');
          const hash = createHash('sha256').update(worker);
          for (const file of files)
            hash.update(file).update(fs.readFileSync(path.join(root, file)));
          const name = 'snackit-static-' + hash.digest('hex').slice(0, 16);
          fs.writeFileSync(
            path.join(root, 'sw.js'),
            'const CACHE=' +
              JSON.stringify(name) +
              ', FILES=' +
              JSON.stringify(files) +
              ';\n' +
              worker
          );
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
