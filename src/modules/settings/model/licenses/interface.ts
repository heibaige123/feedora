// Settings → Licenses, interface group. `ids` is the manifest name
// `pnpm lint:rules` matches; `name` is only what the panel prints.
export const INTERFACE_ENTRIES = [
  {
    name: 'React',
    license: 'MIT',
    url: 'https://github.com/facebook/react',
    ids: ['react', 'react-dom'],
  },
  {
    name: 'Base UI',
    license: 'MIT',
    url: 'https://github.com/mui/base-ui',
    ids: ['@base-ui/react'],
  },
  {
    name: 'Sonner',
    license: 'MIT',
    url: 'https://github.com/emilkowalski/sonner',
    ids: ['sonner'],
  },
  {
    name: 'shadcn/ui',
    license: 'MIT',
    url: 'https://github.com/shadcn-ui/ui',
    ids: ['shadcn'],
  },
  {
    name: 'Tailwind CSS',
    license: 'MIT',
    url: 'https://github.com/tailwindlabs/tailwindcss',
    ids: ['tailwindcss', '@tailwindcss/vite'],
  },
  {
    name: 'tw-animate-css',
    license: 'MIT',
    url: 'https://github.com/Wombosvideo/tw-animate-css',
    ids: ['tw-animate-css'],
  },
  {
    name: 'class-variance-authority',
    license: 'Apache-2.0',
    url: 'https://github.com/joe-bell/cva',
    ids: ['class-variance-authority'],
  },
  { name: 'cn', license: 'MIT', url: 'https://github.com/shadcn-ui/cn', ids: ['cn'] },
  {
    name: 'Zod',
    license: 'MIT',
    url: 'https://github.com/colinhacks/zod',
    ids: ['zod'],
  },
  {
    name: 'OverlayScrollbars',
    license: 'MIT',
    url: 'https://github.com/KingSora/OverlayScrollbars',
    ids: ['overlayscrollbars', 'overlayscrollbars-react'],
  },
  {
    name: 'react-resizable-panels',
    license: 'MIT',
    url: 'https://github.com/bvaughn/react-resizable-panels',
    ids: ['react-resizable-panels'],
  },
  {
    name: 'react-zoom-pan-pinch',
    license: 'MIT',
    url: 'https://github.com/BetterTyped/react-zoom-pan-pinch',
    ids: ['react-zoom-pan-pinch'],
  },
  {
    name: 'zustand',
    license: 'MIT',
    url: 'https://github.com/pmndrs/zustand',
    ids: ['zustand'],
  },
  {
    name: 'highlight.js',
    license: 'BSD-3-Clause',
    url: 'https://github.com/highlightjs/highlight.js',
    ids: ['highlight.js'],
  },
  {
    name: 'beautiful-mermaid',
    license: 'MIT',
    url: 'https://github.com/lukilabs/beautiful-mermaid',
    ids: ['beautiful-mermaid'],
  },
  {
    name: 'Lucide',
    license: 'ISC',
    url: 'https://github.com/lucide-icons/lucide',
    ids: ['lucide-react'],
  },
  {
    name: 'MingCute icons',
    license: 'Apache-2.0',
    url: 'https://icon-sets.iconify.design/mingcute/',
    ids: ['@iconify-json/mingcute'],
  },
  {
    name: 'Tabler icons',
    license: 'MIT',
    url: 'https://icon-sets.iconify.design/tabler/',
    ids: ['@iconify-json/tabler'],
  },
] as const;
