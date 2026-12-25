import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Loader2 } from 'lucide-react';
import type { StatusConfig } from '../../shared/types';
import { StatusIcon } from '../utils/icons';

interface QuickStatusBadgeMenuProps {
  repairId: string;
  ticketNumber: string;
  currentStatusId: string;
  statuses: StatusConfig[];
  isOpen: boolean;
  isUpdating: boolean;
  disabled?: boolean;
  size?: 'xs' | 'sm' | 'md';
  allowReselect?: boolean;
  triggerTestId?: string;
  onToggleOpen: (repairId: string | null) => void;
  onSelectStatus: (status: StatusConfig) => void;
  fullWidth?: boolean;
}

interface MenuPosition {
  top: number;
  left: number;
  openUpward: boolean;
}

export function QuickStatusBadgeMenu({
  repairId,
  ticketNumber,
  currentStatusId,
  statuses,
  isOpen,
  isUpdating,
  disabled = false,
  size = 'sm',
  allowReselect = false,
  triggerTestId,
  onToggleOpen,
  onSelectStatus,
  fullWidth = false,
}: QuickStatusBadgeMenuProps) {
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [position, setPosition] = useState<MenuPosition | null>(null);

  const orderedStatuses = statuses.slice().sort((a, b) => a.order - b.order);
  const currentStatus =
    orderedStatuses.find((s) => s.id === currentStatusId) || orderedStatuses[0];
  const badgeColor = currentStatus?.color || '#2563EB';
  const badgeLabel = currentStatus?.label || currentStatusId;
  const isDisabled = isUpdating || disabled;

  useLayoutEffect(() => {
    if (!isOpen || !triggerRef.current) {
      setPosition(null);
      return;
    }

    const updatePosition = () => {
      const trigger = triggerRef.current;
      if (!trigger || trigger.getClientRects().length === 0) {
        setPosition(null);
        return;
      }
      const rect = trigger.getBoundingClientRect();
      const menuWidth = 228;
      const fallbackHeight = Math.min(orderedStatuses.length * 38 + 40, 320);
      const actualHeight = menuRef.current?.offsetHeight || fallbackHeight;
      const viewportHeight = window.innerHeight;
      const viewportWidth = window.innerWidth;

      const spaceBelow = viewportHeight - rect.bottom;
      const openUpward = spaceBelow < actualHeight && rect.top > actualHeight;
      const top = openUpward
        ? Math.max(8, rect.top - actualHeight - 6)
        : Math.min(viewportHeight - actualHeight - 8, rect.bottom + 6);

      const preferredLeft = rect.left;
      const left = Math.max(8, Math.min(viewportWidth - menuWidth - 8, preferredLeft));

      setPosition((prev) =>
        prev && prev.top === top && prev.left === left && prev.openUpward === openUpward
          ? prev
          : { top, left, openUpward }
      );
    };

    updatePosition();
    const rafId = requestAnimationFrame(updatePosition);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [isOpen, orderedStatuses.length]);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (
        target &&
        !triggerRef.current?.contains(target) &&
        !menuRef.current?.contains(target)
      ) {
        onToggleOpen(null);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onToggleOpen(null);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onToggleOpen]);

  return (
    <div className={fullWidth ? 'flex w-full items-center' : 'inline-flex max-w-full items-center'}>
      <button
        ref={triggerRef}
        type="button"
        data-testid={triggerTestId}
        disabled={isDisabled}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-label={`Stato riparazione per scheda ${ticketNumber}: ${badgeLabel}`}
        title="Clicca per cambiare stato"
        onClick={(e) => {
          e.stopPropagation();
          if (isDisabled) return;
          onToggleOpen(isOpen ? null : repairId);
        }}
        style={{
          borderColor: `${badgeColor}45`,
          backgroundColor: `${badgeColor}14`,
          color: badgeColor,
        }}
        className={`group inline-flex min-w-0 max-w-full items-center border font-semibold whitespace-nowrap transition-all hover:brightness-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50 ${
          size === 'md'
            ? 'h-8 gap-1.5 rounded-lg px-3 text-xs'
            : size === 'xs'
              ? fullWidth
                ? 'h-7 w-full justify-between gap-1 rounded-md px-1.5 text-[0.6875rem]'
                : 'h-7 gap-1 rounded-md px-1.5 text-[0.6875rem]'
              : fullWidth
                ? 'w-full justify-between gap-1.5 rounded-md px-2 py-1 text-xs'
                : 'h-7 gap-1.5 rounded-md px-2 text-xs'
        } ${isUpdating ? 'cursor-wait opacity-75' : isDisabled ? '' : 'cursor-pointer'} ${
          isOpen ? 'ring-2 ring-[var(--app-accent)]/40' : ''
        }`}
      >
        <span className="flex min-w-0 items-center gap-1">
          {isUpdating ? (
            <Loader2
              className={size === 'xs' ? 'h-3 w-3 shrink-0 animate-spin' : 'h-3.5 w-3.5 shrink-0 animate-spin'}
              aria-hidden="true"
            />
          ) : (
            <StatusIcon
              iconName={currentStatus?.icon || 'Clock'}
              className={size === 'md' ? 'h-3.5 w-3.5 shrink-0' : 'h-3 w-3 shrink-0'}
            />
          )}
          <span className="truncate">{badgeLabel}</span>
        </span>
        <ChevronDown
          className={`${size === 'md' ? 'h-3.5 w-3.5' : size === 'xs' ? 'h-2.5 w-2.5' : 'h-3 w-3'} shrink-0 opacity-75 transition-transform ${
            isOpen ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {isOpen &&
        position &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label={`Seleziona nuovo stato per ${ticketNumber}`}
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              top: position.top,
              left: position.left,
              width: 228,
            }}
            className="z-50 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1.5 shadow-xl ring-1 ring-slate-900/5 dark:ring-white/10 no-print"
          >
            <div className="px-2.5 py-1.5 text-[0.6875rem] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
              Cambia stato · {ticketNumber}
            </div>
            <div className="max-h-64 space-y-0.5 overflow-y-auto">
              {orderedStatuses.map((st) => {
                const isSelected = st.id === currentStatusId;
                return (
                  <button
                    key={st.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={isSelected}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleOpen(null);
                      if (!isSelected || allowReselect) {
                        onSelectStatus(st);
                      }
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold transition-colors ${
                      isSelected
                        ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border"
                        style={{
                          borderColor: `${st.color}35`,
                          backgroundColor: `${st.color}18`,
                          color: st.color,
                        }}
                      >
                        <StatusIcon iconName={st.icon} className="h-3.5 w-3.5" />
                      </span>
                      <span className="truncate">{st.label}</span>
                    </span>
                    {isSelected && (
                      <Check
                        className="h-3.5 w-3.5 shrink-0 text-[var(--app-accent)]"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
