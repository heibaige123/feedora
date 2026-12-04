type LicenseGroupId = 'app' | 'shell' | 'interface' | 'fetch' | 'data';

interface LicenseEntry {
  readonly name: string;
  readonly license: string;
  readonly url: string;
}

interface LicenseGroup {
  readonly id: LicenseGroupId;
  readonly entries: readonly LicenseEntry[];
}

// Direct dependencies only; their own transitive dependencies keep their own licenses. Versions are
// not listed on purpose — they change every upgrade, while this notice must stay stable.
export const LICENSES: readonly LicenseGroup[] = [
  {
    id: 'app',
    entries: [{ name: 'Feedora', license: 'MIT', url: 'https://github.com/heibaige123/feedora' }],
  },
  {
    id: 'shell',
    entries: [
      { name: 'Tauri', license: 'Apache-2.0 OR MIT', url: 'https://github.com/tauri-apps/tauri' },
      {
        name: 'Opener plugin',
        license: 'Apache-2.0 OR MIT',
        url: 'https://github.com/tauri-apps/plugins-workspace',
      },
    ],
  },
  {
    id: 'interface',
    entries: [
      { name: 'React', license: 'MIT', url: 'https://github.com/facebook/react' },
      { name: 'Base UI', license: 'MIT', url: 'https://github.com/mui/base-ui' },
      { name: 'shadcn/ui', license: 'MIT', url: 'https://github.com/shadcn-ui/ui' },
      { name: 'Tailwind CSS', license: 'MIT', url: 'https://github.com/tailwindlabs/tailwindcss' },
      {
        name: 'tw-animate-css',
        license: 'MIT',
        url: 'https://github.com/Wombosvideo/tw-animate-css',
      },
      {
        name: 'class-variance-authority',
        license: 'Apache-2.0',
        url: 'https://github.com/joe-bell/cva',
      },
      { name: 'cn', license: 'MIT', url: 'https://github.com/shadcn-ui/cn' },
      { name: 'Zod', license: 'MIT', url: 'https://github.com/colinhacks/zod' },
      {
        name: 'OverlayScrollbars',
        license: 'MIT',
        url: 'https://github.com/KingSora/OverlayScrollbars',
      },
      {
        name: 'react-resizable-panels',
        license: 'MIT',
        url: 'https://github.com/bvaughn/react-resizable-panels',
      },
      {
        name: 'react-zoom-pan-pinch',
        license: 'MIT',
        url: 'https://github.com/BetterTyped/react-zoom-pan-pinch',
      },
      { name: 'zustand', license: 'MIT', url: 'https://github.com/pmndrs/zustand' },
      {
        name: 'highlight.js',
        license: 'BSD-3-Clause',
        url: 'https://github.com/highlightjs/highlight.js',
      },
      {
        name: 'beautiful-mermaid',
        license: 'MIT',
        url: 'https://github.com/lukilabs/beautiful-mermaid',
      },
      { name: 'Lucide', license: 'ISC', url: 'https://github.com/lucide-icons/lucide' },
      {
        name: 'MingCute icons',
        license: 'Apache-2.0',
        url: 'https://icon-sets.iconify.design/mingcute/',
      },
      { name: 'Tabler icons', license: 'MIT', url: 'https://github.com/tabler/tabler-icons' },
    ],
  },
  {
    id: 'fetch',
    entries: [
      {
        name: 'reqwest',
        license: 'MIT OR Apache-2.0',
        url: 'https://github.com/seanmonstar/reqwest',
      },
      {
        name: 'reqwest-ssrf-guard',
        license: 'MIT',
        url: 'https://github.com/walf443/reqwest-ssrf-guard',
      },
      { name: 'feed-rs', license: 'MIT', url: 'https://github.com/feed-rs/feed-rs' },
      { name: 'quick-xml', license: 'MIT', url: 'https://github.com/tafia/quick-xml' },
      {
        name: 'ammonia',
        license: 'MIT OR Apache-2.0',
        url: 'https://github.com/rust-ammonia/ammonia',
      },
      { name: 'dom_smoothie', license: 'MIT', url: 'https://github.com/niklak/dom_smoothie' },
      { name: 'scraper', license: 'ISC', url: 'https://github.com/rust-scraper/scraper' },
      { name: 'ego-tree', license: 'ISC', url: 'https://github.com/rust-scraper/ego-tree' },
      {
        name: 'encoding_rs',
        license: '(Apache-2.0 OR MIT) AND BSD-3-Clause',
        url: 'https://github.com/hsivonen/encoding_rs',
      },
      {
        name: 'unicode-segmentation',
        license: 'MIT OR Apache-2.0',
        url: 'https://github.com/unicode-rs/unicode-segmentation',
      },
      { name: 'url', license: 'MIT OR Apache-2.0', url: 'https://github.com/servo/rust-url' },
    ],
  },
  {
    id: 'data',
    entries: [
      { name: 'SQLite', license: 'Public Domain', url: 'https://sqlite.org' },
      { name: 'rusqlite', license: 'MIT', url: 'https://github.com/rusqlite/rusqlite' },
      { name: 'serde', license: 'MIT OR Apache-2.0', url: 'https://github.com/serde-rs/serde' },
      { name: 'serde_json', license: 'MIT OR Apache-2.0', url: 'https://github.com/serde-rs/json' },
      { name: 'tokio', license: 'MIT', url: 'https://github.com/tokio-rs/tokio' },
      { name: 'time', license: 'MIT OR Apache-2.0', url: 'https://github.com/time-rs/time' },
      { name: 'sha2', license: 'MIT OR Apache-2.0', url: 'https://github.com/RustCrypto/hashes' },
      { name: 'uuid', license: 'Apache-2.0 OR MIT', url: 'https://github.com/uuid-rs/uuid' },
      {
        name: 'thiserror',
        license: 'MIT OR Apache-2.0',
        url: 'https://github.com/dtolnay/thiserror',
      },
      { name: 'tracing', license: 'MIT', url: 'https://github.com/tokio-rs/tracing' },
      {
        name: 'tracing-appender',
        license: 'MIT',
        url: 'https://github.com/tokio-rs/tracing',
      },
      { name: 'specta', license: 'MIT', url: 'https://github.com/specta-rs/specta' },
      { name: 'tauri-specta', license: 'MIT', url: 'https://github.com/specta-rs/tauri-specta' },
    ],
  },
];
