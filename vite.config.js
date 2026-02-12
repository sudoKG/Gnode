import { defineConfig } from 'vite';

export default defineConfig({
    root: '.',
    base: './', // Ensure relative paths for Electron
    define: {
        'process.env': {},
        'process.browser': true,
        'process.version': '""',
    },
    resolve: {
        alias: {
            buffer: 'buffer',
            stream: 'stream-browserify',
        },
    },
    server: {
        port: 5173,
    },
    build: {
        outDir: 'dist',
    },
    optimizeDeps: {
        include: ['gun', 'simple-peer', 'buffer', 'stream-browserify', 'readable-stream'],
        esbuildOptions: {
            define: {
                global: 'globalThis',
            },
        },
    },
});
