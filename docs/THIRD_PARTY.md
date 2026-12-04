# Third-party content

The project vendors agent skills under `.agents/skills/` so that every checkout
behaves the same. They are not part of the application build.

| Skill                 | Source                                         | Commit                                     | License |
| --------------------- | ---------------------------------------------- | ------------------------------------------ | ------- |
| `accessibility`       | addyosmani/web-quality-skills                  | `afa8da942115f2961fdbfa80807ea0b232ff6c00` | MIT     |
| `rust-best-practices` | apollographql/skills                           | `2242854d8a4de5538d53dda1e16ea37461a17b75` | MIT     |
| `shadcn`              | shadcn-ui/ui                                   | `c1ead5c92572ce6e95dc7bb3221feaf2b3aa59a7` | MIT     |
| `tauri-v2`            | nodnarbnitram/claude-code-extensions           | `35e7f7deae689e12b94f9c242b8f59efe0f66476` | MIT     |

Copyright notices:

- accessibility: Copyright (c) 2026 Addy Osmani
- rust-best-practices: Copyright (c) 2024 Apollo Graph, Inc.
- shadcn: Copyright (c) 2023 shadcn
- tauri-v2: Copyright (c) 2025 Brandon Martin

The upstream MIT texts apply to those directories. `skills-lock.json` pins the
sources and content hashes; update skills with `npx skills update`.

## Application dependencies

The dependencies that ship inside the app live in
`src/modules/settings/model/licenses/` — one file per group, all rendered in
Settings → Licenses. Every entry carries `ids`: the exact `package.json` key or
Cargo dependency name it stands for, which is what makes the notice checkable.
`pnpm lint:rules` fails when a direct dependency has no entry
(`licenses/coverage`), when an entry claims a name no manifest declares any more
(`licenses/stale-id`), or when two entries claim the same name
(`licenses/duplicate-id`). Versions stay out of the notice, since `Cargo.lock`
and `pnpm-lock.yaml` already pin them.

This is a courtesy list, not a licence-delivery artifact: it names each
dependency and links its homepage, but ships no copyright lines and no licence
texts — which is what MIT and Apache-2.0 ask for when the binary is handed to
someone else. A public signed bundle needs a generated notice (`cargo about` over
the lockfile, bundled next to the app); that is a known gap, not an oversight of
this list. Transitive dependencies keep their own licences — `cargo deny`
(`pnpm lint:supply`) is what keeps that tree admissible.
