import { getPrintProfileForDocument } from '../../shared/logic';
import type {
  PrintProfileConfig,
  PrintProfileKey,
  RepairTicket,
  ShopSettings,
} from '../../shared/types';
import { api } from './api';

export type ConfiguredPrintOutcome =
  | {
      status: 'printed_directly';
      profile: PrintProfileConfig;
      message: string;
    }
  | {
      status: 'open_overlay';
      profile: PrintProfileConfig;
      notice?: string;
    };

/**
 * Executes receipt printing according to the saved profile in "Impostazioni di stampa".
 * When direct print is enabled for the document profile, sends the print job straight to the
 * configured OS printer without opening any dialog; if direct printing is unavailable or disabled,
 * cleanly falls back to opening the print overlay pre-configured with the saved profile settings.
 */
export async function executeConfiguredReceiptPrint(input: {
  repair: Pick<RepairTicket, 'id' | 'ticketNumber'>;
  settings: ShopSettings;
  profileKey: PrintProfileKey;
}): Promise<ConfiguredPrintOutcome> {
  const profile = getPrintProfileForDocument(input.settings, input.profileKey);

  if (!profile.directPrintEnabled) {
    return {
      status: 'open_overlay',
      profile,
    };
  }

  try {
    const res = await api.printReceiptDirect({
      repairId: input.repair.id,
      profileKey: input.profileKey,
    });
    if (res.printedDirectly) {
      return {
        status: 'printed_directly',
        profile,
        message: res.message,
      };
    }
    return {
      status: 'open_overlay',
      profile,
      notice: res.message,
    };
  } catch (err) {
    return {
      status: 'open_overlay',
      profile,
      notice:
        err instanceof Error
          ? `${err.message} Apertura della finestra di stampa con le impostazioni salvate.`
          : 'Stampa diretta non disponibile: apertura della finestra di stampa con le impostazioni salvate.',
    };
  }
}
