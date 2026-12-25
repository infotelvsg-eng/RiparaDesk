const ENTER_NAV_INPUT_TYPES = new Set([
  '',
  'text',
  'tel',
  'email',
  'number',
  'date',
  'time',
  'datetime-local',
  'month',
  'week',
  'url',
  'password',
]);

const NON_FIELD_INPUT_TYPES = new Set([
  'hidden',
  'submit',
  'button',
  'reset',
  'image',
  'file',
  'checkbox',
  'radio',
  'range',
  'color',
  'search',
]);

type NavigableField = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

function isEnterTriggerElement(target: EventTarget | null): target is HTMLInputElement | HTMLSelectElement {
  if (!target || typeof target !== 'object') return false;
  if (target instanceof HTMLTextAreaElement) return false;

  if (target instanceof HTMLSelectElement) {
    if (target.disabled) return false;
    if (target.dataset.enterSkip === 'true') return false;
    return true;
  }

  if (target instanceof HTMLInputElement) {
    if (target.disabled || target.readOnly) return false;
    if (target.dataset.enterSkip === 'true') return false;
    const type = (target.getAttribute('type') || 'text').trim().toLowerCase();
    return ENTER_NAV_INPUT_TYPES.has(type);
  }

  return false;
}

function isFocusableNavField(el: Element): el is NavigableField {
  if (
    !(
      el instanceof HTMLInputElement ||
      el instanceof HTMLSelectElement ||
      el instanceof HTMLTextAreaElement
    )
  ) {
    return false;
  }

  if (el.disabled) return false;
  if ((el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) && el.readOnly) {
    return false;
  }
  if (el.dataset.enterSkip === 'true') return false;
  if (el.tabIndex < 0) return false;

  if (el instanceof HTMLInputElement) {
    const type = (el.getAttribute('type') || 'text').trim().toLowerCase();
    if (NON_FIELD_INPUT_TYPES.has(type)) return false;
  }

  if (el.closest('[aria-hidden="true"], [hidden]')) return false;

  // Check element visibility in the layout
  if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
  }
  if (el.getClientRects().length === 0) return false;

  return true;
}

function resolveNavigationScope(target: HTMLElement): HTMLElement | null {
  const form = target.closest('form');
  if (form instanceof HTMLElement) return form;

  const repairForm = target.closest('[data-repair-form="true"]');
  if (repairForm instanceof HTMLElement) return repairForm;

  const dialog = target.closest('[role="dialog"]');
  if (dialog instanceof HTMLElement) return dialog;

  const explicitScope = target.closest('[data-enter-scope="true"]');
  if (explicitScope instanceof HTMLElement) return explicitScope;

  return null;
}

/**
 * Installs a document-level bubbling keydown handler so pressing Enter inside any
 * single-line form field (<input> or <select>) moves focus to the next editable field
 * in the same form/dialog (and Shift+Enter moves to the previous field).
 *
 * Respects existing component-specific Enter handlers:
 * - Runs in the bubbling phase, so if a component already handled Enter (e.g. autocomplete
 *   selection, QuickRepair required-field progression, RepairDetail acceptance Enter flow,
 *   GlobalSearchBar) and called `preventDefault()`, this handler does nothing.
 * - Leaves <textarea> untouched so Enter keeps inserting line breaks.
 * - On the last field inside a <form>, allows normal form submission on Enter.
 */
export function installGlobalEnterToNextFieldRule(): () => void {
  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.defaultPrevented) return;
    if (event.key !== 'Enter') return;
    if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;

    const target = event.target;
    if (!isEnterTriggerElement(target)) return;

    const scope = resolveNavigationScope(target);
    if (!scope) return;

    const candidates = Array.from(scope.querySelectorAll('input, select, textarea')).filter(
      isFocusableNavField
    );
    const currentIndex = candidates.indexOf(target);
    if (currentIndex === -1) return;

    const nextIndex = event.shiftKey ? currentIndex - 1 : currentIndex + 1;
    if (nextIndex < 0 || nextIndex >= candidates.length) {
      // On the last field of a <form>, allow native submit; outside a <form>, do nothing.
      return;
    }

    const nextField = candidates[nextIndex];
    event.preventDefault();
    nextField.focus();
    try {
      nextField.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    } catch {
      // Ignore environments without scrollIntoView options support
    }
  };

  document.addEventListener('keydown', handleKeyDown, false);
  return () => {
    document.removeEventListener('keydown', handleKeyDown, false);
  };
}
