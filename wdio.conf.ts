/// <reference types="@wdio/types" />

// Path reference, not import: the declaration file is a global script.
// oxlint-disable-next-line typescript/triple-slash-reference
/// <reference path="./tests/desktop/tauri-capabilities.d.ts" />

const appBinary = './target/debug/feedora-app';

export const config: WebdriverIO.Config = {
  runner: 'local',
  specs: ['./tests/desktop/**/*.e2e.ts'],
  maxInstances: 1,
  logLevel: 'error',
  framework: 'mocha',
  reporters: ['spec'],
  mochaOpts: { ui: 'bdd', timeout: 120_000 },
  waitforTimeout: 15_000,
  connectionRetryTimeout: 120_000,
  connectionRetryCount: 1,
  services: [
    [
      '@wdio/tauri-service',
      {
        appBinaryPath: appBinary,
        driverProvider: 'embedded',
      },
    ],
  ],
  capabilities: [
    {
      browserName: 'tauri',
      'tauri:options': { application: appBinary },
    },
  ],
};
