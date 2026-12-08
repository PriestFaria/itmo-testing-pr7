const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './tests',
  timeout: 45_000,
  workers: 1,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://127.0.0.1:33008',
    browserName: 'chromium',
    locale: 'en-US',
    actionTimeout: 8_000,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure'
  }
});
