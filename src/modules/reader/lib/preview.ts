import { commands } from '@/shared/api/bindings';
import type { PreviewBounds } from '@/shared/api/bindings';

export type { PreviewBounds };

export async function openPreview(url: string, bounds: PreviewBounds): Promise<void> {
  await commands.previewOpen(url, bounds);
}

export async function setPreviewBounds(bounds: PreviewBounds): Promise<void> {
  await commands.previewSetBounds(bounds);
}

export async function setPreviewVisible(visible: boolean): Promise<void> {
  await commands.previewSetVisible(visible);
}

export async function closePreview(): Promise<void> {
  await commands.previewClose();
}

export function measureElement(element: Element): PreviewBounds {
  const rect = element.getBoundingClientRect();
  return {
    x: rect.left,
    y: rect.top,
    width: rect.width,
    height: rect.height,
    viewportHeight: window.innerHeight,
  };
}
