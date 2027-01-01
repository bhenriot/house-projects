import type { CDPSession, Page } from '@playwright/test';

/** Real touches, through the browser's own input. Chromium only. */
export async function finger(page: Page) {
  const cdp: CDPSession = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel', points: { x: number; y: number }[]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map((p, id) => ({ ...p, id })) });
  let at = { x: 0, y: 0 };
  return {
    down: (x: number, y: number) => send('touchStart', [(at = { x, y })]),
    /** In steps, as a finger does. */
    async move(x: number, y: number, steps = 8, pause = 16) {
      const from = at;
      for (let i = 1; i <= steps; i++) {
        at = { x: from.x + ((x - from.x) * i) / steps, y: from.y + ((y - from.y) * i) / steps };
        await send('touchMove', [at]);
        await page.waitForTimeout(pause);
      }
    },
    second: (x: number, y: number) => send('touchStart', [at, { x, y }]),
    up: () => send('touchEnd', []),
    cancel: () => send('touchCancel', []),
  };
}

export async function middle(page: Page, selector: string, nth = 0) {
  const box = await page.locator(selector).nth(nth).boundingBox();
  if (!box) throw new Error(`${selector} ${nth} isn't on screen`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}
