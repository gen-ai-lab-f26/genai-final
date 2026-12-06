import { defineConfig } from '@playwright/test';
import path from 'path';

const wav = path.resolve(__dirname, 'fixtures/audio/practice-speech.wav');
const PORT = Number(process.env.E2E_PORT ?? 3210);

export default defineConfig({
  testDir: 'e2e',
  timeout: 120_000,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'off',
    permissions: ['microphone'],
    launchOptions: {
      args: [
        '--use-fake-ui-for-media-stream',
        '--use-fake-device-for-media-stream',
        `--use-file-for-fake-audio-capture=${wav}`,
        '--autoplay-policy=no-user-gesture-required',
      ],
    },
  },
  webServer: {
    // production build so the check runs what ships; STAND_FORCE_MOCK keeps runs deterministic
    command: `npx next build && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/api/status`,
    reuseExistingServer: !!process.env.E2E_REUSE,
    timeout: 300_000,
    env: { STAND_FORCE_MOCK: process.env.STAND_FORCE_MOCK ?? '1' },
  },
});
