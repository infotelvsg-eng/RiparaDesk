import { useEffect, useRef, useState } from 'react';
import { ShieldAlert, X } from 'lucide-react';
import {
  BLOCKED_CHAR_EVENT_NAME,
  type BlockedCharEventDetail,
} from '../utils/uppercaseInput';

export function BlockedCharacterToast() {
  const [blockedChars, setBlockedChars] = useState<string[]>([]);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    const handleBlocked = (event: Event) => {
      const detail = (event as CustomEvent<BlockedCharEventDetail>).detail;
      const chars = Array.isArray(detail?.blockedChars) ? detail.blockedChars.filter(Boolean) : [];
      if (chars.length === 0) return;

      setBlockedChars(chars);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => {
        setBlockedChars([]);
        timerRef.current = null;
      }, 4200);
    };

    window.addEventListener(BLOCKED_CHAR_EVENT_NAME, handleBlocked);
    return () => {
      window.removeEventListener(BLOCKED_CHAR_EVENT_NAME, handleBlocked);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  if (blockedChars.length === 0) return null;

  const formatted = blockedChars.slice(0, 6).join(' ');
  const isPlural = blockedChars.length > 1;

  return (
    <div
      data-testid="blocked-char-toast"
      role="status"
      aria-live="polite"
      className="fixed bottom-4 right-4 z-[70] flex max-w-md items-start gap-2.5 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/95 px-4 py-3 text-xs text-amber-950 dark:text-amber-100 shadow-lg no-print"
    >
      <ShieldAlert
        className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
        aria-hidden="true"
      />
      <div className="min-w-0 flex-1">
        <p className="font-bold">
          {isPlural ? 'Caratteri non ammessi bloccati' : 'Carattere non ammesso bloccato'} (
          <span className="font-mono">{formatted}</span>)
        </p>
        <p className="mt-0.5 leading-snug text-amber-900/90 dark:text-amber-200/90">
          Rimosso automaticamente per evitare errori di lettura/scrittura del database o crash della
          scheda.
        </p>
      </div>
      <button
        type="button"
        onClick={() => setBlockedChars([])}
        aria-label="Chiudi avviso caratteri bloccati"
        className="rounded-md p-1 text-amber-700 hover:bg-amber-200/60 dark:text-amber-300 dark:hover:bg-amber-900/60"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}
