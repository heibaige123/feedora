import type { CategorySummary, TagSummary } from '@/shared/api/bindings';

export function normalizeName(raw: string): string {
  return raw.trim();
}

export function sameName(a: string, b: string): boolean {
  return normalizeName(a).toLowerCase() === normalizeName(b).toLowerCase();
}

export function findGroupByName(groups: CategorySummary[], raw: string): CategorySummary | null {
  const name = normalizeName(raw);
  if (name === '') return null;
  return groups.find((group) => sameName(group.name, name)) ?? null;
}

export interface TagOption {
  name: string;
  selected: boolean;
}

export function tagOptions(tags: TagSummary[], selected: string[]): TagOption[] {
  const options: TagOption[] = tags.map((tag) => ({ name: tag.name, selected: false }));
  for (const name of selected) {
    const existing = options.find((option) => sameName(option.name, name));
    if (existing) existing.selected = true;
    else options.push({ name: normalizeName(name), selected: true });
  }
  return options;
}

export function addTagName(selected: string[], raw: string): string[] {
  const name = normalizeName(raw);
  if (name === '') return selected;
  if (selected.some((item) => sameName(item, name))) return selected;
  return [...selected, name];
}

export function toggleTagName(selected: string[], name: string): string[] {
  const picked = selected.some((item) => sameName(item, name));
  return picked
    ? selected.filter((item) => !sameName(item, name))
    : [...selected, normalizeName(name)];
}
