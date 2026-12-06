import { createContext } from 'react';
import { fc, type ColDef, type FilterDef, type MobileCardMapping, type TableRow } from '../modulePageUtils';
import {
  OFFICE_LEDGER_SOURCES,
  type OfficeLedgerEntryKind,
  type OfficeLedgerLine,
  type OfficeLedgerReport,
  type OfficeLedgerSource,
} from './officeConsolidatedLedger';
import type { StoryPayment } from './story1OfficeApi';
import type { OfficeCorrectionInquiry, OfficeInitiatedCorrection } from './correctionReviewApi';
import type { TaxpayerIdentityScope } from './officeTaxpayerDashboardModel';
import {
  buildTaxpayer360CorrectionProjection,
  buildTaxpayer360PaymentProjection,
  resolveTaxpayer360TransactionRow,
  type Taxpayer360TableProjection,
} from './officeTaxpayer360Tables';

/** Exact 10 Tax Event Register categories in required order. */
export const LEDGER_REGISTER_CATEGORIES = [
  'all',
  'liabilities',
  'credits',
  'payments',
  'refunds',
  'adjustments',
  'corrections',
  'penalties',
  'reversals',
  'payment_lifecycle',
] as const;

export type LedgerRegisterCategory = typeof LEDGER_REGISTER_CATEGORIES[number];

export const UNSUPPORTED_LEDGER_CATEGORIES: ReadonlySet<LedgerRegisterCategory> = new Set([
  'liabilities',
  'refunds',
  'adjustments',
  'penalties',
]);

export type OfficeTaxpayerLedgerContextValue = {
  payments: readonly StoryPayment[];
  paymentsLoading: boolean;
  paymentsError: string;
  identityScope: TaxpayerIdentityScope;
  accountTinMap?: ReadonlyMap<string, string>;
  correctionsEnabled: boolean;
  correctionsRole: string | null;
  correctionsLoading: boolean;
  correctionsError: string;
  taxpayerCorrectionRows: readonly TableRow[];
  correctionInquiries: readonly OfficeCorrectionInquiry[];
  officeInitiated: readonly OfficeInitiatedCorrection[];
  onOpenPayment: (row: TableRow) => void;
  onOpenCorrection: (row: TableRow) => void;
};

export const OfficeTaxpayerLedgerContext =
  createContext<OfficeTaxpayerLedgerContextValue | null>(null);

const dhakaDayFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Dhaka',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function dhakaLedgerDateKey(value: string): string {
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return '';
  const parts = Object.fromEntries(
    dhakaDayFormatter
      .formatToParts(new Date(timestamp))
      .map(({ type, value: part }) => [type, part]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function formatLedgerMoney(minor: number, language: 'en' | 'bn'): string {
  return (
    '৳' +
    new Intl.NumberFormat(language === 'bn' ? 'bn-BD' : 'en-BD', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(minor / 100)
  );
}

export function formatLedgerDate(value: string, language: 'en' | 'bn'): string {
  const n = Date.parse(value);
  if (!Number.isFinite(n)) {
    return language === 'bn' ? 'পাওয়া যায়নি' : 'Unavailable';
  }
  return new Intl.DateTimeFormat(language === 'bn' ? 'bn-BD' : 'en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Dhaka',
  }).format(n);
}

const CATEGORY_LABELS: Record<LedgerRegisterCategory, readonly [string, string]> = {
  all: ['All', 'সব'],
  liabilities: ['Liabilities', 'করদায়'],
  credits: ['Credits', 'ক্রেডিট'],
  payments: ['Payments', 'পেমেন্ট'],
  refunds: ['Refunds', 'রিফান্ড'],
  adjustments: ['Adjustments', 'সমন্বয়'],
  corrections: ['Corrections', 'সংশোধন'],
  penalties: ['Penalties', 'জরিমানা'],
  reversals: ['Reversals', 'বাতিল / রিভার্সাল'],
  payment_lifecycle: ['Payment Lifecycle', 'পেমেন্ট লাইফসাইকেল'],
};

export function ledgerCategoryLabel(
  category: LedgerRegisterCategory,
  language: 'en' | 'bn',
): string {
  return CATEGORY_LABELS[category][language === 'bn' ? 1 : 0];
}

export function unsupportedCategoryMessage(
  category: LedgerRegisterCategory,
  language: 'en' | 'bn',
): string {
  const bn = language === 'bn';
  switch (category) {
    case 'liabilities':
      return bn
        ? 'করদায় নির্ধারণের অনুমোদিত উৎস এখনো অফিস লেজারে সংযুক্ত নয়। এটি শূন্য করদায় বোঝায় না।'
        : 'Tax liability assessments are not yet connected to the Office ledger source. This does not mean zero liability.';
    case 'refunds':
      return bn
        ? 'রিফান্ড পোস্টিংয়ের অনুমোদিত উৎস এখনো অফিস লেজারে সংযুক্ত নয়।'
        : 'Refund postings are not yet connected to the Office ledger source.';
    case 'adjustments':
      return bn
        ? 'সমন্বয় পোস্টিংয়ের অনুমোদিত উৎস এখনো অফিস লেজারে সংযুক্ত নয়।'
        : 'Assessment and ledger adjustment postings are not yet connected to the Office ledger source.';
    case 'penalties':
      return bn
        ? 'জরিমানা আরোপের অনুমোদিত উৎস এখনো অফিস লেজারে সংযুক্ত নয়। নথিভুক্ত জরিমানা পেমেন্ট পেমেন্ট লাইফসাইকেলে দেখা যাবে।'
        : 'Penalty assessment postings are not yet connected to the Office ledger source. Recorded penalty payments appear under Payment Lifecycle.';
    default:
      return bn
        ? 'এই বিভাগের অনুমোদিত উৎস বর্তমানে উপলভ্য নয়।'
        : 'An authorized source is not currently available for this category.';
  }
}

export function ledgerEntryKindLabel(kind: OfficeLedgerEntryKind, language: 'en' | 'bn'): string {
  const bn = language === 'bn';
  const labels: Record<OfficeLedgerEntryKind, readonly [string, string]> = {
    PAYMENT_RECORD: ['Payment record', 'পেমেন্ট রেকর্ড'],
    DEDUCTION: ['Source deduction', 'উৎসে কর্তন'],
    DEPOSIT: ['Deposit', 'জমা'],
    CREDIT: ['Credit', 'ক্রেডিট'],
    REVERSAL: ['Reversal', 'রিভার্সাল'],
  };
  return labels[kind][bn ? 1 : 0];
}

export function ledgerFinancialStatusLabel(status: string, language: 'en' | 'bn'): string {
  const bn = language === 'bn';
  const labels: Record<string, readonly [string, string]> = {
    VERIFIED: ['Verified', 'যাচাইকৃত'],
    PENDING: ['Pending', 'অপেক্ষমাণ'],
    UNVERIFIED: ['Unverified', 'অযাচাইকৃত'],
    REVERSED: ['Reversed', 'বাতিলকৃত'],
  };
  return labels[status]?.[bn ? 1 : 0] ?? status;
}

/** Map authorized OfficeLedgerLine records strictly by their SQL entryKind.
 * Never reclassify payments/deposits/deductions as credits or liabilities. */
export function selectLedgerLinesForCategory(
  lines: readonly OfficeLedgerLine[],
  category: LedgerRegisterCategory,
): OfficeLedgerLine[] {
  switch (category) {
    case 'all':
      return [...lines];
    case 'credits':
      return lines.filter(line => line.entryKind === 'CREDIT');
    case 'payments':
      return lines.filter(
        line =>
          line.entryKind === 'PAYMENT_RECORD' ||
          line.entryKind === 'DEPOSIT' ||
          line.entryKind === 'DEDUCTION',
      );
    case 'reversals':
      return lines.filter(line => line.entryKind === 'REVERSAL');
    default:
      return [];
  }
}

export type LedgerOverviewMetrics = {
  recordedActivityMinor: number;
  recordedPaymentMinor: number;
  recordedDeductionMinor: number;
  verifiedCreditMinor: number;
  hasVerifiedCredit: boolean;
  ledgerLineCount: number;
  sourceCoverageCount: number;
  paymentLifecycleCount: number | null;
};

export function computeLedgerOverviewMetrics(
  report: OfficeLedgerReport | null,
  paymentLifecycleCount: number | null,
): LedgerOverviewMetrics | null {
  if (!report) return null;
  const hasVerifiedCredit = report.lines.some(
    line => line.entryKind === 'CREDIT' && line.financialStatus === 'VERIFIED',
  );
  return {
    recordedActivityMinor: report.recordedPaymentMinor + report.recordedDeductionMinor,
    recordedPaymentMinor: report.recordedPaymentMinor,
    recordedDeductionMinor: report.recordedDeductionMinor,
    verifiedCreditMinor: report.verifiedCreditMinor,
    hasVerifiedCredit,
    ledgerLineCount: report.lines.length,
    sourceCoverageCount: report.allSourceCoverage.length,
    paymentLifecycleCount,
  };
}

export type LedgerLineFilterState = {
  source?: string;
  assessment_year?: string;
  status?: string;
  from?: string;
  to?: string;
};

export function filterLedgerLines(
  lines: readonly OfficeLedgerLine[],
  filters: LedgerLineFilterState,
  query: string,
): { lines: OfficeLedgerLine[]; invalidDateRange: boolean } {
  const from = (filters.from ?? '').trim();
  const to = (filters.to ?? '').trim();
  const invalidDateRange = Boolean(from && to && from > to);
  if (invalidDateRange) {
    return { lines: [], invalidDateRange: true };
  }
  const source = (filters.source ?? '').trim();
  const year = (filters.assessment_year ?? '').trim();
  const status = (filters.status ?? '').trim();
  const q = query.trim().toLowerCase();

  const filtered = lines.filter(line => {
    if (source && source !== 'ALL' && source !== 'All' && line.sourceSystem !== source) return false;
    if (year && year !== 'ALL' && year !== 'All' && line.assessmentYear !== year) return false;
    if (status && status !== 'ALL' && status !== 'All' && line.financialStatus !== status) return false;
    if (from && dhakaLedgerDateKey(line.eventDate) < from) return false;
    if (to && dhakaLedgerDateKey(line.eventDate) > to) return false;
    if (q) {
      const haystack = [
        OFFICE_LEDGER_SOURCES[line.sourceSystem],
        line.sourceSystem,
        line.sourceRecordId,
        line.sourceAllocationId ?? '',
        line.originalReference ?? '',
        line.dhara ?? '',
        line.paymentSource,
        line.entryKind,
        line.financialStatus,
        line.assessmentYear ?? '',
        line.canonicalCreditReference ?? '',
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });

  return { lines: filtered, invalidDateRange: false };
}

export function buildLedgerLineColumns(language: 'en' | 'bn'): ColDef[] {
  const bn = language === 'bn';
  const tr = (en: string, be: string) => (bn ? be : en);
  return [
    fc('date', tr('Date', 'তারিখ'), { truncate: 'none' }),
    fc('source', tr('Source', 'উৎস'), { truncate: 'normal' }),
    fc('dhara', tr('Dhara', 'ধারা'), { truncate: 'compact' }),
    fc('year', tr('Assessment Year', 'করবর্ষ'), { truncate: 'compact' }),
    fc('entry_kind', tr('Entry Type', 'এন্ট্রির ধরন'), { truncate: 'normal' }),
    fc('recorded', tr('Recorded Amount', 'নথিভুক্ত পরিমাণ'), { align: 'right', truncate: 'none' }),
    fc('verified_credit', tr('Confirmed Credit', 'নিশ্চিত ক্রেডিট'), { align: 'right', truncate: 'none' }),
    fc('status', tr('Evidence Status', 'প্রমাণের অবস্থা'), { badge: true }),
    fc('reference', tr('Reference', 'রেফারেন্স'), { truncate: 'normal' }),
  ];
}

export const LEDGER_LINE_MOBILE_MAPPING: MobileCardMapping = {
  primary: 'source',
  identifier: 'reference',
  meta: ['dhara', 'year', 'entry_kind', 'verified_credit'],
  status: 'status',
  date: 'date',
  amount: 'recorded',
};

export function buildLedgerLineRows(
  lines: readonly OfficeLedgerLine[],
  language: 'en' | 'bn',
): TableRow[] {
  const bn = language === 'bn';
  const tr = (en: string, be: string) => (bn ? be : en);
  return lines.map(line => {
    const ts = Date.parse(line.eventDate);
    const verifiedCreditMinor =
      line.entryKind === 'CREDIT' && line.financialStatus === 'VERIFIED' ? line.amountMinor : null;
    return {
      id: line.id,
      key: line.id,
      date: formatLedgerDate(line.eventDate, language),
      source: OFFICE_LEDGER_SOURCES[line.sourceSystem],
      dhara: line.dhara || tr('Not supplied', 'উৎসে নেই'),
      year: line.assessmentYear || '—',
      entry_kind: ledgerEntryKindLabel(line.entryKind, language),
      recorded: formatLedgerMoney(line.amountMinor, language),
      verified_credit:
        verifiedCreditMinor !== null ? formatLedgerMoney(verifiedCreditMinor, language) : '—',
      status: line.financialStatus,
      reference: line.originalReference || line.sourceRecordId,
      sort_date: Number.isFinite(ts) ? ts : null,
      sort_recorded: line.amountMinor,
      sort_verified_credit: verifiedCreditMinor ?? -1,
    };
  });
}

export function buildLedgerLineFilterDefs(
  lines: readonly OfficeLedgerLine[],
  language: 'en' | 'bn',
  dateInvalid: boolean,
): FilterDef[] {
  const bn = language === 'bn';
  const tr = (en: string, be: string) => (bn ? be : en);
  const years = [
    ...new Set(lines.map(l => l.assessmentYear).filter((v): v is string => Boolean(v))),
  ]
    .sort()
    .reverse();
  const sourceCodes = Object.keys(OFFICE_LEDGER_SOURCES) as OfficeLedgerSource[];
  const statuses = ['VERIFIED', 'PENDING', 'UNVERIFIED', 'REVERSED'];

  return [
    {
      key: 'source',
      label: tr('Source', 'উৎস'),
      type: 'select',
      options: ['', ...sourceCodes],
      useProvidedOptions: true,
      optionLabels: Object.fromEntries([
        ['', tr('All sources', 'সব উৎস')],
        ...sourceCodes.map(code => [code, OFFICE_LEDGER_SOURCES[code]]),
      ]),
    },
    {
      key: 'assessment_year',
      label: tr('Assessment Year', 'করবর্ষ'),
      type: 'select',
      options: ['', ...years],
      useProvidedOptions: true,
      optionLabels: Object.fromEntries([
        ['', tr('All years', 'সব করবর্ষ')],
        ...years.map(y => [y, y]),
      ]),
    },
    {
      key: 'status',
      label: tr('Evidence Status', 'প্রমাণের অবস্থা'),
      type: 'select',
      options: ['', ...statuses],
      useProvidedOptions: true,
      optionLabels: Object.fromEntries([
        ['', tr('All statuses', 'সব অবস্থা')],
        ...statuses.map(s => [s, ledgerFinancialStatusLabel(s, language)]),
      ]),
    },
    { key: 'from', label: tr('From Date', 'শুরুর তারিখ'), type: 'date' },
    {
      key: 'to',
      label: tr('To Date', 'শেষ তারিখ'),
      type: 'date',
      error: dateInvalid
        ? tr(
            'The start date must be on or before the end date.',
            'শুরুর তারিখ শেষ তারিখের সমান বা আগের হতে হবে।',
          )
        : undefined,
    },
  ];
}

export function sortLedgerRows(rows: readonly TableRow[], sort: string): TableRow[] {
  if (!sort) return [...rows];
  const desc = sort.startsWith('-');
  const key = desc ? sort.slice(1) : sort;
  return [...rows].sort((a, b) => {
    if (key === 'date' || key === 'submitted_at') {
      const left = typeof a.sort_date === 'number' && Number.isFinite(a.sort_date) ? a.sort_date : null;
      const right = typeof b.sort_date === 'number' && Number.isFinite(b.sort_date) ? b.sort_date : null;
      if (left === null) return right === null ? 0 : 1;
      if (right === null) return -1;
      return (left - right) * (desc ? -1 : 1);
    }
    if (key === 'recorded' || key === 'amount' || key === 'verified_credit') {
      const sortField =
        key === 'recorded' ? 'sort_recorded' : key === 'verified_credit' ? 'sort_verified_credit' : 'sort_amount';
      const left = typeof a[sortField] === 'number' && Number.isFinite(a[sortField] as number)
        ? (a[sortField] as number)
        : null;
      const right = typeof b[sortField] === 'number' && Number.isFinite(b[sortField] as number)
        ? (b[sortField] as number)
        : null;
      if (left === null) return right === null ? 0 : 1;
      if (right === null) return -1;
      return (left - right) * (desc ? -1 : 1);
    }
    return String(a[key] ?? '').localeCompare(String(b[key] ?? ''), undefined, { numeric: true }) * (desc ? -1 : 1);
  });
}

export function buildLedgerPaymentLifecycleProjection(
  context: OfficeTaxpayerLedgerContextValue | null,
  language: 'en' | 'bn',
  activeFilters?: Record<string, string>,
): Taxpayer360TableProjection | null {
  if (!context || context.paymentsLoading || context.paymentsError) return null;
  return buildTaxpayer360PaymentProjection(
    context.payments,
    context.identityScope,
    context.accountTinMap,
    language,
    activeFilters,
  );
}

export function buildLedgerCorrectionsProjection(
  context: OfficeTaxpayerLedgerContextValue | null,
  language: 'en' | 'bn',
): Taxpayer360TableProjection | null {
  if (
    !context ||
    !context.correctionsEnabled ||
    context.correctionsRole === 'SUPER_ADMIN' ||
    context.correctionsLoading ||
    context.correctionsError ||
    context.paymentsLoading ||
    context.paymentsError
  ) {
    return null;
  }
  return buildTaxpayer360CorrectionProjection({
    taxpayerCorrectionRows: context.taxpayerCorrectionRows,
    inquiries: context.correctionInquiries,
    officeInitiated: context.officeInitiated,
    payments: context.payments,
    scope: context.identityScope,
    accountTinMap: context.accountTinMap,
    language,
  });
}

/**
 * Match joint assessment-year + payment-head filters against the SAME allocation tuple,
 * consistent with PaymentRecordList and Phase 03 Taxpayer 360 tables.
 */
export function matchesJointAllocation(
  row: TableRow,
  filters: Record<string, string>,
): boolean {
  const wantedYear = (filters.assessment_year || '').trim().replace(/–/g, '-');
  const wantedHead = (filters.head || '').trim();
  const checkJoint = Boolean(
    wantedYear &&
      wantedYear !== 'All' &&
      wantedYear !== 'ALL' &&
      wantedHead &&
      wantedHead !== 'All' &&
      wantedHead !== 'ALL',
  );
  if (!checkJoint) return true;
  if (typeof row.__allocation_tuples !== 'string') return true;
  return row.__allocation_tuples.split('|').includes(`${wantedYear}::${wantedHead}`);
}

export { resolveTaxpayer360TransactionRow };
