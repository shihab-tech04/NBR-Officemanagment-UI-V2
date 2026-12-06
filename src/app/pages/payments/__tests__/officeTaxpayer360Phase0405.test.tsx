import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { OfficeConsolidatedTaxpayerLedger } from '../OfficeConsolidatedTaxpayerLedger';
import { OfficeTaxJourney } from '../OfficeTaxJourney';
import { OfficeTaxpayerRegistrationDetails } from '../OfficeTaxpayerRegistrationDetails';
import { PaymentRecordList } from '../PaymentRecordList';
import {
  LEDGER_REGISTER_CATEGORIES,
  OfficeTaxpayerLedgerContext,
  type OfficeTaxpayerLedgerContextValue,
} from '../officeLedgerRegister';
import type { OfficeLedgerLine, OfficeLedgerReport } from '../officeConsolidatedLedger';
import type { StoryPayment } from '../story1OfficeApi';
import type { OfficeJourneyEvidenceEvent } from '../officeTaxJourneyEvidence';
import {
  REGISTRATION_FIELDS,
  type RegistrationField,
  type TaxpayerRegistrationProfile,
} from '../officeTaxpayerRegistrationProfiles';
import type { ColDef, TableRow } from '../../modulePageUtils';
import enPaymentLocale from '../../../locales/en/payment.json';
import bnPaymentLocale from '../../../locales/bn/payment.json';

const state = vi.hoisted(() => ({
  language: 'en' as 'en' | 'bn',
  load: vi.fn(),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: { defaultValue?: string }) => opts?.defaultValue ?? key,
    i18n: { resolvedLanguage: state.language },
  }),
}));

vi.mock('../../../hooks/useUI', () => ({
  useUIState: () => ({ isDesktop: true }),
}));

vi.mock('../officeConsolidatedLedger', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../officeConsolidatedLedger')>();
  return { ...actual, loadOfficeConsolidatedLedger: state.load };
});

vi.mock('../../audit/auditSharedSql', () => ({ getAuditSqlClient: () => null }));

const TIN = '123456789012';

const sampleLedgerLine: OfficeLedgerLine = {
  id: 'SOHOJKOR:pay-1:alloc-1:1',
  taxpayerTin: TIN,
  sourceSystem: 'SOHOJKOR',
  sourceRecordId: 'pay-1',
  sourceAllocationId: 'alloc-1',
  sourceRevision: 1,
  dhara: '175',
  paymentSource: 'SOHOJKOR',
  amountMinor: 500000,
  assessmentYear: '2026-27',
  eventDate: '2026-11-02T09:00:00Z',
  originalReference: 'RCP-2026-001',
  entryKind: 'PAYMENT_RECORD',
  financialStatus: 'UNVERIFIED',
  sourcePaymentId: 'pay-1',
  sourceStatus: 'RECORDED',
  evidenceSha256: 'abc123',
  canonicalCreditReference: null,
  canonicalCreditLineId: null,
  reconciliationProvenance: {},
};

const sampleReport: OfficeLedgerReport = {
  tin: TIN,
  lines: [sampleLedgerLine],
  verifiedCreditMinor: 0,
  recordedPaymentMinor: 500000,
  recordedDeductionMinor: 0,
  allSourceCoverage: ['SOHOJKOR', 'BANK', 'BRTA'],
};

const samplePayment: StoryPayment = {
  id: '11111111-1111-4111-8111-111111111101',
  service: 'TAX_WITH_RETURN',
  amountMinor: 500000,
  status: 'SIMULATED_SUCCESS',
  createdAt: '2026-11-02T09:00:00Z',
  certificateReference: 'CERT-RET-001',
  details: {
    payerId: 'user1',
    payerTin: TIN,
    payerName: 'Rahim Uddin',
    payerMode: 'SELF',
    taxpayerName: 'Rahim Uddin',
    taxpayerTin: TIN,
    assessmentYear: '2026-27',
    receiptReference: 'RCP-2026-001',
    paymentMethod: 'Sonali Bank',
    lines: [
      {
        headId: 125,
        headNameEn: 'Tax with Return',
        economicCode: '1110213000000',
        amountMinor: 500000,
      },
    ],
  },
} as unknown as StoryPayment;

beforeEach(() => {
  state.language = 'en';
  state.load.mockReset().mockResolvedValue(sampleReport);
});

afterEach(cleanup);

describe('Phase 04 — Consolidated Ledger & Tax Event Register', () => {
  it('renders 3 overview StatCards, exact 10 register categories in order, unsupported source notice, and 6-column Payment Lifecycle', async () => {
    const onOpenPayment = vi.fn();
    const onOpenCorrection = vi.fn();
    const ctxValue: OfficeTaxpayerLedgerContextValue = {
      payments: [samplePayment],
      paymentsLoading: false,
      paymentsError: '',
      identityScope: { tin: TIN, accountId: 'user1', verifiedTin: TIN },
      accountTinMap: new Map([['user1', TIN]]),
      correctionsEnabled: true,
      correctionsRole: 'MAKER',
      correctionsLoading: false,
      correctionsError: '',
      taxpayerCorrectionRows: [],
      correctionInquiries: [],
      officeInitiated: [],
      onOpenPayment,
      onOpenCorrection,
    };

    render(
      <OfficeTaxpayerLedgerContext.Provider value={ctxValue}>
        <OfficeConsolidatedTaxpayerLedger tin={TIN} />
      </OfficeTaxpayerLedgerContext.Provider>,
    );

    const root = await screen.findByTestId('office-verified-ledger');
    // 1. Overview KPIs: Recorded ledger activity, Event count, Balance verification status
    expect(root.textContent).toContain('Recorded ledger activity');
    expect(root.textContent).toContain('Event count');
    expect(root.textContent).toContain('Balance verification status');
    expect(root.textContent).toContain('Not verified');

    // 2. Exact 10 categories in exact order (supported categories show counts; unsupported omit counts so they never imply verified empty)
    const tabs = screen.getAllByRole('tab');
    const labels = tabs.map((tab) => tab.textContent?.trim());
    expect(LEDGER_REGISTER_CATEGORIES).toHaveLength(10);
    expect(labels).toEqual([
      'All (1)',
      'Liabilities',
      'Credits (0)',
      'Payments (1)',
      'Refunds',
      'Adjustments',
      'Corrections (0)',
      'Penalties',
      'Reversals (0)',
      'Payment Lifecycle (1)',
    ]);

    // 3. Unsupported category clearly distinguishes unavailable source from verified empty
    fireEvent.click(screen.getByRole('tab', { name: 'Liabilities' }));
    const unavailable = screen.getByTestId('office-ledger-source-unavailable');
    expect(unavailable.textContent).toContain('Source not connected');
    expect(screen.queryByRole('button', { name: 'Export' })).toBeNull();

    // 4. Verified empty supported category (Reversals) shows verified empty table, not source unavailable
    fireEvent.click(screen.getByRole('tab', { name: /Reversals/ }));
    expect(screen.queryByTestId('office-ledger-source-unavailable')).toBeNull();
    expect(root.textContent).toContain('No reversal entries recorded in the connected ledger.');

    // 5. Payment Lifecycle has exact 6 required columns and opens drawer on click
    fireEvent.click(screen.getByRole('tab', { name: /Payment Lifecycle/ }));
    const headers = Array.from(root.querySelectorAll('thead th')).map((th) =>
      th.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(headers.slice(0, 6)).toEqual([
      'Payment Head',
      'Date & Time / AY',
      'Facilitated By',
      'Facilitated For',
      'Status',
      'Amount (৳)',
    ]);
    const row = root.querySelector('tbody tr');
    expect(row).toBeTruthy();
    fireEvent.click(row!);
    expect(onOpenPayment).toHaveBeenCalledTimes(1);
  });
});

describe('Phase 04 — Tax Journey timeline & provenance modal', () => {
  it('opens evidence details modal with provenance while keeping visible timeline free of raw SQL mirror text', () => {
    const onOpen = vi.fn();
    const evidence: OfficeJourneyEvidenceEvent[] = [
      {
        id: 'profile:123456789012:4:registration',
        occurredAt: '2025-02-01T00:00:00.000Z',
        titleEn: 'TIN registration date recorded',
        titleBn: 'টিআইএন নিবন্ধনের তারিখ নথিভুক্ত',
        detailEn: 'Date held by the verified taxpayer registration profile.',
        detailBn: 'যাচাইকৃত করদাতা নিবন্ধন প্রোফাইলে থাকা তারিখ।',
        provenanceEn: 'Original Taxpayer SQL profile · source NBR_TIN · revision 4',
        provenanceBn: 'মূল করদাতা SQL প্রোফাইল · উৎস NBR_TIN · সংস্করণ 4',
      },
    ];
    const paymentRow = {
      key: 'pay-1',
      payment_ref: 'pay-1',
      acs_reference: 'RCP-2026-001',
      payment_head: 'Tax with Return\nIncome Tax',
      payment_type: 'Income Tax',
      assessment_year: '2026-27',
      status: 'Payment record saved',
      amount: '৳5,000.00',
      facilitated_by: 'Rahim Uddin\n123*********',
      facilitated_for: 'Rahim Uddin\n123*********',
    } as TableRow;

    render(
      <OfficeTaxJourney
        entries={[{ record: paymentRow, occurredAt: '2026-11-02T09:00:00Z' }]}
        evidenceEvents={evidence}
        language="en"
        onOpen={onOpen}
        correctionsAvailable
      />,
    );

    const journey = screen.getByTestId('office-tax-journey');
    expect(journey.textContent).toContain('Tax with Return');
    expect(journey.textContent).toContain('৳5,000.00');
    expect(journey.textContent).toContain('RCP-2026-001');
    expect(journey.textContent).not.toContain('Original Taxpayer SQL profile');

    // Click payment opens OfficeTransactionDrawer callback
    fireEvent.click(screen.getByRole('button', { name: /View payment details RCP-2026-001/ }));
    expect(onOpen).toHaveBeenCalledWith(paymentRow);

    // Click evidence opens details modal with full provenance
    fireEvent.click(screen.getByRole('button', { name: /View event details: TIN registration date recorded/ }));
    const modal = screen.getByTestId('office-journey-evidence-modal');
    expect(modal.textContent).toContain('Original Taxpayer SQL profile · source NBR_TIN · revision 4');
  });
});

describe('Phase 05 — Taxpayer Profile 3-band layout & reveal reset', () => {
  const makeRecord = (accountId: string, tin: string, name: string): TaxpayerRegistrationProfile => {
    const base = Object.fromEntries(REGISTRATION_FIELDS.map((k) => [k, `${k}-${accountId}`])) as Record<
      RegistrationField,
      string
    >;
    return {
      accountId,
      tin,
      revision: 1,
      updatedAt: '2026-06-04T17:06:20+06:00',
      profile: {
        ...base,
        taxpayerName: name,
        tin,
        previousTin: '987654321098',
        mobileNumber: '01712345678',
        emailAddress: 'taxpayer@example.test',
        taxOfficePhone: '02-9588253',
        source: 'NBR_TIN',
        sourceUpdatedAt: '2026-06-04T17:06:20+06:00',
      },
    };
  };

  it('renders Band A (3 sections + 6-col summary), Band B (2 cards), Band C (Certificate), and resets reveal state on taxpayer change', () => {
    const recA = makeRecord('user-a', '123456789012', 'Ayesha Rahman');
    const recB = makeRecord('user-b', '555666777888', 'Kamal Hossain');

    const { rerender } = render(<OfficeTaxpayerRegistrationDetails record={recA} language="en" />);

    expect(screen.getByTestId('office-profile-band-a')).toBeTruthy();
    expect(screen.getByTestId('office-profile-band-b')).toBeTruthy();
    expect(screen.getByTestId('office-profile-band-c')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Download Profile/i })).toBeNull();

    // Reveal TIN on taxpayer A
    fireEvent.click(screen.getByRole('button', { name: 'Reveal TIN' }));
    expect(screen.getByTestId('office-profile-band-a').textContent).toContain('123456789012');

    // Switch to taxpayer B -> reveal state MUST reset to masked!
    rerender(<OfficeTaxpayerRegistrationDetails record={recB} language="en" />);
    const bandA = screen.getByTestId('office-profile-band-a');
    expect(bandA.textContent).toContain('Kamal Hossain');
    expect(bandA.textContent).not.toContain('555666777888');
    expect(bandA.textContent).toContain('555*********');
  });
});

describe('Filtered Print parity — PaymentRecordList', () => {
  it('renders all filtered rows across pages during beforeprint and restores pagination on afterprint', () => {
    const cols: ColDef[] = [
      { type: 'col', col: { key: 'id', label: 'ID' } },
      { type: 'col', col: { key: 'taxpayer_name', label: 'Taxpayer' } },
    ];
    const rows: TableRow[] = Array.from({ length: 12 }, (_, idx) => ({
      key: `row-${idx + 1}`,
      id: `PAY-${String(idx + 1).padStart(2, '0')}`,
      taxpayer_name: `Taxpayer ${idx + 1}`,
    }));

    const { container } = render(
      <PaymentRecordList
        kind="taxpayers"
        title="Taxpayers"
        columns={cols}
        rows={rows}
        onOpen={() => {}}
      />,
    );

    // Default pageSize is 10 -> 10 rows visible initially
    expect(container.querySelectorAll('tbody tr')).toHaveLength(10);

    // Dispatch beforeprint -> all 12 filtered rows render for printing
    fireEvent(window, new Event('beforeprint'));
    expect(container.querySelectorAll('tbody tr')).toHaveLength(12);

    // Dispatch afterprint -> returns to paginated 10 rows
    fireEvent(window, new Event('afterprint'));
    expect(container.querySelectorAll('tbody tr')).toHaveLength(10);
  });

  it('exports all filtered rows across pagination to CSV and renders all filtered rows during Print button click', async () => {
    const cols: ColDef[] = [
      { type: 'col', col: { key: 'id', label: 'ID' } },
      { type: 'col', col: { key: 'taxpayer_name', label: 'Taxpayer' } },
    ];
    const rows: TableRow[] = [
      ...Array.from({ length: 12 }, (_, idx) => ({
        key: `match-${idx + 1}`,
        id: `PAY-${String(idx + 1).padStart(2, '0')}`,
        taxpayer_name: `Alpha Taxpayer ${idx + 1}`,
      })),
      ...Array.from({ length: 3 }, (_, idx) => ({
        key: `other-${idx + 1}`,
        id: `OTH-${String(idx + 1).padStart(2, '0')}`,
        taxpayer_name: `Beta Taxpayer ${idx + 1}`,
      })),
    ];

    const capturedBlobs: Blob[] = [];
    const origCreateObjectURL = URL.createObjectURL;
    const origRevokeObjectURL = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn((blob: Blob | MediaSource) => {
      if (blob instanceof Blob) capturedBlobs.push(blob);
      return 'blob:test-csv';
    });
    URL.revokeObjectURL = vi.fn();
    const origClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = vi.fn();

    let rowsRenderedDuringPrint = 0;
    let betaRenderedDuringPrint = false;
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {
      const trs = Array.from(document.querySelectorAll('tbody tr'));
      rowsRenderedDuringPrint = trs.length;
      betaRenderedDuringPrint = trs.some((tr) => tr.textContent?.includes('Beta Taxpayer'));
    });

    try {
      const { container } = render(
        <PaymentRecordList
          kind="taxpayers"
          title="Taxpayers"
          columns={cols}
          rows={rows}
          onOpen={() => {}}
        />,
      );

      // Filter down to the 12 "Alpha" rows (spanning 2 pages at 10/page)
      const searchInputs = screen.getAllByRole('searchbox');
      fireEvent.change(searchInputs[searchInputs.length - 1], { target: { value: 'Alpha' } });
      expect(container.querySelectorAll('tbody tr')).toHaveLength(10);

      // Click Export/Download -> CSV MUST contain all 12 Alpha rows (including page 2) and 0 Beta rows
      const downloadBtn = container.querySelector('.table-card__toolbar-btn--download') as HTMLButtonElement;
      expect(downloadBtn).toBeTruthy();
      fireEvent.click(downloadBtn);
      expect(capturedBlobs).toHaveLength(1);
      const csvText = await capturedBlobs[0].text();
      expect(csvText).toContain('Alpha Taxpayer 1');
      expect(csvText).toContain('Alpha Taxpayer 12');
      expect(csvText).not.toContain('Beta Taxpayer');
      expect(csvText.trim().split(/\r?\n/)).toHaveLength(13); // 1 header + 12 rows

      // Click Print button -> window.print() MUST execute while all 12 filtered rows are in DOM
      const printBtn = container.querySelector('.table-card__toolbar-btn--print') as HTMLButtonElement;
      fireEvent.click(printBtn);
      expect(printSpy).toHaveBeenCalledTimes(1);
      expect(rowsRenderedDuringPrint).toBe(12);
      expect(betaRenderedDuringPrint).toBe(false);
      // Pagination restored after print finishes
      expect(container.querySelectorAll('tbody tr')).toHaveLength(10);
    } finally {
      printSpy.mockRestore();
      URL.createObjectURL = origCreateObjectURL;
      URL.revokeObjectURL = origRevokeObjectURL;
      HTMLAnchorElement.prototype.click = origClick;
    }
  });
});

describe('Final Acceptance — Ledger Corrections joint AY/head matching & Ledger filtered Print/CSV across pagination', () => {
  it('enforces joint AY/payment-head allocation matching on Ledger Corrections (consistent with PaymentRecordList)', async () => {
    const multiAllocPayment: StoryPayment = {
      id: '22222222-2222-4222-8222-222222222201',
      service: 'OTHER_TAX_PAYMENT',
      amountMinor: 300000,
      status: 'SIMULATED_SUCCESS',
      createdAt: '2026-10-15T09:00:00Z',
      details: {
        payerId: 'user1',
        payerTin: TIN,
        payerName: 'Rahim Uddin',
        taxpayerTin: TIN,
        taxpayerName: 'Rahim Uddin',
        receiptReference: 'RCP-MULTI-01',
        allocationContractVersion: 3,
        lines: [
          {
            beneficiary: 'user1',
            category: 'OTHER_TAX_PAYMENT',
            assessmentYear: '2025-26',
            amountMinor: 200000,
            headId: 131,
            taxpayerTin: TIN,
          },
          {
            beneficiary: 'user1',
            category: 'OTHER_TAX_PAYMENT',
            assessmentYear: '2024-25',
            amountMinor: 100000,
            headId: 132,
            taxpayerTin: TIN,
          },
        ],
        allocations: [
          {
            taxpayerTin: TIN,
            taxpayerName: 'Rahim Uddin',
            headId: 131,
            assessmentYear: '2025-26',
            amountMinor: 200000,
            allocationId: 'alloc-1',
          },
          {
            taxpayerTin: TIN,
            taxpayerName: 'Rahim Uddin',
            headId: 132,
            assessmentYear: '2024-25',
            amountMinor: 100000,
            allocationId: 'alloc-2',
          },
        ],
        receiptLines: [
          { headId: 131, headNameEn: 'Tax with Return', economicCode: '1110101', amountMinor: 200000 },
          { headId: 132, headNameEn: 'Advance Tax', economicCode: '1110102', amountMinor: 100000 },
        ],
        receiptSnapshot: {
          paymentCategory: 'OTHER_TAX_PAYMENT',
          totalAmount: 3000,
          items: [
            { headId: 131, headNameEn: 'Tax with Return', economicCode: '1110101', totalAmount: 2000 },
            { headId: 132, headNameEn: 'Advance Tax', economicCode: '1110102', totalAmount: 1000 },
          ],
          allocationItems: [
            {
              allocationId: 'alloc-1',
              taxpayerTin: TIN,
              taxpayerName: 'Rahim Uddin',
              assessmentYear: '2025-26',
              amountMinor: 200000,
              paymentServiceEn: 'Tax with Return',
              economicCode: '1110101',
            },
            {
              allocationId: 'alloc-2',
              taxpayerTin: TIN,
              taxpayerName: 'Rahim Uddin',
              assessmentYear: '2024-25',
              amountMinor: 100000,
              paymentServiceEn: 'Advance Tax',
              economicCode: '1110102',
            },
          ],
        },
      },
    } as unknown as StoryPayment;

    const inquiryId = '33333333-3333-4333-8333-333333333301';
    const ctxValue: OfficeTaxpayerLedgerContextValue = {
      payments: [multiAllocPayment],
      paymentsLoading: false,
      paymentsError: '',
      identityScope: { tin: TIN, accountId: 'user1', verifiedTin: TIN },
      accountTinMap: new Map([['user1', TIN]]),
      correctionsEnabled: true,
      correctionsRole: 'MAKER',
      correctionsLoading: false,
      correctionsError: '',
      taxpayerCorrectionRows: [
        {
          key: `inquiry:${inquiryId}`,
          id: 'COR-33333333',
          __correctionInquiryId: inquiryId,
          case_type: 'Assessment year correction',
          status: 'Waiting for Maker',
          resolution_summary: 'Pending review',
        },
      ],
      correctionInquiries: [
        {
          requestId: inquiryId,
          sourcePaymentId: multiAllocPayment.id,
          sourcePaymentKind: 'TAXPAY_STORY_PAYMENT',
          originalReference: 'RCP-MULTI-01',
          reason: 'Verify joint allocation head and AY',
          createdAt: '2026-10-16T10:00:00Z',
        } as never,
      ],
      officeInitiated: [],
      onOpenPayment: vi.fn(),
      onOpenCorrection: vi.fn(),
    };

    const { container } = render(
      <OfficeTaxpayerLedgerContext.Provider value={ctxValue}>
        <OfficeConsolidatedTaxpayerLedger tin={TIN} />
      </OfficeTaxpayerLedgerContext.Provider>,
    );

    await screen.findByTestId('office-verified-ledger');
    fireEvent.click(screen.getByRole('tab', { name: /Corrections \(1\)/ }));
    expect(container.querySelectorAll('tbody tr.card-table__row')).toHaveLength(1);

    // Filter to mismatched cross-allocation pair: AY 2025-26 + Advance Tax (Advance Tax is only on 2024-25)
    fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
    fireEvent.mouseDown(screen.getByLabelText('Assessment Year'));
    fireEvent.click(screen.getByRole('option', { name: '2025-26' }));
    fireEvent.mouseDown(screen.getByLabelText('Payment Head'));
    fireEvent.click(screen.getByRole('option', { name: /Advance Tax/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }));
    expect(container.querySelectorAll('tbody tr.card-table__row')).toHaveLength(0);
    expect(container.textContent).toContain('No linked correction records match the current filters.');

    // Filter to genuinely paired allocation: AY 2025-26 + Tax with Return
    fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
    fireEvent.mouseDown(screen.getByLabelText('Payment Head'));
    fireEvent.click(screen.getByRole('option', { name: /Tax with Return/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }));
    expect(container.querySelectorAll('tbody tr.card-table__row')).toHaveLength(1);
    expect(container.textContent).toContain('COR-33333333');
  });

  it('exports all filtered Ledger lines across pagination to CSV and renders all filtered lines during Print', async () => {
    const manyLines: OfficeLedgerLine[] = [
      ...Array.from({ length: 12 }, (_, idx) => ({
        ...sampleLedgerLine,
        id: `SOHOJKOR:pay-${idx + 1}:alloc-1:1`,
        sourceSystem: 'SOHOJKOR' as const,
        sourceRecordId: `pay-${idx + 1}`,
        originalReference: `RCP-PAGE-${String(idx + 1).padStart(2, '0')}`,
      })),
      ...Array.from({ length: 2 }, (_, idx) => ({
        ...sampleLedgerLine,
        id: `BRTA:brta-${idx + 1}:alloc-1:1`,
        sourceSystem: 'BRTA' as const,
        paymentSource: 'BRTA',
        sourceRecordId: `brta-${idx + 1}`,
        originalReference: `BRTA-ONLY-${idx + 1}`,
      })),
    ];
    state.load.mockResolvedValue({
      ...sampleReport,
      lines: manyLines,
      recordedPaymentMinor: 14 * 500000,
    });

    const capturedBlobs: Blob[] = [];
    const origCreateObjectURL = URL.createObjectURL;
    const origRevokeObjectURL = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn((blob: Blob | MediaSource) => {
      if (blob instanceof Blob) capturedBlobs.push(blob);
      return 'blob:ledger-csv';
    });
    URL.revokeObjectURL = vi.fn();
    const origClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = vi.fn();

    let rowsDuringPrint = 0;
    let brtaDuringPrint = false;
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {
      const trs = Array.from(document.querySelectorAll('tbody tr.card-table__row'));
      rowsDuringPrint = trs.length;
      brtaDuringPrint = trs.some((tr) => tr.textContent?.includes('BRTA-ONLY'));
    });

    try {
      const { container } = render(<OfficeConsolidatedTaxpayerLedger tin={TIN} />);
      await screen.findAllByText('RCP-PAGE-01');

      // Filter by Source = Sohojkor (12 matching rows across 2 pages; 2 BRTA rows excluded)
      fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
      fireEvent.mouseDown(screen.getByLabelText('Source'));
      fireEvent.click(screen.getByRole('option', { name: 'Sohojkor' }));
      fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }));
      expect(container.querySelectorAll('tbody tr.card-table__row')).toHaveLength(10);

      // Export CSV -> MUST contain all 12 Sohojkor rows across both pages, 0 BRTA rows
      fireEvent.click(screen.getByRole('button', { name: 'Export' }));
      expect(capturedBlobs).toHaveLength(1);
      const csvText = await capturedBlobs[0].text();
      expect(csvText).toContain('RCP-PAGE-01');
      expect(csvText).toContain('RCP-PAGE-12');
      expect(csvText).not.toContain('BRTA-ONLY');
      expect(csvText.trim().split(/\r?\n/)).toHaveLength(13); // header + 12 lines

      // Print -> MUST render all 12 filtered rows during window.print() then restore 10/page
      fireEvent.click(screen.getByRole('button', { name: 'Print' }));
      expect(printSpy).toHaveBeenCalledTimes(1);
      expect(rowsDuringPrint).toBe(12);
      expect(brtaDuringPrint).toBe(false);
      expect(container.querySelectorAll('tbody tr.card-table__row')).toHaveLength(10);
    } finally {
      printSpy.mockRestore();
      URL.createObjectURL = origCreateObjectURL;
      URL.revokeObjectURL = origRevokeObjectURL;
      HTMLAnchorElement.prototype.click = origClick;
    }
  });
});

describe('Final Acceptance — Tax Journey evidence modal resets on taxpayer/account switch', () => {
  const evA: OfficeJourneyEvidenceEvent = {
    id: 'profile:123456789012:1:registration',
    occurredAt: '2024-03-01T00:00:00.000Z',
    titleEn: 'TIN registration date recorded',
    titleBn: 'টিআইএন নিবন্ধনের তারিখ নথিভুক্ত',
    detailEn: 'Taxpayer A verified profile date.',
    detailBn: 'করদাতা ক যাচাইকৃত প্রোফাইল তারিখ।',
    provenanceEn: 'Original Taxpayer SQL profile · Taxpayer A',
    provenanceBn: 'মূল করদাতা SQL প্রোফাইল · করদাতা ক',
  };
  const evB: OfficeJourneyEvidenceEvent = {
    id: 'profile:555666777888:1:registration',
    occurredAt: '2025-04-01T00:00:00.000Z',
    titleEn: 'TIN registration date recorded',
    titleBn: 'টিআইএন নিবন্ধনের তারিখ নথিভুক্ত',
    detailEn: 'Taxpayer B verified profile date.',
    detailBn: 'করদাতা খ যাচাইকৃত প্রোফাইল তারিখ।',
    provenanceEn: 'Original Taxpayer SQL profile · Taxpayer B',
    provenanceBn: 'মূল করদাতা SQL প্রোফাইল · করদাতা খ',
  };

  it('closes evidence modal when switching taxpayerKey or replacing evidenceEvents, while preserving modal across EN/BN toggle', () => {
    const { rerender } = render(
      <OfficeTaxJourney
        taxpayerKey="123456789012:user-a"
        entries={[]}
        evidenceEvents={[evA]}
        language="en"
        onOpen={() => {}}
        correctionsAvailable
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /View event details: TIN registration date recorded/ }));
    expect(screen.getByTestId('office-journey-evidence-modal').textContent).toContain('Taxpayer A');

    // Language switch on SAME taxpayer keeps modal open with Bengali text
    rerender(
      <OfficeTaxJourney
        taxpayerKey="123456789012:user-a"
        entries={[]}
        evidenceEvents={[evA]}
        language="bn"
        onOpen={() => {}}
        correctionsAvailable
      />,
    );
    expect(screen.getByTestId('office-journey-evidence-modal').textContent).toContain('করদাতা ক');

    // Switching taxpayerKey closes modal immediately
    rerender(
      <OfficeTaxJourney
        taxpayerKey="555666777888:user-b"
        entries={[]}
        evidenceEvents={[evB]}
        language="en"
        onOpen={() => {}}
        correctionsAvailable
      />,
    );
    expect(screen.queryByTestId('office-journey-evidence-modal')).toBeNull();

    // Open Taxpayer B modal, then replace evidenceEvents without changing taxpayerKey -> still closes
    fireEvent.click(screen.getByRole('button', { name: /View event details: TIN registration date recorded/ }));
    expect(screen.getByTestId('office-journey-evidence-modal').textContent).toContain('Taxpayer B');
    rerender(
      <OfficeTaxJourney
        taxpayerKey="555666777888:user-b"
        entries={[]}
        evidenceEvents={[evA]}
        language="en"
        onOpen={() => {}}
        correctionsAvailable
      />,
    );
    expect(screen.queryByTestId('office-journey-evidence-modal')).toBeNull();
  });
});

describe('Micro-closure — Balance verification status card & non-contradictory page descriptions', () => {
  const verifiedCreditReport: OfficeLedgerReport = {
    tin: TIN,
    lines: [
      sampleLedgerLine,
      {
        id: 'IBAS_PLUS_PLUS:ibas-301::1',
        taxpayerTin: TIN,
        sourceSystem: 'IBAS_PLUS_PLUS',
        sourceRecordId: 'ibas-301',
        sourceAllocationId: null,
        sourceRevision: 1,
        dhara: '173',
        paymentSource: 'iBAS++ Treasury Challan',
        amountMinor: 1500000,
        assessmentYear: '2025-26',
        eventDate: '2025-11-30T14:20:00Z',
        originalReference: 'ACH-2025-301',
        entryKind: 'CREDIT',
        financialStatus: 'VERIFIED',
        sourcePaymentId: null,
        sourceStatus: 'SETTLED',
        evidenceSha256: 'a'.repeat(64),
        canonicalCreditReference: 'IBAS-CR-301',
        canonicalCreditLineId: 'LINE-1',
        reconciliationProvenance: {
          officialSourceRecordId: 'ibas-301',
          verifiedAt: '2025-12-01T08:00:00Z',
        },
      },
    ],
    verifiedCreditMinor: 1500000,
    recordedPaymentMinor: 500000,
    recordedDeductionMinor: 0,
    allSourceCoverage: ['SOHOJKOR', 'IBAS_PLUS_PLUS'],
  };

  it('displays actual balance verification state as primary value and verified tax credit in supporting info (EN & BN)', async () => {
    state.load.mockResolvedValue(verifiedCreditReport);

    const { unmount } = render(<OfficeConsolidatedTaxpayerLedger tin={TIN} />);
    const summaryEn = await screen.findByTestId('office-ledger-summary');
    await screen.findAllByText('Not verified');
    const cardsEn = Array.from(summaryEn.querySelectorAll('.stat-card'));
    const balanceCardEn = cardsEn.find((card) =>
      card.textContent?.includes('Balance verification status'),
    );
    expect(balanceCardEn).toBeTruthy();
    expect(balanceCardEn!.querySelector('.stat-card__value')?.textContent).toBe('Not verified');
    const subInfoEn = balanceCardEn!.querySelector('.stat-card__sub-info')?.textContent ?? '';
    expect(subInfoEn).toContain('Verified tax credit: ৳15,000.00');
    expect(subInfoEn).toContain('Running balance not verified');
    unmount();

    state.language = 'bn';
    render(<OfficeConsolidatedTaxpayerLedger tin={TIN} />);
    const summaryBn = await screen.findByTestId('office-ledger-summary');
    await screen.findAllByText('যাচাই হয়নি');
    const cardsBn = Array.from(summaryBn.querySelectorAll('.stat-card'));
    const balanceCardBn = cardsBn.find((card) =>
      card.textContent?.includes('ব্যালেন্স যাচাইয়ের অবস্থা'),
    );
    expect(balanceCardBn).toBeTruthy();
    expect(balanceCardBn!.querySelector('.stat-card__value')?.textContent).toBe('যাচাই হয়নি');
    const subInfoBn = balanceCardBn!.querySelector('.stat-card__sub-info')?.textContent ?? '';
    expect(subInfoBn).toContain('যাচাইকৃত কর ক্রেডিট');
    expect(subInfoBn).toContain('চলমান ব্যালেন্স যাচাই হয়নি');
  });

  it('ensures Taxpayer 360 page descriptions do not contradict verified Ledger sources', () => {
    expect(enPaymentLocale.description_taxpayer_360).not.toMatch(/sample payment record/i);
    expect(enPaymentLocale.taxpayerDetailScope).not.toMatch(/tax credits are not yet available/i);
    expect(enPaymentLocale.taxpayerDetailScope).toMatch(/ledger/i);
    expect(bnPaymentLocale.description_taxpayer_360).not.toContain('নমুনা পরিশোধের তথ্য');
    expect(bnPaymentLocale.taxpayerDetailScope).not.toContain('কর ক্রেডিটের তথ্য এখনো সংযুক্ত নেই');
    expect(bnPaymentLocale.taxpayerDetailScope).toContain('লেজার');
  });
});

