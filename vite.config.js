import { defineConfig } from 'vite';

export default defineConfig({
    root: '.',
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
        proxy: {
            '/gun': {
                target: 'http://localhost:3000',
                ws: true,
            },
            '/signal': {
                target: 'http://localhost:3000',
                ws: true,
            },
        },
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
