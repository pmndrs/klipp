const properties = ['touch-action', 'user-select', '-webkit-user-select', '-webkit-touch-callout'];

type Suppression = { count: number; values: string[] };

const suppressed = new WeakMap<HTMLElement, Suppression>();

/**
 * Turns off native touch scrolling, text selection and the long-press menu on `element`, which would fight a drag.
 * Returns a function that restores the inline styles from before the first of any overlapping calls.
 */
export function suppressNativeGestures(element: HTMLElement): () => void {
  let entry = suppressed.get(element);
  if (!entry) {
    entry = { count: 0, values: properties.map((name) => element.style.getPropertyValue(name)) };
    suppressed.set(element, entry);
    for (const name of properties) element.style.setProperty(name, 'none');
  }
  entry.count++;

  let restored = false;
  return () => {
    if (restored) return;
    restored = true;
    const current = suppressed.get(element)!;
    if (--current.count > 0) return;
    properties.forEach((name, i) => element.style.setProperty(name, current.values[i]));
    suppressed.delete(element);
  };
}
