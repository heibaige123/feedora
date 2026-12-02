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

The dependencies that ship inside the app are declared in
`src/modules/settings/model/licenses.ts` (direct dependencies only: name,
license, homepage) and shown in Settings → Licenses. Add or drop an entry there
in the same commit as the dependency change; versions stay out of the notice,
since `Cargo.lock` and `pnpm-lock.yaml` already pin them. Transitive
dependencies keep their own licenses — `cargo deny` (`pnpm lint:supply`) is what
keeps that tree admissible.
