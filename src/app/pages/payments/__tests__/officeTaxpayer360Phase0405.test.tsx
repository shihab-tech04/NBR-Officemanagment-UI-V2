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
  id: 'TAXPAY:pay-1:alloc-1:1',
  taxpayerTin: TIN,
  sourceSystem: 'TAXPAY',
  sourceRecordId: 'pay-1',
  sourceAllocationId: 'alloc-1',
  sourceRevision: 1,
  dhara: '175',
  paymentSource: 'TAXPAY',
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
  allSourceCoverage: ['TAXPAY', 'BANK', 'BRTA'],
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
});
