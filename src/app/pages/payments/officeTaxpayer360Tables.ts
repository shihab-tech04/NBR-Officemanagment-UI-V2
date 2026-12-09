import type { ColDef, FilterDef, MobileCardMapping, TableRow } from '../modulePageUtils';
import type { StoryNotice, StoryPayment } from './story1OfficeApi';
import type { OfficeCorrectionInquiry, OfficeInitiatedCorrection } from './correctionReviewApi';
import {officeInitiationStatus,officeInitiationChangeFields} from './officeInitiationHistory';
import { formatLocalizedDateTime } from '../../utils/localeFormatting';
import { getOfficePaymentItems, officeMoney, type OfficePaymentItem } from './officeTransactionDetails';
import { demoTinFor, paymentServiceName, toStoryPaymentRow, verifiedGiftDetails } from './story1PaymentPresentation';
import {
  maskOverviewTin,
  NOT_RECORDED,
  overviewDate,
  overviewHeadLabel,
  overviewLines,
  overviewMethod,
  recordedService,
  safeOverviewName,
  serviceLabel,
  type OverviewLine,
} from './officePaymentReferenceModel';
import {
  linkedScopedOfficeInitiatedCorrections,
  canViewTaxpayerPaymentParent,
  taxpayerScopedLines,
  type TaxpayerDashboardFilters,
  type TaxpayerIdentityScope,
} from './officeTaxpayerDashboardModel';

const validTin = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{12,13}$/.test(value);

const validAmount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0;

const clean = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : '';

export const PAYMENT_SERVICE_NAME_BN: Record<string, string> = {
  TAX_WITH_RETURN: 'রিটার্নের সাথে কর',
  ADVANCE_TAX: 'অগ্রিম কর',
  ASSESSED_DEMAND: 'নির্ধারিত দাবি',
  PENALTY: 'জরিমানা পরিশোধ',
  SOURCE_TAX_DEPOSIT: 'উৎসে কর জমা',
  APPELLATE_TRIBUNAL: 'আপিল ট্রাইব্যুনাল পরিশোধ',
  OTHER_TAX_PAYMENT: 'অন্যান্য কর পরিশোধ',
  TRAVEL_TAX: 'ভ্রমণ কর',
  GIFT_TAX: 'দানকর',
};

export function localizedServiceName(code: string, language: 'en' | 'bn'): string {
  if (!code || code === NOT_RECORDED) return language === 'bn' ? 'নথিভুক্ত নয়' : 'Not recorded';
  if (language === 'bn') return PAYMENT_SERVICE_NAME_BN[code] ?? serviceLabel(code);
  return paymentServiceName[code] ?? serviceLabel(code);
}

/** Map raw technical payment status strings to clean Office StatusBadge keys. */
export function readablePaymentStatus(status: string): string {
  const normalized = status.trim().toUpperCase();
  if (normalized === 'SIMULATED_SUCCESS' || normalized === 'SUCCESS' || normalized === 'COMPLETED') {
    return 'Completed';
  }
  if (normalized === 'PENDING' || normalized === 'SIMULATED_PENDING') {
    return 'Pending';
  }
  if (normalized === 'AWAITING_PAYMENT' || normalized === 'INITIATED' || normalized === 'AWAITING_BANK_PAYMENT') {
    return 'Awaiting bank payment';
  }
  if (normalized === 'FAILED' || normalized === 'SIMULATED_FAILED') {
    return 'Failed';
  }
  if (normalized === 'CANCELLED') {
    return 'Cancelled';
  }
  if (normalized === 'IN_PROGRESS' || normalized === 'PROCESSING') {
    return 'In Progress';
  }
  return status.trim() ? status.replace(/_/g, ' ') : 'Pending';
}

/** Map raw StoryNotice / event types to clean, localized Office labels without exposing internal enum slugs. */
export function readableNoticeTypeLabel(rawType: string, language: 'en' | 'bn'): string {
  const bn = language === 'bn';
  const normalized = clean(rawType).toUpperCase();
  const labels: Record<string, [string, string]> = {
    NEW_SIMULATED_PAYMENT: ['Payment Notice', 'পেমেন্ট বিজ্ঞপ্তি'],
    PAYMENT_RECORDED: ['Payment Recorded Notice', 'পেমেন্ট নথিভুক্তি বিজ্ঞপ্তি'],
    CORRECTION_SUBMITTED: ['Correction Notice', 'সংশোধন বিজ্ঞপ্তি'],
    CORRECTION_DECIDED: ['Correction Decision Notice', 'সংশোধন সিদ্ধান্ত বিজ্ঞপ্তি'],
    CORRECTION_REVIEWED: ['Correction Review Notice', 'সংশোধন পর্যালোচনা বিজ্ঞপ্তি'],
    UNSOLICITED_PAYMENT_REPORT: ['Unsolicited Payment Report', 'অনাকাঙ্ক্ষিত পেমেন্ট প্রতিবেদন'],
  };
  if (labels[normalized]) {
    return bn ? labels[normalized][1] : labels[normalized][0];
  }
  if (!normalized) return bn ? 'পেমেন্ট বিজ্ঞপ্তি' : 'Payment Notice';
  return normalized
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/\b\w/g, ch => ch.toUpperCase());
}

function buildTinSet(scope: TaxpayerIdentityScope): Set<string> {
  const tins = new Set<string>();
  if (validTin(scope.tin)) tins.add(scope.tin);
  if (validTin(scope.verifiedTin)) tins.add(scope.verifiedTin);
  return tins;
}

function resolvePayerTin(
  payment: StoryPayment,
  accountTinMap?: ReadonlyMap<string, string>,
): string {
  const d = payment.details;
  if (validTin(d?.payerTin)) return d.payerTin;
  const payerId = clean(d?.payerId);
  if (!payerId) return '';
  const mapped = accountTinMap?.get(payerId) || demoTinFor(payerId);
  return validTin(mapped) ? mapped : '';
}

function resolvePayerDisplayName(
  payment: StoryPayment,
  accountTinMap?: ReadonlyMap<string, string>,
  language: 'en' | 'bn' = 'en',
): string {
  const d = payment.details;
  const safeName = safeOverviewName(d?.payerName);
  if (safeName && safeName !== '—') return safeName;
  const payerId = clean(d?.payerId);
  if (payerId && /^user(?:[1-9]|[1-4][0-9]|5[0-5])$/.test(payerId)) return payerId;
  const payerTin = resolvePayerTin(payment, accountTinMap);
  if (payerTin) return maskOverviewTin(payerTin);
  return language === 'bn' ? 'নথিভুক্ত নয়' : 'Not recorded';
}

function stripTrailingTin(label: string, tin?: string): string {
  const trimmed = safeOverviewName(label).trim();
  if (!tin) return trimmed;
  const masked = maskOverviewTin(tin);
  for (const suffix of [' · ' + tin, ' · ' + masked]) {
    if (trimmed.endsWith(suffix)) return trimmed.slice(0, -suffix.length).trim();
  }
  if (trimmed === 'TIN ' + tin || trimmed === 'TIN ' + masked) return '';
  return trimmed;
}

function formatMaskedIdentity(name: string, tin: string | undefined, language: 'en' | 'bn'): string {
  const masked = tin && validTin(tin) ? maskOverviewTin(tin) : '';
  const cleanName = stripTrailingTin(name, tin);
  if (cleanName && masked) return `${cleanName}\nTIN ${masked}`;
  if (cleanName) return cleanName;
  if (masked) return `TIN ${masked}`;
  return language === 'bn' ? 'নথিভুক্ত নয়' : 'Not recorded';
}

function formatAssessmentYears(years: readonly string[], language: 'en' | 'bn'): string {
  const cleanYears = [...new Set(years.map(y => y.trim()).filter(y => y && y !== '—'))];
  if (!cleanYears.length) return language === 'bn' ? 'করবর্ষ: নথিভুক্ত নয়' : 'AY: Not recorded';
  return (language === 'bn' ? 'করবর্ষ ' : 'AY ') + cleanYears.join(', ');
}

export function dashboardFiltersToPaymentListFilters(
  filters: TaxpayerDashboardFilters,
): Record<string, string> {
  const result: Record<string, string> = {};
  if (filters.year) result.assessment_year = filters.year;
  if (filters.service) result.service = filters.service;
  if (filters.head) result.head = filters.head;
  if (filters.from) result.from = filters.from;
  if (filters.to) result.to = filters.to;
  return result;
}

/** Restore full authorized transaction summary fields when opening OfficeTransactionDrawer
 * from a filtered Taxpayer 360 Payments row so drawer/receipt totals stay strictly intact. */
export function resolveTaxpayer360TransactionRow(row: TableRow): TableRow {
  if (!row || typeof row !== 'object') return row;
  if (typeof row.__drawerAmount !== 'string') return row;
  return {
    ...row,
    amount: row.__drawerAmount,
    date: typeof row.__drawerDate === 'string' ? row.__drawerDate : row.date,
    assessment_year: typeof row.__drawerAssessmentYear === 'string'
      ? row.__drawerAssessmentYear
      : row.assessment_year,
    taxpayer_name: typeof row.__drawerTaxpayerName === 'string'
      ? row.__drawerTaxpayerName
      : row.taxpayer_name,
    tin: typeof row.__drawerTin === 'string' ? row.__drawerTin : row.tin,
  };
}

export type Taxpayer360TableProjection = {
  columns: ColDef[];
  rows: TableRow[];
  filters: FilterDef[];
  mobileMapping: MobileCardMapping;
};

export type Taxpayer360PaymentsProjection = Taxpayer360TableProjection;

export const TAXPAYER_360_PAYMENTS_MOBILE_MAPPING: MobileCardMapping = {
  primary: 'payment_head',
  identifier: 'facilitated_for',
  meta: ['facilitated_by', 'date', 'amount'],
  status: 'status',
  date: 'date',
  amount: 'amount',
};

export function buildTaxpayer360PaymentColumns(language: 'en' | 'bn'): ColDef[] {
  const bn = language === 'bn';
  const lbl = (en: string, be: string) => (bn ? be : en);
  return [
    { type: 'col', col: { key: 'payment_head', label: lbl('Payment Head', 'পেমেন্ট হেড'), truncate: 'none' } },
    { type: 'col', col: { key: 'date', label: lbl('Date & Time / AY', 'তারিখ ও সময় / করবর্ষ'), truncate: 'none' } },
    { type: 'col', col: { key: 'facilitated_by', label: lbl('Facilitated By', 'পেমেন্টকারী'), truncate: 'none' } },
    { type: 'col', col: { key: 'facilitated_for', label: lbl('Facilitated For', 'যার জন্য পেমেন্ট'), truncate: 'none' } },
    { type: 'col', col: { key: 'status', label: lbl('Status', 'অবস্থা'), badge: true } },
    { type: 'col', col: { key: 'amount', label: lbl('Amount (৳)', 'পরিমাণ (৳)'), align: 'right', truncate: 'none' } },
  ];
}

type ScopedAllocationPair = {
  line: OverviewLine;
  item: OfficePaymentItem | null;
};

function summarizeRecipientFields(
  payment: StoryPayment,
  pairs: readonly ScopedAllocationPair[],
  tins: ReadonlySet<string>,
  language: 'en' | 'bn',
): {
  facilitatedForCell: string;
  drawerTaxpayerName: string;
  drawerTin: string;
  matchedRecipientTin: string;
} {
  const bn = language === 'bn';
  const d = payment.details ?? {};
  const baseRow = toStoryPaymentRow(payment);
  const gift = payment.service === 'GIFT_TAX' ? verifiedGiftDetails(payment) : null;
  const items = pairs.map(p => p.item).filter((item): item is OfficePaymentItem => item !== null);

  if (gift) {
    return {
      facilitatedForCell: formatMaskedIdentity(gift.donor.name, gift.donor.tin, language),
      drawerTaxpayerName: gift.donor.name,
      drawerTin: gift.donor.tin,
      matchedRecipientTin: gift.donor.tin,
    };
  }
  if (items.length > 0) {
    const uniqueRecipients: Array<{ name: string; tin?: string }> = [];
    const seenKeys = new Set<string>();
    for (const item of items) {
      const key = item.taxpayerTin ? `tin:${item.taxpayerTin}` : `name:${item.taxpayer}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      uniqueRecipients.push({ name: item.taxpayer, tin: item.taxpayerTin });
    }
    const first = uniqueRecipients[0];
    const baseFor = formatMaskedIdentity(first.name, first.tin, language);
    const extraCount = uniqueRecipients.length - 1;
    const facilitatedForCell = extraCount > 0
      ? `${baseFor} (${bn ? `+${extraCount} জন` : `+${extraCount} more`})`
      : baseFor;
    const drawerTaxpayerName = uniqueRecipients
      .map(r => stripTrailingTin(r.name, r.tin) || (r.tin ? `TIN ${r.tin}` : '—'))
      .join(', ');
    const itemTins = uniqueRecipients.map(r => r.tin).filter(validTin);
    return {
      facilitatedForCell,
      drawerTaxpayerName,
      drawerTin: itemTins.join(', ') || '—',
      matchedRecipientTin: itemTins.find(tin => tins.has(tin)) ?? '',
    };
  }

  const fallbackTin = validTin(d.taxpayerTin) ? d.taxpayerTin : '';
  const fallbackName = clean(d.taxpayerName) || String(baseRow.taxpayer_name ?? '');
  return {
    facilitatedForCell: formatMaskedIdentity(fallbackName, fallbackTin, language),
    drawerTaxpayerName: stripTrailingTin(fallbackName, fallbackTin) || '—',
    drawerTin: fallbackTin || '—',
    matchedRecipientTin: validTin(fallbackTin) && tins.has(fallbackTin) ? fallbackTin : '',
  };
}

function summarizeHeadAndAmount(
  payment: StoryPayment,
  pairs: readonly ScopedAllocationPair[],
  language: 'en' | 'bn',
): {
  scopedMinor: number | null;
  headKeys: string[];
  normalizedYears: string[];
  paymentHeadCell: string;
} {
  const bn = language === 'bn';
  const tr = (en: string, be: string) => (bn ? be : en);
  const d = payment.details ?? {};
  const serviceCode = recordedService(payment);
  const serviceName = localizedServiceName(serviceCode, language);
  const items = pairs.map(p => p.item).filter((item): item is OfficePaymentItem => item !== null);

  let scopedMinor: number | null = null;
  if (items.length > 0) {
    scopedMinor = items.reduce((sum, item) => sum + item.amountMinor, 0);
  } else if (validAmount(payment.amountMinor) || (payment.service === 'TRAVEL_TAX' && payment.amountMinor === 0)) {
    scopedMinor = payment.amountMinor;
  }

  const headKeys: string[] = [];
  const headDisplayNames: string[] = [];
  for (const { line } of pairs) {
    if (!headKeys.includes(line.headKey)) headKeys.push(line.headKey);
    const label = line.head === NOT_RECORDED
      ? serviceName
      : overviewHeadLabel(line, language);
    if (!headDisplayNames.includes(label)) headDisplayNames.push(label);
  }
  if (!headDisplayNames.length && items.length) {
    for (const item of items) {
      const label = item.economicCode ? `${item.economicCode} · ${item.service}` : item.service;
      if (!headDisplayNames.includes(label)) headDisplayNames.push(label);
    }
  }
  if (!headDisplayNames.length) {
    headDisplayNames.push(serviceName);
  }

  const itemCount = items.length || pairs.length;
  const primaryHead = headDisplayNames[0] ?? tr('Not recorded', 'নথিভুক্ত নয়');
  const multiIndicator = itemCount > 1
    ? (bn ? ` (+${itemCount - 1}টি আইটেম)` : ` (+${itemCount - 1} more)`)
    : '';
  const receiptRef = clean(d.receiptReference);
  const certRef = payment.service === 'GIFT_TAX' ? '' : clean(payment.certificateReference);
  const displayRef = receiptRef || certRef || payment.id;
  const paymentHeadCell = `${primaryHead}${multiIndicator}\n${serviceName} · ${displayRef}`;

  const rawYears = items.length
    ? items.map(item => item.assessmentYear).filter(y => y && y !== '—')
    : pairs.map(p => p.line.year).filter(Boolean);
  if (!rawYears.length && clean(d.assessmentYear)) {
    rawYears.push(clean(d.assessmentYear));
  }
  const normalizedYears = [...new Set(rawYears.map(y => y.replace(/–/g, '-')))];

  return { scopedMinor, headKeys, normalizedYears, paymentHeadCell };
}

export function buildTaxpayer360PaymentProjection(
  payments: readonly StoryPayment[],
  scope: TaxpayerIdentityScope,
  accountTinMap: ReadonlyMap<string, string> | undefined,
  language: 'en' | 'bn',
  activeFilters?: Record<string, string>,
): Taxpayer360PaymentsProjection {
  const bn = language === 'bn';
  const tr = (en: string, be: string) => (bn ? be : en);
  const tins = buildTinSet(scope);
  const columns = buildTaxpayer360PaymentColumns(language);
  if (!tins.size) {
    return {
      columns,
      rows: [],
      filters: [],
      mobileMapping: TAXPAYER_360_PAYMENTS_MOBILE_MAPPING,
    };
  }

  const allOverviewLines = overviewLines(payments);
  const overviewByParent = new Map<string, OverviewLine[]>();
  for (const line of allOverviewLines) {
    const existing = overviewByParent.get(line.parent.id) ?? [];
    existing.push(line);
    overviewByParent.set(line.parent.id, existing);
  }

  const headLabelMap = new Map<string, string>();
  const serviceOptions = new Set<string>();
  const yearOptions = new Set<string>();
  const statusOptions = new Set<string>();

  const filterYear = clean(activeFilters?.assessment_year).replace(/–/g, '-');
  const normFilterYear = filterYear === 'All' ? '' : filterYear;
  const filterService = clean(activeFilters?.service);
  const normFilterService = filterService === 'All' ? '' : filterService;
  const filterHead = clean(activeFilters?.head);
  const normFilterHead = filterHead === 'All' ? '' : filterHead;
  const filterStatus = clean(activeFilters?.status);
  const normFilterStatus = filterStatus === 'All' ? '' : filterStatus;
  const filterFrom = clean(activeFilters?.from);
  const filterTo = clean(activeFilters?.to);

  const rows: TableRow[] = [];

  for (const payment of payments) {
    const isPayer = canViewTaxpayerPaymentParent(payment, scope, accountTinMap);
    const d = payment.details ?? {};
    const allItems = getOfficePaymentItems(payment);
    const hasItemPayload = Boolean(
      d.lines?.length ||
      d.allocations?.length ||
      d.passengers?.length ||
      d.receiptSnapshot?.allocationItems?.length,
    );

    const parentOverviewLines = [...(overviewByParent.get(payment.id) ?? [])]
      .sort((a, b) => a.index - b.index);

    const scopedPairs: ScopedAllocationPair[] = [];
    if (allItems.length > 0 && parentOverviewLines.length === allItems.length) {
      for (let i = 0; i < allItems.length; i++) {
        const item = allItems[i];
        const line = parentOverviewLines[i];
        if (isPayer || (validTin(item.taxpayerTin) && tins.has(item.taxpayerTin))) {
          scopedPairs.push({ line, item });
        }
      }
    } else {
      const belongsWithoutItems =
        !hasItemPayload &&
        (isPayer || (validTin(d.taxpayerTin) && tins.has(d.taxpayerTin)));
      if (belongsWithoutItems && parentOverviewLines.length > 0) {
        scopedPairs.push({ line: parentOverviewLines[0], item: null });
      }
    }

    if (!scopedPairs.length) continue;

    // Collect unfiltered dropdown options across ALL scoped allocations of this taxpayer.
    const serviceCode = recordedService(payment);
    const serviceName = localizedServiceName(serviceCode, language);
    const status = readablePaymentStatus(payment.status);
    serviceOptions.add(serviceCode);
    statusOptions.add(status);

    for (const { line } of scopedPairs) {
      const headLbl = line.head === NOT_RECORDED
        ? tr('Not recorded', 'নথিভুক্ত নয়')
        : overviewHeadLabel(line, language);
      headLabelMap.set(line.headKey, headLbl);
      if (line.year) yearOptions.add(line.year);
    }
    if (!allItems.length && clean(d.assessmentYear)) {
      yearOptions.add(clean(d.assessmentYear).replace(/–/g, '-'));
    }

    // Apply parent-level filters first.
    const txDate = overviewDate(payment.createdAt);
    if (normFilterService && serviceCode !== normFilterService) continue;
    if (normFilterStatus && status !== normFilterStatus) continue;
    if (filterFrom && (!txDate || txDate < filterFrom)) continue;
    if (filterTo && (!txDate || txDate > filterTo)) continue;

    // Apply joint allocation-level filters (assessment_year + head on the SAME allocation).
    const matchedPairs = (normFilterYear || normFilterHead)
      ? scopedPairs.filter(({ line }) =>
          (!normFilterYear || line.year === normFilterYear) &&
          (!normFilterHead || line.headKey === normFilterHead),
        )
      : scopedPairs;
    if (!matchedPairs.length) continue;

    const fullSummary = summarizeHeadAndAmount(payment, scopedPairs, language);
    const filteredSummary = matchedPairs.length === scopedPairs.length
      ? fullSummary
      : summarizeHeadAndAmount(payment, matchedPairs, language);

    const fullRecipients = summarizeRecipientFields(payment, scopedPairs, tins, language);
    const filteredRecipients = matchedPairs.length === scopedPairs.length
      ? fullRecipients
      : summarizeRecipientFields(payment, matchedPairs, tins, language);

    const baseRow = toStoryPaymentRow(payment);
    const receiptRef = clean(d.receiptReference);
    const certRef = payment.service === 'GIFT_TAX' ? '' : clean(payment.certificateReference);

    const parsedDate = Date.parse(payment.createdAt);
    const dateTimeStr = Number.isFinite(parsedDate)
      ? formatLocalizedDateTime(payment.createdAt, language, 'Asia/Dhaka')
      : tr('Not recorded', 'নথিভুক্ত নয়');
    const dateCell = `${dateTimeStr}\n${formatAssessmentYears(filteredSummary.normalizedYears, language)}`;
    const fullDateCell = `${dateTimeStr}\n${formatAssessmentYears(fullSummary.normalizedYears, language)}`;

    const payerName = resolvePayerDisplayName(payment, accountTinMap, language);
    const payerTin = resolvePayerTin(payment, accountTinMap);
    const facilitatedByCell = formatMaskedIdentity(payerName, payerTin, language);

    const amountStr = filteredSummary.scopedMinor !== null
      ? officeMoney(filteredSummary.scopedMinor, language)
      : '—';
    const fullAmountStr = fullSummary.scopedMinor !== null
      ? officeMoney(fullSummary.scopedMinor, language)
      : '—';
    const methodLabel = overviewMethod(payment);

    const allocationTuples = [...new Set(matchedPairs.map(({ line }) => `${line.year}::${line.headKey}`))].join('|');

    rows.push({
      key: payment.id,
      payment_head: filteredSummary.paymentHeadCell,
      date: dateCell,
      facilitated_by: facilitatedByCell,
      facilitated_for: filteredRecipients.facilitatedForCell,
      status,
      amount: amountStr,
      sort_date: Number.isFinite(parsedDate) ? parsedDate : null,
      sort_amount: filteredSummary.scopedMinor,
      // Drawer & filter metadata (excluded from table columns, search & CSV)
      payment_ref: payment.id,
      acs_reference: receiptRef || '—',
      certificate_reference: certRef || '—',
      notice_reference: clean(d.noticeReference) || '—',
      taxpayer_name: filteredRecipients.drawerTaxpayerName || '—',
      tin: filteredRecipients.drawerTin || '—',
      payer_name: payerName,
      payment_type: serviceLabel(serviceCode),
      assessment_year: filteredSummary.normalizedYears.length ? filteredSummary.normalizedYears.join(', ') : '—',
      financial_receipt_status: String(baseRow.financial_receipt_status ?? status),
      ledger_status: String(baseRow.ledger_status ?? 'Tax credit not verified'),
      payment_channel: methodLabel === NOT_RECORDED ? '—' : methodLabel,
      __filter_service: serviceCode,
      __filter_heads: filteredSummary.headKeys.join('|'),
      __filter_date: txDate,
      __allocation_tuples: allocationTuples,
      __drawerAmount: fullAmountStr,
      __drawerDate: fullDateCell,
      __drawerAssessmentYear: fullSummary.normalizedYears.length ? fullSummary.normalizedYears.join(', ') : '—',
      __drawerTaxpayerName: fullRecipients.drawerTaxpayerName || '—',
      __drawerTin: fullRecipients.drawerTin || '—',
      __drawerNoScope: isPayer,
      __drawerScopeTin: !isPayer ? (fullRecipients.matchedRecipientTin || scope.verifiedTin || scope.tin) : undefined,
      __drawerScopeYear: 'all',
    });
  }

  rows.sort((a, b) => {
    const da = typeof a.sort_date === 'number' ? a.sort_date : -Infinity;
    const db = typeof b.sort_date === 'number' ? b.sort_date : -Infinity;
    return db - da || String(a.payment_ref ?? '').localeCompare(String(b.payment_ref ?? ''));
  });

  const sortedYears = [...yearOptions].sort().reverse();
  const sortedServices = [...serviceOptions].sort();
  const sortedHeads = [...headLabelMap.keys()].sort();
  const sortedStatuses = [...statusOptions].sort();

  const filters: FilterDef[] = [
    {
      key: 'assessment_year',
      label: tr('Assessment Year', 'করবর্ষ'),
      type: 'select',
      options: ['', ...sortedYears],
      useProvidedOptions: true,
      optionLabels: Object.fromEntries([
        ['', tr('All', 'সব')],
        ...sortedYears.map(y => [y, y]),
      ]),
    },
    {
      key: 'service',
      label: tr('Tax Service', 'কর সেবা'),
      type: 'select',
      options: ['', ...sortedServices],
      useProvidedOptions: true,
      optionLabels: Object.fromEntries([
        ['', tr('All', 'সব')],
        ...sortedServices.map(s => [s, localizedServiceName(s, language)]),
      ]),
    },
    {
      key: 'head',
      label: tr('Payment Head', 'পেমেন্ট হেড'),
      type: 'select',
      options: ['', ...sortedHeads],
      useProvidedOptions: true,
      optionLabels: Object.fromEntries([
        ['', tr('All', 'সব')],
        ...sortedHeads.map(h => [h, headLabelMap.get(h) ?? h]),
      ]),
    },
    {
      key: 'status',
      label: tr('Status', 'অবস্থা'),
      type: 'select',
      options: ['', ...sortedStatuses],
      useProvidedOptions: true,
      optionLabels: Object.fromEntries([
        ['', tr('All', 'সব')],
        ...sortedStatuses.map(s => [s, s]),
      ]),
    },
    { key: 'from', label: tr('From Date', 'শুরুর তারিখ'), type: 'date' },
    { key: 'to', label: tr('To Date', 'শেষ তারিখ'), type: 'date' },
  ];

  return {
    columns,
    rows,
    filters,
    mobileMapping: TAXPAYER_360_PAYMENTS_MOBILE_MAPPING,
  };
}

/* -------------------------------------------------------------------------- */
/* Phase 03 — Taxpayer 360 Corrections Tab Projection                         */
/* -------------------------------------------------------------------------- */

export const TAXPAYER_360_CORRECTIONS_MOBILE_MAPPING: MobileCardMapping = {
  primary: 'request_summary',
  identifier: 'id',
  meta: ['original_reference', 'resolution_summary'],
  status: 'status',
  date: 'submitted_at',
};

export function buildTaxpayer360CorrectionColumns(language: 'en' | 'bn'): ColDef[] {
  const bn = language === 'bn';
  const lbl = (en: string, be: string) => (bn ? be : en);
  return [
    { type: 'col', col: { key: 'id', label: lbl('Request Ref', 'আবেদন রেফারেন্স'), truncate: 'none' } },
    { type: 'col', col: { key: 'original_reference', label: lbl('Payment Ref', 'পেমেন্ট রেফারেন্স'), truncate: 'none' } },
    { type: 'col', col: { key: 'request_summary', label: lbl('Type & Reason', 'ধরন ও কারণ'), truncate: 'none' } },
    { type: 'col', col: { key: 'submitted_at', label: lbl('Submitted Date', 'জমার তারিখ'), truncate: 'none' } },
    { type: 'col', col: { key: 'resolution_summary', label: lbl('Resolution', 'নিষ্পত্তির তথ্য'), truncate: 'none' } },
    { type: 'col', col: { key: 'status', label: lbl('Status', 'অবস্থা'), badge: true } },
  ];
}

function indexPaymentsByRef(payments: readonly StoryPayment[]) {
  const byId = new Map<string, StoryPayment>();
  const byReceipt = new Map<string, StoryPayment[]>();
  for (const p of payments) {
    if (!p || !clean(p.id)) continue;
    byId.set(p.id, p);
    const receipt = clean(p.details?.receiptReference);
    if (receipt) {
      byReceipt.set(receipt, [...(byReceipt.get(receipt) ?? []), p]);
    }
  }
  return { byId, byReceipt };
}

function resolveLinkedPayment(
  sourcePaymentId: string | null | undefined,
  sourcePaymentKind: string | null | undefined,
  originalReference: string,
  byId: ReadonlyMap<string, StoryPayment>,
  byReceipt: ReadonlyMap<string, StoryPayment[]>,
): StoryPayment | null {
  if (sourcePaymentId) {
    if (sourcePaymentKind && sourcePaymentKind !== 'TAXPAY_STORY_PAYMENT') return null;
    return byId.get(sourcePaymentId) ?? null;
  }
  const ref = clean(originalReference);
  if (!ref) return null;
  const direct = byId.get(ref);
  const receiptMatches = byReceipt.get(ref) ?? [];
  const all = new Map<string, StoryPayment>();
  if (direct) all.set(direct.id, direct);
  for (const m of receiptMatches) all.set(m.id, m);
  return all.size === 1 ? [...all.values()][0] : null;
}

export function buildTaxpayer360CorrectionProjection(params: {
  taxpayerCorrectionRows: readonly TableRow[];
  inquiries: readonly OfficeCorrectionInquiry[];
  officeInitiated: readonly OfficeInitiatedCorrection[];
  payments: readonly StoryPayment[];
  scope: TaxpayerIdentityScope;
  accountTinMap?: ReadonlyMap<string, string>;
  language: 'en' | 'bn';
}): Taxpayer360TableProjection {
  const {
    taxpayerCorrectionRows,
    inquiries,
    officeInitiated,
    payments,
    scope,
    accountTinMap,
    language,
  } = params;
  const bn = language === 'bn';
  const tr = (en: string, be: string) => (bn ? be : en);
  const columns = buildTaxpayer360CorrectionColumns(language);

  const scopedLines = taxpayerScopedLines(payments, scope, accountTinMap);
  const scopedParentIds = new Set(scopedLines.map(l => l.parent.id));
  const linesByParent = new Map<string, OverviewLine[]>();
  for (const line of scopedLines) {
    linesByParent.set(line.parent.id, [...(linesByParent.get(line.parent.id) ?? []), line]);
  }
  const { byId, byReceipt } = indexPaymentsByRef(payments);
  const inquiryById = new Map(inquiries.map(i => [i.requestId, i]));

  const headLabelMap = new Map<string, string>();
  const serviceOptions = new Set<string>();
  const yearOptions = new Set<string>();
  const statusOptions = new Set<string>();

  for (const line of scopedLines) {
    const headLbl = line.head === NOT_RECORDED
      ? tr('Not recorded', 'নথিভুক্ত নয়')
      : overviewHeadLabel(line, language);
    headLabelMap.set(line.headKey, headLbl);
    if (line.year) yearOptions.add(line.year);
    serviceOptions.add(recordedService(line.parent));
  }

  const rows: TableRow[] = [];
  const matchedInquiryList: OfficeCorrectionInquiry[] = [];

  for (const baseRow of taxpayerCorrectionRows) {
    const requestId = String(baseRow.__correctionInquiryId ?? '');
    const inquiry = inquiryById.get(requestId);
    if (!inquiry) continue;
    matchedInquiryList.push(inquiry);

    const linkedPayment = resolveLinkedPayment(
      inquiry.sourcePaymentId,
      inquiry.sourcePaymentKind,
      inquiry.originalReference,
      byId,
      byReceipt,
    );
    const parentLines = linkedPayment ? (linesByParent.get(linkedPayment.id) ?? []) : [];
    const years = [...new Set(parentLines.map(l => l.year).filter(Boolean))];
    const serviceCode = linkedPayment ? recordedService(linkedPayment) : '';
    const headKeys = [...new Set(parentLines.map(l => l.headKey).filter(Boolean))];
    const allocationTuples = [...new Set(parentLines.map(l => `${l.year}::${l.headKey}`))].join('|');

    const parsedSubmitted = Date.parse(inquiry.createdAt);
    const submittedAt = Number.isFinite(parsedSubmitted)
      ? formatLocalizedDateTime(inquiry.createdAt, language, 'Asia/Dhaka')
      : tr('Not recorded', 'নথিভুক্ত নয়');

    const caseOrigin = tr('Taxpayer-submitted inquiry', 'করদাতা কর্তৃক দাখিলকৃত');
    const caseType = String(baseRow.case_type ?? tr('Correction review', 'সংশোধন পর্যালোচনা'));
    const statusStr = String(baseRow.status ?? '—');
    if (statusStr && statusStr !== '—') statusOptions.add(statusStr);
    if (serviceCode) serviceOptions.add(serviceCode);
    for (const y of years) yearOptions.add(y);

    const paymentRefDisplay = linkedPayment && linkedPayment.id !== inquiry.originalReference
      ? `${inquiry.originalReference}\n${linkedPayment.id}`
      : inquiry.originalReference;

    rows.push({
      ...baseRow,
      original_reference: paymentRefDisplay,
      case_origin: caseOrigin,
      request_summary: `${caseType}\n${inquiry.reason}`,
      submitted_at: submittedAt,
      sort_date: Number.isFinite(parsedSubmitted) ? parsedSubmitted : null,
      assessment_year: years.join(', ') || '—',
      __filter_service: serviceCode,
      __filter_heads: headKeys.join('|'),
      __filter_date: linkedPayment ? overviewDate(linkedPayment.createdAt) : overviewDate(inquiry.createdAt),
      __allocation_tuples: allocationTuples,
    });
  }

  const unconfirmedInitiated = linkedScopedOfficeInitiatedCorrections(
    officeInitiated,
    scope,
    scopedParentIds,
    matchedInquiryList,
  );

  for (const item of unconfirmedInitiated) {
    const linkedPayment = byId.get(item.sourcePaymentId) ?? null;
    const parentLines = linkedPayment ? (linesByParent.get(linkedPayment.id) ?? []) : [];
    const years = [...new Set(parentLines.map(l => l.year).filter(Boolean))];
    const serviceCode = linkedPayment ? recordedService(linkedPayment) : '';
    const headKeys = [...new Set(parentLines.map(l => l.headKey).filter(Boolean))];
    const allocationTuples = [...new Set(parentLines.map(l => `${l.year}::${l.headKey}`))].join('|');

    const parsedSubmitted = Date.parse(item.createdAt);
    const submittedAt = Number.isFinite(parsedSubmitted)
      ? formatLocalizedDateTime(item.createdAt, language, 'Asia/Dhaka')
      : tr('Not recorded', 'নথিভুক্ত নয়');

    const statusStr = officeInitiationStatus(item,language);
    statusOptions.add(statusStr);
    if (serviceCode) serviceOptions.add(serviceCode);
    for (const y of years) yearOptions.add(y);

    const caseOrigin = tr('Office-initiated correction', 'অফিস-প্রণীত সংশোধন');
    const paymentRefDisplay = linkedPayment && linkedPayment.id !== item.originalReference
      ? `${item.originalReference}\n${linkedPayment.id}`
      : item.originalReference;

    rows.push({
      key: `office-initiation:${item.caseId}`,
      id: `COR-${item.caseId.slice(0, 8).toUpperCase()}`,
      original_reference: paymentRefDisplay,
      case_origin: caseOrigin,
      case_type: caseOrigin,
      request_summary: `${caseOrigin}\n${item.reason}`,
      submitted_at: submittedAt,
      resolution_summary: statusStr,
      status: statusStr,
      sort_date: Number.isFinite(parsedSubmitted) ? parsedSubmitted : null,
      reason: item.reason,
      requested_outcome: item.requestedOutcome,
      supporting_evidence: item.evidenceNote || '—',
      created_at: submittedAt,
      initiated_by_role: item.officerRole || '—',
      delivery_state: item.deliveryState,
      pending_delivery: item.sourceAppliedCorrection?tr('Confirmed by Taxpayer SQL','Taxpayer SQL দ্বারা নিশ্চিত'):tr('Waiting for Taxpayer SQL confirmation', 'Taxpayer SQL নিশ্চিতকরণের অপেক্ষায়'),
      ...officeInitiationChangeFields(item,language),
      assessment_year: years.join(', ') || '—',
      __filter_service: serviceCode,
      __filter_heads: headKeys.join('|'),
      __filter_date: linkedPayment ? overviewDate(linkedPayment.createdAt) : overviewDate(item.createdAt),
      __allocation_tuples: allocationTuples,
    });
  }

  rows.sort((a, b) => {
    const da = typeof a.sort_date === 'number' ? a.sort_date : -Infinity;
    const db = typeof b.sort_date === 'number' ? b.sort_date : -Infinity;
    return db - da || String(a.id ?? '').localeCompare(String(b.id ?? ''));
  });

  const sortedYears = [...yearOptions].sort().reverse();
  const sortedServices = [...serviceOptions].sort();
  const sortedHeads = [...headLabelMap.keys()].sort();
  const sortedStatuses = [...statusOptions].sort();

  const filters: FilterDef[] = [
    {
      key: 'assessment_year',
      label: tr('Assessment Year', 'করবর্ষ'),
      type: 'select',
      options: ['', ...sortedYears],
      useProvidedOptions: true,
      optionLabels: Object.fromEntries([['', tr('All', 'সব')], ...sortedYears.map(y => [y, y])]),
    },
    {
      key: 'service',
      label: tr('Tax Service', 'কর সেবা'),
      type: 'select',
      options: ['', ...sortedServices],
      useProvidedOptions: true,
      optionLabels: Object.fromEntries([
        ['', tr('All', 'সব')],
        ...sortedServices.map(s => [s, localizedServiceName(s, language)]),
      ]),
    },
    {
      key: 'head',
      label: tr('Payment Head', 'পেমেন্ট হেড'),
      type: 'select',
      options: ['', ...sortedHeads],
      useProvidedOptions: true,
      optionLabels: Object.fromEntries([
        ['', tr('All', 'সব')],
        ...sortedHeads.map(h => [h, headLabelMap.get(h) ?? h]),
      ]),
    },
    {
      key: 'status',
      label: tr('Status', 'অবস্থা'),
      type: 'select',
      options: ['', ...sortedStatuses],
      useProvidedOptions: true,
      optionLabels: Object.fromEntries([['', tr('All', 'সব')], ...sortedStatuses.map(s => [s, s])]),
    },
    { key: 'from', label: tr('From Date', 'শুরুর তারিখ'), type: 'date' },
    { key: 'to', label: tr('To Date', 'শেষ তারিখ'), type: 'date' },
  ];

  return {
    columns,
    rows,
    filters,
    mobileMapping: TAXPAYER_360_CORRECTIONS_MOBILE_MAPPING,
  };
}

/* -------------------------------------------------------------------------- */
/* Phase 03 — Taxpayer 360 Notices / Cases Tab Projection                     */
/* -------------------------------------------------------------------------- */

export const TAXPAYER_360_NOTICES_MOBILE_MAPPING: MobileCardMapping = {
  primary: 'notice_case_type',
  identifier: 'reference',
  meta: ['payment_ref_display'],
  status: 'status',
  date: 'date',
};

export function buildTaxpayer360NoticesCasesColumns(language: 'en' | 'bn'): ColDef[] {
  const bn = language === 'bn';
  const lbl = (en: string, be: string) => (bn ? be : en);
  return [
    { type: 'col', col: { key: 'notice_case_type', label: lbl('Notice / Case Type', 'বিজ্ঞপ্তি / মামলার ধরন'), truncate: 'none' } },
    { type: 'col', col: { key: 'reference', label: lbl('Reference', 'রেফারেন্স'), truncate: 'none' } },
    { type: 'col', col: { key: 'payment_ref_display', label: lbl('Payment Ref', 'পেমেন্ট রেফারেন্স'), truncate: 'none' } },
    { type: 'col', col: { key: 'date', label: lbl('Date & Time', 'তারিখ ও সময়'), truncate: 'none' } },
    { type: 'col', col: { key: 'status', label: lbl('Status', 'অবস্থা'), badge: true } },
  ];
}

export function buildTaxpayer360NoticesCasesProjection(params: {
  notices: readonly StoryNotice[];
  reportRows: readonly TableRow[];
  reports: readonly OfficeCorrectionInquiry[];
  payments: readonly StoryPayment[];
  scope: TaxpayerIdentityScope;
  accountTinMap?: ReadonlyMap<string, string>;
  language: 'en' | 'bn';
}): Taxpayer360TableProjection {
  const {
    notices,
    reportRows,
    reports,
    payments,
    scope,
    accountTinMap,
    language,
  } = params;
  const bn = language === 'bn';
  const tr = (en: string, be: string) => (bn ? be : en);
  const columns = buildTaxpayer360NoticesCasesColumns(language);

  const scopedLines = taxpayerScopedLines(payments, scope, accountTinMap);
  const scopedParentIds = new Set(scopedLines.map(l => l.parent.id));
  const linesByParent = new Map<string, OverviewLine[]>();
  for (const line of scopedLines) {
    linesByParent.set(line.parent.id, [...(linesByParent.get(line.parent.id) ?? []), line]);
  }
  const { byId, byReceipt } = indexPaymentsByRef(payments);
  const reportById = new Map(reports.map(r => [r.requestId, r]));

  const yearOptions = new Set<string>();
  const statusOptions = new Set<string>();
  const rows: TableRow[] = [];
  const seenNoticeIds = new Set<number>();
  const seenReportIds = new Set<string>();

  // 1. All authorized StoryNotice items matching taxpayer's payments (no artificial .slice(0, 50) limit).
  for (const notice of notices) {
    if (!notice || typeof notice.id !== 'number' || seenNoticeIds.has(notice.id)) continue;
    if (!scopedParentIds.has(notice.paymentId)) continue;
    seenNoticeIds.add(notice.id);

    const linkedPayment = byId.get(notice.paymentId) ?? null;
    const parentLines = linkedPayment ? (linesByParent.get(linkedPayment.id) ?? []) : [];
    const years = [...new Set(parentLines.map(l => l.year).filter(Boolean))];
    for (const y of years) yearOptions.add(y);

    const serviceCode = linkedPayment ? recordedService(linkedPayment) : '';
    const serviceName = serviceCode ? localizedServiceName(serviceCode, language) : '';
    const typeLabel = readableNoticeTypeLabel(notice.type, language);
    const noticeCaseCell = serviceName ? `${typeLabel}\n${serviceName}` : typeLabel;

    const receiptRef = clean(linkedPayment?.details?.receiptReference);
    const paymentRefDisplay = receiptRef
      ? `${receiptRef}\n${notice.paymentId}`
      : notice.paymentId;

    const parsedDate = Date.parse(notice.createdAt);
    const dateStr = Number.isFinite(parsedDate)
      ? formatLocalizedDateTime(notice.createdAt, language, 'Asia/Dhaka')
      : tr('Not recorded', 'নথিভুক্ত নয়');
    const statusStr = tr('Not available', 'অপ্রাপ্য');
    statusOptions.add(statusStr);

    rows.push({
      key: `notice-payment:${notice.id}`,
      notice_case_type: noticeCaseCell,
      reference: `NTC-${String(notice.id).padStart(4, '0')}`,
      payment_ref_display: paymentRefDisplay,
      date: dateStr,
      status: statusStr,
      sort_date: Number.isFinite(parsedDate) ? parsedDate : null,
      payment_ref: notice.paymentId,
      assessment_year: years.join(', ') || '—',
      __noticeKind: 'payment-notice',
      __noticePaymentId: notice.paymentId,
      __filter_case_category: 'PAYMENT_NOTICE',
      __filter_date: overviewDate(notice.createdAt),
    });
  }

  // 2. Taxpayer-scoped Unsolicited Payment Reports (authorized for Maker/Reviewer/Approver AND Super Admin).
  for (const baseRow of reportRows) {
    const requestId = String(baseRow.__correctionInquiryId ?? '');
    if (!requestId || seenReportIds.has(requestId)) continue;
    const report = reportById.get(requestId);
    if (!report) continue;

    const linkedPayment = resolveLinkedPayment(
      report.sourcePaymentId,
      report.sourcePaymentKind,
      report.originalReference,
      byId,
      byReceipt,
    );
    if (!linkedPayment || !scopedParentIds.has(linkedPayment.id)) continue;
    seenReportIds.add(requestId);

    const parentLines = linesByParent.get(linkedPayment.id) ?? [];
    const years = [...new Set(parentLines.map(l => l.year).filter(Boolean))];
    for (const y of years) yearOptions.add(y);

    const parsedDate = Date.parse(report.createdAt);
    const dateStr = Number.isFinite(parsedDate)
      ? formatLocalizedDateTime(report.createdAt, language, 'Asia/Dhaka')
      : tr('Not recorded', 'নথিভুক্ত নয়');
    const statusStr = String(baseRow.status ?? '—');
    if (statusStr && statusStr !== '—') statusOptions.add(statusStr);

    const reportLabel = tr('Unsolicited payment report', 'অনাকাঙ্ক্ষিত পেমেন্ট প্রতিবেদন');
    const paymentRefDisplay = linkedPayment.id !== report.originalReference
      ? `${report.originalReference}\n${linkedPayment.id}`
      : report.originalReference;

    rows.push({
      ...baseRow,
      key: `notice-report:${report.requestId}`,
      notice_case_type: `${reportLabel}\n${report.reason}`,
      reference: String(baseRow.id ?? `COR-${report.requestId.slice(0, 8).toUpperCase()}`),
      payment_ref_display: paymentRefDisplay,
      date: dateStr,
      sort_date: Number.isFinite(parsedDate) ? parsedDate : null,
      assessment_year: years.join(', ') || '—',
      __noticeKind: 'unsolicited-report',
      __filter_case_category: 'UNSOLICITED_PAYMENT_REPORT',
      __filter_date: overviewDate(report.createdAt),
    });
  }

  rows.sort((a, b) => {
    const da = typeof a.sort_date === 'number' ? a.sort_date : -Infinity;
    const db = typeof b.sort_date === 'number' ? b.sort_date : -Infinity;
    return db - da || String(a.reference ?? '').localeCompare(String(b.reference ?? ''));
  });

  const sortedYears = [...yearOptions].sort().reverse();
  const sortedStatuses = [...statusOptions].sort();

  const filters: FilterDef[] = [
    {
      key: 'case_category',
      label: tr('Notice / Case Type', 'বিজ্ঞপ্তি / মামলার ধরন'),
      type: 'select',
      options: ['', 'PAYMENT_NOTICE', 'UNSOLICITED_PAYMENT_REPORT'],
      useProvidedOptions: true,
      optionLabels: {
        '': tr('All', 'সব'),
        PAYMENT_NOTICE: tr('Payment notice', 'পেমেন্ট বিজ্ঞপ্তি'),
        UNSOLICITED_PAYMENT_REPORT: tr('Unsolicited payment report', 'অনাকাঙ্ক্ষিত পেমেন্ট প্রতিবেদন'),
      },
    },
    {
      key: 'assessment_year',
      label: tr('Assessment Year', 'করবর্ষ'),
      type: 'select',
      options: ['', ...sortedYears],
      useProvidedOptions: true,
      optionLabels: Object.fromEntries([['', tr('All', 'সব')], ...sortedYears.map(y => [y, y])]),
    },
    {
      key: 'status',
      label: tr('Status', 'অবস্থা'),
      type: 'select',
      options: ['', ...sortedStatuses],
      useProvidedOptions: true,
      optionLabels: Object.fromEntries([['', tr('All', 'সব')], ...sortedStatuses.map(s => [s, s])]),
    },
    { key: 'from', label: tr('From Date', 'শুরুর তারিখ'), type: 'date' },
    { key: 'to', label: tr('To Date', 'শেষ তারিখ'), type: 'date' },
  ];

  return {
    columns,
    rows,
    filters,
    mobileMapping: TAXPAYER_360_NOTICES_MOBILE_MAPPING,
  };
}
