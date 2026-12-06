import type { ColDef, FilterDef, MobileCardMapping, TableRow } from '../modulePageUtils';
import type { StoryPayment } from './story1OfficeApi';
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
  resolveTaxpayerPayerRole,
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

export type Taxpayer360PaymentsProjection = {
  columns: ColDef[];
  rows: TableRow[];
  filters: FilterDef[];
  mobileMapping: MobileCardMapping;
};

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

export function buildTaxpayer360PaymentProjection(
  payments: readonly StoryPayment[],
  scope: TaxpayerIdentityScope,
  accountTinMap: ReadonlyMap<string, string> | undefined,
  language: 'en' | 'bn',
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
  const headByService = new Map<string, Set<string>>();

  const rows: TableRow[] = [];

  for (const payment of payments) {
    const { isPayer } = resolveTaxpayerPayerRole(payment, scope, accountTinMap);
    const d = payment.details ?? {};
    const allItems = getOfficePaymentItems(payment);
    const hasItemPayload = Boolean(
      d.lines?.length ||
      d.allocations?.length ||
      d.passengers?.length ||
      d.receiptSnapshot?.allocationItems?.length,
    );

    const visibleItems: OfficePaymentItem[] = isPayer
      ? allItems
      : allItems.filter(item => item.taxpayerTin && tins.has(item.taxpayerTin));

    const parentOverviewLines = overviewByParent.get(payment.id) ?? [];
    const visibleOverviewLines = isPayer
      ? parentOverviewLines
      : parentOverviewLines.filter(line => Boolean(line.tin && tins.has(line.tin)));

    const belongsWithoutItems =
      !hasItemPayload &&
      (isPayer || (validTin(d.taxpayerTin) && tins.has(d.taxpayerTin)));

    if (!visibleItems.length && !visibleOverviewLines.length && !belongsWithoutItems) {
      continue;
    }

    // Amount preserves payer vs non-payer recipient allocation semantics.
    let scopedMinor: number | null = null;
    if (visibleItems.length > 0) {
      scopedMinor = visibleItems.reduce((sum, item) => sum + item.amountMinor, 0);
    } else if (belongsWithoutItems && (validAmount(payment.amountMinor) || (payment.service === 'TRAVEL_TAX' && payment.amountMinor === 0))) {
      scopedMinor = payment.amountMinor;
    }

    const baseRow = toStoryPaymentRow(payment);
    const serviceCode = recordedService(payment);
    const serviceName = localizedServiceName(serviceCode, language);
    serviceOptions.add(serviceCode);

    // Collect head identities + codes cleanly
    const parentHeadKeys = new Set<string>();
    const headDisplayNames: string[] = [];
    for (const line of visibleOverviewLines) {
      const label = line.head === NOT_RECORDED
        ? serviceName
        : overviewHeadLabel(line, language);
      parentHeadKeys.add(line.headKey);
      headLabelMap.set(line.headKey, line.head === NOT_RECORDED ? tr('Not recorded', 'নথিভুক্ত নয়') : label);
      const bucket = headByService.get(serviceCode) ?? new Set<string>();
      bucket.add(line.headKey);
      headByService.set(serviceCode, bucket);
      if (!headDisplayNames.includes(label)) headDisplayNames.push(label);
    }
    if (!headDisplayNames.length && visibleItems.length) {
      for (const item of visibleItems) {
        const label = item.economicCode ? `${item.economicCode} · ${item.service}` : item.service;
        if (!headDisplayNames.includes(label)) headDisplayNames.push(label);
      }
    }
    if (!headDisplayNames.length) {
      headDisplayNames.push(serviceName);
    }

    const itemCount = visibleItems.length || visibleOverviewLines.length;
    const primaryHead = headDisplayNames[0];
    const multiIndicator = itemCount > 1
      ? (bn ? ` (+${itemCount - 1}টি আইটেম)` : ` (+${itemCount - 1} more)`)
      : '';
    const receiptRef = clean(d.receiptReference);
    const certRef = payment.service === 'GIFT_TAX' ? '' : clean(payment.certificateReference);
    const displayRef = receiptRef || certRef || payment.id;
    const paymentHeadCell = `${primaryHead}${multiIndicator}\n${serviceName} · ${displayRef}`;

    // Assessment years & Date/Time
    const rawYears = visibleItems.length
      ? visibleItems.map(item => item.assessmentYear).filter(y => y && y !== '—')
      : visibleOverviewLines.map(line => line.year).filter(Boolean);
    if (!rawYears.length && clean(d.assessmentYear)) {
      rawYears.push(clean(d.assessmentYear));
    }
    const normalizedYears = [...new Set(rawYears.map(y => y.replace(/–/g, '-')))];
    for (const y of normalizedYears) yearOptions.add(y);

    const parsedDate = Date.parse(payment.createdAt);
    const dateTimeStr = Number.isFinite(parsedDate)
      ? formatLocalizedDateTime(payment.createdAt, language, 'Asia/Dhaka')
      : tr('Not recorded', 'নথিভুক্ত নয়');
    const ayCell = formatAssessmentYears(normalizedYears, language);
    const dateCell = `${dateTimeStr}\n${ayCell}`;

    // Facilitated By
    const payerName = resolvePayerDisplayName(payment, accountTinMap, language);
    const payerTin = resolvePayerTin(payment, accountTinMap);
    const facilitatedByCell = formatMaskedIdentity(payerName, payerTin, language);

    // Facilitated For (strictly isolate non-payer recipients!)
    const gift = payment.service === 'GIFT_TAX' ? verifiedGiftDetails(payment) : null;
    let facilitatedForCell = '';
    let drawerTaxpayerName = '';
    let drawerTin = '';
    let matchedRecipientTin = '';

    if (gift) {
      facilitatedForCell = formatMaskedIdentity(gift.donor.name, gift.donor.tin, language);
      drawerTaxpayerName = gift.donor.name;
      drawerTin = gift.donor.tin;
      matchedRecipientTin = gift.donor.tin;
    } else if (visibleItems.length > 0) {
      const uniqueRecipients: Array<{ name: string; tin?: string }> = [];
      const seenKeys = new Set<string>();
      for (const item of visibleItems) {
        const key = item.taxpayerTin ? `tin:${item.taxpayerTin}` : `name:${item.taxpayer}`;
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);
        uniqueRecipients.push({ name: item.taxpayer, tin: item.taxpayerTin });
      }
      const first = uniqueRecipients[0];
      const baseFor = formatMaskedIdentity(first.name, first.tin, language);
      const extraCount = uniqueRecipients.length - 1;
      facilitatedForCell = extraCount > 0
        ? `${baseFor} (${bn ? `+${extraCount} জন` : `+${extraCount} more`})`
        : baseFor;
      drawerTaxpayerName = uniqueRecipients
        .map(r => stripTrailingTin(r.name, r.tin) || (r.tin ? `TIN ${r.tin}` : '—'))
        .join(', ');
      const itemTins = uniqueRecipients.map(r => r.tin).filter(validTin);
      drawerTin = itemTins.join(', ') || '—';
      matchedRecipientTin = itemTins.find(tin => tins.has(tin)) ?? '';
    } else {
      const fallbackTin = validTin(d.taxpayerTin) ? d.taxpayerTin : '';
      const fallbackName = clean(d.taxpayerName) || String(baseRow.taxpayer_name ?? '');
      facilitatedForCell = formatMaskedIdentity(fallbackName, fallbackTin, language);
      drawerTaxpayerName = stripTrailingTin(fallbackName, fallbackTin) || '—';
      drawerTin = fallbackTin || '—';
      matchedRecipientTin = validTin(fallbackTin) && tins.has(fallbackTin) ? fallbackTin : '';
    }

    const status = readablePaymentStatus(payment.status);
    statusOptions.add(status);

    const amountStr = scopedMinor !== null ? officeMoney(scopedMinor, language) : '—';
    const methodLabel = overviewMethod(payment);

    rows.push({
      key: payment.id,
      payment_head: paymentHeadCell,
      date: dateCell,
      facilitated_by: facilitatedByCell,
      facilitated_for: facilitatedForCell,
      status,
      amount: amountStr,
      sort_date: Number.isFinite(parsedDate) ? parsedDate : null,
      sort_amount: scopedMinor,
      // Drawer & filter metadata (not shown in table columns; excluded from CSV & search)
      payment_ref: payment.id,
      acs_reference: receiptRef || '—',
      certificate_reference: certRef || '—',
      notice_reference: clean(d.noticeReference) || '—',
      taxpayer_name: drawerTaxpayerName || '—',
      tin: drawerTin || '—',
      payer_name: payerName,
      payment_type: serviceLabel(serviceCode),
      assessment_year: normalizedYears.length ? normalizedYears.join(', ') : '—',
      financial_receipt_status: String(baseRow.financial_receipt_status ?? status),
      ledger_status: String(baseRow.ledger_status ?? 'Tax credit not verified'),
      payment_channel: methodLabel === NOT_RECORDED ? '—' : methodLabel,
      __filter_service: serviceCode,
      __filter_heads: [...parentHeadKeys].join('|'),
      __filter_date: overviewDate(payment.createdAt),
      __drawerNoScope: isPayer,
      __drawerScopeTin: !isPayer ? (matchedRecipientTin || scope.verifiedTin || scope.tin) : undefined,
      __drawerScopeYear: 'all',
    });
  }

  // Sort default chronologically newest first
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
