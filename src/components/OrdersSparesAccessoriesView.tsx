import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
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
  X,
} from 'lucide-react';
import {
  buildAccessoryArrivalWhatsAppMessage,
  buildWhatsAppUrl,
  canOrderTransitionToDelivered,
  composeCounterOrderCustomerName,
  DELIVERED_ORDER_RETENTION_HOURS,
  findCustomerForAppointment,
  formatCustomerDirectoryDisplayName,
  formatEuro,
  getItalianDateInputValue,
  getOrderBalanceDue,
  getOrderTotalAmount,
  isAccessoryOrder,
  isVisibleInOrdersList,
  normalizeDeviceBrands,
  normalizeSpareCategories,
  normalizeSpareQualities,
  sanitizeSpareStatusForItemType,
  splitCustomerFullName,
  validateCounterOrderDraft,
  type CounterOrderRequiredFieldKey,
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
import { usePresetSuggestionPrompt } from './PresetSuggestionPromptProvider';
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
  externalSearchQuery?: string;
  externalSearchScope?: OrderScopeFilter;
  externalSearchNonce?: number;
  onScopeChange?: (scope: OrderScopeFilter) => void;
  onGoBack?: () => void;
  backTargetLabel?: string;
}

type OrderScopeFilter = 'all' | 'ricambio' | 'accessorio';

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

function getNextOrderStatus(spare: SparePart): SparePartStatus {
  switch (spare.status) {
    case 'da_ordinare':
      return 'ordinato';
    case 'ordinato':
      return 'disponibile';
    case 'disponibile':
      return canOrderTransitionToDelivered(spare) ? 'consegnato' : 'da_ordinare';
    case 'consegnato':
    case 'non_disponibile':
    default:
      return 'da_ordinare';
  }
}

function getStatusDisplay(
  status: SparePartStatus,
  accessory: boolean
): {
  label: string;
  textClass: string;
  badgeClass: string;
  dotClass: string;
  rowClass: string;
} {
  switch (status) {
    case 'da_ordinare':
      return {
        label: 'Da ordinare',
        textClass: 'text-amber-700 dark:text-amber-400',
        badgeClass:
          'border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/70',
        dotClass: 'bg-amber-500 dark:bg-amber-400',
        rowClass:
          'border-l-4 border-l-amber-400 dark:border-l-amber-500 bg-amber-50/30 dark:bg-amber-950/15 hover:bg-amber-50/60 dark:hover:bg-amber-950/25',
      };
    case 'ordinato':
      return {
        label: 'Ordinato',
        textClass: 'text-blue-700 dark:text-blue-400',
        badgeClass:
          'border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-200 hover:bg-blue-100 dark:hover:bg-blue-900/70',
        dotClass: 'bg-blue-500 dark:bg-blue-400',
        rowClass:
          'border-l-4 border-l-blue-500 dark:border-l-blue-400 bg-blue-50/35 dark:bg-blue-950/20 hover:bg-blue-50/65 dark:hover:bg-blue-950/30',
      };
    case 'disponibile':
      return {
        label: accessory ? 'Arrivato · Pronto al ritiro' : 'Disponibile in laboratorio',
        textClass: 'text-emerald-700 dark:text-emerald-400',
        badgeClass:
          'border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900/70',
        dotClass: 'bg-emerald-500 dark:bg-emerald-400',
        rowClass:
          'border-l-4 border-l-emerald-500 dark:border-l-emerald-400 bg-emerald-50/35 dark:bg-emerald-950/20 hover:bg-emerald-50/65 dark:hover:bg-emerald-950/30',
      };
    case 'consegnato':
      return {
        label: 'Consegnato',
        textClass: 'text-slate-600 dark:text-slate-400',
        badgeClass:
          'border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200/80 dark:hover:bg-slate-700',
        dotClass: 'bg-slate-500 dark:bg-slate-400',
        rowClass:
          'border-l-4 border-l-slate-400 dark:border-l-slate-500 bg-slate-50/60 dark:bg-slate-900/40 hover:bg-slate-100/70 dark:hover:bg-slate-800/60',
      };
    case 'non_disponibile':
      return {
        label: 'Non disponibile',
        textClass: 'text-red-700 dark:text-red-400',
        badgeClass:
          'border-red-300 dark:border-red-700 bg-red-50 dark:bg-red-950/60 text-red-800 dark:text-red-200 hover:bg-red-100 dark:hover:bg-red-900/70',
        dotClass: 'bg-red-500 dark:bg-red-400',
        rowClass:
          'border-l-4 border-l-red-500 dark:border-l-red-400 bg-red-50/30 dark:bg-red-950/15 hover:bg-red-50/60 dark:hover:bg-red-950/25',
      };
    default:
      return {
        label: 'Da ordinare',
        textClass: 'text-amber-700 dark:text-amber-400',
        badgeClass:
          'border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/70',
        dotClass: 'bg-amber-500 dark:bg-amber-400',
        rowClass:
          'border-l-4 border-l-amber-400 dark:border-l-amber-500 bg-amber-50/30 dark:bg-amber-950/15 hover:bg-amber-50/60 dark:hover:bg-amber-950/25',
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
      customerLastName: '',
      customerFirstName: '',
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
  externalSearchQuery,
  externalSearchScope,
  externalSearchNonce = 0,
  onScopeChange,
  onGoBack,
  backTargetLabel = '',
}: OrdersSparesAccessoriesViewProps) {
  const { promptAddPresetIfMissing } = usePresetSuggestionPrompt();
  const brandFocusRef = useRef('');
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
    externalSearchNonce > 0 && externalSearchScope
      ? externalSearchScope
      : initialNewOrderType === 'ricambio'
        ? 'ricambio'
        : initialNewOrderType === 'accessorio'
          ? 'accessorio'
          : 'all'
  );

  useEffect(() => {
    onScopeChange?.(scope);
  }, [scope, onScopeChange]);
  const [query, setQuery] = useState(externalSearchNonce > 0 ? externalSearchQuery ?? '' : '');
  const [editing, setEditing] = useState<Partial<SparePart> | null>(() =>
    initialNewOrderType && !(externalSearchNonce > 0 && externalSearchQuery)
      ? createEmptyOrderDraft(
          initialNewOrderType,
          configuredCategories[0] || 'Schermo',
          configuredQualities[0] || 'Originale'
        )
      : null
  );
  const [customerMenuOpen, setCustomerMenuOpen] = useState(false);
  const [activeCustomerOptionIndex, setActiveCustomerOptionIndex] = useState(-1);
  const customerFieldRef = useRef<HTMLDivElement | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusError, setStatusError] = useState('');
  const [formError, setFormError] = useState('');
  const [missingRequiredFields, setMissingRequiredFields] = useState<CounterOrderRequiredFieldKey[]>(
    []
  );
  const handledActionNonceRef = useRef(initialActionNonce);
  const handledSearchNonceRef = useRef(externalSearchNonce);

  const clearMissingField = (field: CounterOrderRequiredFieldKey) => {
    setMissingRequiredFields((prev) => (prev.includes(field) ? prev.filter((k) => k !== field) : prev));
  };

  useEffect(() => {
    if (handledSearchNonceRef.current === externalSearchNonce) return;
    handledSearchNonceRef.current = externalSearchNonce;
    if (externalSearchNonce > 0) {
      setQuery(externalSearchQuery ?? '');
      if (externalSearchScope) setScope(externalSearchScope);
      setEditing(null);
      setFormError('');
      setMissingRequiredFields([]);
    }
  }, [externalSearchNonce, externalSearchQuery, externalSearchScope]);

  useEffect(() => {
    if (!customerMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        customerFieldRef.current &&
        !customerFieldRef.current.contains(event.target as Node)
      ) {
        setCustomerMenuOpen(false);
        setActiveCustomerOptionIndex(-1);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [customerMenuOpen]);

  useEffect(() => {
    if (handledActionNonceRef.current === initialActionNonce) return;
    handledActionNonceRef.current = initialActionNonce;
    setFormError('');
    setMissingRequiredFields([]);
    setCustomerMenuOpen(false);
    setActiveCustomerOptionIndex(-1);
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
    const composedName = composeCounterOrderCustomerName(
      editing.customerFirstName,
      editing.customerLastName,
      editing.customerName
    );
    return findCustomerForAppointment(customers, {
      customerId: editing.customerId,
      customerName: composedName,
      phone: editing.customerPhone,
    });
  }, [customers, editing]);

  const filteredDirectoryCustomers = useMemo(() => {
    const lastQ = (editing?.customerLastName || '').trim().toLowerCase();
    const firstQ = (editing?.customerFirstName || '').trim().toLowerCase();
    const fallbackQ =
      !lastQ && !firstQ ? (editing?.customerName || '').trim().toLowerCase() : '';
    const list = customers.filter((c) => {
      const cLast = (c.lastName || '').toLowerCase();
      const cFirst = (c.firstName || '').toLowerCase();
      const fullFirstLast = `${cFirst} ${cLast}`.trim();
      const fullLastFirst = `${cLast} ${cFirst}`.trim();
      const phone = `${c.phone || ''} ${c.phone2 || ''}`.toLowerCase();
      const email = (c.email || '').toLowerCase();

      if (lastQ && firstQ) {
        const directMatch = cLast.includes(lastQ) && cFirst.includes(firstQ);
        if (directMatch) return true;
        const combined = `${fullFirstLast} ${fullLastFirst} ${phone} ${email}`;
        return combined.includes(lastQ) && combined.includes(firstQ);
      }

      const q = lastQ || firstQ || fallbackQ;
      if (!q) return true;
      return (
        fullFirstLast.includes(q) ||
        fullLastFirst.includes(q) ||
        phone.includes(q) ||
        email.includes(q)
      );
    });
    return list.slice(0, 8);
  }, [customers, editing?.customerLastName, editing?.customerFirstName, editing?.customerName]);

  const handleSelectDirectoryCustomer = (customer: Customer) => {
    const nextFirstName = (customer.firstName || '').trim();
    const nextLastName = (customer.lastName || '').trim();
    const displayName =
      composeCounterOrderCustomerName(
        nextFirstName,
        nextLastName,
        formatCustomerDirectoryDisplayName(customer)
      ) || formatCustomerDirectoryDisplayName(customer);
    const resolvedPhone = customer.phone || customer.phone2 || '';
    setEditing((prev) => ({
      ...prev,
      customerId: customer.id,
      customerLastName: nextLastName,
      customerFirstName: nextFirstName,
      customerName: displayName,
      customerPhone: resolvedPhone || prev?.customerPhone || '',
    }));
    if (nextLastName) clearMissingField('customerLastName');
    if (nextFirstName) clearMissingField('customerFirstName');
    if (displayName.trim()) clearMissingField('customerName');
    if (resolvedPhone.trim()) clearMissingField('customerPhone');
    setCustomerMenuOpen(false);
    setActiveCustomerOptionIndex(-1);
  };

  const handleCustomerNamePartChange = (
    part: 'customerLastName' | 'customerFirstName',
    value: string
  ) => {
    if (value.trim()) {
      clearMissingField(part);
      clearMissingField('customerName');
    }
    setEditing((p) => {
      const nextLastName = part === 'customerLastName' ? value : p?.customerLastName || '';
      const nextFirstName = part === 'customerFirstName' ? value : p?.customerFirstName || '';
      const nextFullName = composeCounterOrderCustomerName(nextFirstName, nextLastName);
      const matched = findCustomerForAppointment(customers, {
        customerName: nextFullName,
        phone: p?.customerPhone,
      });
      const autoPhone =
        matched && !p?.customerPhone?.trim()
          ? matched.phone || matched.phone2 || ''
          : p?.customerPhone || '';
      if (autoPhone.trim()) clearMissingField('customerPhone');
      return {
        ...p,
        customerLastName: nextLastName,
        customerFirstName: nextFirstName,
        customerName: nextFullName,
        customerId: matched?.id,
        customerPhone: autoPhone,
      };
    });
    setCustomerMenuOpen(true);
    setActiveCustomerOptionIndex(-1);
  };

  const handleCustomerFieldKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      if (filteredDirectoryCustomers.length === 0) return;
      e.preventDefault();
      if (!customerMenuOpen) {
        setCustomerMenuOpen(true);
        setActiveCustomerOptionIndex(0);
      } else {
        setActiveCustomerOptionIndex((prev) =>
          prev + 1 >= filteredDirectoryCustomers.length ? 0 : prev + 1
        );
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      if (!customerMenuOpen || filteredDirectoryCustomers.length === 0) return;
      e.preventDefault();
      setActiveCustomerOptionIndex((prev) =>
        prev <= 0 ? filteredDirectoryCustomers.length - 1 : prev - 1
      );
      return;
    }
    if (e.key === 'Escape' && customerMenuOpen) {
      e.preventDefault();
      setCustomerMenuOpen(false);
      setActiveCustomerOptionIndex(-1);
      return;
    }
    if (e.key === 'Enter') {
      if (
        customerMenuOpen &&
        activeCustomerOptionIndex >= 0 &&
        filteredDirectoryCustomers[activeCustomerOptionIndex]
      ) {
        e.preventDefault();
        handleSelectDirectoryCustomer(filteredDirectoryCustomers[activeCustomerOptionIndex]);
        return;
      }
      if (customerMenuOpen) {
        setCustomerMenuOpen(false);
        setActiveCustomerOptionIndex(-1);
      }
      // Do not preventDefault here so the global Enter-to-next-field rule moves to the next input.
    }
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

  const [movedToCatalogNotice, setMovedToCatalogNotice] = useState<string>('');

  const orderListSpares = useMemo(
    () => spares.filter((sp) => isVisibleInOrdersList(sp)),
    [spares]
  );

  const scopeCounts = useMemo(() => {
    let ricambi = 0;
    let accessori = 0;
    for (const sp of orderListSpares) {
      if (isAccessoryOrder(sp)) accessori += 1;
      else ricambi += 1;
    }
    return { all: orderListSpares.length, ricambi, accessori };
  }, [orderListSpares]);

  const filteredOrders = useMemo(() => {
    const q = query.trim().toLowerCase();
    return orderListSpares
      .filter((sp) => {
        const accessory = isAccessoryOrder(sp);
        if (scope === 'ricambio' && accessory) return false;
        if (scope === 'accessorio' && !accessory) return false;
        if (!q) return true;
        return [
          sp.category,
          sp.brand,
          sp.model,
          sp.quality,
          sp.supplier || '',
          sp.linkedTicketNumber || '',
          sp.customerLastName || '',
          sp.customerFirstName || '',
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
      .sort((a, b) => {
        const cmp = (b.createdAt || '').localeCompare(a.createdAt || '');
        return cmp !== 0 ? cmp : a.id.localeCompare(b.id);
      });
  }, [orderListSpares, scope, query]);

  const openNewForm = (itemType: SparePartItemType) => {
    setFormError('');
    setMissingRequiredFields([]);
    setCustomerMenuOpen(false);
    setActiveCustomerOptionIndex(-1);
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
        customerLastName: '',
        customerFirstName: '',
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
    setMissingRequiredFields([]);
    setCustomerMenuOpen(false);
    setActiveCustomerOptionIndex(-1);
    const isAcc = isAccessoryOrder(spare);
    let resolvedLastName = spare.customerLastName?.trim() || '';
    let resolvedFirstName = spare.customerFirstName?.trim() || '';
    if (isAcc && !resolvedLastName && !resolvedFirstName) {
      const matched = findCustomerForAppointment(customers, {
        customerId: spare.customerId,
        customerName: spare.customerName,
        phone: spare.customerPhone,
      });
      if (matched && (matched.lastName?.trim() || matched.firstName?.trim())) {
        resolvedLastName = matched.lastName?.trim() || '';
        resolvedFirstName = matched.firstName?.trim() || '';
      } else if (spare.customerName?.trim()) {
        const split = splitCustomerFullName(spare.customerName);
        resolvedFirstName = split.firstName;
        resolvedLastName = split.lastName;
      }
    }
    setEditing({
      ...spare,
      itemType: isAcc ? 'accessorio' : 'ricambio',
      customerLastName: isAcc ? resolvedLastName : spare.customerLastName,
      customerFirstName: isAcc ? resolvedFirstName : spare.customerFirstName,
      customerName: isAcc
        ? composeCounterOrderCustomerName(resolvedFirstName, resolvedLastName, spare.customerName)
        : spare.customerName,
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
    if (isAcc) {
      const trimmedLastName = (editing.customerLastName || '').trim();
      const trimmedFirstName = (editing.customerFirstName || '').trim();
      const composedCustomerName = composeCounterOrderCustomerName(
        trimmedFirstName,
        trimmedLastName,
        editing.customerName
      );
      const validation = validateCounterOrderDraft({
        customerLastName: trimmedLastName,
        customerFirstName: trimmedFirstName,
        customerName: composedCustomerName,
        customerPhone: editing.customerPhone,
        model: editing.model,
        price: liveAccessoryTotal,
        depositAmount: liveAccessoryDeposit,
      });
      if (!validation.valid) {
        setMissingRequiredFields(validation.missingKeys);
        setFormError(validation.errorMessage);
        return;
      }
      setMissingRequiredFields([]);
    } else {
      if (!editing.model?.trim()) {
        setFormError('Inserisci marca e modello del ricambio.');
        return;
      }
      if (!editing.brand?.trim()) {
        setFormError('Inserisci la marca del ricambio.');
        return;
      }
    }

    setFormError('');
    setSaving(true);
    try {
      const trimmedLastName = (editing.customerLastName || '').trim();
      const trimmedFirstName = (editing.customerFirstName || '').trim();
      const composedCustomerName = composeCounterOrderCustomerName(
        trimmedFirstName,
        trimmedLastName,
        editing.customerName
      );
      const payload: Partial<SparePart> = isAcc
        ? {
            id: editing.id,
            itemType: 'accessorio',
            category: editing.category || 'Accessorio al banco',
            brand: 'Universale',
            model: (editing.model || '').trim(),
            quantity: 1,
            price: liveAccessoryTotal,
            depositAmount: liveAccessoryDeposit,
            customerId: editing.customerId,
            customerLastName: trimmedLastName,
            customerFirstName: trimmedFirstName,
            customerName: composedCustomerName,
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
            status: sanitizeSpareStatusForItemType(
              editing.status || 'da_ordinare',
              'ricambio',
              editing.category
            ),
          };

      const saved = await onSaveSpare(payload);
      setCustomerMenuOpen(false);
      setActiveCustomerOptionIndex(-1);
      setEditing(null);
      if (!isVisibleInOrdersList(saved)) {
        const label = [saved.brand, saved.model].filter(Boolean).join(' ') || saved.category;
        setMovedToCatalogNotice(
          `«${label}${saved.category ? ` · ${saved.category}` : ''}» impostato su Disponibile nel listino Preventivi e rimosso dalla lista ordini.`
        );
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Impossibile salvare l’ordine');
    } finally {
      setSaving(false);
    }
  };

  const handleAdvanceStatus = async (spare: SparePart, nextStatus: SparePartStatus) => {
    setBusyId(spare.id);
    setStatusError('');
    try {
      const resolvedItemType = isAccessoryOrder(spare) ? 'accessorio' : 'ricambio';
      const safeStatus = sanitizeSpareStatusForItemType(
        nextStatus,
        resolvedItemType,
        spare.category
      );
      const saved = await onSaveSpare({
        ...spare,
        itemType: resolvedItemType,
        status: safeStatus,
      });
      if (!isVisibleInOrdersList(saved)) {
        const label = [saved.brand, saved.model].filter(Boolean).join(' ') || saved.category;
        setMovedToCatalogNotice(
          `«${label}${saved.category ? ` · ${saved.category}` : ''}» impostato su Disponibile nel listino Preventivi e rimosso dalla lista ordini.`
        );
      }
    } catch (err) {
      setStatusError(
        err instanceof Error ? err.message : 'Impossibile aggiornare lo stato dell’ordine.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const isEditingAccessory = editing?.itemType === 'accessorio';

  return (
    <div className="space-y-4">
      <div
        data-testid="orders-sticky-header"
        className="sticky top-[var(--app-topbar-h)] z-20 -mx-3 -mt-3 space-y-2.5 border-b border-slate-200/80 dark:border-slate-800/80 bg-slate-50/95 dark:bg-slate-950/95 px-3 pt-3 pb-2.5 backdrop-blur-sm sm:-mx-4 sm:-mt-3.5 sm:px-4 sm:pt-3.5 lg:-mx-5 lg:px-5 no-print"
      >
        {/* Row 1: Header context */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          {onGoBack && (
            <button
              type="button"
              data-testid="orders-back-btn"
              onClick={onGoBack}
              title={backTargetLabel ? `Torna a ${backTargetLabel}` : 'Torna allo step precedente'}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-amber-300 dark:border-amber-700/80 bg-amber-50/80 dark:bg-amber-950/40 px-3 text-xs font-semibold text-amber-800 dark:text-amber-200 transition-colors hover:bg-amber-100/80 dark:hover:bg-amber-950/70 whitespace-nowrap"
            >
              <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Indietro</span>
            </button>
          )}
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Ordini ricambi e accessori
            </h1>
            <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
              Gestisci i ricambi da ordinare provenienti da Preventivi e gli accessori richiesti dai
              clienti al banco.
            </p>
          </div>
        </div>
      </div>

      {/* Row 2: Quick Actions + Scope Switcher + Search */}
      <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openNewForm('ricambio')}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-amber-300 dark:border-amber-700/80 bg-amber-50/80 dark:bg-amber-950/40 px-3 text-xs font-semibold text-amber-800 dark:text-amber-200 transition-colors hover:bg-amber-100/80 dark:hover:bg-amber-950/70 whitespace-nowrap"
          >
            <PackagePlus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Nuovo ordine ricambio</span>
          </button>
          <button
            type="button"
            onClick={() => openNewForm('accessorio')}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-amber-300 dark:border-amber-700/80 bg-amber-50/80 dark:bg-amber-950/40 px-3 text-xs font-semibold text-amber-800 dark:text-amber-200 transition-colors hover:bg-amber-100/80 dark:hover:bg-amber-950/70 whitespace-nowrap"
          >
            <ShoppingBag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Nuovo ordine al banco</span>
          </button>
        </div>

        <div
          role="group"
          aria-label="Filtra per provenienza ordine"
          className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1"
        >
          <button
            type="button"
            onClick={() => setScope('all')}
            aria-pressed={scope === 'all'}
            className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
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
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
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
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              scope === 'accessorio'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Accessori al banco ({scopeCounts.accessori})</span>
          </button>
        </div>

        <div className="relative flex-1 min-w-[200px]">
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
            className="h-9 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-9 pr-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[var(--app-accent)] focus:bg-white dark:focus:bg-slate-800 focus:outline-none"
          />
        </div>
        </div>
      </div>

      {movedToCatalogNotice && (
        <div
          role="status"
          data-testid="order-moved-to-catalog-notice"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/90 dark:bg-emerald-950/45 px-4 py-3 text-xs font-medium text-emerald-900 dark:text-emerald-100"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <span>{movedToCatalogNotice}</span>
          </div>
          <div className="flex items-center gap-2">
            {onOpenPreventivi && (
              <button
                type="button"
                data-testid="order-moved-open-preventivi-btn"
                onClick={onOpenPreventivi}
                className="inline-flex h-8 items-center gap-1 rounded-md border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 px-2.5 text-xs font-semibold text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100/70 dark:hover:bg-emerald-900/50 whitespace-nowrap"
              >
                <span>Vedi in Preventivi</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              aria-label="Chiudi avviso"
              onClick={() => setMovedToCatalogNotice('')}
              className="rounded-md p-1 text-emerald-700 hover:bg-emerald-100 dark:text-emerald-300 dark:hover:bg-emerald-900/60"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {statusError && (
        <div
          role="alert"
          data-testid="order-status-error-banner"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/60 px-4 py-2.5 text-xs font-medium text-red-700 dark:text-red-300"
        >
          <span>{statusError}</span>
          <button
            type="button"
            aria-label="Chiudi errore"
            onClick={() => setStatusError('')}
            className="rounded-md p-1 text-red-600 hover:bg-red-100 dark:text-red-300 dark:hover:bg-red-900/60"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Inline Create / Edit Form */}
      {editing && (
        <form
          onSubmit={handleSubmit}
          noValidate={isEditingAccessory}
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
            /* Streamlined Counter Accessory Order form:
               Rigo 1: Cognome, Nome, Recapito, Data richiesta, Data consegna
               Rigo 2: Descrizione, Note
               Rigo 3: Costo tot, Acconto, Da pagare al ritiro */
            <div className="space-y-4">
              {/* Rigo 1: Cognome, Nome, Recapito, Data richiesta, Data consegna */}
              <div
                data-testid="ord-counter-row-1"
                className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1.05fr)_minmax(0,1.05fr)_minmax(0,1.05fr)]"
              >
                <div ref={customerFieldRef} className="relative sm:col-span-2 lg:col-span-1">
                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    <div>
                      <div className="flex min-h-[16px] items-center justify-between gap-2">
                        <label
                          htmlFor="ord-customer-lastname"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                        >
                          Cognome <span className="text-red-500">*</span>
                        </label>
                      </div>
                      <input
                        id="ord-customer-lastname"
                        data-testid="ord-customer-lastname"
                        type="text"
                        required
                        aria-required="true"
                        aria-invalid={missingRequiredFields.includes('customerLastName')}
                        autoComplete="off"
                        value={editing.customerLastName || ''}
                        onFocus={() => {
                          setCustomerMenuOpen(true);
                          setActiveCustomerOptionIndex(-1);
                        }}
                        onKeyDown={handleCustomerFieldKeyDown}
                        onChange={(e) =>
                          handleCustomerNamePartChange('customerLastName', e.target.value)
                        }
                        placeholder="Cerca in rubrica o cognome..."
                        className={`mt-1 w-full rounded-lg border px-3 py-2 text-sm text-slate-900 dark:text-slate-100 ${
                          missingRequiredFields.includes('customerLastName')
                            ? 'border-red-400 dark:border-red-500 bg-red-50/40 dark:bg-red-950/30'
                            : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800'
                        }`}
                      />
                    </div>

                    <div>
                      <div className="flex min-h-[16px] items-center justify-between gap-2">
                        <label
                          htmlFor="ord-customer-firstname"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                        >
                          Nome <span className="text-red-500">*</span>
                        </label>
                        {customers.length > 0 && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
                            <BookUser className="h-3 w-3" aria-hidden="true" />
                            <span>Rubrica ({customers.length})</span>
                          </span>
                        )}
                      </div>
                      <input
                        id="ord-customer-firstname"
                        data-testid="ord-customer-firstname"
                        type="text"
                        required
                        aria-required="true"
                        aria-invalid={missingRequiredFields.includes('customerFirstName')}
                        autoComplete="off"
                        value={editing.customerFirstName || ''}
                        onFocus={() => {
                          setCustomerMenuOpen(true);
                          setActiveCustomerOptionIndex(-1);
                        }}
                        onKeyDown={handleCustomerFieldKeyDown}
                        onChange={(e) =>
                          handleCustomerNamePartChange('customerFirstName', e.target.value)
                        }
                        placeholder="Cerca in rubrica o nome..."
                        className={`mt-1 w-full rounded-lg border px-3 py-2 text-sm text-slate-900 dark:text-slate-100 ${
                          missingRequiredFields.includes('customerFirstName')
                            ? 'border-red-400 dark:border-red-500 bg-red-50/40 dark:bg-red-950/30'
                            : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800'
                        }`}
                      />
                    </div>
                  </div>

                  {customerMenuOpen && filteredDirectoryCustomers.length > 0 && (
                    <div
                      data-testid="ord-customer-rubrica-dropdown"
                      className="absolute left-0 right-0 z-30 mt-1 max-h-56 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 py-1 shadow-lg"
                    >
                      <p className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                        Clienti in rubrica
                      </p>
                      {filteredDirectoryCustomers.map((c, idx) => {
                        const label = formatCustomerDirectoryDisplayName(c) || 'Cliente senza nome';
                        const isSelected = editingMatchedCustomer?.id === c.id;
                        const isHighlighted = activeCustomerOptionIndex === idx;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onMouseEnter={() => setActiveCustomerOptionIndex(idx)}
                            onMouseDown={(e) => {
                              e.preventDefault();
                              handleSelectDirectoryCustomer(c);
                            }}
                            className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors ${
                              isSelected
                                ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200'
                                : isHighlighted
                                  ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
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

                  {(editing.customerLastName?.trim() ||
                    editing.customerFirstName?.trim() ||
                    editing.customerName?.trim()) && (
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
                    className="block min-h-[16px] text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Recapito telefonico <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="ord-customer-phone"
                    type="tel"
                    required
                    aria-required="true"
                    aria-invalid={missingRequiredFields.includes('customerPhone')}
                    value={editing.customerPhone || ''}
                    onChange={(e) => {
                      const nextPhone = e.target.value;
                      if (nextPhone.trim()) clearMissingField('customerPhone');
                      setEditing((p) => ({ ...p, customerPhone: nextPhone }));
                    }}
                    placeholder="es. 333 1234567"
                    className={`mt-1 w-full rounded-lg border px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100 ${
                      missingRequiredFields.includes('customerPhone')
                        ? 'border-red-400 dark:border-red-500 bg-red-50/40 dark:bg-red-950/30'
                        : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800'
                    }`}
                  />
                </div>

                <div>
                  <label
                    htmlFor="ord-request-date"
                    className="block min-h-[16px] text-xs font-semibold text-slate-700 dark:text-slate-300"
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
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="ord-delivery-date"
                    className="block min-h-[16px] text-xs font-semibold text-slate-700 dark:text-slate-300"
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
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              {/* Rigo 2: Descrizione, Note */}
              <div
                data-testid="ord-counter-row-2"
                className="grid grid-cols-1 gap-4 md:grid-cols-2"
              >
                <div>
                  <label
                    htmlFor="ord-model"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Descrizione articolo <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="ord-model"
                    type="text"
                    required
                    aria-required="true"
                    aria-invalid={missingRequiredFields.includes('model')}
                    value={editing.model || ''}
                    onChange={(e) => {
                      const nextModel = e.target.value;
                      if (nextModel.trim()) clearMissingField('model');
                      setEditing((p) => ({ ...p, model: nextModel }));
                    }}
                    placeholder="es. Custodia MagSafe trasparente iPhone 15 Pro"
                    className={`mt-1 w-full rounded-lg border px-3 py-2 text-sm text-slate-900 dark:text-slate-100 ${
                      missingRequiredFields.includes('model')
                        ? 'border-red-400 dark:border-red-500 bg-red-50/40 dark:bg-red-950/30'
                        : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800'
                    }`}
                  />
                </div>

                <div>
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

              {/* Rigo 3: Costo tot, Acconto, Da pagare al ritiro */}
              <div
                data-testid="ord-counter-row-3"
                className="grid grid-cols-1 gap-4 sm:grid-cols-3"
              >
                <div>
                  <label
                    htmlFor="ord-price"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Costo tot (€) <span className="text-red-500">*</span>
                  </label>
                  <div className="relative mt-1">
                    <EuroPriceInput
                      id="ord-price"
                      required
                      aria-required="true"
                      aria-invalid={missingRequiredFields.includes('price')}
                      value={editing.price}
                      onValueChange={(amount) => {
                        if (amount > 0) clearMissingField('price');
                        setEditing((p) => ({ ...p, price: amount }));
                      }}
                      placeholder="0,00"
                      className={`w-full rounded-lg border pl-3 pr-8 py-2 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100 ${
                        missingRequiredFields.includes('price')
                          ? 'border-red-400 dark:border-red-500 bg-red-50/40 dark:bg-red-950/30'
                          : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800'
                      }`}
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
                      onValueChange={(amount) => {
                        setEditing((p) => ({ ...p, depositAmount: amount }));
                      }}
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
                  onFocus={() => {
                    brandFocusRef.current = editing.brand || '';
                  }}
                  onBlur={() => {
                    const currentVal = (editing.brand || '').trim();
                    if (currentVal && currentVal !== brandFocusRef.current.trim()) {
                      promptAddPresetIfMissing({
                        key: 'deviceBrands',
                        value: currentVal,
                      });
                    }
                  }}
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
                  value={sanitizeSpareStatusForItemType(
                    editing.status || 'da_ordinare',
                    'ricambio',
                    editing.category
                  )}
                  onChange={(e) =>
                    setEditing((p) => ({ ...p, status: e.target.value as SparePartStatus }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                >
                  <option value="da_ordinare">Da ordinare</option>
                  <option value="ordinato">Ordinato</option>
                  <option value="disponibile">Disponibile</option>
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

                  const nextStatus = getNextOrderStatus(sp);
                  const nextStatusMeta = getStatusDisplay(nextStatus, accessory);

                  return (
                    <tr
                      key={sp.id}
                      data-order-type={accessory ? 'accessorio' : 'ricambio'}
                      data-order-status={sp.status}
                      className={`transition-colors ${statusMeta.rowClass}`}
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

                      {/* Col 5: Stato ordine (click-to-advance with color feedback) */}
                      <td className="px-4 py-3 align-top">
                        <div className="flex flex-col items-start gap-1">
                          <button
                            type="button"
                            disabled={isBusy}
                            data-testid={`order-status-toggle-${sp.id}`}
                            data-order-status={sp.status}
                            onClick={() => void handleAdvanceStatus(sp, nextStatus)}
                            title={
                              !accessory && nextStatus === 'disponibile'
                                ? 'Clicca per passare a: Disponibile in laboratorio (sposta nel listino Preventivi)'
                                : `Clicca per passare a: ${nextStatusMeta.label}`
                            }
                            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap ${statusMeta.badgeClass}`}
                          >
                            <span
                              className={`h-2 w-2 shrink-0 rounded-full ${statusMeta.dotClass}`}
                              aria-hidden="true"
                            />
                            <span>{statusMeta.label}</span>
                          </button>
                          {sp.status === 'ordinato' && orderedDate && (
                            <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                              Ordinato il {orderedDate}
                            </span>
                          )}
                          {sp.status === 'disponibile' && arrivedDate && (
                            <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                              Arrivato il {arrivedDate}
                            </span>
                          )}
                          {sp.status === 'consegnato' && (
                            <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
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
                              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/60 px-2.5 text-xs font-semibold text-blue-800 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60 disabled:opacity-50 whitespace-nowrap"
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
                              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 px-2.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 disabled:opacity-50 whitespace-nowrap"
                            >
                              <Truck className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Segna arrivato</span>
                            </button>
                          )}

                          {sp.status === 'disponibile' && canOrderTransitionToDelivered(sp) && (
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
                              className="inline-flex h-8 items-center gap-1 rounded-md border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/60 px-2.5 text-xs font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/60 disabled:opacity-50 whitespace-nowrap"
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
