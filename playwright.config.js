// @ts-check
const fs = require('fs');
const { defineConfig } = require('@playwright/test');

// Some sandboxed dev environments pre-install a specific Chromium revision
// under PLAYWRIGHT_BROWSERS_PATH that doesn't exactly match whatever
// @playwright/test version npm resolved — point at it directly instead of
// trying to download a new one (which such environments usually block).
// Falls through to Playwright's normal browser resolution everywhere else
// (e.g. real CI, which runs `npx playwright install --with-deps chromium`).
const pinnedChromium = process.env.PLAYWRIGHT_BROWSERS_PATH
  ? `${process.env.PLAYWRIGHT_BROWSERS_PATH}/chromium-1194/chrome-linux/chrome`
  : null;
const executablePath = pinnedChromium && fs.existsSync(pinnedChromium) ? pinnedChromium : undefined;

const shard = process.env.PLAYWRIGHT_SHARD?.split('/').map(Number);

module.exports = defineConfig({
  testDir: './tests',
  timeout: 30000,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // "2/4": the second of four machines that share the tests (.github/workflows/test.yml).
  shard: shard ? { current: shard[0], total: shard[1] } : null,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:4173',
    ...(executablePath ? { launchOptions: { executablePath } } : {}),
  },
  projects: [
    // scripts/ alone: no browser, no emulators (npm test).
    { name: 'scripts', testIgnore: [/[\\/]emulator[\\/]/, /[\\/]v2[\\/]/] },
    // scripts/inventory.js against the Firestore emulator; runs with v2's tests.
    { name: 'emulator', testMatch: /[\\/]emulator[\\/].*\.spec\.js/ },
    // v2, built (v2/dist) and signed in on the Firebase emulators: run it through
    // `npm run test:v2`, which builds v2 and starts them.
    { name: 'v2', testMatch: /[\\/]v2[\\/].*\.spec\.js/ },
  ],
  webServer: {
    command: 'node tests/support/static-server.js',
    port: 4173,
    reuseExistingServer: !process.env.CI,
  },
});
