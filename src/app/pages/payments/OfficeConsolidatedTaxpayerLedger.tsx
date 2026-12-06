import { useContext, useEffect, useMemo, useState } from 'react';
import { ReactReduxContext } from 'react-redux';
import { useTranslation } from 'react-i18next';
import {
  Activity,
  Download,
  Eye,
  Filter,
  ListChecks,
  Printer,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { ResponsiveTable } from '../../components/tables/ResponsiveTable';
import { AppModal } from '../../components/modals/AppModal';
import { StatCard } from '../../components/cards/StatCard';
import { TabBar } from '../../components/tabs/TabBar';
import { AppSearchField } from '../../components/forms/AppSearchField';
import { MobileSearchFilter } from '../../components/shared/MobileSearchFilter';
import { FilterPanel } from '../../components/filters/FilterPanel';
import { MobileFilterOverlay } from '../../components/filters/MobileFilterOverlay';
import { AppliedFilterChips } from '../../components/filters/AppliedFilterChips';
import { Pagination } from '../../components/shared/Pagination';
import { formatLocalizedNumber } from '../../utils/localeFormatting';
import type { ColDef, FilterDef, MobileCardMapping, TableRow } from '../modulePageUtils';
import {
  OFFICE_LEDGER_SOURCES,
  loadOfficeConsolidatedLedger,
  type OfficeLedgerLine,
  type OfficeLedgerReport,
} from './officeConsolidatedLedger';
import {
  LEDGER_LINE_MOBILE_MAPPING,
  LEDGER_REGISTER_CATEGORIES,
  OfficeTaxpayerLedgerContext,
  UNSUPPORTED_LEDGER_CATEGORIES,
  buildLedgerCorrectionsProjection,
  buildLedgerLineColumns,
  buildLedgerLineFilterDefs,
  buildLedgerLineRows,
  buildLedgerPaymentLifecycleProjection,
  computeLedgerOverviewMetrics,
  filterLedgerLines,
  formatLedgerDate,
  formatLedgerMoney,
  ledgerCategoryLabel,
  ledgerEntryKindLabel,
  ledgerFinancialStatusLabel,
  resolveTaxpayer360TransactionRow,
  selectLedgerLinesForCategory,
  sortLedgerRows,
  unsupportedCategoryMessage,
  type LedgerRegisterCategory,
} from './officeLedgerRegister';
import { downloadPaymentTableCsv, paymentFilterMatches } from './paymentRecordExport';

const validTin = (value: string) => /^\d{12}$/.test(value);

/**
 * External ledger fields are provider-controlled. Quoting a CSV field alone does
 * not stop Excel/Sheets from evaluating =, +, -, @ or control-prefixed formulae.
 * Escape for spreadsheet viewing without changing stored SQL or the in-app UI.
 */
export const csvCell = (value: unknown) => {
  const raw = String(value ?? '');
  const spreadsheetFormula = /^[\s\uFEFF\u200B]*[=+\-@]/u.test(raw) || /^[\t\r\n]/u.test(raw);
  const inert = spreadsheetFormula ? "'" + raw : raw;
  return '"' + inert.replaceAll('"', '""') + '"';
};

function exportLedgerLinesCsv(
  lines: readonly OfficeLedgerLine[],
  tin: string,
  category: LedgerRegisterCategory,
) {
  const headings = [
    'Source',
    'Source transaction',
    'Source allocation',
    'Source revision',
    'Taxpayer TIN',
    'Dhara',
    'Payment source',
    'Assessment year',
    'Date',
    'Entry kind',
    'Recorded amount (paisa)',
    'Official credit (paisa)',
    'Verification status',
    'Original reference',
    'Evidence SHA-256',
    'Canonical credit reference',
  ];
  const records = lines.map(l =>
    [
      OFFICE_LEDGER_SOURCES[l.sourceSystem],
      l.sourceRecordId,
      l.sourceAllocationId,
      l.sourceRevision,
      l.taxpayerTin,
      l.dhara,
      l.paymentSource,
      l.assessmentYear,
      l.eventDate,
      l.entryKind,
      l.amountMinor,
      l.entryKind === 'CREDIT' && l.financialStatus === 'VERIFIED' ? l.amountMinor : '',
      l.financialStatus,
      l.originalReference,
      l.evidenceSha256,
      l.canonicalCreditReference,
    ]
      .map(csvCell)
      .join(','),
  );
  const csv = '\uFEFF' + [headings.map(csvCell).join(','), ...records].join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  const suffix = category === 'all' ? '' : '-' + category;
  link.download = 'sohojkor-office-ledger-' + tin.slice(-4) + suffix + '.csv';
  link.click();
  URL.revokeObjectURL(url);
}

function useSafeIsDesktop(): boolean {
  const reduxCtx = useContext(ReactReduxContext);
  const readDesktop = (): boolean => {
    const state = reduxCtx?.store?.getState() as { ui?: { isDesktop?: boolean } } | undefined;
    if (typeof state?.ui?.isDesktop === 'boolean') return state.ui.isDesktop;
    return typeof window === 'undefined' ? true : window.innerWidth >= 1024;
  };
  const [isDesktop, setIsDesktop] = useState<boolean>(readDesktop);
  useEffect(() => {
    if (reduxCtx?.store) {
      setIsDesktop(readDesktop());
      return reduxCtx.store.subscribe(() => setIsDesktop(readDesktop()));
    }
    if (typeof window === 'undefined') return undefined;
    const onResize = () => setIsDesktop(window.innerWidth >= 1024);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [reduxCtx]);
  return isDesktop;
}

export function OfficeConsolidatedTaxpayerLedger({ tin }: { tin: string }) {
  const { i18n } = useTranslation();
  const ledgerContext = useContext(OfficeTaxpayerLedgerContext);
  const isDesktop = useSafeIsDesktop();
  const bn = i18n.resolvedLanguage?.startsWith('bn') ?? false;
  const language: 'en' | 'bn' = bn ? 'bn' : 'en';
  const tr = (en: string, other: string) => (bn ? other : en);
  const formatCount = (n: number) => formatLocalizedNumber(n, i18n.resolvedLanguage);

  const [version, setVersion] = useState(0);
  const [snapshot, setSnapshot] = useState<{
    tin: string;
    loading: boolean;
    report: OfficeLedgerReport | null;
    error: string;
  }>({
    tin: '',
    loading: false,
    report: null,
    error: '',
  });
  const [category, setCategory] = useState<LedgerRegisterCategory>('all');
  const [query, setQuery] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [draftFilters, setDraftFilters] = useState<Record<string, string>>({});
  const [appliedFilters, setAppliedFilters] = useState<Record<string, string>>({});
  const [sort, setSort] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [selectedLine, setSelectedLine] = useState<OfficeLedgerLine | null>(null);
  const [isPrinting, setIsPrinting] = useState(false);

  useEffect(() => {
    const onBeforePrint = () => setIsPrinting(true);
    const onAfterPrint = () => setIsPrinting(false);
    window.addEventListener('beforeprint', onBeforePrint);
    window.addEventListener('afterprint', onAfterPrint);
    return () => {
      window.removeEventListener('beforeprint', onBeforePrint);
      window.removeEventListener('afterprint', onAfterPrint);
    };
  }, []);

  useEffect(() => {
    let active = true;
    setSelectedLine(null);
    setCategory('all');
    setQuery('');
    setShowFilters(false);
    setDraftFilters({});
    setAppliedFilters({});
    setSort('');
    setPage(1);

    if (!validTin(tin)) {
      setSnapshot({ tin, loading: false, report: null, error: '' });
      return () => {
        active = false;
      };
    }

    setSnapshot({ tin, loading: true, report: null, error: '' });
    void loadOfficeConsolidatedLedger(tin)
      .then(report => {
        if (active) setSnapshot({ tin, loading: false, report, error: '' });
      })
      .catch(error => {
        if (active) {
          setSnapshot({
            tin,
            loading: false,
            report: null,
            error: error instanceof Error ? error.message : 'Office ledger read failed',
          });
        }
      });
    return () => {
      active = false;
    };
  }, [tin, version]);

  const report = snapshot.tin === tin ? snapshot.report : null;
  const loading = snapshot.tin === tin && snapshot.loading;
  const error = snapshot.tin === tin ? snapshot.error : '';

  const money = (minor: number) => formatLedgerMoney(minor, language);
  const fmtDate = (value: string) => formatLedgerDate(value, language);

  // Payment Lifecycle & Corrections projections from authorized Taxpayer 360 context
  const paymentLifecycleUnfiltered = useMemo(
    () => buildLedgerPaymentLifecycleProjection(ledgerContext, language),
    [ledgerContext, language],
  );
  const paymentLifecycleFiltered = useMemo(
    () =>
      category === 'payment_lifecycle'
        ? buildLedgerPaymentLifecycleProjection(ledgerContext, language, appliedFilters)
        : paymentLifecycleUnfiltered,
    [category, ledgerContext, language, appliedFilters, paymentLifecycleUnfiltered],
  );
  const correctionsProjection = useMemo(
    () => buildLedgerCorrectionsProjection(ledgerContext, language),
    [ledgerContext, language],
  );

  const overview = useMemo(
    () => computeLedgerOverviewMetrics(report, paymentLifecycleUnfiltered?.rows.length ?? null),
    [report, paymentLifecycleUnfiltered],
  );

  const categoryCounts = useMemo<Record<LedgerRegisterCategory, number | null>>(() => {
    const lines = report?.lines ?? null;
    return {
      all: lines ? lines.length : null,
      liabilities: null,
      credits: lines ? selectLedgerLinesForCategory(lines, 'credits').length : null,
      payments: lines ? selectLedgerLinesForCategory(lines, 'payments').length : null,
      refunds: null,
      adjustments: null,
      corrections: correctionsProjection ? correctionsProjection.rows.length : null,
      penalties: null,
      reversals: lines ? selectLedgerLinesForCategory(lines, 'reversals').length : null,
      payment_lifecycle: paymentLifecycleUnfiltered ? paymentLifecycleUnfiltered.rows.length : null,
    };
  }, [report, correctionsProjection, paymentLifecycleUnfiltered]);

  const tabs = useMemo(
    () =>
      LEDGER_REGISTER_CATEGORIES.map(id => {
        const base = ledgerCategoryLabel(id, language);
        const count = categoryCounts[id];
        return {
          id,
          label: count !== null ? `${base} (${formatCount(count)})` : base,
        };
      }),
    [language, categoryCounts],
  );

  const handleCategoryChange = (nextId: string) => {
    const next = nextId as LedgerRegisterCategory;
    setCategory(next);
    setQuery('');
    setShowFilters(false);
    setDraftFilters({});
    setAppliedFilters({});
    setSort('');
    setPage(1);
    setSelectedLine(null);
  };

  // Validate date range on draft filters & applied filters
  const draftDateInvalid = Boolean(
    draftFilters.from && draftFilters.to && draftFilters.from > draftFilters.to,
  );
  const appliedDateInvalid = Boolean(
    appliedFilters.from && appliedFilters.to && appliedFilters.from > appliedFilters.to,
  );

  const isSqlLedgerCategory =
    category === 'all' || category === 'credits' || category === 'payments' || category === 'reversals';
  const isUnsupportedCategory = UNSUPPORTED_LEDGER_CATEGORIES.has(category);

  // Category-specific lines, columns, filters, rows & source availability
  const sqlCategoryLines = useMemo(
    () => (report && isSqlLedgerCategory ? selectLedgerLinesForCategory(report.lines, category) : []),
    [report, isSqlLedgerCategory, category],
  );

  const sqlFiltered = useMemo(() => {
    if (!isSqlLedgerCategory) return { lines: [] as OfficeLedgerLine[], invalidDateRange: false };
    return filterLedgerLines(sqlCategoryLines, appliedFilters, query);
  }, [isSqlLedgerCategory, sqlCategoryLines, appliedFilters, query]);

  const activeData = useMemo<{
    sourceAvailable: boolean;
    unavailableMessage: string;
    columns: ColDef[];
    filters: FilterDef[];
    rows: TableRow[];
    mobileMapping: MobileCardMapping;
    emptyMessage: string;
    exportLines: OfficeLedgerLine[] | null;
  }>(() => {
    const lineCols = buildLedgerLineColumns(language);
    if (isUnsupportedCategory) {
      return {
        sourceAvailable: false,
        unavailableMessage: unsupportedCategoryMessage(category, language),
        columns: lineCols,
        filters: [],
        rows: [],
        mobileMapping: LEDGER_LINE_MOBILE_MAPPING,
        emptyMessage: unsupportedCategoryMessage(category, language),
        exportLines: null,
      };
    }

    if (category === 'payment_lifecycle') {
      if (!ledgerContext) {
        return {
          sourceAvailable: false,
          unavailableMessage: tr(
            'Payment lifecycle register is available inside Taxpayer 360.',
            'পেমেন্ট লাইফসাইকেল রেজিস্টার করদাতা ৩৬০-এর ভেতরে উপলভ্য।',
          ),
          columns: lineCols,
          filters: [],
          rows: [],
          mobileMapping: LEDGER_LINE_MOBILE_MAPPING,
          emptyMessage: '',
          exportLines: null,
        };
      }
      if (ledgerContext.paymentsLoading) {
        return {
          sourceAvailable: true,
          unavailableMessage: '',
          columns: paymentLifecycleUnfiltered?.columns ?? [],
          filters: [],
          rows: [],
          mobileMapping: paymentLifecycleUnfiltered?.mobileMapping ?? LEDGER_LINE_MOBILE_MAPPING,
          emptyMessage: tr('Loading payment lifecycle records…', 'পেমেন্ট লাইফসাইকেল রেকর্ড লোড হচ্ছে…'),
          exportLines: null,
        };
      }
      if (ledgerContext.paymentsError || !paymentLifecycleFiltered) {
        return {
          sourceAvailable: false,
          unavailableMessage:
            ledgerContext.paymentsError ||
            tr(
              'Authorized payment lifecycle source is currently unavailable.',
              'অনুমোদিত পেমেন্ট লাইফসাইকেল উৎস বর্তমানে অনুপলব্ধ।',
            ),
          columns: paymentLifecycleUnfiltered?.columns ?? [],
          filters: [],
          rows: [],
          mobileMapping: paymentLifecycleUnfiltered?.mobileMapping ?? LEDGER_LINE_MOBILE_MAPPING,
          emptyMessage: '',
          exportLines: null,
        };
      }
      const search = query.trim().toLocaleLowerCase();
      const wantedYear = (appliedFilters.assessment_year || '').trim().replace(/–/g, '-');
      const wantedHead = (appliedFilters.head || '').trim();
      const checkJoint = Boolean(wantedYear && wantedYear !== 'All' && wantedHead && wantedHead !== 'All');
      const matchedRows = appliedDateInvalid
        ? []
        : paymentLifecycleFiltered.rows.filter(row => {
            if (
              search &&
              !Object.entries(row).some(
                ([k, val]) =>
                  !k.startsWith('__') &&
                  !k.startsWith('sort_') &&
                  String(val ?? '')
                    .toLocaleLowerCase()
                    .includes(search),
              )
            ) {
              return false;
            }
            if (!Object.entries(appliedFilters).every(([k, v]) => paymentFilterMatches(row, k, v))) {
              return false;
            }
            if (checkJoint && typeof row.__allocation_tuples === 'string') {
              if (!row.__allocation_tuples.split('|').includes(`${wantedYear}::${wantedHead}`)) {
                return false;
              }
            }
            return true;
          });
      const filterDefs = paymentLifecycleFiltered.filters.map(f =>
        f.key === 'to' && draftDateInvalid
          ? {
              ...f,
              error: tr(
                'The start date must be on or before the end date.',
                'শুরুর তারিখ শেষ তারিখের সমান বা আগের হতে হবে।',
              ),
            }
          : f,
      );
      return {
        sourceAvailable: true,
        unavailableMessage: '',
        columns: paymentLifecycleFiltered.columns,
        filters: filterDefs,
        rows: sortLedgerRows(matchedRows, sort),
        mobileMapping: paymentLifecycleFiltered.mobileMapping,
        emptyMessage: tr(
          'No payment lifecycle records match the current filters.',
          'বর্তমান ফিল্টারে কোনো পেমেন্ট লাইফসাইকেল রেকর্ড পাওয়া যায়নি।',
        ),
        exportLines: null,
      };
    }

    if (category === 'corrections') {
      if (!ledgerContext || !correctionsProjection) {
        const msg = ledgerContext?.correctionsLoading
          ? tr('Loading authorized correction records…', 'অনুমোদিত সংশোধন রেকর্ড লোড হচ্ছে…')
          : ledgerContext?.correctionsError
            ? ledgerContext.correctionsError
            : tr(
                'Authorized correction register is unavailable in this Office session.',
                'এই অফিস সেশনে অনুমোদিত সংশোধন রেজিস্টার উপলভ্য নয়।',
              );
        return {
          sourceAvailable: Boolean(ledgerContext?.correctionsLoading),
          unavailableMessage: msg,
          columns: lineCols,
          filters: [],
          rows: [],
          mobileMapping: LEDGER_LINE_MOBILE_MAPPING,
          emptyMessage: msg,
          exportLines: null,
        };
      }
      const search = query.trim().toLocaleLowerCase();
      const matchedRows = appliedDateInvalid
        ? []
        : correctionsProjection.rows.filter(row => {
            if (
              search &&
              !Object.entries(row).some(
                ([k, val]) =>
                  !k.startsWith('__') &&
                  !k.startsWith('sort_') &&
                  String(val ?? '')
                    .toLocaleLowerCase()
                    .includes(search),
              )
            ) {
              return false;
            }
            return Object.entries(appliedFilters).every(([k, v]) => paymentFilterMatches(row, k, v));
          });
      const filterDefs = correctionsProjection.filters.map(f =>
        f.key === 'to' && draftDateInvalid
          ? {
              ...f,
              error: tr(
                'The start date must be on or before the end date.',
                'শুরুর তারিখ শেষ তারিখের সমান বা আগের হতে হবে।',
              ),
            }
          : f,
      );
      return {
        sourceAvailable: true,
        unavailableMessage: '',
        columns: correctionsProjection.columns,
        filters: filterDefs,
        rows: sortLedgerRows(matchedRows, sort),
        mobileMapping: correctionsProjection.mobileMapping,
        emptyMessage: tr(
          'No linked correction records match the current filters.',
          'বর্তমান ফিল্টারে সংযুক্ত কোনো সংশোধন রেকর্ড পাওয়া যায়নি।',
        ),
        exportLines: null,
      };
    }

    // SQL ledger categories: all, credits, payments, reversals
    if (!validTin(tin)) {
      return {
        sourceAvailable: false,
        unavailableMessage: tr(
          'Select a valid 12-digit taxpayer TIN to open the authorized ledger.',
          'অনুমোদিত লেজার দেখতে বৈধ ১২ সংখ্যার করদাতা টিআইএন নির্বাচন করুন।',
        ),
        columns: lineCols,
        filters: [],
        rows: [],
        mobileMapping: LEDGER_LINE_MOBILE_MAPPING,
        emptyMessage: '',
        exportLines: null,
      };
    }
    if (error || (!loading && !report)) {
      return {
        sourceAvailable: false,
        unavailableMessage: error
          ? tr('Ledger unavailable: ', 'লেজার পাওয়া যায়নি: ') + error
          : tr('Authorized Office SQL ledger is unavailable.', 'অনুমোদিত অফিস SQL লেজার উপলভ্য নয়।'),
        columns: lineCols,
        filters: [],
        rows: [],
        mobileMapping: LEDGER_LINE_MOBILE_MAPPING,
        emptyMessage: '',
        exportLines: null,
      };
    }

    const lineRows = buildLedgerLineRows(sqlFiltered.lines, language);
    const sortedRows = sortLedgerRows(lineRows, sort);
    const lineOrder = new Map(sortedRows.map((r, idx) => [String(r.id), idx]));
    const sortedExportLines = [...sqlFiltered.lines].sort(
      (a, b) => (lineOrder.get(a.id) ?? 0) - (lineOrder.get(b.id) ?? 0),
    );
    const emptyMsg =
      sqlCategoryLines.length === 0
        ? category === 'credits'
          ? tr(
              'No credit entries recorded in the connected ledger.',
              'সংযুক্ত লেজারে কোনো ক্রেডিট এন্ট্রি নথিভুক্ত নেই।',
            )
          : category === 'reversals'
            ? tr(
                'No reversal entries recorded in the connected ledger.',
                'সংযুক্ত লেজারে কোনো রিভার্সাল এন্ট্রি নথিভুক্ত নেই।',
              )
            : category === 'payments'
              ? tr(
                  'No payment, deposit, or deduction entries recorded in the connected ledger.',
                  'সংযুক্ত লেজারে কোনো পেমেন্ট, জমা বা কর্তন এন্ট্রি নথিভুক্ত নেই।',
                )
              : tr(
                  'No authorized ledger entries recorded for this taxpayer.',
                  'এই করদাতার জন্য অনুমোদিত কোনো লেজার এন্ট্রি নথিভুক্ত নেই।',
                )
        : tr(
            'No authorized ledger records match the filters.',
            'নির্বাচিত ফিল্টারে অনুমোদিত কোনো লেজার রেকর্ড পাওয়া যায়নি।',
          );

    return {
      sourceAvailable: true,
      unavailableMessage: '',
      columns: lineCols,
      filters: buildLedgerLineFilterDefs(sqlCategoryLines, language, draftDateInvalid),
      rows: sortedRows,
      mobileMapping: LEDGER_LINE_MOBILE_MAPPING,
      emptyMessage: emptyMsg,
      exportLines: sortedExportLines,
    };
  }, [
    isUnsupportedCategory,
    category,
    language,
    ledgerContext,
    paymentLifecycleUnfiltered,
    paymentLifecycleFiltered,
    correctionsProjection,
    tin,
    error,
    loading,
    report,
    sqlCategoryLines,
    sqlFiltered.lines,
    appliedFilters,
    query,
    sort,
    draftDateInvalid,
    appliedDateInvalid,
  ]);

  const filterSignature = JSON.stringify(appliedFilters);
  useEffect(() => {
    setPage(1);
  }, [category, query, filterSignature, pageSize, sort]);

  const visiblePage = Math.min(page, Math.max(1, Math.ceil(activeData.rows.length / pageSize)));
  const pagedRows = isPrinting
    ? activeData.rows
    : activeData.rows.slice((visiblePage - 1) * pageSize, visiblePage * pageSize);

  const hasActiveFilters =
    Object.values(appliedFilters).some(v => Boolean(v) && v !== 'All' && v !== 'ALL') ||
    (!isDesktop && Boolean(sort));

  const applyFilters = () => {
    if (draftDateInvalid) return;
    const { __ledgerSort, ...filterValues } = draftFilters;
    setAppliedFilters(filterValues);
    if (!isDesktop && typeof __ledgerSort === 'string') setSort(__ledgerSort);
    setShowFilters(false);
  };

  const resetFilters = () => {
    setDraftFilters({});
    setAppliedFilters({});
    if (!isDesktop) setSort('');
    setShowFilters(false);
    setPage(1);
  };

  const changeDraft = (key: string, value: string) => {
    setDraftFilters(prev => ({ ...prev, [key]: value }));
  };

  const toggleFilters = () => {
    setDraftFilters({ ...appliedFilters, __ledgerSort: sort });
    setShowFilters(open => !open);
  };

  const sortedKey = sort.replace(/^-/, '');
  const sortDirection = sort.startsWith('-') ? ('descending' as const) : ('ascending' as const);
  const handleSortColumn = (key: string) => {
    setSort(current => {
      if (key === 'date' || key === 'submitted_at') {
        if (current === '-' + key) return key;
        if (current === key) return '';
        return '-' + key;
      }
      if (current === key) return '-' + key;
      if (current === '-' + key) return '';
      return key;
    });
  };

  const handleRowOpen = (row: TableRow) => {
    if (category === 'payment_lifecycle') {
      ledgerContext?.onOpenPayment(resolveTaxpayer360TransactionRow(row));
      return;
    }
    if (category === 'corrections') {
      ledgerContext?.onOpenCorrection(row);
      return;
    }
    const matched = sqlFiltered.lines.find(line => line.id === row.id);
    if (matched) setSelectedLine(matched);
  };

  const handleExport = () => {
    if (!activeData.sourceAvailable || activeData.rows.length === 0) return;
    if (activeData.exportLines) {
      exportLedgerLinesCsv(activeData.exportLines, tin, category);
      return;
    }
    const kind =
      category === 'payment_lifecycle'
        ? 'taxpayer-ledger-payment-lifecycle'
        : category === 'corrections'
          ? 'taxpayer-ledger-corrections'
          : 'taxpayer-ledger';
    downloadPaymentTableCsv(kind, activeData.columns, activeData.rows);
  };

  const handlePrint = () => {
    setIsPrinting(true);
    window.setTimeout(() => {
      try {
        window.print();
      } finally {
        setIsPrinting(false);
      }
    }, 0);
  };

  // Standalone non-Taxpayer-360 view without a valid 12-digit TIN fails closed immediately.
  if (!validTin(tin) && !ledgerContext) {
    return (
      <section className="card office-ledger__unavailable" data-testid="office-verified-ledger">
        <p className="table-page__desc">
          {tr(
            'Select a valid 12-digit taxpayer TIN to open the authorized ledger.',
            'অনুমোদিত লেজার দেখতে বৈধ ১২ সংখ্যার করদাতা টিআইএন নির্বাচন করুন।',
          )}
        </p>
      </section>
    );
  }

  const searchLabel =
    category === 'payment_lifecycle'
      ? tr('Search payment head, reference, TIN or payer', 'পেমেন্ট হেড, রেফারেন্স, টিআইএন বা প্রদানকারী খুঁজুন')
      : category === 'corrections'
        ? tr('Search reference, payment ref, reason or status', 'রেফারেন্স, পেমেন্ট রেফারেন্স, কারণ বা অবস্থা খুঁজুন')
        : tr('Search ledger', 'লেজার খুঁজুন');

  const categoryTitle =
    category === 'all'
      ? tr('Tax Event Register', 'কর ইভেন্ট রেজিস্টার')
      : `${tr('Tax Event Register', 'কর ইভেন্ট রেজিস্টার')} · ${ledgerCategoryLabel(category, language)}`;

  const countText = isSqlLedgerCategory
    ? `${formatCount(activeData.rows.length)} ${tr('source lines', 'উৎস রেকর্ড')}`
    : `${formatCount(activeData.rows.length)} ${tr('records', 'রেকর্ড')}`;

  const canExport = activeData.sourceAvailable && activeData.rows.length > 0 && !appliedDateInvalid;
  const actions = [{ id: 'view', label: tr('View Details', 'বিস্তারিত দেখুন'), icon: Eye }];

  const mobileFilters: FilterDef[] = [
    ...activeData.filters,
    ...(activeData.filters.length
      ? [
          {
            key: '__ledgerSort',
            label: tr('Sort', 'সাজান'),
            type: 'select' as const,
            options:
              category === 'payment_lifecycle'
                ? ['', '-date', 'date', 'payment_head', '-payment_head', 'amount', '-amount']
                : category === 'corrections'
                  ? ['', '-submitted_at', 'submitted_at', 'id', '-id', 'status', '-status']
                  : ['', '-date', 'date', 'source', '-source', 'recorded', '-recorded'],
            useProvidedOptions: true,
            optionLabels: {
              '': tr('Default order', 'সাধারণ ক্রম'),
              '-date': tr('Newest first', 'নতুন আগে'),
              date: tr('Oldest first', 'পুরোনো আগে'),
              '-submitted_at': tr('Newest first', 'নতুন আগে'),
              submitted_at: tr('Oldest first', 'পুরোনো আগে'),
              source: tr('Source A–Z', 'উৎস ক–হ'),
              '-source': tr('Source Z–A', 'উৎস হ–ক'),
              recorded: tr('Amount low–high', 'পরিমাণ কম–বেশি'),
              '-recorded': tr('Amount high–low', 'পরিমাণ বেশি–কম'),
              payment_head: tr('Payment head A–Z', 'পেমেন্ট হেড ক–হ'),
              '-payment_head': tr('Payment head Z–A', 'পেমেন্ট হেড হ–ক'),
              amount: tr('Amount low–high', 'পরিমাণ কম–বেশি'),
              '-amount': tr('Amount high–low', 'পরিমাণ বেশি–কম'),
              id: tr('Reference A–Z', 'রেফারেন্স ক–হ'),
              '-id': tr('Reference Z–A', 'রেফারেন্স হ–ক'),
              status: tr('Status A–Z', 'অবস্থা ক–হ'),
              '-status': tr('Status Z–A', 'অবস্থা হ–ক'),
            },
          },
        ]
      : []),
  ];

  return (
    <div className="office-ledger" data-testid="office-verified-ledger">
      {/* Ledger Overview Summary Cards */}
      <div className="office-ledger__kpis" data-testid="office-ledger-summary">
        <StatCard
          icon={Activity}
          tone="primary"
          loading={loading}
          label={tr('Recorded ledger activity', 'নথিভুক্ত লেজার কার্যক্রম')}
          value={overview ? money(overview.recordedActivityMinor) : '—'}
          fullValue={overview ? money(overview.recordedActivityMinor) : undefined}
          subInfo={
            overview
              ? `${tr('Payments', 'পেমেন্ট')}: ${money(overview.recordedPaymentMinor)} · ${tr('Deductions', 'কর্তন')}: ${money(overview.recordedDeductionMinor)}`
              : !validTin(tin)
                ? tr('Verified 12-digit TIN required', 'যাচাইকৃত ১২-সংখ্যার টিআইএন প্রয়োজন')
                : error
                  ? tr('Ledger source unavailable', 'লেজার উৎস অনুপলব্ধ')
                  : tr('Checking authorized SQL ledger…', 'অনুমোদিত SQL লেজার যাচাই হচ্ছে…')
          }
        />
        <StatCard
          icon={ListChecks}
          tone="neutral"
          loading={loading}
          label={tr('Event count', 'ইভেন্ট সংখ্যা')}
          value={overview ? formatCount(overview.ledgerLineCount) : '—'}
          subInfo={
            overview
              ? `${formatCount(overview.sourceCoverageCount)} ${tr('connected sources', 'সংযুক্ত উৎস')}${
                  overview.paymentLifecycleCount !== null
                    ? ` · ${formatCount(overview.paymentLifecycleCount)} ${tr('lifecycle', 'লাইফসাইকেল')}`
                    : ''
                }`
              : overview === null && paymentLifecycleUnfiltered
                ? `${formatCount(paymentLifecycleUnfiltered.rows.length)} ${tr('lifecycle records', 'লাইফসাইকেল রেকর্ড')}`
                : tr('Original ledger lines only', 'শুধু মূল লেজার রেকর্ড')
          }
        />
        <StatCard
          icon={overview?.hasVerifiedCredit ? ShieldCheck : ShieldAlert}
          tone={overview?.hasVerifiedCredit ? 'success' : 'warning'}
          loading={loading}
          label={tr('Balance verification status', 'ব্যালেন্স যাচাইয়ের অবস্থা')}
          value={
            overview?.hasVerifiedCredit
              ? money(overview.verifiedCreditMinor)
              : tr('Not verified', 'যাচাই হয়নি')
          }
          subInfo={
            overview?.hasVerifiedCredit
              ? tr(
                  'Verified tax credit · Running balance unverified',
                  'যাচাইকৃত কর ক্রেডিট · চলমান ব্যালেন্স যাচাই হয়নি',
                )
              : tr(
                  'Payments alone do not verify credit or balance',
                  'শুধু পেমেন্টে ক্রেডিট বা ব্যালেন্স যাচাই হয় না',
                )
          }
        />
      </div>

      {/* Source coverage & authorization notices */}
      {loading && (
        <p role="status" className="table-page__desc">
          {tr('Checking authorized Office SQL ledger…', 'অনুমোদিত অফিস SQL লেজার যাচাই করা হচ্ছে…')}
        </p>
      )}
      {error && (
        <p role="alert" className="table-page__desc">
          {tr('Ledger unavailable: ', 'লেজার পাওয়া যায়নি: ') + error}
        </p>
      )}
      {!loading && report && (
        <p className="table-page__desc office-ledger__coverage" role="status">
          {tr('Source coverage: ', 'উৎস কভারেজ: ')}
          {report.allSourceCoverage.length
            ? report.allSourceCoverage.map(s => OFFICE_LEDGER_SOURCES[s] ?? s).filter(Boolean).join(', ')
            : tr(
                'No verified source connections returned records',
                'কোনো উৎস থেকে যাচাইকৃত রেকর্ড পাওয়া যায়নি',
              )}
          {'. '}
          {tr(
            'Unavailable providers remain unverified. Source deductions and deposits are not automatically tax credit.',
            'অনুপলব্ধ উৎস যাচাই হয়নি। উৎসে কর্তন ও জমা স্বয়ংক্রিয়ভাবে কর ক্রেডিট নয়।',
          )}
        </p>
      )}

      {/* 10-Category Tax Event Register Tabs */}
      <div className="payment-module__tab-scroll office-ledger__categories" data-testid="office-ledger-categories">
        <TabBar tabs={tabs} active={category} onChange={handleCategoryChange} />
      </div>

      {/* Unified Table Shell */}
      {activeData.sourceAvailable ? (
        <div
          className={`office-taxpayer-table${
            category === 'payment_lifecycle'
              ? ' office-taxpayer-table--payments'
              : category === 'corrections'
                ? ' office-taxpayer-table--corrections'
                : ' office-taxpayer-table--ledger'
          }`}
        >
          <MobileSearchFilter
            searchValue={query}
            onSearchChange={setQuery}
            onFilterClick={toggleFilters}
            hasActiveFilters={hasActiveFilters}
            placeholder={searchLabel}
          />
          <section className="table-card payment-module__table-card" aria-label={categoryTitle}>
            <div className="table-card__toolbar">
              <div className="table-card__title-group">
                <h2 className="table-card__title">{categoryTitle}</h2>
                <span className="table-card__count" aria-live="polite">
                  {countText}
                </span>
              </div>
              <div className="table-card__search-wrapper">
                <AppSearchField
                  value={query}
                  onChange={setQuery}
                  label={searchLabel}
                  placeholder={searchLabel}
                  size="compact"
                  clearable
                />
              </div>
              {activeData.filters.length > 0 && (
                <button
                  type="button"
                  className={`table-card__toolbar-btn${showFilters ? ' table-card__toolbar-btn--active' : ''}`}
                  onClick={toggleFilters}
                  aria-expanded={showFilters}
                >
                  <Filter size={13} aria-hidden="true" />
                  {tr('Filter', 'ফিল্টার')}
                </button>
              )}
              {validTin(tin) && isSqlLedgerCategory && (
                <button
                  type="button"
                  className="table-card__toolbar-btn"
                  onClick={() => setVersion(v => v + 1)}
                  disabled={loading}
                >
                  <RefreshCw size={13} aria-hidden="true" />
                  {tr('Refresh', 'হালনাগাদ')}
                </button>
              )}
              <button
                type="button"
                className="table-card__toolbar-btn table-card__toolbar-btn--download"
                disabled={!canExport}
                onClick={handleExport}
              >
                <Download size={13} aria-hidden="true" />
                {tr('Export', 'রপ্তানি')}
              </button>
              <button
                type="button"
                className="table-card__toolbar-btn table-card__toolbar-btn--print"
                disabled={!activeData.rows.length}
                onClick={handlePrint}
              >
                <Printer size={13} aria-hidden="true" />
                {tr('Print', 'প্রিন্ট')}
              </button>
            </div>

            {isDesktop && showFilters && activeData.filters.length > 0 && (
              <div className="table-card__filter-panel">
                <FilterPanel
                  filters={activeData.filters}
                  values={draftFilters}
                  onChange={changeDraft}
                  onApply={applyFilters}
                  onReset={resetFilters}
                  applyDisabled={draftDateInvalid}
                  applyLabel={tr('Apply filters', 'ফিল্টার প্রয়োগ করুন')}
                  resetLabel={tr('Clear all', 'সব মুছুন')}
                />
              </div>
            )}

            {(draftDateInvalid || appliedDateInvalid) && (
              <p role="alert" className="office-ledger__date-alert">
                {tr(
                  'The start date must be on or before the end date.',
                  'শুরুর তারিখ শেষ তারিখের সমান বা আগের হতে হবে।',
                )}
              </p>
            )}

            <AppliedFilterChips
              inCard
              values={appliedFilters}
              filters={activeData.filters}
              onClear={resetFilters}
              clearLabel={tr('Clear all', 'সব মুছুন')}
            />

            <ResponsiveTable
              cols={activeData.columns}
              rows={pagedRows}
              actions={actions}
              onActionClick={(_, row) => handleRowOpen(row)}
              onRowClick={handleRowOpen}
              mobileCardMapping={activeData.mobileMapping}
              noCard
              aria-label={categoryTitle}
              emptyMessage={activeData.emptyMessage}
              sortKey={sortedKey || undefined}
              sortDirection={sortDirection}
              onSortColumn={handleSortColumn}
            />

            <div className="table-card__pagination">
              <Pagination
                page={visiblePage}
                total={activeData.rows.length}
                perPage={pageSize}
                onPage={setPage}
                perPageOptions={[5, 10, 20, 50]}
                onPerPageChange={setPageSize}
              />
            </div>
          </section>

          {!isDesktop && activeData.filters.length > 0 && (
            <MobileFilterOverlay
              isOpen={showFilters}
              filters={mobileFilters}
              values={draftFilters}
              onChange={changeDraft}
              onApply={applyFilters}
              onReset={resetFilters}
              onClose={() => setShowFilters(false)}
              applyDisabled={draftDateInvalid}
              applyLabel={tr('Apply filters', 'ফিল্টার প্রয়োগ করুন')}
              resetLabel={tr('Clear all', 'সব মুছুন')}
            />
          )}
        </div>
      ) : (
        <section
          className="card office-ledger__unavailable"
          role="status"
          data-testid="office-ledger-source-unavailable"
          aria-label={categoryTitle}
        >
          <div className="office-ledger__unavailable-head">
            <h2 className="table-card__title">{ledgerCategoryLabel(category, language)}</h2>
            <span className="badge badge-neutral">
              {tr('Source not connected', 'উৎস সংযুক্ত নয়')}
            </span>
          </div>
          <p className="table-page__desc">{activeData.unavailableMessage}</p>
        </section>
      )}

      {/* Source Line Event Details Modal */}
      <AppModal
        open={Boolean(selectedLine)}
        onClose={() => setSelectedLine(null)}
        title={
          selectedLine
            ? tr('Source record details', 'উৎস রেকর্ডের বিবরণ') +
              ' · ' +
              (OFFICE_LEDGER_SOURCES[selectedLine.sourceSystem] ?? selectedLine.sourceSystem)
            : ''
        }
        size="lg"
      >
        {selectedLine && (
          <dl className="office-ledger__detail-grid">
            {(
              [
                [tr('Source', 'উৎস'), OFFICE_LEDGER_SOURCES[selectedLine.sourceSystem] ?? selectedLine.sourceSystem],
                [tr('Source transaction', 'মূল লেনদেন'), selectedLine.sourceRecordId],
                [tr('Source allocation', 'মূল বরাদ্দ'), selectedLine.sourceAllocationId ?? '—'],
                [tr('Source revision', 'উৎস সংশোধন সংখ্যা'), String(selectedLine.sourceRevision)],
                [tr('Dhara', 'ধারা'), selectedLine.dhara ?? tr('Not supplied', 'উৎসে নেই')],
                [tr('Payment source', 'পেমেন্টের উৎস'), selectedLine.paymentSource],
                [tr('Assessment year', 'করবর্ষ'), selectedLine.assessmentYear ?? '—'],
                [tr('Date', 'তারিখ'), fmtDate(selectedLine.eventDate)],
                [tr('Amount', 'পরিমাণ'), money(selectedLine.amountMinor)],
                [
                  tr('Entry kind', 'এন্ট্রি ধরন'),
                  ledgerEntryKindLabel(selectedLine.entryKind, language),
                ],
                [
                  tr('Evidence status', 'প্রমাণের অবস্থা'),
                  ledgerFinancialStatusLabel(selectedLine.financialStatus, language),
                ],
                [tr('Original reference', 'মূল রেফারেন্স'), selectedLine.originalReference ?? '—'],
                [tr('Evidence SHA-256', 'প্রমাণ SHA-256'), selectedLine.evidenceSha256 ?? '—'],
                [
                  tr('Official credit reference', 'সরকারি ক্রেডিট রেফারেন্স'),
                  selectedLine.canonicalCreditReference ?? '—',
                ],
                [
                  tr('Official credit line', 'সরকারি ক্রেডিট লাইন'),
                  selectedLine.canonicalCreditLineId ?? '—',
                ],
              ] as [string, string][]
            ).map(([label, value]) => (
              <div key={label} className="office-ledger__detail-item">
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        )}
        {selectedLine && (
          <p className="table-page__desc office-ledger__detail-note">
            {selectedLine.entryKind === 'CREDIT' && selectedLine.financialStatus === 'VERIFIED'
              ? tr(
                  'Independently verified credit evidence is recorded.',
                  'স্বতন্ত্রভাবে যাচাইকৃত ক্রেডিট প্রমাণ নথিভুক্ত।',
                )
              : tr(
                  'This record alone does not establish tax credit.',
                  'এই রেকর্ড এককভাবে কর ক্রেডিট প্রমাণ করে না।',
                )}
          </p>
        )}
      </AppModal>
    </div>
  );
}
