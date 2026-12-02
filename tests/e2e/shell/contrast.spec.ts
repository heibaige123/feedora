import { expect, test } from '@playwright/test';

/* eslint-disable unicorn/consistent-function-scoping -- functions passed to page.evaluate are serialized into the browser; module-scope references are undefined there */

import { baseFixtures } from '../support/fixtures';
import { openApp } from '../support/harness';

interface Reading {
  label: string;
  color: string;
  background: string;
  ratio: number;
}

function measure(page: Parameters<typeof openApp>[0], selector: string): Promise<Reading> {
  return page.evaluate((sel) => {
    type Rgba = [number, number, number, number];
    const element = document.querySelector(sel);
    if (!element) throw new Error(`missing element ${sel}`);

    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('could not get a 2d context');

    const sample = (fill: string, below: string): Uint8ClampedArray => {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = below;
      context.fillRect(0, 0, 1, 1);
      context.fillStyle = fill;
      context.fillRect(0, 0, 1, 1);
      return context.getImageData(0, 0, 1, 1).data;
    };

    const toRgba = (value: string): Rgba => {
      const overWhite = sample(value, '#ffffff');
      const overBlack = sample(value, '#000000');
      const alpha = 1 - (overWhite[0]! - overBlack[0]!) / 255;
      if (alpha <= 0.001) return [0, 0, 0, 0];
      const channel = (index: number): number => Math.round(overBlack[index]! / alpha);
      return [channel(0), channel(1), channel(2), alpha];
    };

    const over = (src: Rgba, dst: Rgba): Rgba => [
      Math.round(src[0] * src[3] + dst[0] * (1 - src[3])),
      Math.round(src[1] * src[3] + dst[1] * (1 - src[3])),
      Math.round(src[2] * src[3] + dst[2] * (1 - src[3])),
      1,
    ];

    const root = document.documentElement;
    const chain: Element[] = [];
    for (let node: Element | null = element; node; node = node.parentElement) chain.push(node);

    let background: Rgba = toRgba(getComputedStyle(root).backgroundColor);
    if (background[3] === 0) background = [255, 255, 255, 1];
    for (const node of chain.toReversed()) {
      const value = getComputedStyle(node).backgroundColor;
      const layer = toRgba(value);
      if (layer[3] > 0) background = over(layer, background);
    }

    const color = toRgba(getComputedStyle(element).color);
    const foreground = over(color, background);

    const channel = (value: number): number => {
      const c = value / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    const luminance = (rgba: Rgba): number =>
      0.2126 * channel(rgba[0]) + 0.7152 * channel(rgba[1]) + 0.0722 * channel(rgba[2]);

    const foregroundLuminance = luminance(foreground);
    const backgroundLuminance = luminance(background);
    const show = (rgba: Rgba): string => `rgb(${rgba[0]}, ${rgba[1]}, ${rgba[2]})`;

    return {
      label: element.textContent.trim().slice(0, 20),
      color: show(foreground),
      background: show(background),
      ratio: Number(
        (
          (Math.max(foregroundLuminance, backgroundLuminance) + 0.05) /
          (Math.min(foregroundLuminance, backgroundLuminance) + 0.05)
        ).toFixed(2),
      ),
    };
  }, selector);
}

test('selected settings nav item keeps AA contrast on the tinted background', async ({ page }) => {
  await openApp(page, baseFixtures);
  await page.keyboard.press('Meta+Comma');

  const reading = await measure(page, '[role="dialog"] nav [aria-current="page"]');
  expect(
    reading.ratio,
    `${reading.label}: ${reading.color} on ${reading.background}`,
  ).toBeGreaterThanOrEqual(4.5);
});

test('selected list row metadata passes AA on the tinted background', async ({ page }) => {
  await openApp(page, baseFixtures);
  await page.getByRole('button', { name: /First post/ }).click();

  const reading = await measure(page, '[aria-current="true"] p.text-muted-foreground');
  expect(
    reading.ratio,
    `${reading.label}: ${reading.color} on ${reading.background}`,
  ).toBeGreaterThanOrEqual(4.5);
});

test('the same spot still passes AA in dark mode', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('feedora.preferences.v1', JSON.stringify({ theme: 'dark' }));
  });
  await openApp(page, baseFixtures);
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.keyboard.press('Meta+Comma');

  const reading = await measure(page, '[role="dialog"] nav [aria-current="page"]');
  expect(
    reading.ratio,
    `${reading.label}: ${reading.color} on ${reading.background}`,
  ).toBeGreaterThanOrEqual(4.5);
});
