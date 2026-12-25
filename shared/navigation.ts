export type AppSectionId =
  | 'dashboard'
  | 'riparazioni'
  | 'preventivi'
  | 'appuntamenti'
  | 'promemoria'
  | 'ordini'
  | 'usato';

export type RepairsNavSubTab =
  | 'accetta'
  | 'veloce'
  | 'lista'
  | 'ricambi'
  | 'clienti'
  | 'impostazioni'
  | 'dettaglio';

export interface AppNavStep {
  section: AppSectionId;
  repairsSubTab: RepairsNavSubTab;
  selectedRepairId: string | null;
}

export const DASHBOARD_NAV_STEP: AppNavStep = {
  section: 'dashboard',
  repairsSubTab: 'lista',
  selectedRepairId: null,
};

export function normalizeNavStep(step: AppNavStep): AppNavStep {
  if (step.section !== 'riparazioni') {
    return {
      section: step.section,
      repairsSubTab: 'lista',
      selectedRepairId: null,
    };
  }
  const needsRepairId =
    step.repairsSubTab === 'dettaglio' ||
    step.repairsSubTab === 'accetta' ||
    step.repairsSubTab === 'veloce';
  return {
    section: 'riparazioni',
    repairsSubTab: step.repairsSubTab,
    selectedRepairId: needsRepairId ? step.selectedRepairId : null,
  };
}

export function isSameNavStep(a: AppNavStep, b: AppNavStep): boolean {
  const na = normalizeNavStep(a);
  const nb = normalizeNavStep(b);
  return (
    na.section === nb.section &&
    na.repairsSubTab === nb.repairsSubTab &&
    na.selectedRepairId === nb.selectedRepairId
  );
}

/**
 * Records `fromStep` onto the navigation history stack when transitioning to a distinct `toStep`.
 * Deduplicates consecutive identical entries and caps the history length cleanly.
 */
export function pushNavHistory(
  history: AppNavStep[],
  fromStep: AppNavStep,
  toStep: AppNavStep,
  maxLength = 40
): AppNavStep[] {
  const normFrom = normalizeNavStep(fromStep);
  const normTo = normalizeNavStep(toStep);
  if (isSameNavStep(normFrom, normTo)) {
    return history;
  }
  // Do not clutter history with blank/reserving acceptance placeholders without a ticket id
  if (
    normFrom.section === 'riparazioni' &&
    normFrom.repairsSubTab === 'accetta' &&
    !normFrom.selectedRepairId
  ) {
    return history;
  }
  const last = history[history.length - 1];
  const next = last && isSameNavStep(last, normFrom) ? history : [...history, normFrom];
  return next.length > maxLength ? next.slice(next.length - maxLength) : next;
}

/**
 * Resolves the logical parent step when the history stack is empty.
 */
export function getFallbackParentStep(currentStep: AppNavStep): AppNavStep | null {
  const curr = normalizeNavStep(currentStep);
  if (curr.section === 'dashboard') {
    return null;
  }
  if (
    curr.section === 'riparazioni' &&
    (curr.repairsSubTab === 'dettaglio' ||
      curr.repairsSubTab === 'accetta' ||
      curr.repairsSubTab === 'veloce' ||
      curr.repairsSubTab === 'impostazioni' ||
      curr.repairsSubTab === 'ricambi')
  ) {
    return {
      section: 'riparazioni',
      repairsSubTab: 'lista',
      selectedRepairId: null,
    };
  }
  return DASHBOARD_NAV_STEP;
}

/**
 * Pops the most recent valid previous step from the navigation stack, skipping steps identical
 * to `currentStep` or pointing to deleted repair tickets. Falls back cleanly to the parent view.
 */
export function resolvePreviousNavStep(
  history: AppNavStep[],
  currentStep: AppNavStep,
  validRepairIds?: ReadonlySet<string>
): { target: AppNavStep | null; nextHistory: AppNavStep[] } {
  const curr = normalizeNavStep(currentStep);
  const remaining = [...history];

  while (remaining.length > 0) {
    const candidate = normalizeNavStep(remaining.pop()!);
    if (isSameNavStep(candidate, curr)) {
      continue;
    }
    if (
      candidate.section === 'riparazioni' &&
      (candidate.repairsSubTab === 'dettaglio' ||
        candidate.repairsSubTab === 'accetta' ||
        candidate.repairsSubTab === 'veloce') &&
      candidate.selectedRepairId &&
      validRepairIds &&
      !validRepairIds.has(candidate.selectedRepairId)
    ) {
      continue;
    }
    return { target: candidate, nextHistory: remaining };
  }

  return { target: getFallbackParentStep(curr), nextHistory: [] };
}

export function formatNavStepLabel(step: AppNavStep | null): string {
  if (!step) return 'Dashboard';
  const norm = normalizeNavStep(step);
  if (norm.section === 'dashboard') return 'Dashboard';
  if (norm.section === 'preventivi') return 'Preventivi';
  if (norm.section === 'ordini') return 'Ordini ricambi e accessori';
  if (norm.section === 'appuntamenti') return 'Appuntamenti';
  if (norm.section === 'promemoria') return 'Promemoria';
  if (norm.section === 'usato') return 'Usato';
  switch (norm.repairsSubTab) {
    case 'accetta':
      return 'Accetta riparazione';
    case 'veloce':
      return 'Riparazione veloce';
    case 'dettaglio':
      return 'Scheda riparazione';
    case 'clienti':
      return 'Rubrica clienti';
    case 'impostazioni':
      return 'Impostazioni riparazioni';
    case 'ricambi':
      return 'Ricambi da ordinare';
    default:
      return 'Lista riparazioni';
  }
}
