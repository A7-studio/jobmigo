import { answerFor } from '../answers'
import { setText, visibleText, waitFor } from '../dom'
import type { FillData, FillReport } from '../types'

/** The hosts the extension runs on for Greenhouse. Mirrored in manifest.json. */
export const GREENHOUSE_HOSTS = [
  'boards.greenhouse.io',
  'job-boards.greenhouse.io',
  'job-boards.eu.greenhouse.io',
] as const

export const isGreenhouseHost = (host: string) =>
  (GREENHOUSE_HOSTS as readonly string[]).includes(host)

export type Control = {
  el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
  kind: 'text' | 'combobox' | 'select' | 'file' | 'other'
  label: string
  required: boolean
}

export function findForm(doc: Document): HTMLFormElement | null {
  return doc.querySelector<HTMLFormElement>(
    'form#application-form, form#application_form',
  )
}

/** The label a person sees for this control, or an empty string. */
function labelOf(el: Element, doc: Document): string {
  const id = el.getAttribute('id')
  if (id) {
    // Not a selector: ids can hold characters a selector would need escaped.
    const own = Array.from(doc.getElementsByTagName('label')).find(
      (label) => label.htmlFor === id,
    )
    if (own) return visibleText(own)
  }
  const by = el.getAttribute('aria-labelledby')
  if (by) {
    const text = by
      .split(/\s+/)
      .map((ref) => doc.getElementById(ref))
      .filter((n): n is HTMLElement => n !== null)
      .map(visibleText)
      .join(' ')
    if (text) return text
  }
  const wrapping = el.closest('label')
  if (wrapping) return visibleText(wrapping)
  return el.getAttribute('aria-label')?.trim() ?? ''
}

/** Every control on the form a person could fill, in page order. */
export function scan(doc: Document): Control[] {
  const form = findForm(doc)
  if (!form) return []
  const found: Control[] = []
  for (const el of form.querySelectorAll<
    HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
  >('input, textarea, select')) {
    const type = el instanceof HTMLInputElement ? el.type : ''
    if (['hidden', 'submit', 'button', 'checkbox', 'radio'].includes(type)) {
      continue
    }
    const combobox = el.getAttribute('role') === 'combobox'
    // react-select keeps an invisible "required" proxy next to each dropdown.
    if (!combobox && el.getAttribute('aria-hidden') === 'true') continue
    if (!combobox && el.getAttribute('tabindex') === '-1' && type !== 'file') {
      continue
    }
    const kind: Control['kind'] =
      type === 'file'
        ? 'file'
        : combobox
          ? 'combobox'
          : el instanceof HTMLSelectElement
            ? 'select'
            : 'text'
    const label = labelOf(el, doc)
    if (!label) continue
    found.push({
      el,
      kind,
      label,
      required:
        el.getAttribute('aria-required') === 'true' ||
        (el as HTMLInputElement).required === true,
    })
  }
  return found
}

const same = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase()

/** The option that best matches: the exact text, then one starting with it, then containing it. */
export function bestOption<T extends { text: string }>(
  options: T[],
  wanted: string,
): T | null {
  return (
    options.find((o) => same(o.text, wanted)) ??
    options.find((o) =>
      o.text.toLowerCase().startsWith(wanted.toLowerCase()),
    ) ??
    options.find((o) => o.text.toLowerCase().includes(wanted.toLowerCase())) ??
    null
  )
}

const OPTION = '[role="option"]'

/** Choose an option in a react-select style dropdown by typing and clicking, as a person would. */
async function pickCombobox(
  input: HTMLInputElement,
  wanted: string,
): Promise<'ok' | 'no_match'> {
  const doc = input.ownerDocument
  input.focus()
  input.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }),
  )
  setText(input, wanted)
  const shown = await waitFor(() => {
    const list = Array.from(doc.querySelectorAll<HTMLElement>(OPTION))
    return list.length > 0 ? list : null
  })
  const option = shown
    ? bestOption(
        shown.map((node) => ({ node, text: visibleText(node) })),
        wanted,
      )
    : null
  if (!option) {
    setText(input, '')
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    )
    return 'no_match'
  }
  for (const type of ['mousedown', 'mouseup', 'click']) {
    option.node.dispatchEvent(new MouseEvent(type, { bubbles: true }))
  }
  return 'ok'
}

function pickSelect(el: HTMLSelectElement, wanted: string): boolean {
  const option = bestOption(
    Array.from(el.options).map((o) => ({ o, text: o.text })),
    wanted,
  )
  if (!option) return false
  el.value = option.o.value
  el.dispatchEvent(new Event('input', { bubbles: true }))
  el.dispatchEvent(new Event('change', { bubbles: true }))
  return true
}

const hasValue = (control: Control): boolean => {
  const { el } = control
  if (control.kind === 'combobox') {
    // The chosen value is shown beside the typing box, a few levels up, not inside it.
    let node = el.parentElement
    for (let depth = 0; node && depth < 4; depth++, node = node.parentElement) {
      if (
        node.querySelector('[class*="single-value"], [class*="singleValue"]')
      ) {
        return true
      }
    }
    return false
  }
  return (el as HTMLInputElement).value.trim() !== ''
}

/**
 * Fill what the saved details can answer. Every control ends up in the report, either
 * filled or skipped with the reason. Nothing is submitted, and nothing is overwritten.
 */
export async function fillForm(
  doc: Document,
  data: FillData,
): Promise<FillReport> {
  const report: FillReport = { filled: [], skipped: [] }
  for (const control of scan(doc)) {
    if (control.kind === 'file') continue
    const choice = control.kind === 'combobox' || control.kind === 'select'
    const answer = answerFor(control.label, data, choice)
    if (answer.kind === 'skip') {
      report.skipped.push({ label: control.label, reason: answer.reason })
      continue
    }
    if (hasValue(control)) {
      report.skipped.push({ label: control.label, reason: 'has_value' })
      continue
    }
    let result: 'ok' | 'no_match' | 'failed' = 'ok'
    try {
      if (control.kind === 'combobox') {
        result = await pickCombobox(
          control.el as HTMLInputElement,
          answer.value,
        )
      } else if (control.kind === 'select') {
        result = pickSelect(control.el as HTMLSelectElement, answer.value)
          ? 'ok'
          : 'no_match'
      } else {
        setText(control.el as HTMLInputElement, answer.value)
      }
    } catch {
      result = 'failed'
    }
    if (result === 'ok') {
      report.filled.push({ label: control.label, source: answer.source })
    } else {
      report.skipped.push({ label: control.label, reason: result })
    }
  }
  return report
}

/** Put a file into the form's resume (or cover letter) box, as if the person had chosen it. */
export function attachFile(
  doc: Document,
  field: 'resume' | 'cover_letter',
  file: File,
): boolean {
  const input = doc.querySelector<HTMLInputElement>(
    `form input[type="file"]#${field}`,
  )
  if (!input) return false
  const win = doc.defaultView
  if (win && 'DataTransfer' in win) {
    const transfer = new win.DataTransfer()
    transfer.items.add(file)
    input.files = transfer.files
  } else {
    Object.defineProperty(input, 'files', { value: [file], configurable: true })
  }
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
  return true
}
