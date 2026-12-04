import {
  AlertTriangle,
  CheckCheck,
  CheckCircle2,
  Clock,
  Package,
  PauseCircle,
  Smartphone,
  Stethoscope,
  Truck,
  Wrench,
  XCircle,
} from 'lucide-react';

export const STATUS_ICON_OPTIONS = [
  { id: 'Clock', label: 'Orologio' },
  { id: 'Stethoscope', label: 'Diagnosi' },
  { id: 'Package', label: 'Pacco / Ricambio' },
  { id: 'Wrench', label: 'Chiave inglese' },
  { id: 'CheckCircle2', label: 'Spunta cerchio' },
  { id: 'CheckCheck', label: 'Doppia spunta' },
  { id: 'Smartphone', label: 'Smartphone' },
  { id: 'Truck', label: 'Spedizione' },
  { id: 'AlertTriangle', label: 'Attenzione' },
  { id: 'PauseCircle', label: 'In pausa' },
  { id: 'XCircle', label: 'Annullato' },
];

export function StatusIcon({
  iconName,
  className = 'w-4 h-4',
  style,
}: {
  iconName: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  switch (iconName) {
    case 'Stethoscope':
      return <Stethoscope className={className} style={style} aria-hidden="true" />;
    case 'Package':
      return <Package className={className} style={style} aria-hidden="true" />;
    case 'Wrench':
      return <Wrench className={className} style={style} aria-hidden="true" />;
    case 'CheckCircle2':
      return <CheckCircle2 className={className} style={style} aria-hidden="true" />;
    case 'CheckCheck':
      return <CheckCheck className={className} style={style} aria-hidden="true" />;
    case 'Smartphone':
      return <Smartphone className={className} style={style} aria-hidden="true" />;
    case 'Truck':
      return <Truck className={className} style={style} aria-hidden="true" />;
    case 'AlertTriangle':
      return <AlertTriangle className={className} style={style} aria-hidden="true" />;
    case 'PauseCircle':
      return <PauseCircle className={className} style={style} aria-hidden="true" />;
    case 'XCircle':
      return <XCircle className={className} style={style} aria-hidden="true" />;
    case 'Clock':
    default:
      return <Clock className={className} style={style} aria-hidden="true" />;
  }
}
