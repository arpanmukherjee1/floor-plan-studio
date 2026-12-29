import { expect, type Page } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */

/** Invoke a window.__floorplan debug handler in the page and return its (awaited) result. */
export function call(page: Page, name: string, ...args: unknown[]): Promise<any> {
  return page.evaluate(
    ([n, a]) => (window as any).__floorplan.call(n as string, ...(a as unknown[])),
    [name, args] as const,
  );
}

export const getState = (page: Page) => call(page, 'getState');

export async function waitBootstrapped(page: Page): Promise<void> {
  await expect
    .poll(async () => {
      try {
        return (await getState(page)).bootstrapped;
      } catch {
        return false;
      }
    })
    .toBe(true);
}

/** Click a world coordinate on the 2D canvas, once it has drawn the last change: Konva finds what is clicked in its last drawing. */
export async function clickWorld(page: Page, x: number, z: number): Promise<void> {
  const c = (await call(page, 'worldToClient', x, z)) as { x: number; y: number };
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
  await page.mouse.click(c.x, c.y);
}

/** Reset to a clean project and center the view for deterministic clicks. */
export async function freshProject(page: Page): Promise<void> {
  await call(page, 'reset');
  await call(page, 'centerView');
}
