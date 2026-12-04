// Settings → Licenses, shell group. `ids` is the manifest name
// `pnpm lint:rules` matches; `name` is only what the panel prints.
export const SHELL_ENTRIES = [
  {
    name: 'Tauri',
    license: 'Apache-2.0 OR MIT',
    url: 'https://github.com/tauri-apps/tauri',
    ids: ['tauri', '@tauri-apps/api'],
  },
  {
    name: 'Opener plugin',
    license: 'Apache-2.0 OR MIT',
    url: 'https://github.com/tauri-apps/plugins-workspace',
    ids: ['tauri-plugin-opener', '@tauri-apps/plugin-opener'],
  },
  {
    name: 'Dialog plugin',
    license: 'MIT OR Apache-2.0',
    url: 'https://github.com/tauri-apps/plugins-workspace',
    ids: ['tauri-plugin-dialog', '@tauri-apps/plugin-dialog'],
  },
  {
    name: 'HTTP plugin',
    license: 'Apache-2.0 OR MIT',
    url: 'https://github.com/tauri-apps/plugins-workspace',
    ids: ['tauri-plugin-http'],
  },
] as const;
