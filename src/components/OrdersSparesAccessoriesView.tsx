import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  BookUser,
  Check,
  CheckCircle2,
  Edit2,
  PackagePlus,
  RotateCcw,
  Search,
  ShoppingBag,
  ShoppingCart,
  Trash2,
  Truck,
  Wrench,
} from 'lucide-react';
import {
  buildAccessoryArrivalWhatsAppMessage,
  buildWhatsAppUrl,
  DELIVERED_ORDER_RETENTION_HOURS,
  findCustomerForAppointment,
  formatCustomerDirectoryDisplayName,
  formatEuro,
  getItalianDateInputValue,
  getOrderBalanceDue,
  getOrderTotalAmount,
  isAccessoryOrder,
  normalizeDeviceBrands,
  normalizeSpareCategories,
  normalizeSpareQualities,
} from '../../shared/logic';
import type {
  Customer,
  RepairTicket,
  ShopSettings,
  SparePart,
  SparePartItemType,
  SparePartQuality,
  SparePartStatus,
} from '../../shared/types';
import { EuroPriceInput } from './EuroPriceInput';
import { WhatsAppIcon } from './WhatsAppCommunicationModal';

interface OrdersSparesAccessoriesViewProps {
  spares: SparePart[];
  repairs: RepairTicket[];
  customers: Customer[];
  settings: ShopSettings;
  shopName: string;
  onSaveSpare: (spare: Partial<SparePart>) => Promise<SparePart>;
  onDeleteSpare: (spare: SparePart) => void;
  onOpenRepair?: (repairId: string) => void;
  onOpenPreventivi?: () => void;
  initialNewOrderType?: SparePartItemType | null;
  initialActionNonce?: number;
}

type OrderScopeFilter = 'all' | 'ricambio' | 'accessorio';
type OrderStatusTab = 'da_ordinare' | 'ordinato' | 'disponibile' | 'consegnato' | 'all';

function formatShortOrderDate(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('it-IT', {
    timeZone: 'Europe/Rome',
    day: '2-digit',
    month: '2-digit',
  }).format(d);
}

function formatItalianIsoDate(isoDate?: string): string {
  if (!isoDate) return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return isoDate;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

function getStatusDisplay(
  status: SparePartStatus,
  accessory: boolean
): { label: string; textClass: string } {
  switch (status) {
    case 'da_ordinare':
      return {
        label: 'Da ordinare',
        textClass: 'text-amber-700 dark:text-amber-400',
      };
    case 'ordinato':
      return {
        label: 'Ordinato',
        textClass: 'text-blue-700 dark:text-blue-400',
      };
    case 'disponibile':
      return {
        label: accessory ? 'Arrivato · Pronto al ritiro' : 'Disponibile in laboratorio',
        textClass: 'text-emerald-700 dark:text-emerald-400',
      };
    case 'consegnato':
      return {
        label: 'Consegnato',
        textClass: 'text-slate-600 dark:text-slate-400',
      };
    case 'non_disponibile':
      return {
        label: 'Non disponibile',
        textClass: 'text-red-700 dark:text-red-400',
      };
    default:
      return {
        label: 'Da ordinare',
        textClass: 'text-amber-700 dark:text-amber-400',
      };
  }
}

function createEmptyOrderDraft(
  itemType: SparePartItemType,
  defaultCategory: string,
  defaultQuality: string
): Partial<SparePart> {
  if (itemType === 'accessorio') {
    return {
      itemType: 'accessorio',
      category: 'Accessorio al banco',
      brand: 'Universale',
      model: '',
      quality: 'Originale',
      price: 0,
      quantity: 1,
      depositAmount: 0,
      requestDate: getItalianDateInputValue(new Date()),
      deliveryDate: '',
      status: 'da_ordinare',
      customerName: '',
      customerPhone: '',
      notes: '',
    };
  }
  return {
    itemType: 'ricambio',
    category: defaultCategory || 'Schermo',
    brand: '',
    model: '',
    quality: defaultQuality || 'Originale',
    price: 0,
    quantity: 1,
    status: 'da_ordinare',
    supplier: '',
    linkedTicketNumber: '',
    notes: '',
  };
}

export function OrdersSparesAccessoriesView({
  spares,
  repairs,
  customers,
  settings,
  shopName,
  onSaveSpare,
  onDeleteSpare,
  onOpenRepair,
  onOpenPreventivi,
  initialNewOrderType = null,
  initialActionNonce = 0,
}: OrdersSparesAccessoriesViewProps) {
  const configuredCategories = useMemo(
    () => normalizeSpareCategories(settings.spareCategories),
    [settings.spareCategories]
  );

  const configuredQualities = useMemo(
    () => normalizeSpareQualities(settings.spareQualities),
    [settings.spareQualities]
  );

  const configuredBrands = useMemo(
    () => normalizeDeviceBrands(settings.deviceBrands),
    [settings.deviceBrands]
  );

  const [scope, setScope] = useState<OrderScopeFilter>(() =>
    initialNewOrderType === 'ricambio'
      ? 'ricambio'
      : initialNewOrderType === 'accessorio'
        ? 'accessorio'
        : 'all'
  );
  const [statusTab, setStatusTab] = useState<OrderStatusTab>('da_ordinare');
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Partial<SparePart> | null>(() =>
    initialNewOrderType
      ? createEmptyOrderDraft(
          initialNewOrderType,
          configuredCategories[0] || 'Schermo',
          configuredQualities[0] || 'Originale'
        )
      : null
  );
  const [customerMenuOpen, setCustomerMenuOpen] = useState(false);
  const customerFieldRef = useRef<HTMLDivElement | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [formError, setFormError] = useState('');
  const handledActionNonceRef = useRef(initialActionNonce);

  useEffect(() => {
    if (!customerMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        customerFieldRef.current &&
        !customerFieldRef.current.contains(event.target as Node)
      ) {
        setCustomerMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [customerMenuOpen]);

  useEffect(() => {
    if (handledActionNonceRef.current === initialActionNonce) return;
    handledActionNonceRef.current = initialActionNonce;
    setFormError('');
    setCustomerMenuOpen(false);
    if (initialNewOrderType) {
      setScope(initialNewOrderType === 'ricambio' ? 'ricambio' : 'accessorio');
      setEditing(
        createEmptyOrderDraft(
          initialNewOrderType,
          configuredCategories[0] || 'Schermo',
          configuredQualities[0] || 'Originale'
        )
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      setScope('all');
      setEditing(null);
    }
  }, [initialActionNonce, initialNewOrderType, configuredCategories, configuredQualities]);

  const editingMatchedCustomer = useMemo(() => {
    if (!editing || editing.itemType !== 'accessorio') return undefined;
    return findCustomerForAppointment(customers, {
      customerId: editing.customerId,
      customerName: editing.customerName,
      phone: editing.customerPhone,
    });
  }, [customers, editing]);

  const filteredDirectoryCustomers = useMemo(() => {
    const q = (editing?.customerName || '').trim().toLowerCase();
    const list = customers.filter((c) => {
      if (!q) return true;
      const fullFirstLast = `${c.firstName || ''} ${c.lastName || ''}`.trim().toLowerCase();
      const fullLastFirst = `${c.lastName || ''} ${c.firstName || ''}`.trim().toLowerCase();
      const phone = `${c.phone || ''} ${c.phone2 || ''}`.toLowerCase();
      const email = (c.email || '').toLowerCase();
      return (
        fullFirstLast.includes(q) ||
        fullLastFirst.includes(q) ||
        phone.includes(q) ||
        email.includes(q)
      );
    });
    return list.slice(0, 8);
  }, [customers, editing?.customerName]);

  const handleSelectDirectoryCustomer = (customer: Customer) => {
    const displayName = formatCustomerDirectoryDisplayName(customer);
    setEditing((prev) => ({
      ...prev,
      customerId: customer.id,
      customerName: displayName,
      customerPhone: customer.phone || customer.phone2 || prev?.customerPhone || '',
    }));
    setCustomerMenuOpen(false);
  };

  const categoryOptions = useMemo(() => {
    const current = (editing?.category || '').trim();
    if (
      current &&
      editing?.itemType !== 'accessorio' &&
      !configuredCategories.some((c) => c.toLowerCase() === current.toLowerCase())
    ) {
      return [current, ...configuredCategories];
    }
    return configuredCategories;
  }, [configuredCategories, editing?.category, editing?.itemType]);

  const qualityOptions = useMemo(() => {
    const current = (editing?.quality || '').trim();
    if (
      current &&
      !configuredQualities.some((q) => q.toLowerCase() === current.toLowerCase())
    ) {
      return [current, ...configuredQualities];
    }
    return configuredQualities;
  }, [configuredQualities, editing?.quality]);

  const repairByTicketNumber = useMemo(() => {
    const map = new Map<string, RepairTicket>();
    for (const r of repairs) {
      map.set(r.ticketNumber.trim().toLowerCase(), r);
    }
    return map;
  }, [repairs]);

  const activeRepairsList = useMemo(
    () => repairs.filter((r) => r.statusId !== 'consegnato').slice(0, 60),
    [repairs]
  );

  const countsByStatus = useMemo(() => {
    const scoped = spares.filter((sp) => {
      if (scope === 'ricambio') return !isAccessoryOrder(sp);
      if (scope === 'accessorio') return isAccessoryOrder(sp);
      return true;
    });
    return {
      da_ordinare: scoped.filter((s) => s.status === 'da_ordinare').length,
      ordinato: scoped.filter((s) => s.status === 'ordinato').length,
      disponibile: scoped.filter((s) => s.status === 'disponibile').length,
      consegnato: scoped.filter((s) => s.status === 'consegnato').length,
      all: scoped.length,
    };
  }, [spares, scope]);

  const pendingSplit = useMemo(() => {
    let ricambi = 0;
    let accessori = 0;
    for (const sp of spares) {
      if (sp.status !== 'da_ordinare') continue;
      if (isAccessoryOrder(sp)) accessori += 1;
      else ricambi += 1;
    }
    return { ricambi, accessori };
  }, [spares]);

  const scopeCounts = useMemo(() => {
    const inStatus = spares.filter((sp) =>
      statusTab === 'all' ? true : sp.status === statusTab
    );
    let ricambi = 0;
    let accessori = 0;
    for (const sp of inStatus) {
      if (isAccessoryOrder(sp)) accessori += 1;
      else ricambi += 1;
    }
    return { all: inStatus.length, ricambi, accessori };
  }, [spares, statusTab]);

  const filteredOrders = useMemo(() => {
    const q = query.trim().toLowerCase();
    return spares
      .filter((sp) => {
        const accessory = isAccessoryOrder(sp);
        if (scope === 'ricambio' && accessory) return false;
        if (scope === 'accessorio' && !accessory) return false;
        if (statusTab !== 'all' && sp.status !== statusTab) return false;
        if (!q) return true;
        return [
          sp.category,
          sp.brand,
          sp.model,
          sp.quality,
          sp.supplier || '',
          sp.linkedTicketNumber || '',
          sp.customerName || '',
          sp.customerPhone || '',
          sp.requestDate || '',
          sp.deliveryDate || '',
          sp.notes || '',
        ]
          .join(' ')
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt));
  }, [spares, scope, statusTab, query]);

  const openNewForm = (itemType: SparePartItemType) => {
    setFormError('');
    if (itemType === 'accessorio') {
      const todayIso = getItalianDateInputValue(new Date());
      setEditing({
        itemType: 'accessorio',
        category: 'Accessorio al banco',
        brand: 'Universale',
        model: '',
        quality: 'Originale',
        price: 0,
        quantity: 1,
        depositAmount: 0,
        requestDate: todayIso,
        deliveryDate: '',
        status: 'da_ordinare',
        customerName: '',
        customerPhone: '',
        notes: '',
      });
    } else {
      setEditing({
        itemType: 'ricambio',
        category: configuredCategories[0] || 'Schermo',
        brand: '',
        model: '',
        quality: configuredQualities[0] || 'Originale',
        price: 0,
        quantity: 1,
        status: 'da_ordinare',
        supplier: '',
        linkedTicketNumber: '',
        notes: '',
      });
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openEditForm = (spare: SparePart) => {
    setFormError('');
    const isAcc = isAccessoryOrder(spare);
    setEditing({
      ...spare,
      itemType: isAcc ? 'accessorio' : 'ricambio',
      price: isAcc ? getOrderTotalAmount(spare) : spare.price,
      depositAmount: isAcc ? (spare.depositAmount ?? 0) : spare.depositAmount,
      requestDate:
        spare.requestDate || (isAcc ? getItalianDateInputValue(spare.createdAt) : undefined),
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const liveAccessoryTotal =
    typeof editing?.price === 'number' && Number.isFinite(editing.price) ? editing.price : 0;
  const liveAccessoryDeposit =
    typeof editing?.depositAmount === 'number' && Number.isFinite(editing.depositAmount)
      ? editing.depositAmount
      : 0;
  const liveAccessoryDue = Math.max(
    0,
    Math.round((liveAccessoryTotal - liveAccessoryDeposit) * 100) / 100
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const isAcc = editing.itemType === 'accessorio';
    if (!editing.model?.trim()) {
      setFormError(
        isAcc
          ? 'Inserisci la descrizione dell’articolo.'
          : 'Inserisci marca e modello del ricambio.'
      );
      return;
    }
    if (!isAcc && !editing.brand?.trim()) {
      setFormError('Inserisci la marca del ricambio.');
      return;
    }

    setFormError('');
    setSaving(true);
    try {
      const payload: Partial<SparePart> = isAcc
        ? {
            id: editing.id,
            itemType: 'accessorio',
            category: editing.category || 'Accessorio al banco',
            brand: 'Universale',
            model: editing.model.trim(),
            quantity: 1,
            price: liveAccessoryTotal,
            depositAmount: liveAccessoryDeposit,
            customerId: editing.customerId,
            customerName: (editing.customerName || '').trim(),
            customerPhone: (editing.customerPhone || '').trim(),
            requestDate: editing.requestDate || getItalianDateInputValue(new Date()),
            deliveryDate: editing.deliveryDate || '',
            notes: (editing.notes || '').trim(),
            status: editing.status || 'da_ordinare',
          }
        : {
            ...editing,
            itemType: 'ricambio',
            brand: editing.brand?.trim() || '',
          };

      const saved = await onSaveSpare(payload);
      setCustomerMenuOpen(false);
      setEditing(null);
      if (
        statusTab !== 'all' &&
        saved.status !== statusTab &&
        saved.status !== 'non_disponibile'
      ) {
        setStatusTab(saved.status);
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Impossibile salvare l’ordine');
    } finally {
      setSaving(false);
    }
  };

  const handleAdvanceStatus = async (spare: SparePart, nextStatus: SparePartStatus) => {
    setBusyId(spare.id);
    try {
      await onSaveSpare({
        ...spare,
        itemType: isAccessoryOrder(spare) ? 'accessorio' : 'ricambio',
        status: nextStatus,
      });
    } finally {
      setBusyId(null);
    }
  };

  const isEditingAccessory = editing?.itemType === 'accessorio';

  const statusTabs: {
    id: OrderStatusTab;
    label: string;
    hint: string;
    count: number;
    activeClass: string;
  }[] = [
    {
      id: 'da_ordinare',
      label: 'Da ordinare',
      hint: `${pendingSplit.ricambi} ric. · ${pendingSplit.accessori} acc.`,
      count: countsByStatus.da_ordinare,
      activeClass:
        'border-amber-500 dark:border-amber-500 bg-amber-50/90 dark:bg-amber-950/45 text-amber-950 dark:text-amber-100',
    },
    {
      id: 'ordinato',
      label: 'Ordinati',
      hint: 'In arrivo dal fornitore',
      count: countsByStatus.ordinato,
      activeClass:
        'border-blue-500 dark:border-blue-500 bg-blue-50/90 dark:bg-blue-950/45 text-blue-950 dark:text-blue-100',
    },
    {
      id: 'disponibile',
      label: 'Arrivati / Pronti',
      hint: 'In sede per ritiro o montaggio',
      count: countsByStatus.disponibile,
      activeClass:
        'border-emerald-500 dark:border-emerald-500 bg-emerald-50/90 dark:bg-emerald-950/45 text-emerald-950 dark:text-emerald-100',
    },
    {
      id: 'consegnato',
      label: 'Consegnati',
      hint: `Eliminati auto dopo ${DELIVERED_ORDER_RETENTION_HOURS}h`,
      count: countsByStatus.consegnato,
      activeClass:
        'border-slate-500 dark:border-slate-500 bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100',
    },
    {
      id: 'all',
      label: 'Tutti',
      hint: 'Storico completo ordini',
      count: countsByStatus.all,
      activeClass:
        'border-[var(--app-accent)] bg-[var(--app-accent-soft)] text-[var(--app-accent-soft-text)]',
    },
  ];

  return (
    <div className="space-y-4">
      <div
        data-testid="orders-sticky-header"
        className="sticky top-16 z-20 -mx-4 -mt-4 space-y-3 border-b border-slate-200/80 dark:border-slate-800/80 bg-slate-50/95 dark:bg-slate-950/95 px-4 pt-4 pb-3 backdrop-blur-sm sm:-mx-6 sm:-mt-5 sm:px-6 sm:pt-5 lg:-mx-8 lg:px-8 no-print"
      >
        {/* Row 1: Header context & direct bridge to Preventivi */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Ordini ricambi e accessori
          </h1>
          <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
            Gestisci i ricambi da ordinare provenienti da Preventivi e gli accessori richiesti dai
            clienti al banco.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenPreventivi && (
            <button
              type="button"
              onClick={onOpenPreventivi}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-sm font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <span>Apri listino Preventivi</span>
              <ArrowUpRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={() => openNewForm('ricambio')}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-sm font-semibold text-slate-800 dark:text-slate-100 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <PackagePlus className="h-4 w-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            <span>Nuovo ordine ricambio</span>
          </button>
          <button
            type="button"
            onClick={() => openNewForm('accessorio')}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--app-accent)] px-4 text-sm font-semibold text-white transition-colors hover:bg-[var(--app-accent-hover)] whitespace-nowrap"
          >
            <ShoppingBag className="h-4 w-4" aria-hidden="true" />
            <span>Nuovo ordine al banco</span>
          </button>
        </div>
      </div>

      {/* Row 2: Interactive Workflow Status Strip */}
      <div
        role="tablist"
        aria-label="Stato degli ordini"
        className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5"
      >
        {statusTabs.map((tab) => {
          const active = statusTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setStatusTab(tab.id)}
              className={`flex flex-col justify-between rounded-xl border px-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] ${
                active
                  ? tab.activeClass
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs font-semibold">{tab.label}</span>
                <span className="font-mono text-lg font-bold tabular-nums">{tab.count}</span>
              </div>
              <span className="mt-1 truncate text-[11px] text-slate-500 dark:text-slate-400">
                {tab.hint}
              </span>
            </button>
          );
        })}
      </div>

      {/* Row 3: Scope Switcher + Search */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
        <div
          role="group"
          aria-label="Filtra per provenienza ordine"
          className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1"
        >
          <button
            type="button"
            onClick={() => setScope('all')}
            aria-pressed={scope === 'all'}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              scope === 'all'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Tutto ({scopeCounts.all})
          </button>
          <button
            type="button"
            onClick={() => setScope('ricambio')}
            aria-pressed={scope === 'ricambio'}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              scope === 'ricambio'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Ricambi da Preventivi ({scopeCounts.ricambi})</span>
          </button>
          <button
            type="button"
            onClick={() => setScope('accessorio')}
            aria-pressed={scope === 'accessorio'}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              scope === 'accessorio'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Accessori al banco ({scopeCounts.accessori})</span>
          </button>
        </div>

        <div className="relative flex-1 min-w-[240px]">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Cerca ordini ricambi e accessori"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cerca articolo, marca, modello, cliente, telefono, fornitore o scheda..."
            className="h-10 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-9 pr-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[var(--app-accent)] focus:bg-white dark:focus:bg-slate-800 focus:outline-none"
          />
        </div>
        </div>
      </div>

      {/* Inline Create / Edit Form */}
      {editing && (
        <form
          onSubmit={handleSubmit}
          data-testid={isEditingAccessory ? 'accessory-order-form' : 'spare-order-form'}
          className="rounded-xl border border-[var(--app-accent-soft-border)] bg-white dark:bg-slate-900 p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {editing.id
                  ? isEditingAccessory
                    ? 'Modifica ordine al banco'
                    : 'Modifica ordine ricambio'
                  : isEditingAccessory
                    ? 'Nuovo ordine al banco'
                    : 'Nuovo ordine ricambio'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isEditingAccessory
                  ? 'Compila i dati del ricambio o accessorio richiesto dal cliente al banco.'
                  : 'Il ricambio viene condiviso automaticamente anche nel riquadro Preventivi.'}
              </p>
            </div>

            {!editing.id && (
              <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
                <button
                  type="button"
                  onClick={() => openNewForm('accessorio')}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                    isEditingAccessory
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Nuovo ordine al banco
                </button>
                <button
                  type="button"
                  onClick={() => openNewForm('ricambio')}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                    !isEditingAccessory
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Nuovo ordine ricambio
                </button>
              </div>
            )}
          </div>

          {isEditingAccessory ? (
            /* Exact streamlined 9-field Counter Accessory Order form */
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div ref={customerFieldRef} className="relative">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="ord-customer-name"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Cliente al banco
                  </label>
                  {customers.length > 0 && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      <BookUser className="h-3 w-3" aria-hidden="true" />
                      <span>Rubrica ({customers.length})</span>
                    </span>
                  )}
                </div>
                <input
                  id="ord-customer-name"
                  type="text"
                  autoComplete="off"
                  value={editing.customerName || ''}
                  onFocus={() => setCustomerMenuOpen(true)}
                  onChange={(e) => {
                    const nextName = e.target.value;
                    setEditing((p) => {
                      const matched = findCustomerForAppointment(customers, {
                        customerName: nextName,
                        phone: p?.customerPhone,
                      });
                      return {
                        ...p,
                        customerName: nextName,
                        customerId: matched?.id,
                        customerPhone:
                          matched && !p?.customerPhone?.trim()
                            ? matched.phone || matched.phone2 || ''
                            : p?.customerPhone || '',
                      };
                    });
                    setCustomerMenuOpen(true);
                  }}
                  placeholder="Cerca in rubrica o inserisci nuovo cliente..."
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />

                {customerMenuOpen && filteredDirectoryCustomers.length > 0 && (
                  <div
                    data-testid="ord-customer-rubrica-dropdown"
                    className="absolute left-0 right-0 z-30 mt-1 max-h-56 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 py-1 shadow-lg"
                  >
                    <p className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                      Clienti in rubrica
                    </p>
                    {filteredDirectoryCustomers.map((c) => {
                      const label = formatCustomerDirectoryDisplayName(c) || 'Cliente senza nome';
                      const isSelected = editingMatchedCustomer?.id === c.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            handleSelectDirectoryCustomer(c);
                          }}
                          className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors ${
                            isSelected
                              ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200'
                              : 'text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="truncate font-semibold">{label}</p>
                            {(c.phone || c.email) && (
                              <p className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                {[c.phone, c.email].filter(Boolean).join(' · ')}
                              </p>
                            )}
                          </div>
                          {isSelected && (
                            <Check
                              className="h-3.5 w-3.5 shrink-0 text-emerald-600"
                              aria-hidden="true"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                {editing.customerName?.trim() && (
                  <p
                    data-testid="ord-rubrica-sync-status"
                    className={`mt-1 text-[11px] font-medium ${
                      editingMatchedCustomer
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {editingMatchedCustomer
                      ? 'Sincronizzato con la rubrica clienti'
                      : 'Nuovo cliente: verrà aggiunto automaticamente alla rubrica'}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="ord-customer-phone"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Recapito telefonico
                </label>
                <input
                  id="ord-customer-phone"
                  type="tel"
                  value={editing.customerPhone || ''}
                  onChange={(e) =>
                    setEditing((p) => ({ ...p, customerPhone: e.target.value }))
                  }
                  placeholder="es. 333 1234567"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="ord-model"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Descrizione articolo *
                </label>
                <input
                  id="ord-model"
                  type="text"
                  required
                  value={editing.model || ''}
                  onChange={(e) => setEditing((p) => ({ ...p, model: e.target.value }))}
                  placeholder="es. Custodia MagSafe trasparente iPhone 15 Pro"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="ord-request-date"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Data richiesta
                </label>
                <input
                  id="ord-request-date"
                  type="date"
                  value={editing.requestDate || ''}
                  onChange={(e) =>
                    setEditing((p) => ({ ...p, requestDate: e.target.value }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="ord-delivery-date"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Data di consegna
                </label>
                <input
                  id="ord-delivery-date"
                  type="date"
                  value={editing.deliveryDate || ''}
                  onChange={(e) =>
                    setEditing((p) => ({ ...p, deliveryDate: e.target.value }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="ord-price"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Costo tot (€)
                </label>
                <div className="relative mt-1">
                  <EuroPriceInput
                    id="ord-price"
                    value={editing.price}
                    onValueChange={(amount) => setEditing((p) => ({ ...p, price: amount }))}
                    placeholder="0,00"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-3 pr-8 py-2 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 font-mono text-xs text-slate-400"
                  >
                    €
                  </span>
                </div>
              </div>

              <div>
                <label
                  htmlFor="ord-deposit"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Acconto (€)
                </label>
                <div className="relative mt-1">
                  <EuroPriceInput
                    id="ord-deposit"
                    value={editing.depositAmount}
                    onValueChange={(amount) =>
                      setEditing((p) => ({ ...p, depositAmount: amount }))
                    }
                    placeholder="0,00"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-3 pr-8 py-2 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 font-mono text-xs text-slate-400"
                  >
                    €
                  </span>
                </div>
              </div>

              <div>
                <label
                  htmlFor="ord-due"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Da pagare al ritiro
                </label>
                <output
                  id="ord-due"
                  data-testid="ord-due-amount"
                  htmlFor="ord-price ord-deposit"
                  className="mt-1 flex h-[38px] w-full items-center justify-between rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-3 font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100"
                >
                  <span>{formatEuro(liveAccessoryDue)}</span>
                </output>
              </div>

              <div className="sm:col-span-2 lg:col-span-3">
                <label
                  htmlFor="ord-notes"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Note ordine
                </label>
                <input
                  id="ord-notes"
                  type="text"
                  value={editing.notes || ''}
                  onChange={(e) => setEditing((p) => ({ ...p, notes: e.target.value }))}
                  placeholder="es. Colore nero opaco · Consegna urgente"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
          ) : (
            /* Repair Spare Part Order Form */
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label
                  htmlFor="ord-cat"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Tipologia ricambio
                </label>
                <select
                  id="ord-cat"
                  value={editing.category || categoryOptions[0] || 'Schermo'}
                  onChange={(e) => setEditing((p) => ({ ...p, category: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                >
                  {categoryOptions.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="ord-brand"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Marca *
                </label>
                <input
                  id="ord-brand"
                  type="text"
                  list="ord-brand-suggestions"
                  required
                  value={editing.brand || ''}
                  onChange={(e) => setEditing((p) => ({ ...p, brand: e.target.value }))}
                  placeholder="es. Apple"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
                <datalist id="ord-brand-suggestions">
                  {configuredBrands.map((brand) => (
                    <option key={brand} value={brand} />
                  ))}
                </datalist>
              </div>

              <div>
                <label
                  htmlFor="ord-model"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Modello *
                </label>
                <input
                  id="ord-model"
                  type="text"
                  required
                  value={editing.model || ''}
                  onChange={(e) => setEditing((p) => ({ ...p, model: e.target.value }))}
                  placeholder="es. iPhone 15 Pro"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="ord-qual"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Qualità
                </label>
                <select
                  id="ord-qual"
                  value={editing.quality || qualityOptions[0] || 'Originale'}
                  onChange={(e) =>
                    setEditing((p) => ({
                      ...p,
                      quality: e.target.value as SparePartQuality,
                    }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                >
                  {qualityOptions.map((q) => (
                    <option key={q} value={q}>
                      {q}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="ord-qty"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Quantità
                </label>
                <input
                  id="ord-qty"
                  type="number"
                  min={1}
                  step={1}
                  value={editing.quantity ?? 1}
                  onChange={(e) => {
                    const parsed = Number.parseInt(e.target.value, 10);
                    setEditing((p) => ({
                      ...p,
                      quantity: Number.isFinite(parsed) && parsed > 0 ? parsed : 1,
                    }));
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="ord-price"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Prezzo unitario (€)
                </label>
                <div className="relative mt-1">
                  <EuroPriceInput
                    id="ord-price"
                    value={editing.price}
                    onValueChange={(amount) => setEditing((p) => ({ ...p, price: amount }))}
                    placeholder="0,00"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-3 pr-8 py-2 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 font-mono text-xs text-slate-400"
                  >
                    €
                  </span>
                </div>
              </div>

              <div>
                <label
                  htmlFor="ord-status"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Stato ordine
                </label>
                <select
                  id="ord-status"
                  value={editing.status || 'da_ordinare'}
                  onChange={(e) =>
                    setEditing((p) => ({ ...p, status: e.target.value as SparePartStatus }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                >
                  <option value="da_ordinare">Da ordinare</option>
                  <option value="ordinato">Ordinato</option>
                  <option value="disponibile">Disponibile</option>
                  <option value="consegnato">Consegnato</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="ord-supplier"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Fornitore
                </label>
                <input
                  id="ord-supplier"
                  type="text"
                  value={editing.supplier || ''}
                  onChange={(e) => setEditing((p) => ({ ...p, supplier: e.target.value }))}
                  placeholder="es. EuroRicambi"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="ord-ticket"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Scheda riparazione collegata
                </label>
                <input
                  id="ord-ticket"
                  type="text"
                  list="ord-active-tickets-list"
                  value={editing.linkedTicketNumber || ''}
                  onChange={(e) =>
                    setEditing((p) => ({ ...p, linkedTicketNumber: e.target.value }))
                  }
                  placeholder="es. 12-2026"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100"
                />
                <datalist id="ord-active-tickets-list">
                  {activeRepairsList.map((r) => (
                    <option key={r.id} value={r.ticketNumber}>
                      {`${r.customerLastName} ${r.customerFirstName}`.trim()} · {r.brand} {r.model}
                    </option>
                  ))}
                </datalist>
              </div>

              <div className="sm:col-span-2 lg:col-span-3">
                <label
                  htmlFor="ord-notes"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Note ordine
                </label>
                <input
                  id="ord-notes"
                  type="text"
                  value={editing.notes || ''}
                  onChange={(e) => setEditing((p) => ({ ...p, notes: e.target.value }))}
                  placeholder="es. Colore nero · Codice fornitore"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
          )}

          {formError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/60 px-3.5 py-2 text-xs font-medium text-red-700 dark:text-red-300"
            >
              {formError}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setFormError('');
                setEditing(null);
              }}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Annulla
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[var(--app-accent)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--app-accent-hover)] disabled:opacity-60"
            >
                {saving
                ? 'Salvataggio...'
                : isEditingAccessory
                  ? 'Salva ordine al banco'
                  : 'Salva ordine ricambio'}
            </button>
          </div>
        </form>
      )}

      {/* Orders Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <th className="px-4 py-3">Articolo e provenienza</th>
                <th className="px-4 py-3">Cliente / Scheda</th>
                <th className="px-4 py-3">Date / Fornitore</th>
                <th className="px-4 py-3 text-right">Importi</th>
                <th className="px-4 py-3">Stato ordine</th>
                <th className="px-4 py-3 text-right">Azioni</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center">
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                      Nessun ordine presente in questa vista
                    </p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Qui trovi automaticamente i ricambi segnati come «Da ordinare» nel riquadro
                      Preventivi e gli ordini richiesti dai clienti al banco.
                    </p>
                    <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => openNewForm('accessorio')}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--app-accent)] px-3.5 text-xs font-semibold text-white hover:bg-[var(--app-accent-hover)]"
                      >
                        <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Nuovo ordine al banco</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openNewForm('ricambio')}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
                      >
                        <PackagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Nuovo ordine ricambio</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredOrders.map((sp) => {
                  const accessory = isAccessoryOrder(sp);
                  const statusMeta = getStatusDisplay(sp.status, accessory);
                  const total = getOrderTotalAmount(sp);
                  const balance = getOrderBalanceDue(sp);
                  const deposit = sp.depositAmount ?? 0;
                  const linkedRepair = sp.linkedTicketNumber
                    ? repairByTicketNumber.get(sp.linkedTicketNumber.trim().toLowerCase())
                    : undefined;
                  const whatsappUrl =
                    accessory && sp.customerPhone
                      ? buildWhatsAppUrl(
                          sp.customerPhone,
                          buildAccessoryArrivalWhatsAppMessage(sp, shopName)
                        )
                      : null;
                  const isBusy = busyId === sp.id;
                  const orderedDate = formatShortOrderDate(sp.orderedAt);
                  const arrivedDate = formatShortOrderDate(sp.arrivedAt);
                  const deliveredDate = formatShortOrderDate(sp.deliveredAt);
                  const requestDateFormatted = formatItalianIsoDate(
                    sp.requestDate || (accessory ? getItalianDateInputValue(sp.createdAt) : '')
                  );
                  const deliveryDateFormatted = formatItalianIsoDate(sp.deliveryDate);

                  return (
                    <tr
                      key={sp.id}
                      data-order-type={accessory ? 'accessorio' : 'ricambio'}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/45"
                    >
                      {/* Col 1: Articolo e provenienza */}
                      <td className="px-4 py-3 align-top">
                        <div className="flex flex-col gap-0.5">
                          <span
                            className={`text-[11px] font-semibold ${
                              accessory
                                ? 'text-violet-700 dark:text-violet-400'
                                : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {accessory ? 'Accessorio · Banco' : 'Ricambio · Preventivi'}
                            {!accessory && (
                              <>
                                <span className="text-slate-400 dark:text-slate-500"> · </span>
                                <span className="text-slate-500 dark:text-slate-400">
                                  {sp.category}
                                </span>
                              </>
                            )}
                          </span>
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {sp.brand && sp.brand.toLowerCase() !== 'universale'
                              ? `${sp.brand} ${sp.model}`
                              : sp.model}
                          </span>
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            {!accessory && sp.quality ? sp.quality : ''}
                            {!accessory && sp.quality && sp.notes ? ' · ' : ''}
                            {sp.notes || ''}
                          </span>
                        </div>
                      </td>

                      {/* Col 2: Cliente / Scheda */}
                      <td className="px-4 py-3 align-top">
                        {accessory ? (
                          <div className="flex flex-col gap-0.5">
                            <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                              {sp.customerName || 'Cliente al banco'}
                            </span>
                            <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                              {sp.customerPhone || 'Telefono non indicato'}
                            </span>
                          </div>
                        ) : sp.linkedTicketNumber ? (
                          <div className="flex flex-col items-start gap-0.5">
                            {linkedRepair && onOpenRepair ? (
                              <button
                                type="button"
                                onClick={() => onOpenRepair(linkedRepair.id)}
                                className="inline-flex items-center gap-1 font-mono text-xs font-bold tabular-nums text-[var(--app-accent)] hover:underline"
                              >
                                <span>Scheda {sp.linkedTicketNumber}</span>
                                <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                              </button>
                            ) : (
                              <span className="font-mono text-xs font-bold tabular-nums text-slate-800 dark:text-slate-200">
                                Scheda {sp.linkedTicketNumber}
                              </span>
                            )}
                            {linkedRepair && (
                              <span className="text-xs text-slate-500 dark:text-slate-400">
                                {`${linkedRepair.customerLastName} ${linkedRepair.customerFirstName}`.trim()}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            Magazzino / Preventivi
                          </span>
                        )}
                      </td>

                      {/* Col 3: Date / Fornitore */}
                      <td className="px-4 py-3 align-top">
                        {accessory ? (
                          <div className="flex flex-col gap-0.5 text-xs">
                            <span className="text-slate-600 dark:text-slate-300">
                              Richiesta:{' '}
                              <span className="font-mono font-medium tabular-nums text-slate-900 dark:text-slate-100">
                                {requestDateFormatted || '—'}
                              </span>
                            </span>
                            <span className="text-slate-600 dark:text-slate-300">
                              Consegna:{' '}
                              <span className="font-mono font-medium tabular-nums text-slate-900 dark:text-slate-100">
                                {deliveryDateFormatted || '—'}
                              </span>
                            </span>
                          </div>
                        ) : (
                          <div className="flex flex-col gap-0.5">
                            <span className="text-sm text-slate-800 dark:text-slate-200">
                              {sp.supplier || '—'}
                            </span>
                            <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                              Q.tà {sp.quantity}
                            </span>
                          </div>
                        )}
                      </td>

                      {/* Col 4: Importi */}
                      <td className="px-4 py-3 align-top text-right">
                        <div className="flex flex-col items-end gap-0.5 font-mono text-xs tabular-nums">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {formatEuro(total)}
                          </span>
                          {(accessory || deposit > 0) && (
                            <>
                              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                Acc. {formatEuro(deposit)}
                              </span>
                              <span className="text-[11px] font-bold text-slate-800 dark:text-slate-200">
                                Da pagare {formatEuro(balance)}
                              </span>
                            </>
                          )}
                        </div>
                      </td>

                      {/* Col 5: Stato ordine */}
                      <td className="px-4 py-3 align-top">
                        <div className="flex flex-col gap-0.5">
                          <span className={`text-xs font-semibold ${statusMeta.textClass}`}>
                            {statusMeta.label}
                          </span>
                          {sp.status === 'ordinato' && orderedDate && (
                            <span className="font-mono text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
                              Ordinato il {orderedDate}
                            </span>
                          )}
                          {sp.status === 'disponibile' && arrivedDate && (
                            <span className="font-mono text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
                              Arrivato il {arrivedDate}
                            </span>
                          )}
                          {sp.status === 'consegnato' && (
                            <span className="font-mono text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
                              {deliveredDate
                                ? `Consegnato il ${deliveredDate} · Auto-eliminazione ${DELIVERED_ORDER_RETENTION_HOURS}h`
                                : `Eliminazione auto dopo ${DELIVERED_ORDER_RETENTION_HOURS}h`}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Col 6: Azioni */}
                      <td className="px-4 py-3 align-top">
                        <div className="flex items-center justify-end gap-1.5">
                          {sp.status === 'da_ordinare' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleAdvanceStatus(sp, 'ordinato')}
                              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--app-accent-soft-border)] bg-[var(--app-accent-soft)] px-2.5 text-xs font-semibold text-[var(--app-accent-soft-text)] hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
                            >
                              <ShoppingCart className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Segna ordinato</span>
                            </button>
                          )}

                          {sp.status === 'ordinato' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleAdvanceStatus(sp, 'disponibile')}
                              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 px-2.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300 hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
                            >
                              <Truck className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Segna arrivato</span>
                            </button>
                          )}

                          {sp.status === 'disponibile' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleAdvanceStatus(sp, 'consegnato')}
                              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800 px-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-200/80 dark:hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                              <span>Consegnato</span>
                            </button>
                          )}

                          {(sp.status === 'consegnato' || sp.status === 'non_disponibile') && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleAdvanceStatus(sp, 'da_ordinare')}
                              className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap"
                            >
                              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Riordina</span>
                            </button>
                          )}

                          {whatsappUrl && (
                            <a
                              href={whatsappUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={`Avvisa ${sp.customerName || 'il cliente'} su WhatsApp`}
                              aria-label={`Avvisa ${sp.customerName || 'cliente'} su WhatsApp`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-900/60"
                            >
                              <WhatsAppIcon className="h-4 w-4" />
                            </a>
                          )}

                          <button
                            type="button"
                            onClick={() => openEditForm(sp)}
                            aria-label={`Modifica ordine ${sp.brand} ${sp.model}`}
                            title="Modifica"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700"
                          >
                            <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>

                          <button
                            type="button"
                            onClick={() => onDeleteSpare(sp)}
                            aria-label={`Elimina ordine ${sp.brand} ${sp.model}`}
                            title="Elimina"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-red-200 dark:border-red-800 bg-white dark:bg-slate-800 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/60"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
