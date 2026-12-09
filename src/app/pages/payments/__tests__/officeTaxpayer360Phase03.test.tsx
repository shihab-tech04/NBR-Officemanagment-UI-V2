import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes } from 'react-router';
import i18n from '../../../i18n/config';
import { store } from '../../../store/store';
import { setIsDesktop } from '../../../store/uiSlice';
import type { StoryNotice, StoryPayment } from '../story1OfficeApi';
import type {
  OfficeCorrectionInquiry,
  OfficeCorrectionQueue,
  OfficeInitiatedCorrection,
} from '../correctionReviewApi';
import type { TaxpayerRegistrationProfile } from '../officeTaxpayerRegistrationProfiles';
import { PaymentModulePage } from '../PaymentModulePage';
import * as exportUtils from '../paymentRecordExport';
import * as correctionApi from '../correctionReviewApi';
import * as storyApi from '../story1OfficeApi';

const TIN_A = '111111111111';
const TIN_B = '222222222222';
const TIN_C = '333333333333';

const previewAccounts = [
  {
    accountId: 'user1',
    sampleTin: TIN_A,
    nameEn: 'Taxpayer A',
    nameBn: 'করদাতা ক',
    roleCode: 'TAXPAYER_INDIVIDUAL',
    jurisdictionLabel: 'Circle-01',
  },
  {
    accountId: 'user2',
    sampleTin: TIN_B,
    nameEn: 'Taxpayer B',
    nameBn: 'করদাতা খ',
    roleCode: 'TAXPAYER_INDIVIDUAL',
    jurisdictionLabel: 'Circle-02',
  },
];

const makeProfile = (accountId: string, tin: string, name: string): TaxpayerRegistrationProfile => ({
  accountId,
  tin,
  revision: 1,
  updatedAt: '2026-10-01T00:00:00Z',
  profile: {
    tin,
    taxpayerName: name,
    taxpayerStatus: 'Active',
    tinType: 'Individual',
    tinSubtype: null,
    registeredOn: '2024-01-01',
    userType: 'Individual',
    localTaxpayer: 'Yes',
    previousTin: null,
    taxesCircle: 'Circle-01',
    taxesZone: 'Zone-01',
    taxesRange: 'Range-01',
    district: 'Dhaka',
    country: 'Bangladesh',
    registeredAddress: 'Dhaka',
    currentAddress: 'Dhaka',
    mobileNumber: null,
    emailAddress: null,
    certificateIssuedOn: null,
    certificateLastUpdatedOn: null,
    issuingOfficer: null,
    taxOfficeAddress: null,
    taxOfficePhone: null,
    lastLoginAt: null,
    source: 'NBR_TIN',
    sourceUpdatedAt: '2026-10-01T00:00:00Z',
  },
});

const PAY_OWN_ID = '11111111-1111-4111-8111-111111111101';
const PAY_COMBINED_ID = '11111111-1111-4111-8111-111111111102';
const PAY_ADVANCE_ID = '11111111-1111-4111-8111-111111111103';

const makePayments = (): StoryPayment[] => [
  {
    id: PAY_OWN_ID,
    service: 'TAX_WITH_RETURN',
    amountMinor: 15000,
    status: 'SIMULATED_SUCCESS',
    createdAt: '2026-10-12T10:00:00Z',
    certificateReference: 'CERT-RET-001',
    details: {
      payerId: 'user1',
      payerTin: TIN_A,
      payerName: 'Taxpayer A',
      payerMode: 'SELF',
      taxpayerTin: TIN_A,
      taxpayerName: 'Taxpayer A',
      assessmentYear: '2026-27',
      receiptReference: 'RCPT-001',
      paymentMethod: 'Sonali Bank',
      lines: [{ headId: 125, headNameEn: 'Tax with Return', economicCode: '1110213000000', amountMinor: 15000 }],
    },
  },
  {
    id: PAY_COMBINED_ID,
    service: 'OTHER_TAX_PAYMENT',
    amountMinor: 50000,
    status: 'SIMULATED_SUCCESS',
    createdAt: '2026-10-10T10:00:00Z',
    certificateReference: 'CERT-COMB-002',
    details: {
      payerId: 'user1',
      payerTin: TIN_A,
      payerName: 'Taxpayer A',
      payerMode: 'MIXED',
      receiptReference: 'RCPT-002',
      paymentMethod: 'bKash',
      allocationContractVersion: 3,
      lines: [
        { beneficiary: 'user1', category: 'OTHER_TAX_PAYMENT', assessmentYear: '2025-26', amountMinor: 30000, headId: 131, taxpayerTin: TIN_A },
        { beneficiary: 'user2', category: 'OTHER_TAX_PAYMENT', assessmentYear: '2026-27', amountMinor: 20000, headId: 132, taxpayerTin: TIN_B },
      ],
      allocations: [
        { taxpayerTin: TIN_A, taxpayerName: 'Taxpayer A', headId: 131, assessmentYear: '2025-26', amountMinor: 30000, allocationId: 'alloc-1' },
        { taxpayerTin: TIN_B, taxpayerName: 'Taxpayer B', headId: 132, assessmentYear: '2026-27', amountMinor: 20000, allocationId: 'alloc-2' },
      ],
      receiptLines: [
        { headId: 131, headNameEn: 'Advance Income Tax', economicCode: '1110101', amountMinor: 30000 },
        { headId: 132, headNameEn: 'Penalty Payment', economicCode: '1110102', amountMinor: 20000 },
      ],
      receiptSnapshot: {
        paymentCategory: 'OTHER_TAX_PAYMENT',
        totalAmount: 500,
        items: [
          { headId: 131, headNameEn: 'Advance Income Tax', economicCode: '1110101', totalAmount: 300 },
          { headId: 132, headNameEn: 'Penalty Payment', economicCode: '1110102', totalAmount: 200 },
        ],
        allocationItems: [
          { allocationId: 'alloc-1', taxpayerTin: TIN_A, taxpayerName: 'Taxpayer A', assessmentYear: '2025-26', amountMinor: 30000, paymentServiceEn: 'Advance Income Tax', economicCode: '1110101' },
          { allocationId: 'alloc-2', taxpayerTin: TIN_B, taxpayerName: 'Taxpayer B', assessmentYear: '2026-27', amountMinor: 20000, paymentServiceEn: 'Penalty Payment', economicCode: '1110102' },
        ],
      },
    },
  },
  {
    id: PAY_ADVANCE_ID,
    service: 'ADVANCE_TAX',
    amountMinor: 10000,
    status: 'SIMULATED_SUCCESS',
    createdAt: '2026-09-15T10:00:00Z',
    details: {
      payerId: 'user1',
      payerTin: TIN_A,
      payerName: 'Taxpayer A',
      payerMode: 'OTHER',
      taxpayerTin: TIN_C,
      taxpayerName: 'Taxpayer C',
      assessmentYear: '2024-25',
      receiptReference: 'RCPT-003',
      lines: [{ headId: 133, headNameEn: 'Advance Tax', economicCode: '1110201', amountMinor: 10000 }],
    },
  },
];

const CORR_RETURN_ID = 'aaaaaaaa-1111-4111-8111-111111111101';
const CORR_PENDING_DELIVERY_ID = 'aaaaaaaa-1111-4111-8111-111111111102';
const REPORT_UNSOLICITED_ID = 'bbbbbbbb-1111-4111-8111-111111111101';
const INIT_UNCONFIRMED_ID = 'cccccccc-1111-4111-8111-111111111101';
const INIT_CONFIRMED_ID = 'cccccccc-1111-4111-8111-111111111102';

const makeQueue = (role: OfficeCorrectionQueue['role'] = 'MAKER'): OfficeCorrectionQueue => {
  const inquiries: OfficeCorrectionInquiry[] = [
    {
      requestId: CORR_RETURN_ID,
      sourceEventId: 'dddddddd-1111-4111-8111-111111111101',
      sourceEventType: 'CORRECTION_SUBMITTED',
      sourcePaymentId: PAY_OWN_ID,
      sourcePaymentKind: 'TAXPAY_STORY_PAYMENT',
      targetAllocationId: null,
      originalReference: 'RCPT-001',
      caseKind: 'CORRECTION_REVIEW',
      reason: 'Need assessment year correction',
      requestedOutcome: 'Change AY from 2025-26 to 2026-27',
      evidenceNote: 'Uploaded challan scan',
      evidenceState: 'PENDING_EVIDENCE',
      changeKind: 'assessment_year',
      oldValue: '2025-26',
      newValue: '2026-27',
      createdAt: '2026-10-13T10:00:00Z',
      reviewState: 'PENDING_OFFICER',
      reviewRevision: 1,
      reviewUpdatedAt: '2026-10-13T10:00:00Z',
      decisionHistory: [],
      pendingDelivery: false,
      deliveryState: null,
      lastDeliveryError: null,
      availableActions: ['MAKER_ACKNOWLEDGE', 'REJECT'],
    },
    {
      requestId: CORR_PENDING_DELIVERY_ID,
      sourceEventId: 'dddddddd-1111-4111-8111-111111111102',
      sourceEventType: 'CORRECTION_SUBMITTED',
      sourcePaymentId: PAY_ADVANCE_ID,
      sourcePaymentKind: 'TAXPAY_STORY_PAYMENT',
      targetAllocationId: null,
      originalReference: 'RCPT-003',
      caseKind: 'CORRECTION_REVIEW',
      reason: 'Advance tax head alignment',
      requestedOutcome: 'Verify advance tax head',
      evidenceNote: null,
      evidenceState: 'PENDING_EVIDENCE',
      changeKind: 'payment_head',
      oldValue: 'Advance Tax',
      newValue: 'Source Tax Deposit',
      createdAt: '2026-09-16T10:00:00Z',
      reviewState: 'APPROVER_CLOSED',
      reviewRevision: 2,
      reviewUpdatedAt: '2026-09-17T10:00:00Z',
      decisionHistory: [],
      pendingDelivery: true,
      deliveryState: 'QUEUED',
      lastDeliveryError: null,
      availableActions: [],
    },
    {
      requestId: REPORT_UNSOLICITED_ID,
      sourceEventId: 'dddddddd-1111-4111-8111-111111111103',
      sourceEventType: 'CORRECTION_SUBMITTED',
      sourcePaymentId: PAY_COMBINED_ID,
      sourcePaymentKind: 'TAXPAY_STORY_PAYMENT',
      targetAllocationId: null,
      originalReference: 'RCPT-002',
      caseKind: 'UNSOLICITED_PAYMENT_REPORT',
      reason: 'Recipient did not authorize allocation',
      requestedOutcome: 'Flag unsolicited payment',
      evidenceNote: 'Affidavit attached',
      evidenceState: 'PENDING_EVIDENCE',
      changeKind: null,
      oldValue: null,
      newValue: null,
      createdAt: '2026-10-11T10:00:00Z',
      reviewState: 'PENDING_OFFICER',
      reviewRevision: 1,
      reviewUpdatedAt: '2026-10-11T10:00:00Z',
      decisionHistory: [],
      pendingDelivery: false,
      deliveryState: null,
      lastDeliveryError: null,
      availableActions: role === 'SUPER_ADMIN' ? ['APPROVE', 'REJECT'] : ['MAKER_ACKNOWLEDGE'],
    },
  ];
  return {
    enabled: true,
    role,
    items: role === 'SUPER_ADMIN'
      ? inquiries.filter(i => i.caseKind === 'UNSOLICITED_PAYMENT_REPORT')
      : inquiries,
  };
};

const makeInitiated = (): OfficeInitiatedCorrection[] => [
  {
    caseId: INIT_UNCONFIRMED_ID,
    sourcePaymentId: PAY_COMBINED_ID,
    originalReference: 'RCPT-002',
    taxpayerTin: TIN_A,
    reason: 'Office mismatch notice on combined item',
    requestedOutcome: 'Verify combined allocation reference',
    evidenceNote: 'Internal audit cross-check',
    officerRole: 'MAKER',
    createdAt: '2026-10-14T10:00:00Z',
    deliveryState: 'ACKNOWLEDGED',
    sourceConfirmed: false,
    sourceReviewState: null,
  },
  {
    // Already confirmed — must NOT duplicate in Dashboard or Corrections tab!
    caseId: INIT_CONFIRMED_ID,
    sourcePaymentId: PAY_OWN_ID,
    originalReference: 'RCPT-001',
    taxpayerTin: TIN_A,
    reason: 'Already confirmed initiated case',
    requestedOutcome: 'Confirmed',
    evidenceNote: 'Evidence',
    officerRole: 'MAKER',
    createdAt: '2026-10-12T12:00:00Z',
    deliveryState: 'CONFIRMED',
    sourceConfirmed: true,
    sourceReviewState: 'PENDING_OFFICER',
  },
];

let mockPayments: StoryPayment[] = [];
let mockNotices: StoryNotice[] = [];
let mockQueue: OfficeCorrectionQueue = makeQueue('MAKER');
let mockInitiated: OfficeInitiatedCorrection[] = makeInitiated();
let mockRegistrations: TaxpayerRegistrationProfile[] = [];

vi.mock('../story1OfficeApi', async importOriginal => {
  const actual = await importOriginal<typeof import('../story1OfficeApi')>();
  return {
    ...actual,
    getStoryPayments: vi.fn(async () => mockPayments),
    getStoryNotices: vi.fn(async () => mockNotices),
  };
});

vi.mock('../simulatedPaymentsApi', async importOriginal => {
  const actual = await importOriginal<typeof import('../simulatedPaymentsApi')>();
  return {
    ...actual,
    loadSimulationHistory: vi.fn(async () => []),
    loadSimulationNotices: vi.fn(async () => []),
  };
});

vi.mock('../correctionReviewApi', async importOriginal => {
  const actual = await importOriginal<typeof import('../correctionReviewApi')>();
  return {
    ...actual,
    listOfficeCorrectionInquiries: vi.fn(async () => mockQueue),
    listOfficeInitiatedCorrections: vi.fn(async () => mockInitiated),
    submitOfficeCorrectionDecision: vi.fn(async () => ({
      messageId: 'eeeeeeee-1111-4111-8111-111111111101',
      queued: true,
      replayed: false,
    })),
  };
});

vi.mock('../officeTaxpayerRegistrationProfiles', async importOriginal => {
  const actual = await importOriginal<typeof import('../officeTaxpayerRegistrationProfiles')>();
  return {
    ...actual,
    getOfficePreviewTaxpayers: vi.fn(async () => previewAccounts),
    getOfficeTaxpayerRegistrations: vi.fn(async () => mockRegistrations),
  };
});

vi.mock('../officeChallanRemarks', async importOriginal => {
  const actual = await importOriginal<typeof import('../officeChallanRemarks')>();
  return {
    ...actual,
    loadGuardedOfficeChallanRemarks: vi.fn(async () => null),
  };
});

function renderModule(route = `/payments/taxpayer-360/${TIN_A}`) {
  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[route]}>
        <Routes>
          <Route path="/payments/taxpayer-360/:tin" element={<PaymentModulePage page="taxpayer-360" taxpayerTin={route.split('/').pop()} />} />
          <Route path="/payments/overview" element={<PaymentModulePage page="overview" />} />
          <Route path="/payments/transactions" element={<PaymentModulePage page="transactions" />} />
        </Routes>
      </MemoryRouter>
    </Provider>,
  );
}

describe('Taxpayer 360 Phase 03: Reconciliation, Corrections & Notices / Cases', () => {
  beforeEach(async () => {
    mockPayments = makePayments();
    mockNotices = [
      { id: 1, paymentId: PAY_OWN_ID, type: 'NEW_SIMULATED_PAYMENT', createdAt: '2026-10-12T10:01:00Z' },
      { id: 2, paymentId: PAY_COMBINED_ID, type: 'PAYMENT_RECORDED', createdAt: '2026-10-10T10:01:00Z' },
    ];
    mockQueue = makeQueue('MAKER');
    mockInitiated = makeInitiated();
    mockRegistrations = [
      makeProfile('user1', TIN_A, 'Taxpayer A'),
      makeProfile('user2', TIN_B, 'Taxpayer B'),
    ];
    store.dispatch(setIsDesktop(true));
    await act(async () => {
      await i18n.changeLanguage('en');
    });
  });

  afterEach(async () => {
    await act(async () => {
      await i18n.changeLanguage('en');
    });
    vi.clearAllMocks();
  });

  it('F01: reconciles joint (year, head) Dashboard filters, recalculated Payments row amounts, CSV export, and full OfficeTransactionDrawer access', async () => {
    const csvSpy = vi.spyOn(exportUtils, 'downloadPaymentTableCsv').mockImplementation(() => {});
    const { container } = renderModule();
    await waitFor(() => {
      expect(screen.getByTestId('office-taxpayer-360-dashboard')).toBeInTheDocument();
    });

    // Wait for payment records to load
    await waitFor(() => {
      const cards = container.querySelectorAll('.office-ref-kpis--four .stat-card');
      expect(cards[1]).toHaveAttribute('aria-label', 'Total Transactions: 3');
    });

    // Filter Dashboard to AY 2026-27: matches PAY_OWN_ID (৳150) + Penalty Payment allocation (৳200) of PAY_COMBINED_ID = ৳350
    fireEvent.click(screen.getByRole('button', { name: /Filter/ }));
    const filterPanel = document.getElementById('office-taxpayer-filters')!;
    fireEvent.mouseDown(within(filterPanel).getByLabelText('Assessment Year'));
    fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', { name: '2026-27' }));
    fireEvent.click(within(filterPanel).getByRole('button', { name: 'Apply filters' }));

    const cards = container.querySelectorAll('.office-ref-kpis--four .stat-card');
    expect(cards[0]).toHaveAttribute('aria-label', expect.stringContaining('৳350.00'));
    expect(cards[1]).toHaveAttribute('aria-label', 'Total Transactions: 2');

    // Click Total Transactions KPI -> Payments tab must reflect exact recalculated ৳200.00 for PAY_COMBINED_ID!
    fireEvent.click(cards[1]);
    const paymentsTab = await screen.findByTestId('office-taxpayer-payments-tab');
    const tableCard = paymentsTab.querySelector('.table-card')!;
    expect(within(tableCard).getByText('2 records')).toBeInTheDocument();

    const combinedRow = [...tableCard.querySelectorAll('tbody tr')].find(tr => tr.textContent?.includes('RCPT-002'))!;
    expect(combinedRow).toBeTruthy();
    expect(combinedRow.textContent).toContain('৳200.00');
    expect(combinedRow.textContent).not.toContain('৳500.00');
    expect(combinedRow.textContent).toContain('Penalty Payment');
    expect(combinedRow.textContent).not.toContain('Advance Income Tax');
    expect(combinedRow.textContent).toContain('AY 2026-27');

    // CSV export must export the reconciled ৳200.00 row
    fireEvent.click(within(tableCard).getByRole('button', { name: 'Download' }));
    expect(csvSpy).toHaveBeenCalledTimes(1);
    const exportedCombined = csvSpy.mock.calls[0][2].find(r => r.payment_ref === PAY_COMBINED_ID)!;
    expect(exportedCombined.amount).toBe('৳200.00');

    // Opening OfficeTransactionDrawer preserves full authorized transaction & View receipt!
    fireEvent.click(combinedRow);
    await waitFor(() => {
      expect(screen.getByText('Record Details')).toBeInTheDocument();
    });
    expect(screen.queryByText(/Payment allocation mismatch/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'View receipt' }));
    const receiptModal = await screen.findByRole('dialog');
    expect(receiptModal.textContent).toContain('৳500.00');
    expect(receiptModal.textContent).toContain('Advance Income Tax');
    expect(receiptModal.textContent).toContain('Penalty Payment');
    fireEvent.click(within(receiptModal).getByRole('button', { name: /Close/i }));

    // Conflicting (Assessment Year = 2026-27 + Head = Advance Income Tax, which only exists in 2025-26) => 0 records!
    fireEvent.click(within(tableCard).getByRole('button', { name: 'Filter' }));
    const payFilterPanel = tableCard.querySelector('.table-card__filter-panel')!;
    fireEvent.mouseDown(within(payFilterPanel as HTMLElement).getByLabelText('Payment Head'));
    fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', { name: /Advance Income Tax/ }));
    fireEvent.click(within(payFilterPanel as HTMLElement).getByRole('button', { name: 'Apply Filters' }));
    expect(within(tableCard).getByText('0 records')).toBeInTheDocument();
    csvSpy.mockRestore();
  });

  it('F02: transfers active Dashboard filters to Corrections tab on Correction Requests KPI click and reconciles counts', async () => {
    const { container } = renderModule();
    await waitFor(() => {
      expect(screen.getByTestId('office-taxpayer-360-dashboard')).toBeInTheDocument();
    });

    // Unfiltered: CORR_RETURN_ID + CORR_PENDING_DELIVERY_ID + INIT_UNCONFIRMED_ID = 3 corrections
    // (REPORT_UNSOLICITED_ID excluded to Notices/Cases; INIT_CONFIRMED_ID deduplicated)
    await waitFor(() => {
      const cards = container.querySelectorAll('.office-ref-kpis--four .stat-card');
      expect(cards[3]).toHaveAttribute('aria-label', 'Correction Requests: 3, 3 pending');
    });

    // Apply AY 2026-27 filter on Dashboard -> PAY_OWN_ID (CORR_RETURN_ID) + PAY_COMBINED_ID (INIT_UNCONFIRMED_ID) = 2
    fireEvent.click(screen.getByRole('button', { name: /Filter/ }));
    const filterPanel = document.getElementById('office-taxpayer-filters')!;
    fireEvent.mouseDown(within(filterPanel).getByLabelText('Assessment Year'));
    fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', { name: '2026-27' }));
    fireEvent.click(within(filterPanel).getByRole('button', { name: 'Apply filters' }));

    const cards = container.querySelectorAll('.office-ref-kpis--four .stat-card');
    expect(cards[3]).toHaveAttribute('aria-label', 'Correction Requests: 2, 2 pending');

    // Click Correction Requests KPI -> opens Corrections tab with 2026-27 chip & 2 reconciled rows
    fireEvent.click(cards[3]);
    const correctionsTab = await screen.findByTestId('office-taxpayer-corrections-tab');
    const tableCard = correctionsTab.querySelector('.table-card')!;
    expect(within(tableCard).getByText('2 records')).toBeInTheDocument();
    expect(tableCard.querySelector('.applied-chips')).toBeInTheDocument();
    expect(tableCard.textContent).toContain('RCPT-001');
    expect(tableCard.textContent).toContain('RCPT-002');
    expect(tableCard.textContent).not.toContain('RCPT-003');

    // Clear all restores all 3 taxpayer corrections
    fireEvent.click(tableCard.querySelector('.applied-chips__clear')!);
    expect(within(tableCard).getByText('3 records')).toBeInTheDocument();
  });

  it('Corrections tab respects pendingDelivery honesty, excludes unsolicited reports, and executes existing review actions via modal', async () => {
    const decisionSpy = vi.spyOn(correctionApi, 'submitOfficeCorrectionDecision');
    renderModule();
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: 'Corrections' })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('tab', { name: 'Corrections' }));

    const tab = await screen.findByTestId('office-taxpayer-corrections-tab');
    const tableCard = tab.querySelector('.table-card')!;
    expect(within(tableCard).getByText('3 records')).toBeInTheDocument();

    // Unsolicited payment report must NOT appear in Corrections tab
    expect(tableCard.textContent).not.toContain('Flag unsolicited payment');

    // pendingDelivery: true row must NOT show Review closed / Approved / Confirmed by TaxPay
    const pendingRow = [...tableCard.querySelectorAll('tbody tr')].find(tr => tr.textContent?.includes('RCPT-003'))!;
    expect(pendingRow.textContent).toContain('Waiting for TaxPay confirmation');
    expect(pendingRow.textContent).not.toContain('Review closed');
    expect(pendingRow.textContent).not.toContain('Confirmed by TaxPay');

    // Office-initiated unconfirmed item appears cleanly
    const initiatedRow = [...tableCard.querySelectorAll('tbody tr')].find(tr => tr.textContent?.includes('Office mismatch notice'))!;
    expect(initiatedRow.textContent).toContain('Awaiting taxpayer claim');

    // Open taxpayer-submitted inquiry row -> inspect details & submit MAKER_ACKNOWLEDGE via AppModal
    const inquiryRow = [...tableCard.querySelectorAll('tbody tr')].find(tr => tr.textContent?.includes('Need assessment year correction'))!;
    fireEvent.click(inquiryRow);
    await waitFor(() => {
      expect(screen.getByText('Uploaded challan scan')).toBeInTheDocument();
      expect(screen.getByText('Change AY from 2025-26 to 2026-27')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Acknowledge inquiry' }));
    const modal = await screen.findByRole('dialog', { name: 'Acknowledge inquiry' });
    fireEvent.change(within(modal).getByLabelText(/Decision reason/i), {
      target: { value: 'Verified against challan scan.' },
    });
    fireEvent.click(within(modal).getByRole('button', { name: 'Submit decision' }));
    await waitFor(() => {
      expect(decisionSpy).toHaveBeenCalledTimes(1);
      expect(decisionSpy.mock.calls[0][0]).toBe(CORR_RETURN_ID);
      expect(decisionSpy.mock.calls[0][1]).toBe('MAKER_ACKNOWLEDGE');
    });
  });

  it('Notices / Cases tab paginates >50 records without truncation, replaces raw slugs, shows honest status, includes unsolicited reports, and opens linked payment drawer', async () => {
    // Seed 55 StoryNotice items (>50) to prove truncation is removed and Pagination handles all 55 + 1 unsolicited report = 56
    mockNotices = Array.from({ length: 55 }, (_, i) => ({
      id: i + 1,
      paymentId: i % 2 === 0 ? PAY_OWN_ID : PAY_COMBINED_ID,
      type: i % 2 === 0 ? 'NEW_SIMULATED_PAYMENT' : 'PAYMENT_RECORDED',
      createdAt: `2026-10-${String((i % 20) + 1).padStart(2, '0')}T10:00:00Z`,
    }));

    renderModule();
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: 'Notices / Cases' })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('tab', { name: 'Notices / Cases' }));

    const tab = await screen.findByTestId('office-taxpayer-notices-tab');
    const tableCard = tab.querySelector('.table-card')!;
    expect(within(tableCard).getByText('56 records')).toBeInTheDocument();

    // Never expose raw technical slugs or slice-50 copy
    expect(tableCard.textContent).not.toContain('NEW_SIMULATED_PAYMENT');
    expect(tableCard.textContent).not.toContain('PAYMENT_RECORDED');
    expect(tableCard.textContent).not.toContain('Showing latest 50');

    // Readable labels & honest unavailable read state
    expect(tableCard.textContent).toContain('Payment Notice');
    expect(tableCard.textContent).toContain('Not available');

    // Filter to Unsolicited payment report only -> opens DynamicDetailsDrawer with report info
    fireEvent.click(within(tableCard).getByRole('button', { name: 'Filter' }));
    const filterPanel = tableCard.querySelector('.table-card__filter-panel')!;
    fireEvent.mouseDown(within(filterPanel as HTMLElement).getByLabelText('Notice / Case Type'));
    fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', { name: 'Unsolicited payment report' }));
    fireEvent.click(within(filterPanel as HTMLElement).getByRole('button', { name: 'Apply Filters' }));
    expect(within(tableCard).getByText('1 records')).toBeInTheDocument();
    expect(tableCard.textContent).toContain('Unsolicited payment report');

    // Clear filter and click a payment notice -> opens OfficeTransactionDrawer
    fireEvent.click(tableCard.querySelector('.applied-chips__clear')!);
    expect(within(tableCard).getByText('56 records')).toBeInTheDocument();
    const noticeRow = [...tableCard.querySelectorAll('tbody tr')].find(tr => tr.textContent?.includes('NTC-'))!;
    fireEvent.click(noticeRow);
    await waitFor(() => {
      expect(screen.getByText('Record Details')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'View receipt' })).toBeInTheDocument();
    });
  });

  it('Notices / Cases loads Super Admin unsolicited-payment reports directly on tab navigation with APPROVE/REJECT actions', async () => {
    mockQueue = makeQueue('SUPER_ADMIN');
    mockNotices = [];
    const listSpy = vi.spyOn(storyApi, 'getStoryPayments');
    expect(listSpy).toBeDefined();

    renderModule();
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: 'Notices / Cases' })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('tab', { name: 'Notices / Cases' }));

    const tab = await screen.findByTestId('office-taxpayer-notices-tab');
    const tableCard = tab.querySelector('.table-card')!;
    await waitFor(() => {
      expect(within(tableCard).getByText('1 records')).toBeInTheDocument();
    });
    expect(tableCard.textContent).toContain('Unsolicited payment report');
    expect(tableCard.textContent).toContain('Pending');

    fireEvent.click(tableCard.querySelector('tbody tr')!);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Approve' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Reject inquiry' })).toBeInTheDocument();
    });
  });

  it('F03: supports BN localization, mobile cards on Corrections and Notices/Cases, and preserves Payments Overview & Transactions', async () => {
    await act(async () => {
      await i18n.changeLanguage('bn');
    });
    store.dispatch(setIsDesktop(false));

    renderModule();
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: 'সংশোধন' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('tab', { name: 'সংশোধন' }));
    const corrTab = await screen.findByTestId('office-taxpayer-corrections-tab');
    expect(corrTab.querySelectorAll('.mobile-table-card')).toHaveLength(3);
    expect(corrTab.textContent).toContain('TaxPay নিশ্চিতকরণের অপেক্ষায়');

    fireEvent.click(screen.getByRole('tab', { name: 'নোটিশ / মামলা' }));
    const noticesTab = await screen.findByTestId('office-taxpayer-notices-tab');
    expect(noticesTab.querySelectorAll('.mobile-table-card')).toHaveLength(3);
    expect(noticesTab.textContent).toContain('পেমেন্ট বিজ্ঞপ্তি');
    expect(noticesTab.textContent).toContain('অপ্রাপ্য');

    // Regression check Payments Overview & Transactions
    await act(async () => {
      await i18n.changeLanguage('en');
    });
    store.dispatch(setIsDesktop(true));
    const overviewRender = renderModule('/payments/overview');
    await waitFor(() => {
      expect(overviewRender.container.querySelector('[data-testid="payment-overview"]')).toBeInTheDocument();
    });
    const txRender = renderModule('/payments/transactions');
    await waitFor(() => {
      expect(txRender.container.querySelector('[data-testid="payment-transactions"] .table-card')).toBeInTheDocument();
    });
  });
});

describe('source-applied Office history projection',()=>{
 it('keeps direct applied cases once, preserves recipient scope and does not label them pending',async()=>{
   const {buildTaxpayer360CorrectionProjection}=await import('../officeTaxpayer360Tables');
   const {visibleOfficeInitiations,officeInitiationStatus}=await import('../officeInitiationHistory');
   const item:OfficeInitiatedCorrection={...makeInitiated()[0],officerRole:'SUPER_ADMIN',evidenceNote:null,
     deliveryState:'ACKNOWLEDGED',sourceConfirmed:true,sourceReviewState:'APPROVED',
     typedCorrection:{allocationId:'alloc-1',allocationIndex:0,currentAY:'2025-26',proposedAY:'2024-2025',
       currentCircle:'Circle-01',proposedCircle:'Circle-01',currentHeadCode:'1110101',proposedHeadCode:'1110101'},
     sourceAppliedCorrection:{allocationId:'alloc-1',allocationIndex:0,paymentId:PAY_COMBINED_ID,
       decisionMessageId:INIT_UNCONFIRMED_ID,sourceProject:'v2',assessmentYear:'2024-2025',circle:'Circle-01',headCode:'1110101'}};
   expect(visibleOfficeInitiations([item,item],new Set())).toEqual([item]);
   expect(visibleOfficeInitiations([item],new Set([item.caseId]))).toEqual([]);
   expect(officeInitiationStatus(item,'en')).toBe('Approved');
   expect(officeInitiationStatus(item,'bn')).toBe('অনুমোদিত');
   const input={taxpayerCorrectionRows:[],inquiries:[],officeInitiated:[item,item],payments:makePayments(),scope:{tin:TIN_A},language:'en' as const};
   const scoped=buildTaxpayer360CorrectionProjection(input);
   expect(scoped.rows).toHaveLength(1);
   expect(scoped.rows[0]).toMatchObject({status:'Approved',pending_delivery:'Confirmed by Taxpayer SQL'});
   expect(scoped.rows[0].old_value).toContain('2025-26');
   expect(scoped.rows[0].applied_value).toContain('2024-2025');
   expect(buildTaxpayer360CorrectionProjection({...input,scope:{tin:TIN_B}}).rows).toHaveLength(0);
   expect(buildTaxpayer360CorrectionProjection({...input,language:'bn'}).rows[0].status).toBe('অনুমোদিত');
 });
});
