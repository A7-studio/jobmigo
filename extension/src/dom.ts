/** Set a field the way a person's typing would, so React and similar forms notice. */
export function setText(
  el: HTMLInputElement | HTMLTextAreaElement,
  text: string,
): void {
  const proto =
    el instanceof el.ownerDocument.defaultView!.HTMLTextAreaElement
      ? el.ownerDocument.defaultView!.HTMLTextAreaElement.prototype
      : el.ownerDocument.defaultView!.HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
  el.focus()
  if (setter) setter.call(el, text)
  else el.value = text
  el.dispatchEvent(new Event('input', { bubbles: true }))
  el.dispatchEvent(new Event('change', { bubbles: true }))
}

export const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms))

/** Poll until `find` returns something, or give up after `timeoutMs`. */
export async function waitFor<T>(
  find: () => T | null | undefined,
  timeoutMs = 1500,
  stepMs = 25,
): Promise<T | null> {
  const end = Date.now() + timeoutMs
  for (;;) {
    const found = find()
    if (found) return found
    if (Date.now() >= end) return null
    await sleep(stepMs)
  }
}

/** The text of a node without its decorative parts (the required asterisk). */
export function visibleText(node: Element): string {
  const copy = node.cloneNode(true) as Element
  copy.querySelectorAll('[aria-hidden="true"], style, script').forEach((n) => {
    n.remove()
  })
  return (copy.textContent ?? '')
    .replace(/[✱*]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}
