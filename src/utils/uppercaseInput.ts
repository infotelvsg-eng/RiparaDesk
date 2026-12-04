import { toSentenceCaseText } from '../../shared/logic';

const SENTENCE_CASE_INPUT_TYPES = new Set(['', 'text', 'search', 'tel']);
const LOWERCASE_INPUT_TYPES = new Set(['email']);
const SELECTION_SUPPORTED_TYPES = new Set(['', 'text', 'search', 'tel', 'url']);

export type InputCaseMode = 'sentence' | 'lower';

export { toSentenceCaseText };

export function toLowercaseText(value: string): string {
  return value.toLocaleLowerCase('it-IT');
}

export function getElementCaseMode(target: EventTarget | null): InputCaseMode | null {
  if (!target || typeof target !== 'object') return null;

  if (target instanceof HTMLTextAreaElement) {
    if (target.readOnly || target.disabled) return null;
    if (target.dataset.preserveCase === 'true') return null;
    return 'sentence';
  }

  if (target instanceof HTMLInputElement) {
    if (target.readOnly || target.disabled) return null;
    if (target.dataset.preserveCase === 'true' || target.dataset.priceInput === 'true') return null;
    const type = (target.getAttribute('type') || 'text').trim().toLowerCase();
    if (LOWERCASE_INPUT_TYPES.has(type)) return 'lower';
    if (SENTENCE_CASE_INPUT_TYPES.has(type)) return 'sentence';
    return null;
  }

  return null;
}

function canUseSelectionRange(el: HTMLInputElement | HTMLTextAreaElement): boolean {
  if (el instanceof HTMLTextAreaElement) return true;
  const type = (el.getAttribute('type') || 'text').trim().toLowerCase();
  return SELECTION_SUPPORTED_TYPES.has(type);
}

function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto =
    el instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
  if (descriptor?.set) {
    descriptor.set.call(el, value);
  } else {
    el.value = value;
  }
}

export function applyCaseRuleToElement(
  el: HTMLInputElement | HTMLTextAreaElement,
  mode: InputCaseMode
): boolean {
  const current = el.value;
  const converted = mode === 'lower' ? toLowercaseText(current) : toSentenceCaseText(current);
  if (converted === current) return false;

  let start: number | null = null;
  let end: number | null = null;
  const supportsSelection = canUseSelectionRange(el);

  if (supportsSelection) {
    try {
      start = el.selectionStart;
      end = el.selectionEnd;
    } catch {
      start = null;
      end = null;
    }
  }

  // Use native prototype setter so React's internal _valueTracker keeps the
  // previous value and reliably dispatches onChange with the converted string.
  setNativeValue(el, converted);

  if (supportsSelection && start !== null && end !== null) {
    try {
      const clampedStart = Math.min(start, converted.length);
      const clampedEnd = Math.min(end, converted.length);
      el.setSelectionRange(clampedStart, clampedEnd);
    } catch {
      // Ignore browsers/types where restoring selection is unsupported
    }
  }

  return true;
}

/**
 * Installs a document-level capture interceptor:
 * - Email fields (type="email") always convert typed/pasted text to lowercase.
 * - Text-entry inputs and textareas automatically capitalize the first letter
 *   and the first letter after each period '.', while allowing manual uppercase anywhere.
 * - Password fields, non-text inputs, URLs, and data-preserve-case="true" inputs are untouched.
 */
export function installGlobalSentenceCaseRule(): () => void {
  const handleInput = (event: Event) => {
    if ((event as InputEvent).isComposing) return;
    const mode = getElementCaseMode(event.target);
    if (!mode) return;
    applyCaseRuleToElement(event.target as HTMLInputElement | HTMLTextAreaElement, mode);
  };

  const handleCompositionEnd = (event: Event) => {
    const mode = getElementCaseMode(event.target);
    if (!mode) return;
    const target = event.target as HTMLInputElement | HTMLTextAreaElement;
    const changed = applyCaseRuleToElement(target, mode);
    if (changed) {
      target.dispatchEvent(new Event('input', { bubbles: true }));
    }
  };

  document.addEventListener('input', handleInput, true);
  document.addEventListener('compositionend', handleCompositionEnd, true);

  return () => {
    document.removeEventListener('input', handleInput, true);
    document.removeEventListener('compositionend', handleCompositionEnd, true);
  };
}

// Backward-compatible alias
export const installGlobalUppercaseRule = installGlobalSentenceCaseRule;

