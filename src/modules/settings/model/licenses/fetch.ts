// Settings → Licenses, fetch group. `ids` is the manifest name
// `pnpm lint:rules` matches; `name` is only what the panel prints.
export const FETCH_ENTRIES = [
  {
    name: 'reqwest',
    license: 'MIT OR Apache-2.0',
    url: 'https://github.com/seanmonstar/reqwest',
    ids: ['reqwest'],
  },
  {
    name: 'pkix-net-guard',
    license: 'Apache-2.0 OR MIT',
    url: 'https://github.com/MarkAtwood/crate-pkix',
    ids: ['pkix-net-guard'],
  },
  {
    name: 'feed-rs',
    license: 'MIT',
    url: 'https://github.com/feed-rs/feed-rs',
    ids: ['feed-rs'],
  },
  {
    name: 'quick-xml',
    license: 'MIT',
    url: 'https://github.com/tafia/quick-xml',
    ids: ['quick-xml'],
  },
  {
    name: 'ammonia',
    license: 'MIT OR Apache-2.0',
    url: 'https://github.com/rust-ammonia/ammonia',
    ids: ['ammonia'],
  },
  {
    name: 'dom_smoothie',
    license: 'MIT',
    url: 'https://github.com/niklak/dom_smoothie',
    ids: ['dom_smoothie'],
  },
  {
    name: 'html2text',
    license: 'MIT',
    url: 'https://github.com/jugglerchris/rust-html2text',
    ids: ['html2text'],
  },
  {
    name: 'scraper',
    license: 'ISC',
    url: 'https://github.com/rust-scraper/scraper',
    ids: ['scraper'],
  },
  {
    name: 'encoding_rs',
    license: '(Apache-2.0 OR MIT) AND BSD-3-Clause',
    url: 'https://github.com/hsivonen/encoding_rs',
    ids: ['encoding_rs'],
  },
  {
    name: 'mime',
    license: 'MIT OR Apache-2.0',
    url: 'https://github.com/hyperium/mime',
    ids: ['mime'],
  },
  { name: 'infer', license: 'MIT', url: 'https://github.com/bojand/infer', ids: ['infer'] },
  {
    name: 'unicode-segmentation',
    license: 'MIT OR Apache-2.0',
    url: 'https://github.com/unicode-rs/unicode-segmentation',
    ids: ['unicode-segmentation'],
  },
  {
    name: 'url',
    license: 'MIT OR Apache-2.0',
    url: 'https://github.com/servo/rust-url',
    ids: ['url'],
  },
] as const;
