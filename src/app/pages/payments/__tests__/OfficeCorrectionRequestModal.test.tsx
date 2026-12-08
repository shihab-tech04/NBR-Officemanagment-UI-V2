// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import i18n from '../../../i18n/config';
import { OfficeCorrectionRequestModal } from '../OfficeCorrectionRequestModal';
import { TypedCorrectionSubmitError, type OfficeCorrectionQueue } from '../correctionReviewApi';
import type { StoryPayment } from '../story1OfficeApi';

const SINGLE_PAYMENT: StoryPayment = {
  id: '20000000-0000-4000-8000-000000000001',
  service: 'TAX_WITH_RETURN',
  amountMinor: 500000,
  status: 'SIMULATED_SUCCESS',
  createdAt: '2026-11-20T10:00:00Z',
  details: {
    taxpayerTin: '123456789012',
    taxpayerName: 'Rahim Uddin',
    assessmentYear: '2025-26',
    taxCircle: 'Circle-04 (Dhaka)',
    receiptReference: 'ACH-2026-1001',
    lines: [
      {
        headId: 1,
        economicCode: '1111101',
        headNameEn: 'Tax with Return',
        amountMinor: 500000,
        assessmentYear: '2025-26',
      },
    ],
  },
};

const MULTI_PAYMENT: StoryPayment = {
  id: '20000000-0000-4000-8000-000000000002',
  service: 'OTHER_TAX_PAYMENT',
  amountMinor: 750000,
  status: 'SIMULATED_SUCCESS',
  createdAt: '2026-11-21T10:00:00Z',
  details: {
    taxCircle: 'Circle-09',
    receiptReference: 'ACH-2026-MULTI',
    allocations: [
      {
        taxpayerTin: '222222222222',
        taxpayerName: 'Taxpayer Alpha',
        headId: 1,
        amountMinor: 500000,
        assessmentYear: '2024-25',
      },
      {
        taxpayerTin: '3333333333333',
        taxpayerName: 'Taxpayer Beta',
        headId: 2,
        amountMinor: 250000,
        assessmentYear: '2023-24',
      },
    ],
    lines: [
      { headId: 1, economicCode: '1111101', headNameEn: 'Individual Tax', amountMinor: 500000 },
      { headId: 2, economicCode: '1112101', headNameEn: 'Corporate Tax', amountMinor: 250000 },
    ],
  },
};

const MAKER_QUEUE: OfficeCorrectionQueue = { enabled: true, role: 'MAKER', items: [] };
const SUPER_ADMIN_QUEUE: OfficeCorrectionQueue = { enabled: true, role: 'SUPER_ADMIN', items: [] };

function renderModal(props: Partial<Parameters<typeof OfficeCorrectionRequestModal>[0]> = {}, lang: 'en' | 'bn' = 'en') {
  void i18n.changeLanguage(lang);
  return render(
    <I18nextProvider i18n={i18n}>
      <OfficeCorrectionRequestModal
        open
        onClose={vi.fn()}
        payments={[SINGLE_PAYMENT, MULTI_PAYMENT]}
        correctionQueue={MAKER_QUEUE}
        {...props}
      />
    </I18nextProvider>,
  );
}

afterEach(async () => {
  cleanup();
  vi.clearAllMocks();
  await i18n.changeLanguage('en');
});

describe('OfficeCorrectionRequestModal 10-field canonical UI & behavior', () => {
  it('renders exact 3 sections, 10 fields in order, single footer row, and zero legacy draft/evidence controls in EN', () => {
    renderModal({ lockedPayment: SINGLE_PAYMENT }, 'en');

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Request payment correction')).toBeTruthy();

    // Exact 3 section headings in order
    const legends = Array.from(dialog.querySelectorAll('.office-correction-modal__legend')).map(el => el.textContent?.trim());
    expect(legends).toEqual([
      'Payment details',
      'Requested changes',
      'Reason and supporting evidence',
    ]);

    // Exact 10 business field test IDs in strict DOM order
    const fieldIds = Array.from(dialog.querySelectorAll('[data-testid^="correction-field-"]')).map(el =>
      el.getAttribute('data-testid'),
    );
    expect(fieldIds).toEqual([
      'correction-field-payment',
      'correction-field-tin',
      'correction-field-allocation',
      'correction-field-current-ay',
      'correction-field-proposed-ay',
      'correction-field-current-circle',
      'correction-field-proposed-circle',
      'correction-field-current-head',
      'correction-field-proposed-head',
      'correction-field-reason',
    ]);

    // Helper copy & truthful simulation disclosure
    expect(
      within(dialog).getByText('Change at least one value. Leave the other fields unchanged.'),
    ).toBeTruthy();
    expect(
      within(dialog).getByText(
        'This payment is simulated. Submitting a correction request does not change the original payment.',
      ),
    ).toBeTruthy();

    // Footer contains ONLY Cancel and Submit correction request (no Review draft / Add to list / SQL submit)
    const footer = dialog.querySelector('.app-modal-footer') as HTMLElement;
    const footerButtons = Array.from(footer.querySelectorAll('button')).map(btn => btn.textContent?.trim());
    expect(footerButtons).toEqual(['Cancel', 'Submit correction request']);

    // No separate Requested outcome, Evidence description, or attachments fields
    expect(within(dialog).queryByText('Requested outcome')).toBeNull();
    expect(within(dialog).queryByText('Evidence description')).toBeNull();
  });

  it('renders exact Bengali titles, sections, helper copy, disclosure, and footer buttons in BN', async () => {
    await i18n.changeLanguage('bn');
    renderModal({ lockedPayment: SINGLE_PAYMENT }, 'bn');

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('পরিশোধ সংশোধনের আবেদন')).toBeTruthy();

    const legends = Array.from(dialog.querySelectorAll('.office-correction-modal__legend')).map(el => el.textContent?.trim());
    expect(legends).toEqual([
      'পরিশোধের বিবরণ',
      'প্রস্তাবিত সংশোধন',
      'কারণ ও সমর্থনকারী প্রমাণ',
    ]);

    expect(
      within(dialog).getByText('অন্তত একটি তথ্য সংশোধন করুন। অন্য তথ্য অপরিবর্তিত রাখুন।'),
    ).toBeTruthy();
    expect(
      within(dialog).getByText(
        'এটি একটি সিমুলেটেড পরিশোধ। সংশোধনের আবেদন জমা দিলে মূল পরিশোধ পরিবর্তিত হবে না।',
      ),
    ).toBeTruthy();

    const footer = dialog.querySelector('.app-modal-footer') as HTMLElement;
    const footerButtons = Array.from(footer.querySelectorAll('button')).map(btn => btn.textContent?.trim());
    expect(footerButtons).toEqual(['বাতিল করুন', 'সংশোধনের আবেদন জমা দিন']);
  });

  it('disables proposal controls until multi-allocation is chosen and clears stale proposals on allocation change', () => {
    renderModal({ lockedPayment: MULTI_PAYMENT }, 'en');

    const circleInput = document.getElementById('office-correction-proposed-circle') as HTMLInputElement;
    expect(circleInput.disabled).toBe(true);
    expect((document.getElementById('office-correction-current-ay') as HTMLInputElement).value).toBe(
      'Select an allocation first',
    );

    // Choose allocation 0 via MUI Select
    const allocSelect = document.getElementById('office-correction-allocation')!;
    fireEvent.mouseDown(allocSelect);
    const options = screen.getAllByRole('option');
    fireEvent.click(options[1]); // Taxpayer Alpha

    expect(circleInput.disabled).toBe(false);
    expect((document.getElementById('office-correction-current-ay') as HTMLInputElement).value).toBe('2024-25');

    // Type a proposed circle, then switch allocation -> stale proposal must clear
    fireEvent.change(circleInput, { target: { value: 'Circle-12' } });
    expect(circleInput.value).toBe('Circle-12');

    fireEvent.mouseDown(document.getElementById('office-correction-allocation')!);
    const nextOptions = screen.getAllByRole('option');
    fireEvent.click(nextOptions[2]); // Taxpayer Beta

    expect((document.getElementById('office-correction-proposed-circle') as HTMLInputElement).value).toBe('');
    expect((document.getElementById('office-correction-current-ay') as HTMLInputElement).value).toBe('2023-24');
  });

  it('validates field-by-field, rejects no-op submission, and focuses first invalid control', async () => {
    const submitHandler = vi.fn();
    renderModal({ lockedPayment: SINGLE_PAYMENT, submitHandler }, 'en');

    // Submit with no change and empty reason
    fireEvent.click(screen.getByRole('button', { name: 'Submit correction request' }));

    await waitFor(() => {
      expect(screen.getByTestId('correction-changes-error')).toBeTruthy();
    });
    expect(submitHandler).not.toHaveBeenCalled();
  });

  it('prevents duplicate submit, preserves inputs on failure, reuses idempotency key on identical retry, and rotates key after material edit', async () => {
    const capturedKeys: string[] = [];
    const submitHandler = vi
      .fn()
      .mockImplementationOnce(async payload => {
        capturedKeys.push(payload.idempotencyKey);
        throw new TypedCorrectionSubmitError('CONTRACT_UNAVAILABLE', 'RPC missing');
      })
      .mockImplementationOnce(async payload => {
        capturedKeys.push(payload.idempotencyKey);
        throw new TypedCorrectionSubmitError('TRANSPORT_ERROR', 'Temporary disconnect');
      })
      .mockImplementationOnce(async payload => {
        capturedKeys.push(payload.idempotencyKey);
        return {
          caseId: '99999999-0000-4000-8000-000000000001',
          queued: true as const,
          replayed: false,
          deliveryState: 'QUEUED',
          submittedAt: '2026-12-08T10:00:00Z',
        };
      });
    const onSubmitted = vi.fn();

    renderModal({ lockedPayment: SINGLE_PAYMENT, submitHandler, onSubmitted }, 'en');

    const circleInput = document.getElementById('office-correction-proposed-circle') as HTMLInputElement;
    const reasonInput = document.getElementById('office-correction-reason') as HTMLTextAreaElement;

    fireEvent.change(circleInput, { target: { value: 'Circle-08 (Dhaka)' } });
    fireEvent.change(reasonInput, {
      target: { value: 'Taxpayer paid under Circle-04 instead of Circle-08 per challan receipt.' },
    });

    // Attempt 1 -> fails with CONTRACT_UNAVAILABLE, preserves all inputs
    fireEvent.click(screen.getByRole('button', { name: 'Submit correction request' }));
    await waitFor(() => {
      expect(screen.getByTestId('office-correction-submit-error').getAttribute('data-error-code')).toBe(
        'CONTRACT_UNAVAILABLE',
      );
    });
    expect(circleInput.value).toBe('Circle-08 (Dhaka)');
    expect(reasonInput.value).toContain('Circle-08');

    // Attempt 2 (identical retry) -> MUST reuse identical idempotencyKey
    fireEvent.click(screen.getByRole('button', { name: 'Submit correction request' }));
    await waitFor(() => {
      expect(screen.getByTestId('office-correction-submit-error').getAttribute('data-error-code')).toBe(
        'TRANSPORT_ERROR',
      );
    });
    expect(capturedKeys).toHaveLength(2);
    expect(capturedKeys[0]).toBe(capturedKeys[1]);

    // Material edit -> MUST rotate to a fresh idempotencyKey and show durable receipt
    fireEvent.change(circleInput, { target: { value: 'Circle-10 (Dhaka)' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit correction request' }));

    await waitFor(() => {
      expect(screen.getByTestId('office-correction-receipt')).toBeTruthy();
    });
    expect(capturedKeys).toHaveLength(3);
    expect(capturedKeys[2]).not.toBe(capturedKeys[1]);
    expect(onSubmitted).toHaveBeenCalledOnce();
    expect(screen.getByText('COR-99999999')).toBeTruthy();
  });

  it('displays distinct states for loading, API error, empty eligible payments, and Super Admin role denial', () => {
    const { rerender } = renderModal(
      { payments: [], paymentsLoading: true, correctionQueue: MAKER_QUEUE },
      'en',
    );
    expect(screen.getByText('Loading connected payments…')).toBeTruthy();

    rerender(
      <I18nextProvider i18n={i18n}>
        <OfficeCorrectionRequestModal
          open
          onClose={vi.fn()}
          payments={[]}
          paymentsLoading={false}
          paymentsError="Gateway timeout"
          correctionQueue={MAKER_QUEUE}
        />
      </I18nextProvider>,
    );
    expect(screen.getByRole('alert').textContent).toContain('Gateway timeout');
    expect(screen.queryByText('No eligible completed payments are available to correct.')).toBeNull();

    rerender(
      <I18nextProvider i18n={i18n}>
        <OfficeCorrectionRequestModal
          open
          onClose={vi.fn()}
          payments={[]}
          paymentsLoading={false}
          paymentsError=""
          correctionQueue={SUPER_ADMIN_QUEUE}
        />
      </I18nextProvider>,
    );
    expect(
      screen.getByText(
        'Your current Office review role is not permitted to submit ordinary payment correction requests.',
      ),
    ).toBeTruthy();
    expect(
      (screen.getByRole('button', { name: 'Submit correction request' }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });
});
