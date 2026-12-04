import { useMemo } from 'react';
import { Lock, ScanBarcode } from 'lucide-react';
import { encodeCode128B } from '../../shared/barcode';

interface TicketBarcodeFieldProps {
  ticketNumber: string;
}

export function TicketBarcodeField({ ticketNumber }: TicketBarcodeFieldProps) {
  const encoded = useMemo(() => encodeCode128B(ticketNumber), [ticketNumber]);
  const barcodeValue = encoded.encodedText;

  return (
    <div>
      <label
        htmlFor="rep-ticket-barcode"
        className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300"
      >
        <ScanBarcode
          className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500"
          aria-hidden="true"
        />
        <span>Barcode riparazione</span>
      </label>

      <div
        id="rep-ticket-barcode"
        role="textbox"
        aria-readonly="true"
        aria-label={`Codice a barre numero riparazione ${barcodeValue || 'non disponibile'}`}
        data-testid="rep-ticket-barcode"
        data-barcode-value={barcodeValue}
        className="relative mt-1.5 flex h-[48px] w-full cursor-not-allowed items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 pl-2.5 pr-9"
      >
        {encoded.bars.length > 0 ? (
          <div className="flex h-[38px] w-full flex-col items-center justify-center rounded bg-white px-1.5 py-0.5 ring-1 ring-slate-200/80 dark:ring-slate-600/60">
            <svg
              role="img"
              aria-label={`Barcode Code 128 per ${barcodeValue}`}
              viewBox={`0 0 ${encoded.totalModules} 26`}
              preserveAspectRatio="none"
              shapeRendering="crispEdges"
              className="h-[24px] w-full max-w-[210px]"
            >
              <rect x="0" y="0" width={encoded.totalModules} height="26" fill="#FFFFFF" />
              {encoded.bars.map((bar, index) => (
                <rect
                  key={`${bar.x}-${index}`}
                  x={bar.x}
                  y="0"
                  width={bar.width}
                  height="26"
                  fill="#000000"
                />
              ))}
            </svg>
            <span className="mt-0.5 select-all font-mono text-[10px] font-bold leading-none tracking-[0.14em] text-slate-900">
              {barcodeValue}
            </span>
          </div>
        ) : (
          <span className="font-mono text-xs text-slate-400 dark:text-slate-500">—</span>
        )}

        <Lock
          className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500"
          aria-hidden="true"
        />
      </div>

      <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
        Conversione automatica in barcode Code 128 · Scansionabile nel campo Cerca della lista riparazioni.
      </p>
    </div>
  );
}
