import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes } from 'react-router';
import i18n from '../../../i18n/config';
import { store } from '../../../store/store';
import { setIsDesktop } from '../../../store/uiSlice';
import type { StoryPayment } from '../story1OfficeApi';
import type { TaxpayerRegistrationProfile } from '../officeTaxpayerRegistrationProfiles';
import { buildTaxpayer360PaymentProjection } from '../officeTaxpayer360Tables';
import { buildTaxpayer360BeneficiaryProjection } from '../officeBeneficiaryDirectory';
import { PaymentModulePage } from '../PaymentModulePage';
import * as exportUtils from '../paymentRecordExport';

const TIN_A = '111111111111';
const TIN_B = '222222222222';
const TIN_C = '333333333333';
const TIN_D = '444444444444';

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

const makePhase02Payments = (): StoryPayment[] => [
  {
    id: '11111111-1111-4111-8111-111111111101',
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
    id: '11111111-1111-4111-8111-111111111102',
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
    id: '11111111-1111-4111-8111-111111111103',
    service: 'ADVANCE_TAX',
    amountMinor: 10000,
    status: 'SIMULATED_SUCCESS',
    createdAt: '2026-09-15T10:00:00Z',
    details: {
      payerId: 'user1',
      payerTin: TIN_A,
      payerName: 'Taxpayer A',
      payerMode: 'OTHER',
      taxpayerTin: TIN_B,
      taxpayerName: 'Taxpayer B',
      assessmentYear: '2024-25',
      receiptReference: 'RCPT-003',
      lines: [{ headId: 133, headNameEn: 'Advance Tax', economicCode: '1110201', amountMinor: 10000 }],
    },
  },
  {
    id: '11111111-1111-4111-8111-111111111104',
    service: 'PENALTY',
    amountMinor: 5000,
    status: 'SIMULATED_SUCCESS',
    createdAt: '2026-09-05T10:00:00Z',
    details: {
      payerId: 'user3',
      payerTin: TIN_C,
      payerName: 'Taxpayer C',
      payerMode: 'OTHER',
      taxpayerTin: TIN_A,
      taxpayerName: 'Taxpayer A',
      assessmentYear: '2026-27',
      receiptReference: 'RCPT-004',
      lines: [{ headId: 134, headNameEn: 'Penalty', economicCode: '1110202', amountMinor: 5000 }],
    },
  },
  {
    id: '11111111-1111-4111-8111-111111111105',
    service: 'GIFT_TAX',
    amountMinor: 25000,
    status: 'SIMULATED_SUCCESS',
    createdAt: '2026-08-20T10:00:00Z',
    certificateReference: 'GIFT-CERT-OMIT',
    details: {
      payerId: 'user1',
      payerTin: TIN_A,
      payerName: 'Taxpayer A',
      payerMode: 'SELF',
      taxpayerTin: TIN_A,
      taxpayerName: 'Taxpayer A',
      assessmentYear: '2026-27',
      receiptReference: 'RCPT-GIFT-005',
      challanRemarks: 'Declared gift',
      receiptSnapshot: {
        paymentCategory: 'GIFT_TAX',
        totalAmount: 250,
        challanNo: 'RCPT-GIFT-005',
      },
      giftDetails: {
        donor: { name: 'Taxpayer A', tin: TIN_A, circle: 'Circle-01', zone: 'Zone-01' },
        donee: {
          name: 'Donee D',
          tin: TIN_D,
          tag: 'friends_family',
          relationship: 'siblings',
        },
        giftDate: '2026-08-01',
        giftAmountMinor: 1000000,
        estimatedTaxMinor: 25000,
        description: 'Family gift transfer',
        remarks: 'Declared gift',
      },
    },
  },
];

let mockPayments = makePhase02Payments();
let mockRegistrations: TaxpayerRegistrationProfile[] = [
  makeProfile('user1', TIN_A, 'Taxpayer A'),
  makeProfile('user2', TIN_B, 'Taxpayer B'),
];

vi.mock('../../../services/officeCmsBridge', async importOriginal => {
  const actual = await importOriginal<typeof import('../../../services/officeCmsBridge')>();
  return {
    ...actual,
    getOfficeCmsAuthClient: () => ({
      auth: { onAuthStateChange: (listener: (event: string, session: unknown) => void) => {
        listener('INITIAL_SESSION', { user: { id: 'office-test-account' } });
        return { data: { subscription: { unsubscribe() {} } } };
      } },
    }),
  };
});

vi.mock('../story1OfficeApi', async importOriginal => {
  const actual = await importOriginal<typeof import('../story1OfficeApi')>();
  return {
    ...actual,
    getStoryPayments: vi.fn(async () => mockPayments),
    getStoryNotices: vi.fn(async () => []),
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
    listOfficeCorrectionInquiries: vi.fn(async () => ({ enabled: false, role: null, items: [] })),
    listOfficeInitiatedCorrections: vi.fn(async () => []),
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

function renderModule(route: string) {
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

describe('Taxpayer 360 Phase 02: Payments & Consolidated Beneficiaries', () => {
  beforeEach(async () => {
    mockPayments = makePhase02Payments();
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
    vi.restoreAllMocks();
  });

  it('closes Phase 01 gaps: matches Dashboard/Payments counts, excludes GIFT_TAX certificates, and transfers active Dashboard filters via KPI click', async () => {
    const { container } = renderModule(`/payments/taxpayer-360/${TIN_A}`);
    await waitFor(() => {
      expect(screen.getByTestId('office-taxpayer-360-dashboard')).toBeInTheDocument();
    });

    await waitFor(() => {
      const kpiCards = container.querySelectorAll('.office-ref-kpis--four .stat-card');
      expect(kpiCards).toHaveLength(4);
      expect(kpiCards[0]).toHaveAttribute('aria-label', expect.stringContaining('৳1,050.00'));
    });

    const cards = container.querySelectorAll('.office-ref-kpis--four .stat-card');
    expect(cards[1]).toHaveAttribute('aria-label', 'Total Transactions: 5');
    // Only 2 completed non-GIFT_TAX certificates (pay-own-return, pay-combined-mixed)
    expect(cards[2]).toHaveAttribute('aria-label', 'Certificate References: 2');

    // Apply ADVANCE_TAX filter on Dashboard, verify counts update, then click Total Transactions KPI
    fireEvent.click(screen.getByRole('button', { name: /Filter/ }));
    const filterPanel = document.getElementById('office-taxpayer-filters')!;
    fireEvent.mouseDown(within(filterPanel).getByLabelText('Tax Service'));
    fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', { name: 'Advance Tax' }));
    fireEvent.click(within(filterPanel).getByRole('button', { name: 'Apply filters' }));
    expect(cards[1]).toHaveAttribute('aria-label', 'Total Transactions: 1');

    fireEvent.click(cards[1]);
    await waitFor(() => {
      expect(screen.getByTestId('office-taxpayer-payments-tab')).toBeInTheDocument();
    });
    const tableCard = screen.getByTestId('office-taxpayer-payments-tab').querySelector('.table-card')!;
    expect(within(tableCard).getByText('1 records')).toBeInTheDocument();
    expect(within(within(tableCard).getByRole('table')).getByText(/RCPT-003/)).toBeInTheDocument();

    // Clear all restores all 5 transactions matching unfiltered Dashboard count
    fireEvent.click(tableCard.querySelector('.applied-chips__clear')!);
    expect(within(tableCard).getByText('5 records')).toBeInTheDocument();
  });

  it('renders exact 6-column Payments table inside unified PaymentRecordList with multi-line semantics, readable status badges, search, filter, sort, export, and print', async () => {
    mockPayments = makePhase02Payments().map(p =>
      p.id.endsWith('104') ? { ...p, status: 'SIMULATED_PENDING' } : p,
    );
    const csvSpy = vi.spyOn(exportUtils, 'downloadPaymentTableCsv').mockImplementation(() => {});
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});

    renderModule(`/payments/taxpayer-360/${TIN_A}`);
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: 'Payments' })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('tab', { name: 'Payments' }));

    const container = await screen.findByTestId('office-taxpayer-payments-tab');
    const tableCard = container.querySelector('.table-card.payment-module__table-card')!;
    expect(tableCard).toBeInTheDocument();
    const table = within(tableCard).getByRole('table')!;

    const headers = [...table.querySelectorAll('thead th')].map(th => th.textContent?.trim());
    expect(headers.slice(0, 6)).toEqual([
      'Payment Head',
      'Date & Time / AY',
      'Facilitated By',
      'Facilitated For',
      'Status',
      'Amount (৳)',
    ]);

    // Never expose raw technical status code SIMULATED_SUCCESS / SIMULATED_PENDING
    expect(within(table).getAllByText('Completed').length).toBeGreaterThan(0);
    expect(within(table).getByText('Pending')).toBeInTheDocument();
    expect(tableCard.textContent).not.toContain('SIMULATED_SUCCESS');
    expect(tableCard.textContent).not.toContain('SIMULATED_PENDING');

    // Combined mixed row shows multiple-item indicator, multiple AYs, masked TINs, and multi-recipient indicator
    expect(tableCard.textContent).toContain('(+1 more)');
    expect(tableCard.textContent).toContain('AY 2025-26, 2026-27');
    expect(tableCard.textContent).toContain('TIN 111******111');

    // Sort chronologically by Date and numerically by Amount
    const dateHeader = within(tableCard).getByRole('button', { name: /Date & Time \/ AY/ });
    fireEvent.click(dateHeader);
    let bodyRows = [...tableCard.querySelectorAll('tbody tr')];
    expect(bodyRows[0].textContent).toContain('RCPT-001'); // newest Oct 12
    fireEvent.click(dateHeader);
    bodyRows = [...tableCard.querySelectorAll('tbody tr')];
    expect(bodyRows[0].textContent).toContain('RCPT-GIFT-005'); // oldest Aug 20

    const amountHeader = within(tableCard).getByRole('button', { name: /Amount \(৳\)/ });
    fireEvent.click(amountHeader);
    bodyRows = [...tableCard.querySelectorAll('tbody tr')];
    expect(bodyRows[0].textContent).toContain('৳50.00'); // lowest 50
    fireEvent.click(amountHeader);
    bodyRows = [...tableCard.querySelectorAll('tbody tr')];
    expect(bodyRows[0].textContent).toContain('৳500.00'); // highest 500

    // Search + Export + Print
    fireEvent.change(within(tableCard).getByRole('searchbox'), { target: { value: 'RCPT-003' } });
    expect(within(tableCard).getByText('1 records')).toBeInTheDocument();

    fireEvent.click(within(tableCard).getByRole('button', { name: 'Download' }));
    expect(csvSpy).toHaveBeenCalledTimes(1);
    expect(csvSpy.mock.calls[0][0]).toBe('taxpayer-payments');
    expect(csvSpy.mock.calls[0][2]).toHaveLength(1);

    fireEvent.click(within(tableCard).getByRole('button', { name: 'Print' }));
    expect(printSpy).toHaveBeenCalledTimes(1);
  });

  it('isolates non-payer combined payment amount and drawer/receipt without leaking co-recipients or mismatching items', async () => {
    // Taxpayer B is recipient of ৳200 inside Combined ৳500 (TIN_A payer) AND recipient of ৳100 Advance Tax
    renderModule(`/payments/taxpayer-360/${TIN_B}`);
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: 'Payments' })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('tab', { name: 'Payments' }));

    const container = await screen.findByTestId('office-taxpayer-payments-tab');
    const tableCard = container.querySelector('.table-card')!;
    expect(within(tableCard).getByText('2 records')).toBeInTheDocument();
    expect(tableCard.textContent).toContain('৳200.00');
    expect(tableCard.textContent).not.toContain('৳500.00');
    expect(tableCard.textContent).not.toContain('Advance Income Tax'); // TIN A's head only

    // Open combined payment drawer for recipient B — must allow View receipt with only B's ৳200 line!
    const combinedRow = [...tableCard.querySelectorAll('tbody tr')].find(tr => tr.textContent?.includes('RCPT-002'))!;
    fireEvent.click(combinedRow);

    await waitFor(() => {
      expect(screen.getByText('Record Details')).toBeInTheDocument();
    });
    expect(screen.queryByText(/Payment allocation mismatch/)).not.toBeInTheDocument();

    const viewReceiptBtn = screen.getByRole('button', { name: 'View receipt' });
    fireEvent.click(viewReceiptBtn);
    const modal = await screen.findByRole('dialog');
    expect(modal.textContent).toContain('৳200.00');
    expect(modal.textContent).toContain('Penalty Payment');
    expect(modal.textContent).not.toContain('Advance Income Tax');
  });

  it('consolidates Beneficiaries per TIN, surfaces GIFT_TAX relationship/tag, marks private RLS fields honestly, and avoids duplicate headings/nested cards', async () => {
    renderModule(`/payments/taxpayer-360/${TIN_A}`);
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: 'Beneficiaries' })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('tab', { name: 'Beneficiaries' }));

    const container = await screen.findByTestId('office-taxpayer-beneficiary-scope');
    // Must NOT contain redundant outer card or redundant heading
    expect(container.querySelector('.card.payment-module__card')).toBeNull();
    expect(within(container).queryByText('Payment-linked allocations')).not.toBeInTheDocument();
    expect(within(container).getByText(/Saved contact lists and tags remain private\./)).toBeInTheDocument();

    const tableCard = container.querySelector('.table-card.payment-module__table-card')!;
    // Taxpayer B received 2 separate payments (RCPT-002 ৳200 + RCPT-003 ৳100) -> 1 consolidated row (৳300.00), plus Donee D -> 2 rows total
    expect(within(tableCard).getByText('2 records')).toBeInTheDocument();

    const bodyRows = [...tableCard.querySelectorAll('tbody tr')];
    const bRow = bodyRows.find(tr => tr.textContent?.includes('Taxpayer B'))!;
    expect(bRow).toBeTruthy();
    expect(bRow.textContent).toContain('2 payments');
    expect(bRow.textContent).toContain('RCPT-002');
    expect(bRow.textContent).toContain('RCPT-003');
    expect(bRow.textContent).toContain('৳300.00');
    expect(bRow.textContent).toContain('Not available (private)');

    const dRow = bodyRows.find(tr => tr.textContent?.includes('Donee D'))!;
    expect(dRow).toBeTruthy();
    expect(dRow.textContent).toContain('Siblings');
    expect(dRow.textContent).toContain('Friends & family members');
    expect(dRow.textContent).toContain('Not available (private)');

    // Inspect beneficiary drawer
    fireEvent.click(bRow);
    await waitFor(() => {
      expect(screen.getByText('Beneficiary details')).toBeInTheDocument();
    });
    expect(screen.getByText(/taxpay_portal_admins authorization/)).toBeInTheDocument();
  });

  it('fails closed on Beneficiaries when verified TIN is absent without fabricating records', async () => {
    mockRegistrations = [];
    renderModule(`/payments/taxpayer-360/${TIN_A}`);
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: 'Beneficiaries' })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('tab', { name: 'Beneficiaries' }));

    const container = await screen.findByTestId('office-taxpayer-beneficiary-scope');
    expect(within(container).getByText('A source-verified 12-digit TIN is required. No private address-book data is shown.')).toBeInTheDocument();
    expect(container.querySelector('.table-card')).toBeNull();
  });

  it('renders BN localization, mobile cards cleanly, and preserves Payments Overview & Transactions without regression', async () => {
    await act(async () => {
      await i18n.changeLanguage('bn');
    });
    store.dispatch(setIsDesktop(false));

    renderModule(`/payments/taxpayer-360/${TIN_A}`);
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: 'পরিশোধ' })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('tab', { name: 'পরিশোধ' }));

    const paymentsContainer = await screen.findByTestId('office-taxpayer-payments-tab');
    expect(paymentsContainer.querySelectorAll('.mobile-table-card')).toHaveLength(5);

    fireEvent.click(screen.getByRole('tab', { name: 'সুবিধাভোগী' }));
    const benContainer = await screen.findByTestId('office-taxpayer-beneficiary-scope');
    await waitFor(() => expect(benContainer.querySelectorAll('.mobile-table-card')).toHaveLength(2));
    expect(benContainer.textContent).toContain('অপ্রাপ্য (ব্যক্তিগত)');

    // Regression check original Payments Overview & Transactions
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
      const txTable = txRender.container.querySelector('[data-testid="payment-transactions"] .table-card')!;
      expect(txTable).toBeInTheDocument();
      const txHeaders = [...txTable.querySelectorAll('thead th')].map(th => th.textContent?.trim());
      expect(txHeaders).toContain('Treasury receipt');
      expect(txHeaders).toContain('Tax credit');
    });
  });

  it('projects empty payments gracefully and validates model helpers', () => {
    const emptyPay = buildTaxpayer360PaymentProjection(mockPayments, { tin: '', verifiedTin: null }, undefined, 'en');
    expect(emptyPay.rows).toEqual([]);
    const emptyBen = buildTaxpayer360BeneficiaryProjection(mockPayments, { tin: TIN_A, verifiedTin: null }, undefined, 'en');
    expect(emptyBen.rows).toEqual([]);
  });
});
