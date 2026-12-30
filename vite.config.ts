import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// https://vite.dev / https://vitest.dev
// Parallel checkouts set FP_PORT so their dev servers and e2e runs don't collide.
const port = Number(process.env.FP_PORT ?? 5173);

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Reached only through lazy chunks: named here so the dev server doesn't discover them late and reload the page.
  optimizeDeps: {
    include: [
      'three', 'three/webgpu', 'three/tsl', 'three-gpu-pathtracer/webgpu', 'postprocessing', 'n8ao',
      'three-gpu-pathtracer/src/objects/PhysicalCamera.js',
      'three-gpu-pathtracer/src/webgpu/nodes/structs.wgsl.js',
      'three-mesh-bvh', 'three-mesh-bvh/webgpu', 'three-mesh-bvh/worker',
      'pdfjs-dist', '@anthropic-ai/sdk',
    ],
  },
  server: {
    port,
    strictPort: true,
    watch: { ignored: ['**/.claude/**', '**/test-results/**', '**/playwright-report/**'] },
    // git worktrees under .claude/worktrees resolve node_modules from the main checkout
    fs: { allow: ['.', '../../..'].slice(0, process.cwd().includes('worktrees') ? 2 : 1) },
  },
  preview: {
    port,
    strictPort: true,
  },
  build: {
    // The initial chunk is the Konva 2D editor (~574 KB). Three.js core (~720 KB) and
    // jsPDF are code-split into lazy chunks that load only for the 3D view / export.
    chunkSizeWarningLimit: 800,
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}', 'worker/**/*.test.ts'],
    exclude: ['e2e/**', 'node_modules/**', 'dist/**', '.claude/**'],
  },
});
