import { DEFAULT_DEVICE_BRANDS } from '../../shared/logic';
import { ManagePresetsModal } from './ManagePresetsModal';

interface ManageBrandsModalProps {
  open: boolean;
  brands: string[];
  hiddenBrands: string[];
  onSaveBrands: (nextBrands: string[], nextHiddenBrands: string[]) => Promise<void>;
  onClose: () => void;
}

export function ManageBrandsModal({
  open,
  brands,
  hiddenBrands,
  onSaveBrands,
  onClose,
}: ManageBrandsModalProps) {
  return (
    <ManagePresetsModal
      open={open}
      title="Gestisci marche suggerite"
      description="Scegli quali marche mostrare nei suggerimenti rapidi della scheda. Le marche nascoste restano comunque suggerite digitando nel campo Marca."
      itemLabelSingular="marca"
      listHeading="Elenco marche salvate"
      inputPlaceholder="Nuova marca (es. FAIRPHONE)"
      inputId="brand-manager-new-input"
      items={brands}
      hiddenItems={hiddenBrands}
      defaultItems={DEFAULT_DEVICE_BRANDS}
      onSave={onSaveBrands}
      onClose={onClose}
    />
  );
}
