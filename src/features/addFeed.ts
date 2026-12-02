import type { AddResult, Candidate } from '@/bindings';

export type DialogState =
  | { kind: 'idle' }
  | { kind: 'working'; label: string }
  | { kind: 'candidates'; candidates: Candidate[]; index: number }
  | { kind: 'exists'; title: string; feedId: string }
  | { kind: 'added'; result: AddResult }
  | { kind: 'error'; message: string; code: string };
