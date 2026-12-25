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
        className="relative mt-1.5 flex min-h-[82px] w-full cursor-not-allowed items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 py-2 pl-3 pr-10"
      >
        {encoded.bars.length > 0 ? (
          <div className="flex w-full max-w-[440px] flex-col items-center justify-center rounded bg-white px-3 py-1.5 ring-1 ring-slate-200/80 dark:ring-slate-600/60">
            <svg
              role="img"
              aria-label={`Barcode Code 128 per ${barcodeValue}`}
              viewBox={`0 0 ${encoded.totalModules} 46`}
              preserveAspectRatio="none"
              shapeRendering="crispEdges"
              className="h-[46px] w-full"
            >
              <rect x="0" y="0" width={encoded.totalModules} height="46" fill="#FFFFFF" />
              {encoded.bars.map((bar, index) => (
                <rect
                  key={`${bar.x}-${index}`}
                  x={bar.x}
                  y="0"
                  width={bar.width}
                  height="46"
                  fill="#000000"
                />
              ))}
            </svg>
            <span className="mt-1 select-all font-mono text-xs font-bold leading-none tracking-[0.16em] text-black">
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
