import { forwardRef, type ClipboardEvent, type InputHTMLAttributes } from 'react';
import {
  formatPriceValueForAutoInput,
  parseAutoDecimalPriceTyping,
  parsePastedEuroPrice,
} from '../../shared/logic';

export interface EuroPriceInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type' | 'inputMode'> {
  value?: number | null;
  onValueChange: (amount: number) => void;
}

/**
 * Global Euro price input with automatic Italian comma insertion (cents-first POS entry):
 * Typing digits without pressing comma shifts automatically into decimal euros:
 * "5" -> "0,05", "50" -> "0,50", "500" -> "5,00", "1250" -> "12,50".
 * Pressing comma/dot is ignored smoothly and pasting formatted amounts ("49,5", "89.90") works cleanly.
 */
export const EuroPriceInput = forwardRef<HTMLInputElement, EuroPriceInputProps>(
  function EuroPriceInput(
    { value, onValueChange, placeholder = '0,00', onPaste, onFocus, ...rest },
    ref
  ) {
    const displayValue = formatPriceValueForAutoInput(value);

    const handleChange = (raw: string, inputEl: HTMLInputElement) => {
      const { formatted, amount } = parseAutoDecimalPriceTyping(raw);
      onValueChange(amount);
      requestAnimationFrame(() => {
        try {
          if (document.activeElement === inputEl) {
            const len = formatted.length;
            inputEl.setSelectionRange(len, len);
          }
        } catch {
          // Ignore selection errors on unsupported environments
        }
      });
    };

    const handlePaste = (e: ClipboardEvent<HTMLInputElement>) => {
      onPaste?.(e);
      if (e.defaultPrevented) return;
      const pasted = e.clipboardData?.getData('text') ?? '';
      if (!pasted) return;
      e.preventDefault();
      const { formatted, amount } = parsePastedEuroPrice(pasted);
      onValueChange(amount);
      const inputEl = e.currentTarget;
      requestAnimationFrame(() => {
        try {
          if (document.activeElement === inputEl) {
            const len = formatted.length;
            inputEl.setSelectionRange(len, len);
          }
        } catch {
          // Ignore selection errors
        }
      });
    };

    return (
      <input
        {...rest}
        ref={ref}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        data-preserve-case="true"
        data-price-input="true"
        value={displayValue}
        placeholder={placeholder}
        onFocus={(e) => {
          onFocus?.(e);
          const inputEl = e.currentTarget;
          requestAnimationFrame(() => {
            try {
              const len = inputEl.value.length;
              inputEl.setSelectionRange(len, len);
            } catch {
              // Ignore selection errors
            }
          });
        }}
        onPaste={handlePaste}
        onChange={(e) => handleChange(e.target.value, e.currentTarget)}
      />
    );
  }
);
