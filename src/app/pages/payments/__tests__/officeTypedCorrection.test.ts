import { describe, expect, it } from 'vitest';
import type { StoryPayment } from '../story1OfficeApi';
import {
  CORRECTION_ASSESSMENT_YEARS,
  CORRECTION_PAYMENT_HEAD_CATALOGUE,
  SELECTABLE_CORRECTION_PAYMENT_HEADS,
  formatCorrectionPaymentHeadOption,
  formatCurrentPaymentHeadDisplay,
  normalizeAssessmentYearForComparison,
} from '../officeCorrectionCatalogue';
import {
  INITIAL_TYPED_CORRECTION_FORM,
  buildTypedCorrectionPayload,
  computeTypedCorrectionFingerprint,
  extractEligibleCorrectionPayments,
  extractPaymentAllocations,
  recordedOfficeAllocationJurisdiction,
  resolveSelectedCorrectionContext,
  utf8ByteLength,
  validateTypedCorrectionForm,
} from '../officeTypedCorrection';

const PAYMENT_SINGLE: StoryPayment = {
  id: '10000000-0000-4000-8000-000000000001',
  service: 'TAX_WITH_RETURN',
  amountMinor: 500000,
  status: 'SIMULATED_SUCCESS',
  createdAt: '2026-11-20T10:00:00Z',
  details: {
    taxpayerTin: '123456789012',
    taxpayerName: 'Rahim Uddin',
    assessmentYear: '2025-26',
    taxCircle: 'Circle-04 (Dhaka)',
    receiptReference: 'ACH-2026-0001',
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

const PAYMENT_MULTI: StoryPayment = {
  id: '10000000-0000-4000-8000-000000000002',
  service: 'OTHER_TAX_PAYMENT',
  amountMinor: 750000,
  status: 'SIMULATED_SUCCESS',
  createdAt: '2026-11-21T10:00:00Z',
  details: {
    payerTin: '999999999999',
    payerId: 'user1',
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
      { headId: 1, economicCode: '1111101', headNameEn: 'Individual Income Tax', amountMinor: 500000 },
      { headId: 2, economicCode: '1112101', headNameEn: 'Corporate Income Tax', amountMinor: 250000 },
    ],
  },
};

const PAYMENT_PARENT_ONLY_MISSING_FIELDS: StoryPayment = {
  id: '10000000-0000-4000-8000-000000000003',
  service: 'ADVANCE_TAX',
  amountMinor: 300000,
  status: 'SIMULATED_SUCCESS',
  createdAt: '2026-11-19T08:00:00Z',
  details: {
    taxpayerTin: '444444444444',
    receiptReference: 'ACH-LEGACY-003',
  },
};

const PAYMENT_CONFLICT: StoryPayment = {
  id: '10000000-0000-4000-8000-000000000004',
  service: 'OTHER_TAX_PAYMENT',
  amountMinor: 750000,
  status: 'SIMULATED_SUCCESS',
  createdAt: '2026-11-22T08:00:00Z',
  details: {
    receiptReference: 'ACH-CONFLICT-004',
    allocations: [
      { taxpayerTin: '222222222222', headId: 1, amountMinor: 400000, assessmentYear: '2024-25' },
      { taxpayerTin: '333333333333', headId: 2, amountMinor: 200000, assessmentYear: '2024-25' },
    ],
    lines: [
      { headId: 1, economicCode: '1111101', headNameEn: 'Head 1', amountMinor: 400000 },
      { headId: 99, economicCode: '9999999', headNameEn: 'Mismatch', amountMinor: 200000 },
    ],
  },
};

const PAYMENT_NO_TAXPAYER_TIN: StoryPayment = {
  id: '10000000-0000-4000-8000-000000000005',
  service: 'ADVANCE_TAX',
  amountMinor: 100000,
  status: 'SIMULATED_SUCCESS',
  createdAt: '2026-11-22T09:00:00Z',
  details: {
    payerId: 'user1',
    payerTin: '111111111111',
    receiptReference: 'ACH-NO-TIN-005',
  },
};

describe('Office typed correction catalogue', () => {
  it('exposes exact canonical assessment years 2025-2026 through 2021-2022 and omits 2026-2027', () => {
    expect(CORRECTION_ASSESSMENT_YEARS).toEqual([
      '2025-2026',
      '2024-2025',
      '2023-2024',
      '2022-2023',
      '2021-2022',
    ]);
    expect(CORRECTION_ASSESSMENT_YEARS).not.toContain('2026-2027');
  });

  it('normalizes short and full assessment years for comparison without mutating source values', () => {
    expect(normalizeAssessmentYearForComparison('2025-26')).toBe('2025-2026');
    expect(normalizeAssessmentYearForComparison('2025–26')).toBe('2025-2026');
    expect(normalizeAssessmentYearForComparison('2025-2026')).toBe('2025-2026');
    expect(normalizeAssessmentYearForComparison(' 2024–2025 ')).toBe('2024-2025');
  });

  it('preserves source head ordering, excludes BLOCKED entries, and formats EN/BN labels', () => {
    expect(CORRECTION_PAYMENT_HEAD_CATALOGUE.length).toBeGreaterThan(0);
    expect(SELECTABLE_CORRECTION_PAYMENT_HEADS.every(entry => !entry.blocked)).toBe(true);
    const first = SELECTABLE_CORRECTION_PAYMENT_HEADS[0];
    expect(formatCorrectionPaymentHeadOption(first, 'en')).toContain(first.code);
    expect(formatCorrectionPaymentHeadOption(first, 'bn')).toContain(first.code);
  });

  it('preserves actual legacy payment head codes verbatim when not in catalogue', () => {
    expect(
      formatCurrentPaymentHeadDisplay({
        code: 'LEGACY-1141',
        name: 'Legacy Income Tax Head',
        language: 'en',
      }),
    ).toBe('LEGACY-1141 · Legacy Income Tax Head');
  });
});

describe('Office typed correction allocation & identity resolution', () => {
  it('resolves single-allocation payment with canonical reference and masked 12-digit TIN', () => {
    const eligible = extractEligibleCorrectionPayments([PAYMENT_SINGLE], 'en');
    expect(eligible).toHaveLength(1);
    expect(eligible[0].originalReference).toBe('ACH-2026-0001');
    expect(eligible[0].sourcePaymentId).toBe(PAYMENT_SINGLE.id);
    expect(eligible[0].resolution.selectionRequired).toBe(false);
    expect(eligible[0].searchTerms).toContain('123456789012');

    const ctx = resolveSelectedCorrectionContext(eligible[0], eligible[0].resolution.allocations[0].key, 'en');
    expect(ctx.proposalsEnabled).toBe(true);
    expect(ctx.rawTaxpayerTin).toBe('123456789012');
    expect(ctx.taxpayerTinDisplay).toBe('123******012');
    expect(ctx.currentAssessmentYearRaw).toBe('2025-26');
    expect(ctx.currentCircleRaw).toBe('Circle-04 (Dhaka)');
  });

  it('requires explicit allocation selection for multi-allocation payments and disables proposals until selected', () => {
    const eligible = extractEligibleCorrectionPayments([PAYMENT_MULTI], 'en');
    expect(eligible[0].resolution.selectionRequired).toBe(true);
    expect(eligible[0].resolution.allocations).toHaveLength(2);

    const pending = resolveSelectedCorrectionContext(eligible[0], '', 'en');
    expect(pending.isPendingAllocation).toBe(true);
    expect(pending.proposalsEnabled).toBe(false);
    expect(pending.currentAssessmentYearDisplay).toBe('Select an allocation first');
    expect(pending.currentCircleDisplay).toBe('Select an allocation first');
    expect(pending.currentPaymentHeadDisplay).toBe('Select an allocation first');
    expect(pending.taxpayerTinDisplay).toBe('Select an allocation first');

    // Selecting second allocation (13-digit TIN) enables proposals with exact attribution.
    const secondKey = eligible[0].resolution.allocations[1].key;
    const selected = resolveSelectedCorrectionContext(eligible[0], secondKey, 'en');
    expect(selected.proposalsEnabled).toBe(true);
    expect(selected.rawTaxpayerTin).toBe('3333333333333');
    expect(selected.taxpayerTinDisplay).toBe('333*******333');
    expect(selected.currentAssessmentYearRaw).toBe('2023-24');
  });

  it('scopes Taxpayer 360 strictly to that taxpayer allocations without leaking other taxpayers', () => {
    const scoped = extractEligibleCorrectionPayments([PAYMENT_MULTI], 'en', {
      tins: ['222222222222'],
    });
    expect(scoped).toHaveLength(1);
    expect(scoped[0].resolution.allocations).toHaveLength(1);
    expect(scoped[0].resolution.selectionRequired).toBe(false);
    expect(scoped[0].resolution.allocations[0].taxpayerTin).toBe('222222222222');
  });

  it('never defaults Taxpayer e-TIN to User1, payer, or officer when taxpayerTin is absent', () => {
    const eligible = extractEligibleCorrectionPayments([PAYMENT_NO_TAXPAYER_TIN], 'en');
    const ctx = resolveSelectedCorrectionContext(eligible[0], 'parent', 'en');
    expect(ctx.rawTaxpayerTin).toBeNull();
    expect(ctx.taxpayerTinAvailable).toBe(false);
    expect(ctx.proposalsEnabled).toBe(false);
    expect(ctx.taxpayerTinDisplay).not.toContain('111111');
    expect(ctx.taxpayerTinDisplay.toLowerCase()).not.toContain('user1');
  });

  it('preserves parent-only historical records with Not recorded / তথ্য নেই for missing source values', () => {
    const enEligible = extractEligibleCorrectionPayments([PAYMENT_PARENT_ONLY_MISSING_FIELDS], 'en');
    const enCtx = resolveSelectedCorrectionContext(enEligible[0], 'parent', 'en');
    expect(enCtx.isParentOnly).toBe(true);
    expect(enCtx.currentAssessmentYearDisplay).toBe('Not recorded');
    expect(enCtx.currentCircleDisplay).toBe('Not recorded');
    expect(enCtx.currentPaymentHeadDisplay).toBe('Not recorded');

    const bnEligible = extractEligibleCorrectionPayments([PAYMENT_PARENT_ONLY_MISSING_FIELDS], 'bn');
    const bnCtx = resolveSelectedCorrectionContext(bnEligible[0], 'parent', 'bn');
    expect(bnCtx.currentAssessmentYearDisplay).toBe('তথ্য নেই');
    expect(bnCtx.currentCircleDisplay).toBe('তথ্য নেই');
    expect(bnCtx.currentPaymentHeadDisplay).toBe('তথ্য নেই');
  });

  it('fails closed when source allocation arrays conflict or amounts do not reconcile', () => {
    const resolution = extractPaymentAllocations(PAYMENT_CONFLICT, 'en');
    expect(resolution.integrity).toBe('CONFLICT');
    expect(resolution.allocations).toHaveLength(0);
  });
});

describe('Office typed correction validation, payload map, and idempotency', () => {
  const eligibleSingle = extractEligibleCorrectionPayments([PAYMENT_SINGLE], 'en')[0];
  const singleCtx = resolveSelectedCorrectionContext(
    eligibleSingle,
    eligibleSingle.resolution.allocations[0].key,
    'en',
  );

  it('rejects formatting-only assessment year no-op (2025-26 vs 2025-2026) and whitespace-only circle no-op', () => {
    const validation = validateTypedCorrectionForm(
      {
        ...INITIAL_TYPED_CORRECTION_FORM,
        paymentId: PAYMENT_SINGLE.id,
        allocationKey: eligibleSingle.resolution.allocations[0].key,
        proposedAssessmentYear: '2025-2026',
        proposedCircle: '  circle-04 (dhaka)  ',
        reason: 'Valid detailed reason for requesting a correction review.',
      },
      singleCtx,
      'en',
    );
    expect(validation.valid).toBe(false);
    expect(validation.hasGenuineChange).toBe(false);
    expect(validation.errors.changes).toBeTruthy();
  });

  it('enforces 120-char max circle and 10–1,000 trimmed chars plus UTF-8 byte guard on reason', () => {
    const tooLongCircle = validateTypedCorrectionForm(
      {
        ...INITIAL_TYPED_CORRECTION_FORM,
        paymentId: PAYMENT_SINGLE.id,
        allocationKey: eligibleSingle.resolution.allocations[0].key,
        proposedCircle: 'C'.repeat(121),
        reason: 'Valid reason with more than ten characters.',
      },
      singleCtx,
      'en',
    );
    expect(tooLongCircle.valid).toBe(false);
    expect(tooLongCircle.errors.proposedCircle).toBeTruthy();

    const tooShortReason = validateTypedCorrectionForm(
      {
        ...INITIAL_TYPED_CORRECTION_FORM,
        paymentId: PAYMENT_SINGLE.id,
        allocationKey: eligibleSingle.resolution.allocations[0].key,
        proposedAssessmentYear: '2024-2025',
        reason: '   short   ',
      },
      singleCtx,
      'en',
    );
    expect(tooShortReason.valid).toBe(false);
    expect(tooShortReason.errors.reason).toBeTruthy();

    const tooLongReason = validateTypedCorrectionForm(
      {
        ...INITIAL_TYPED_CORRECTION_FORM,
        paymentId: PAYMENT_SINGLE.id,
        allocationKey: eligibleSingle.resolution.allocations[0].key,
        proposedAssessmentYear: '2024-2025',
        reason: 'a'.repeat(1001),
      },
      singleCtx,
      'en',
    );
    expect(tooLongReason.valid).toBe(false);
    expect(tooLongReason.errors.reason).toBeTruthy();

    // Bengali text within 1000 chars stays within 4000 UTF-8 bytes (3 bytes per char = 3000 bytes)
    const bengaliValid = 'ক'.repeat(100);
    expect(utf8ByteLength(bengaliValid)).toBe(300);
  });

  it('defaults blank proposed fields to effective current values without mutating source and produces deterministic idempotency fingerprints', () => {
    const state = {
      ...INITIAL_TYPED_CORRECTION_FORM,
      paymentId: PAYMENT_SINGLE.id,
      allocationKey: eligibleSingle.resolution.allocations[0].key,
      proposedAssessmentYear: '2024-2025',
      proposedCircle: '',
      proposedPaymentHeadCode: '',
      reason: '  Incorrect assessment year was entered on challan receipt.  ',
    };
    const p1 = buildTypedCorrectionPayload(state, singleCtx, '90000000-0000-4000-8000-000000000001')!;
    const p2 = buildTypedCorrectionPayload(state, singleCtx, '90000000-0000-4000-8000-000000000002')!;
    const pChanged = buildTypedCorrectionPayload(
      { ...state, proposedCircle: 'Circle-08 (Dhaka)' },
      singleCtx,
      '90000000-0000-4000-8000-000000000003',
    )!;

    expect(p1.sourcePaymentId).toBe(PAYMENT_SINGLE.id);
    expect(p1.originalReference).toBe('ACH-2026-0001');
    expect(p1.currentAssessmentYear).toBe('2025-26'); // immutable source untouched
    expect(p1.proposedAssessmentYear).toBe('2024-2025');
    expect(p1.proposedCircle).toBe('Circle-04 (Dhaka)'); // blank defaults to current
    expect(p1.proposedPaymentHeadCode).toBe('1111101'); // blank defaults to current
    expect(p1.changedFields).toEqual({ assessmentYear: true, circle: false, paymentHead: false });

    const { idempotencyKey: _k1, ...m1 } = p1;
    const { idempotencyKey: _k2, ...m2 } = p2;
    const { idempotencyKey: _k3, ...m3 } = pChanged;
    expect(computeTypedCorrectionFingerprint(m1)).toBe(computeTypedCorrectionFingerprint(m2));
    expect(computeTypedCorrectionFingerprint(m1)).not.toBe(computeTypedCorrectionFingerprint(m3));
  });
});

describe('recorded Office correction jurisdiction contract',()=>{
  const single={version:1 as const,taxpayerTin:'222222222222',taxpayerName:'Recipient',
    jurisdictionSource:'DEMO_FIXTURE' as const,taxZone:'Taxes Zone 2',taxRange:'Range-2',taxCircle:'circle-2'};
  function details(){
    const d={taxpayerTin:single.taxpayerTin,taxpayerName:single.taxpayerName,taxZone:single.taxZone,
      taxRange:single.taxRange,taxCircle:single.taxCircle,recipientIdentitySnapshot:{...single}};
    return {...d,payerMode:'OTHER',payerTin:'111111111111',lines:[{headId:1,amountMinor:100}],
      receiptSnapshot:{...structuredClone(d),paymentCategory:'TAX_WITH_RETURN',items:[{headId:1}]}};
  }
  it('does not inherit a parent Circle from another taxpayer',()=>{
    const payment=structuredClone(PAYMENT_MULTI);
    const result=extractPaymentAllocations(payment,'en');
    expect(result.allocations.map(a=>a.circle)).toEqual([null,null]);
  });
  it('uses each explicit Circle and a matching receipt-only Range',()=>{
    const payment=structuredClone(PAYMENT_MULTI);
    const allocations=payment.details!.allocations!;
    Object.assign(allocations[0],{allocationId:'first',taxCircle:'Circle A'});
    Object.assign(allocations[1],{allocationId:'second',taxCircle:'Circle B'});
    payment.details!.receiptSnapshot={allocationItems:allocations.map((a,i)=>({
      allocationId:a.allocationId,taxpayerTin:a.taxpayerTin,taxRange:'Range '+(i+1),
    }))};
    expect(extractPaymentAllocations(payment,'en').allocations.map(a=>a.circle)).toEqual(['Circle A','Circle B']);
    expect(recordedOfficeAllocationJurisdiction(payment.details,1,'taxRange')).toBe('Range 2');
    payment.details!.receiptSnapshot!.allocationItems![1].taxCircle='Sibling Circle';
    expect(extractPaymentAllocations(payment,'en').allocations.map(a=>a.circle)).toEqual(['Circle A',null]);
    payment.details!.receiptSnapshot!.allocationItems![1].allocationId='first';
    expect(recordedOfficeAllocationJurisdiction(payment.details,1,'taxRange')).toBeNull();
  });
  it('preserves the new on-behalf recipient snapshot and rejects mismatches',()=>{
    const d=details();
    expect(recordedOfficeAllocationJurisdiction(d,0,'taxCircle')).toBe('circle-2');
    expect(recordedOfficeAllocationJurisdiction(d,0,'taxRange')).toBe('Range-2');
    expect(recordedOfficeAllocationJurisdiction(d,1,'taxCircle')).toBeNull();
    d.receiptSnapshot.taxCircle='circle-1';
    expect(recordedOfficeAllocationJurisdiction(d,0,'taxCircle')).toBeNull();
  });
  it('does not use a historical on-behalf parent Circle or invent missing identity',()=>{
    expect(recordedOfficeAllocationJurisdiction({taxpayerTin:'222222222222',payerTin:'111111111111',taxCircle:'Circle A'},0,'taxCircle')).toBeNull();
    expect(recordedOfficeAllocationJurisdiction({taxCircle:'Circle A'},null,'taxCircle')).toBeNull();
    expect(recordedOfficeAllocationJurisdiction(PAYMENT_SINGLE.details,0,'taxCircle')).toBe('Circle-04 (Dhaka)');
  });
  it('explicitly unavailable or conflicting recorded values fail closed',()=>{
    const a={taxpayerTin:'222222222222',allocationId:'a',jurisdictionSource:'UNAVAILABLE',taxCircle:'Circle A'};
    expect(recordedOfficeAllocationJurisdiction({allocations:[a],taxpayerTin:a.taxpayerTin,taxCircle:'Circle A'},0,'taxCircle')).toBeNull();
    expect(recordedOfficeAllocationJurisdiction({taxpayerTin:a.taxpayerTin,taxCircle:'Circle A',receiptSnapshot:{taxpayerTin:a.taxpayerTin,taxCircle:'Circle B'}},0,'taxCircle')).toBeNull();
  });
});
