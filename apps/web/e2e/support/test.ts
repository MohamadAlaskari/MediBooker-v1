import AxeBuilder from '@axe-core/playwright';
import { test as base, expect, type Page } from '@playwright/test';
import { differencesFromContract } from './contract';
import { API_STUB_PORT, GERMAN_API_STUB_PORT, GERMAN_WEB_PORT } from './ports';

/** The widths of 06 §1: a desktop and a phone. */
const WIDTHS = [1440, 390];
const HEIGHT = 844;

/** What is moving now, also a colour between two states, is not what a page is judged by. */
async function settled(page: Page): Promise<void> {
  await page.evaluate(() =>
    Promise.allSettled(
      document
        .getAnimations()
        .filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity)
        .map((animation) => animation.finished),
    ),
  );
  // GSAP moves an element by its own style, which the document counts as no animation (ADR 0008).
  // It notices a section that came into view, or a window of another size, only a moment later. So
  // what stands high enough in the window to show (reveal.tsx) has to be there completely; what
  // waits further down stays as it is, and the end is that nothing changes any more.
  await page.evaluate(async () => {
    const moving = (): HTMLElement[] =>
      Array.from(document.querySelectorAll<HTMLElement>('[style*="opacity"]')).filter(
        (element) => element.style.opacity !== '' && element.getClientRects().length > 0,
      );
    const shown = (): string =>
      moving()
        .map(({ style }) => style.opacity)
        .join();
    const isDue = (element: HTMLElement): boolean => {
      const { transform } = getComputedStyle(element);
      const moved = transform === 'none' ? 0 : new DOMMatrix(transform).m42;
      const top = element.getBoundingClientRect().top - moved;
      return Number(element.style.opacity) < 1 && top < window.innerHeight * 0.9;
    };
    const latest = performance.now() + 2000;
    const twoFrames = (): Promise<void> =>
      new Promise((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            resolve();
          });
        });
      });
    let before: string;
    do {
      before = shown();
      await twoFrames();
    } while (before !== shown() || (moving().some(isDue) && performance.now() < latest));
  });
}

/**
 * Fails on a serious or critical violation of the page as it stands now, and notes what is less than
 * that on the test (annotations of the report). React Aria's announcer stays out: what it announced
 * stays in it for seven seconds, labelled by a button that may have gone by then, and it is no part of
 * what anyone reads on a page. `except` names a rule that does not fit a state; its caller says why.
 */
export async function expectAccessible(
  page: Page,
  state = 'the end of the test',
  except: readonly string[] = [],
): Promise<void> {
  await settled(page);
  const { violations } = await new AxeBuilder({ page })
    .exclude('[data-live-announcer]')
    .disableRules([...except])
    .analyze();
  const blocking = violations.filter(({ impact }) => impact === 'serious' || impact === 'critical');
  const described = blocking.map(
    ({ id, nodes }) => `${id}: ${nodes.map(({ target }) => target.join(' ')).join(', ')}`,
  );
  expect(described, state).toEqual([]);
  for (const { id, impact, nodes } of violations) {
    if (!blocking.some((one) => one.id === id)) {
      base.info().annotations.push({
        type: `axe ${impact ?? 'unknown'}`,
        description: `${state}: ${id}: ${nodes.map(({ target }) => target.join(' ')).join(', ')}`,
      });
    }
  }
}

/**
 * The page fits the window's width: only a box of its own scrolls sideways (06 §1). Something
 * absolutely positioned inside a scrolling box that is no containing block, such as an sr-only text
 * in a table, escapes it and widens the page, which axe does not see.
 */
async function expectNoSidewaysScrolling(page: Page, state: string): Promise<void> {
  const { scrollWidth, clientWidth, outside } = await page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    // What reaches past the window, positioned elements first: the likely cause, for the message.
    const found: { readonly placed: boolean; readonly name: string }[] = [];
    for (const element of document.querySelectorAll('body *')) {
      const box = element.getBoundingClientRect();
      if (box.width === 0 || (box.left >= -1 && box.right <= width + 1)) continue;
      const { position } = getComputedStyle(element);
      const classes = (element.getAttribute('class') ?? '').slice(0, 60);
      found.push({
        placed: position === 'absolute' || position === 'fixed',
        name: `${position} ${element.tagName.toLowerCase()}.${classes} [${String(Math.round(box.left))}..${String(Math.round(box.right))}]`,
      });
    }
    return {
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: width,
      outside: found
        .toSorted((a, b) => Number(b.placed) - Number(a.placed))
        .slice(0, 4)
        .map(({ name }) => name),
    };
  });
  expect(
    scrollWidth,
    `${state}: the page scrolls sideways; past the window: ${outside.join('; ')}`,
  ).toBeLessThanOrEqual(clientWidth);
}

/** The same at both widths of 06 §1, and back to the width the test had. */
export async function expectAccessibleAtBothWidths(
  page: Page,
  state: string,
  except: readonly string[] = [],
): Promise<void> {
  const before = page.viewportSize();
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: HEIGHT });
    await expectAccessible(page, `${state} at ${String(width)} px`, except);
    await expectNoSidewaysScrolling(page, `${state} at ${String(width)} px`);
  }
  if (before !== null) await page.setViewportSize(before);
}

/**
 * Every test also fails on a Content-Security-Policy violation, on a request or an answer of the stub
 * that the contract does not know, and, after it ran, on a serious or critical accessibility violation
 * of the page it left open (03 §14).
 */
export const test = base.extend<{ pageChecks: undefined }>({
  pageChecks: [
    async ({ page, context, javaScriptEnabled }, use) => {
      const differences: string[] = [];
      // What the proxy does in production: the browser asks its own origin, and the API answers.
      // For the whole context, because some tests open a second tab.
      await context.route('**/api/v1/**', async (route) => {
        const request = route.request();
        const { pathname, port, search } = new URL(request.url());
        const stub = port === String(GERMAN_WEB_PORT) ? GERMAN_API_STUB_PORT : API_STUB_PORT;
        const url = `http://127.0.0.1:${String(stub)}${pathname}${search}`;
        // The browser adds its cookies later than a route sees the request.
        const cookies = await context.cookies(request.url());
        const cookie = cookies.map(({ name, value }) => `${name}=${value}`).join('; ');
        const headers = { ...request.headers(), cookie };
        const answer = await route.fetch({ url, headers }).catch(() => undefined);
        // The stub destroyed the socket: an answer that got lost on its way.
        if (answer === undefined) {
          await route.abort('connectionreset');
          return;
        }
        differences.push(
          ...differencesFromContract(request, {
            status: answer.status(),
            type: answer.headers()['content-type'],
            text: await answer.text(),
          }),
        );
        await route.fulfill({ response: answer });
      });
      const violations: string[] = [];
      page.on('console', (message) => {
        if (message.text().includes('Content Security Policy')) violations.push(message.text());
      });
      await use(undefined);
      expect(violations).toEqual([]);
      expect(differences).toEqual([]);
      // Axe runs in the page, so it needs JavaScript.
      if (page.url() === 'about:blank' || !javaScriptEnabled) return;
      await expectAccessible(page);
    },
    { auto: true },
  ],
});

export { expect } from '@playwright/test';

/**
 * The language switch (Figma Language Switch, 2026-12-01): its button names the code it shows, and its
 * menu each language by itself and its code ("English EN").
 */
export function languageSwitch(page: Page) {
  return page.getByRole('button', { name: /^(?:AR|DE|EN) – / });
}

/** The practice's colour as the page uses it, wherever in the head its stylesheet stands. */
export function brandOf(page: Page): Promise<string> {
  return page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--brand-600').trim(),
  );
}

/** Chooses a language in the switch's menu: a full load of the same page in that language. */
export async function chooseLanguage(page: Page, code: string): Promise<void> {
  await languageSwitch(page).first().click();
  await page.getByRole('menuitemradio', { name: new RegExp(` ${code.toUpperCase()}$`) }).click();
}
