import {
  inspectBlockedDatabaseCharacters,
  toSentenceCaseText,
  type SafeDatabaseTextOptions,
} from '../../shared/logic';

const SENTENCE_CASE_INPUT_TYPES = new Set(['', 'text', 'search', 'tel']);
const LOWERCASE_INPUT_TYPES = new Set(['email']);
const SANITIZE_TEXT_INPUT_TYPES = new Set(['', 'text', 'search', 'tel', 'email', 'url']);
const SELECTION_SUPPORTED_TYPES = new Set(['', 'text', 'search', 'tel', 'url']);

export const BLOCKED_CHAR_EVENT_NAME = 'riparasoft:blocked-char';

export interface BlockedCharEventDetail {
  blockedChars: string[];
}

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

function getElementSanitizeOptions(target: EventTarget | null): SafeDatabaseTextOptions | null {
  if (!target || typeof target !== 'object') return null;

  if (target instanceof HTMLTextAreaElement) {
    if (target.readOnly || target.disabled) return null;
    const inRepairForm = Boolean(target.closest('[data-repair-form="true"]'));
    return {
      multiline: true,
      strictTicketMode: inRepairForm && target.dataset.allowPathChars !== 'true',
      allowUnlockSymbols: target.dataset.allowUnlockSymbols === 'true',
      allowBraces: target.dataset.allowBraces === 'true',
    };
  }

  if (target instanceof HTMLInputElement) {
    if (target.readOnly || target.disabled) return null;
    const type = (target.getAttribute('type') || 'text').trim().toLowerCase();
    if (!SANITIZE_TEXT_INPUT_TYPES.has(type)) return null;
    const inRepairForm = Boolean(target.closest('[data-repair-form="true"]'));
    return {
      multiline: false,
      strictTicketMode: inRepairForm && target.dataset.allowPathChars !== 'true',
      allowUnlockSymbols: target.dataset.allowUnlockSymbols === 'true',
      allowBraces: target.dataset.allowBraces === 'true',
    };
  }

  return null;
}

function notifyBlockedCharacters(blockedChars: string[]): void {
  if (blockedChars.length === 0 || typeof window === 'undefined') return;
  try {
    window.dispatchEvent(
      new CustomEvent<BlockedCharEventDetail>(BLOCKED_CHAR_EVENT_NAME, {
        detail: { blockedChars },
      })
    );
  } catch {
    // Ignore event dispatch errors in restricted environments
  }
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

function applyValuePreservingCaret(
  el: HTMLInputElement | HTMLTextAreaElement,
  nextValue: string,
  sanitizeOpts?: SafeDatabaseTextOptions
): boolean {
  const current = el.value;
  if (nextValue === current) return false;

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

  let adjustedStart = start;
  let adjustedEnd = end;
  if (supportsSelection && start !== null && end !== null && sanitizeOpts) {
    const cleanPrefix = inspectBlockedDatabaseCharacters(
      current.slice(0, start),
      sanitizeOpts
    ).sanitized;
    const removedBeforeStart = Math.max(0, start - cleanPrefix.length);
    adjustedStart = Math.max(0, start - removedBeforeStart);
    adjustedEnd = Math.max(adjustedStart, end - removedBeforeStart);
  }

  // Use native prototype setter so React's internal _valueTracker keeps the
  // previous value and reliably dispatches onChange with the sanitized/converted string.
  setNativeValue(el, nextValue);

  if (supportsSelection && adjustedStart !== null && adjustedEnd !== null) {
    try {
      const clampedStart = Math.min(adjustedStart, nextValue.length);
      const clampedEnd = Math.min(adjustedEnd, nextValue.length);
      el.setSelectionRange(clampedStart, clampedEnd);
    } catch {
      // Ignore browsers/types where restoring selection is unsupported
    }
  }

  return true;
}

export function applyCaseRuleToElement(
  el: HTMLInputElement | HTMLTextAreaElement,
  mode: InputCaseMode
): boolean {
  const current = el.value;
  const converted = mode === 'lower' ? toLowercaseText(current) : toSentenceCaseText(current);
  return applyValuePreservingCaret(el, converted);
}

function applySanitizeAndCaseToElement(el: HTMLInputElement | HTMLTextAreaElement): boolean {
  const sanitizeOpts = getElementSanitizeOptions(el);
  const caseMode = getElementCaseMode(el);

  let next = el.value;
  if (sanitizeOpts) {
    const inspected = inspectBlockedDatabaseCharacters(next, sanitizeOpts);
    next = inspected.sanitized;
    if (inspected.hadBlockedChars) {
      notifyBlockedCharacters(inspected.blockedChars);
    }
  }

  if (caseMode) {
    next = caseMode === 'lower' ? toLowercaseText(next) : toSentenceCaseText(next);
  }

  return applyValuePreservingCaret(el, next, sanitizeOpts ?? undefined);
}

/**
 * Installs a document-level capture interceptor:
 * - Blocks characters that can cause crashes or read/write errors in the database/export files
 *   (NULL bytes, C0/C1 control chars, invalid UTF-16 surrogates, Bidi overrides, and inside
 *   repair ticket forms also `< > \ ` { } |`), notifying the user immediately.
 * - Email fields (type="email") always convert typed/pasted text to lowercase.
 * - Text-entry inputs and textareas automatically capitalize the first letter
 *   and the first letter after each period '.', while allowing manual uppercase anywhere.
 */
export function installGlobalSentenceCaseRule(): () => void {
  const handleBeforeInput = (event: Event) => {
    const inputEvent = event as InputEvent;
    if (inputEvent.isComposing) return;
    if (typeof inputEvent.data !== 'string' || inputEvent.data.length === 0) return;
    const sanitizeOpts = getElementSanitizeOptions(event.target);
    if (!sanitizeOpts) return;

    const inspected = inspectBlockedDatabaseCharacters(inputEvent.data, sanitizeOpts);
    if (inspected.hadBlockedChars && inspected.sanitized.length === 0) {
      // Block single disallowed keystroke before it ever reaches the DOM
      inputEvent.preventDefault();
      notifyBlockedCharacters(inspected.blockedChars);
    }
  };

  const handleInput = (event: Event) => {
    if ((event as InputEvent).isComposing) return;
    const target = event.target;
    if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return;
    applySanitizeAndCaseToElement(target);
  };

  const handleCompositionEnd = (event: Event) => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return;
    const changed = applySanitizeAndCaseToElement(target);
    if (changed) {
      target.dispatchEvent(new Event('input', { bubbles: true }));
    }
  };

  document.addEventListener('beforeinput', handleBeforeInput, true);
  document.addEventListener('input', handleInput, true);
  document.addEventListener('compositionend', handleCompositionEnd, true);

  return () => {
    document.removeEventListener('beforeinput', handleBeforeInput, true);
    document.removeEventListener('input', handleInput, true);
    document.removeEventListener('compositionend', handleCompositionEnd, true);
  };
}

// Backward-compatible alias
export const installGlobalUppercaseRule = installGlobalSentenceCaseRule;
