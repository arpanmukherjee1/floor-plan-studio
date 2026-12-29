import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env.FP_PORT ?? 5173);

// Windows: use the real GPU (also enables WebGPU for the path tracer). Elsewhere/CI: SwiftShader.
const useGpu = process.platform === 'win32' && !process.env.CI;
const webglArgs = useGpu ? [
  '--use-angle=d3d11',
  '--enable-gpu',
  '--ignore-gpu-blocklist',
  '--enable-unsafe-webgpu',
] : [
  '--use-gl=angle',
  '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader',
  '--ignore-gpu-blocklist',
];

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.ts',
  fullyParallel: false,
  workers: useGpu ? 3 : 1, // each test has its own browser context and IndexedDB
  retries: process.env.CI ? 1 : 0,
  // The realistic 3D scene (IBL env map, normal-mapped PBR, fixture lights) renders slowly under
  // headless SwiftShader; generous on CPU-only software WebGL, instant on real GPUs.
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  outputDir: 'test-results',
  use: {
    baseURL: `http://localhost:${port}`,
    headless: true,
    screenshot: 'only-on-failure',
    trace: 'on-first-retry',
    viewport: { width: 1400, height: 900 },
    launchOptions: { args: webglArgs },
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run dev',
    url: `http://localhost:${port}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    stdout: 'ignore',
    stderr: 'pipe',
  },
});
