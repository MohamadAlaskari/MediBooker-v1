/**
 * A page with unsaved changes asks before it goes (M01). It asks itself about everything this app
 * can hold up: a link in this tab, another language. The browser asks only about what is its own,
 * to close, to reload or to go back, because no timer of a page runs while that question stands, and
 * so neither does the automatic sign-out (security review of M01). The end of a sign-in never waits
 * for an answer: on a shared computer nobody may find what the person before had open
 * (health-data-security §7), so every such way out goes through `leaveForGood`.
 */
type Go = () => void;
type Question = (go: Go) => void;

let isLeaving = false;
let question: Question | undefined;

/** Goes, whatever is unsaved on this page. */
export function leaveForGood(go: Go): void {
  isLeaving = true;
  go();
}

/** Goes, or lets a page with unsaved changes ask first. */
export function leavePage(go: Go): void {
  if (question === undefined) go();
  else question(go);
}

/** The page of the web a press on a link opens in this tab, if any. */
function pageOpenedBy(press: MouseEvent): string | undefined {
  const isPlain = !(press.ctrlKey || press.metaKey || press.shiftKey || press.altKey);
  if (press.defaultPrevented || press.button !== 0 || !isPlain) return undefined;
  const link =
    press.target instanceof Element ? press.target.closest<HTMLAnchorElement>('a[href]') : null;
  if (link === null || (link.target !== '' && link.target !== '_self')) return undefined;
  // A mail program, or a place on this page: the page stays.
  const [here = ''] = window.location.href.split('#');
  const isPlace = link.hash !== '' && link.href.startsWith(`${here}#`);
  return link.protocol.startsWith('http') && !isPlace ? link.href : undefined;
}

/** From now on every way off this page asks first; the answer ends that. */
export function askBeforeLeaving(ask: Question): () => void {
  const onPress = (press: MouseEvent): void => {
    const page = pageOpenedBy(press);
    if (page === undefined) return;
    press.preventDefault();
    ask(() => {
      window.location.assign(page);
    });
  };
  const onUnload = (event: BeforeUnloadEvent): void => {
    if (!isLeaving) event.preventDefault();
  };
  question = ask;
  // Before a link's own code sees the press: that leaves a prevented one alone.
  window.addEventListener('click', onPress, { capture: true });
  window.addEventListener('beforeunload', onUnload);
  return () => {
    question = undefined;
    window.removeEventListener('click', onPress, { capture: true });
    window.removeEventListener('beforeunload', onUnload);
  };
}
