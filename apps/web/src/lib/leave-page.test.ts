import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as LeavePage from './leave-page';

const HERE = 'https://al-noor.example/en/dashboard/settings';

/** What the code reads of a link in a document. */
class FakeLink {
  readonly href: string;
  readonly hash: string;
  readonly protocol: string;
  readonly target: string;

  constructor(href: string, target = '') {
    const url = new URL(href, HERE);
    this.href = url.href;
    this.hash = url.hash;
    this.protocol = url.protocol;
    this.target = target;
  }

  closest(): this {
    return this;
  }
}

/** A page: a document has its own copy of the module. */
async function newPage(): Promise<typeof LeavePage> {
  vi.resetModules();
  return import('./leave-page');
}

/** Whether the browser would ask before the page goes. */
function isAskedByBrowser(): boolean {
  return !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
}

/** A press on what is at the target, and whether the page held it up. */
function isHeldUp(target: unknown, press: Partial<MouseEvent> = {}): boolean {
  const event = Object.assign(new Event('click', { cancelable: true }), { button: 0, ...press });
  Object.defineProperty(event, 'target', { value: target });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

describe('leaving a page with unsaved changes (M01)', () => {
  const assign = vi.fn();

  beforeEach(() => {
    assign.mockReset();
    const location = { href: HERE, assign };
    vi.stubGlobal('window', Object.assign(new EventTarget(), { location }));
    vi.stubGlobal('Element', FakeLink);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('asks about a link, and goes with the answer', async () => {
    const { askBeforeLeaving } = await newPage();
    const today = new FakeLink('/en/dashboard');
    expect(isHeldUp(today)).toBe(false);
    const ask = vi.fn<(go: () => void) => void>();
    const stop = askBeforeLeaving(ask);
    expect(isHeldUp(today)).toBe(true);
    expect(assign).not.toHaveBeenCalled();
    ask.mock.calls[0]?.[0]();
    expect(assign).toHaveBeenCalledWith('https://al-noor.example/en/dashboard');
    stop();
    expect(isHeldUp(today)).toBe(false);
  });

  it.each([
    ['opens a tab of its own', new FakeLink('/en', '_blank'), {}],
    ['is opened in a new tab by a key', new FakeLink('/en/dashboard'), { ctrlKey: true }],
    ['opens a mail program', new FakeLink('mailto:info@al-noor.example'), {}],
    ['leads to a place on this page', new FakeLink('#main'), {}],
    ['is no link', {}, {}],
  ])('stays silent about a press on what %s', async (_what, target, press) => {
    const { askBeforeLeaving } = await newPage();
    const ask = vi.fn();
    askBeforeLeaving(ask);
    expect(isHeldUp(target, press)).toBe(false);
    expect(ask).not.toHaveBeenCalled();
  });

  it('asks about the ways off a page that are no link, or goes at once', async () => {
    const { askBeforeLeaving, leavePage } = await newPage();
    const go = vi.fn();
    leavePage(go);
    expect(go).toHaveBeenCalledOnce();
    const ask = vi.fn();
    const stop = askBeforeLeaving(ask);
    leavePage(go);
    expect(go).toHaveBeenCalledOnce();
    expect(ask).toHaveBeenCalledWith(go);
    stop();
    leavePage(go);
    expect(go).toHaveBeenCalledTimes(2);
  });

  it('leaves to the browser what is its own, until the changes are saved or gone', async () => {
    const { askBeforeLeaving } = await newPage();
    expect(isAskedByBrowser()).toBe(false);
    const stop = askBeforeLeaving(vi.fn());
    expect(isAskedByBrowser()).toBe(true);
    stop();
    expect(isAskedByBrowser()).toBe(false);
  });

  it('never holds up the end of a sign-in', async () => {
    const { askBeforeLeaving, leaveForGood } = await newPage();
    const ask = vi.fn();
    askBeforeLeaving(ask);
    const go = vi.fn(() => {
      expect(isAskedByBrowser()).toBe(false);
    });
    leaveForGood(go);
    expect(go).toHaveBeenCalledOnce();
    expect(ask).not.toHaveBeenCalled();
  });
});
