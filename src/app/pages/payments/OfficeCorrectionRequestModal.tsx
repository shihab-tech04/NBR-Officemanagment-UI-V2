import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, FileEdit, Info } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { AppModal } from '../../components/modals/AppModal';
import { AppSelectField } from '../../components/forms/AppSelectField';
import { AppTextField } from '../../components/forms/AppTextField';
import { AppTextArea } from '../../components/forms/AppTextArea';
import { PrimaryButton } from '../../components/buttons/PrimaryButton';
import { SecondaryButton } from '../../components/buttons/SecondaryButton';
import { formatLocalizedNumber } from '../../utils/localeFormatting';
import type { StoryPayment } from './story1OfficeApi';
import {
  CORRECTION_ASSESSMENT_YEARS,
  CORRECTION_CIRCLE_MAX_LENGTH,
  CORRECTION_REASON_MAX_LENGTH,
  CORRECTION_REASON_MIN_LENGTH,
  SELECTABLE_CORRECTION_PAYMENT_HEADS,
  formatCorrectionPaymentHeadOption,
} from './officeCorrectionCatalogue';
import {
  CORRECTION_REASON_MAX_UTF8_BYTES,
  INITIAL_TYPED_CORRECTION_FORM,
  buildTypedCorrectionPayload,
  computeTypedCorrectionFingerprint,
  extractEligibleCorrectionPayments,
  resolveSelectedCorrectionContext,
  utf8ByteLength,
  validateTypedCorrectionForm,
  type CorrectionTaxpayerScope,
  type TypedCorrectionFieldName,
  type TypedCorrectionFormState,
} from './officeTypedCorrection';
import {
  TypedCorrectionSubmitError,
  canInitiateOrdinaryCorrection,
  submitTypedOfficeInitiatedCorrection,
  type OfficeCorrectionQueue,
  type TypedOfficeCorrectionReceipt,
  type TypedOfficeCorrectionSubmission,
} from './correctionReviewApi';

export type OfficeCorrectionRequestModalProps = Readonly<{
  open: boolean;
  onClose: () => void;
  /** Connected SQL payments available in the workspace. */
  payments: readonly StoryPayment[];
  paymentsLoading?: boolean;
  paymentsError?: string;
  onRetryPayments?: () => void;
  /** Optional locked payment (contextual entry from Transaction drawer or Taxpayer 360). */
  lockedPayment?: StoryPayment | null;
  /** Optional Taxpayer 360 TIN scope — filters eligible payments and allocations strictly to this taxpayer. */
  taxpayerScope?: CorrectionTaxpayerScope;
  /** Current Office correction queue capability & role state. */
  correctionQueue: OfficeCorrectionQueue;
  correctionError?: string;
  /** True when opened from inside a details drawer so the modal sits on layer="top". */
  fromDrawer?: boolean;
  /** Called after durable receipt confirmation so queues, drawers, and Taxpayer 360 refresh. */
  onSubmitted?: (receipt: TypedOfficeCorrectionReceipt) => void;
  /** Injectable submission handler for testing without weakening production RPC enforcement. */
  submitHandler?: (payload: TypedOfficeCorrectionSubmission) => Promise<TypedOfficeCorrectionReceipt>;
}>;

const FIELD_DOM_IDS: Record<TypedCorrectionFieldName, string> = {
  payment: 'office-correction-payment',
  allocation: 'office-correction-allocation',
  taxpayerTin: 'office-correction-tin',
  proposedAssessmentYear: 'office-correction-proposed-ay',
  proposedCircle: 'office-correction-proposed-circle',
  proposedPaymentHeadCode: 'office-correction-proposed-head',
  changes: 'office-correction-proposed-ay',
  reason: 'office-correction-reason',
};

function focusFieldById(id: string): void {
  const el = document.getElementById(id);
  if (!el) return;
  if (typeof el.focus === 'function') {
    el.focus();
  }
  const focusable = el.querySelector<HTMLElement>('input, textarea, [role="combobox"], [tabindex="0"]');
  if (focusable && document.activeElement !== el) {
    focusable.focus();
  }
}

export function OfficeCorrectionRequestModal({
  open,
  onClose,
  payments,
  paymentsLoading = false,
  paymentsError = '',
  onRetryPayments,
  lockedPayment = null,
  taxpayerScope,
  correctionQueue,
  correctionError = '',
  fromDrawer = false,
  onSubmitted,
  submitHandler = submitTypedOfficeInitiatedCorrection,
}: OfficeCorrectionRequestModalProps) {
  const { t, i18n } = useTranslation('payment');
  const language: 'en' | 'bn' = i18n.resolvedLanguage?.startsWith('bn') ? 'bn' : 'en';

  const [form, setForm] = useState<TypedCorrectionFormState>(INITIAL_TYPED_CORRECTION_FORM);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<TypedCorrectionFieldName, string>>>({});
  const [submitError, setSubmitError] = useState<{ code: string; message: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<TypedOfficeCorrectionReceipt | null>(null);
  const submittingRef = useRef(false);
  const idempotencyRef = useRef<{ fingerprint: string; key: string } | null>(null);

  const sourcePayments = useMemo(() => {
    if (!lockedPayment) return payments;
    const exists = payments.some(item => item.id === lockedPayment.id);
    return exists ? payments : [lockedPayment, ...payments];
  }, [payments, lockedPayment]);

  const eligiblePayments = useMemo(
    () => extractEligibleCorrectionPayments(sourcePayments, language, taxpayerScope),
    [sourcePayments, language, taxpayerScope],
  );

  const lockedEligible = useMemo(() => {
    if (!lockedPayment) return null;
    return eligiblePayments.find(item => item.sourcePaymentId === lockedPayment.id) ?? null;
  }, [lockedPayment, eligiblePayments]);

  const isLockedMode = Boolean(lockedPayment);

  // Reset modal state cleanly whenever opened or locked payment changes.
  useEffect(() => {
    if (!open) {
      idempotencyRef.current = null;
      return;
    }
    const initialPaymentId = lockedPayment ? lockedPayment.id : '';
    const matched = lockedPayment
      ? eligiblePayments.find(item => item.sourcePaymentId === lockedPayment.id) ?? null
      : null;
    const initialAllocationKey =
      matched && matched.resolution.integrity === 'OK' && matched.resolution.allocations.length === 1
        ? matched.resolution.allocations[0].key
        : '';

    setForm({
      ...INITIAL_TYPED_CORRECTION_FORM,
      paymentId: initialPaymentId,
      allocationKey: initialAllocationKey,
    });
    setFieldErrors({});
    setSubmitError(null);
    setSubmitting(false);
    submittingRef.current = false;
    setReceipt(null);
    idempotencyRef.current = null;
  }, [open, lockedPayment?.id]);

  const selectedPayment = useMemo(() => {
    if (isLockedMode) return lockedEligible;
    if (!form.paymentId) return null;
    return eligiblePayments.find(item => item.sourcePaymentId === form.paymentId) ?? null;
  }, [isLockedMode, lockedEligible, form.paymentId, eligiblePayments]);

  const context = useMemo(
    () => resolveSelectedCorrectionContext(selectedPayment, form.allocationKey, language),
    [selectedPayment, form.allocationKey, language],
  );

  const roleDenied = Boolean(
    correctionQueue.enabled && !canInitiateOrdinaryCorrection(correctionQueue),
  );

  const paymentOptions = useMemo(
    () => [
      { value: '', label: t('correctionModal.selectPaymentPlaceholder') },
      ...eligiblePayments.map(item => ({
        value: item.sourcePaymentId,
        label: item.selectorLabel,
        secondary: item.selectorSecondary || undefined,
        searchTerms: item.searchTerms,
      })),
    ],
    [eligiblePayments, t],
  );

  const allocationOptions = useMemo(() => {
    if (!selectedPayment || selectedPayment.resolution.integrity !== 'OK') {
      return [{ value: '', label: t('correctionModal.selectAllocationPlaceholder') }];
    }
    return [
      { value: '', label: t('correctionModal.selectAllocationPlaceholder') },
      ...selectedPayment.resolution.allocations.map(alloc => ({
        value: alloc.key,
        label: alloc.label,
      })),
    ];
  }, [selectedPayment, t]);

  const assessmentYearOptions = useMemo(
    () => [
      { value: '', label: t('correctionModal.noChange') },
      ...CORRECTION_ASSESSMENT_YEARS.map(year => ({ value: year, label: year })),
    ],
    [t],
  );

  const paymentHeadOptions = useMemo(
    () => [
      { value: '', label: t('correctionModal.noChange') },
      ...SELECTABLE_CORRECTION_PAYMENT_HEADS.map(head => ({
        value: head.code,
        label: formatCorrectionPaymentHeadOption(head, language),
        searchTerms: `${head.code} ${head.nameEn} ${head.nameBn ?? ''}`,
      })),
    ],
    [language, t],
  );

  // Payment change clears stale allocation, proposals, and errors.
  const handlePaymentChange = useCallback(
    (nextPaymentId: string) => {
      const matched = eligiblePayments.find(item => item.sourcePaymentId === nextPaymentId) ?? null;
      const singleAllocKey =
        matched && matched.resolution.integrity === 'OK' && matched.resolution.allocations.length === 1
          ? matched.resolution.allocations[0].key
          : '';
      setForm(prev => ({
        ...prev,
        paymentId: nextPaymentId,
        allocationKey: singleAllocKey,
        proposedAssessmentYear: '',
        proposedCircle: '',
        proposedPaymentHeadCode: '',
      }));
      setFieldErrors({});
      setSubmitError(null);
    },
    [eligiblePayments],
  );

  // Allocation change clears stale proposals and errors.
  const handleAllocationChange = useCallback((nextAllocationKey: string) => {
    setForm(prev => ({
      ...prev,
      allocationKey: nextAllocationKey,
      proposedAssessmentYear: '',
      proposedCircle: '',
      proposedPaymentHeadCode: '',
    }));
    setFieldErrors(prev => {
      const next = { ...prev };
      delete next.allocation;
      delete next.taxpayerTin;
      delete next.proposedAssessmentYear;
      delete next.proposedCircle;
      delete next.proposedPaymentHeadCode;
      delete next.changes;
      return next;
    });
    setSubmitError(null);
  }, []);

  const handleProposedChange = useCallback(
    (field: 'proposedAssessmentYear' | 'proposedCircle' | 'proposedPaymentHeadCode', value: string) => {
      setForm(prev => ({ ...prev, [field]: value }));
      setFieldErrors(prev => {
        const next = { ...prev };
        delete next[field];
        delete next.changes;
        return next;
      });
      setSubmitError(null);
    },
    [],
  );

  const handleReasonChange = useCallback((value: string) => {
    setForm(prev => ({ ...prev, reason: value }));
    setFieldErrors(prev => {
      if (!prev.reason) return prev;
      const next = { ...prev };
      delete next.reason;
      return next;
    });
    setSubmitError(null);
  }, []);

  const reasonTrimmedLength = form.reason.trim().length;
  const reasonUtf8Bytes = useMemo(() => utf8ByteLength(form.reason.trim()), [form.reason]);
  const reasonOverLimit =
    reasonTrimmedLength > CORRECTION_REASON_MAX_LENGTH ||
    reasonUtf8Bytes > CORRECTION_REASON_MAX_UTF8_BYTES;

  const mapSubmitErrorMessage = useCallback(
    (error: unknown): { code: string; message: string } => {
      if (error instanceof TypedCorrectionSubmitError) {
        switch (error.code) {
          case 'CONTRACT_UNAVAILABLE':
            return { code: error.code, message: t('correctionModal.errorContractUnavailable') };
          case 'SQL_UNAVAILABLE':
            return { code: error.code, message: t('correctionModal.errorSqlUnavailable') };
          case 'SESSION_EXPIRED':
            return { code: error.code, message: t('correctionModal.errorSessionExpired') };
          case 'ROLE_DENIED':
            return { code: error.code, message: t('correctionModal.errorRoleDenied') };
          case 'VALIDATION_ERROR':
            return {
              code: error.code,
              message: error.message || t('correctionModal.errorValidation'),
            };
          case 'UNCONFIRMED':
            return { code: error.code, message: t('correctionModal.errorUnconfirmed') };
          default:
            return { code: error.code, message: t('correctionModal.errorTransport') };
        }
      }
      return {
        code: 'TRANSPORT_ERROR',
        message: error instanceof Error && error.message ? error.message : t('correctionModal.errorTransport'),
      };
    },
    [t],
  );

  const handleSubmit = useCallback(async () => {
    if (submittingRef.current) return;

    const validation = validateTypedCorrectionForm(form, context, language);
    if (!validation.valid) {
      setFieldErrors(validation.errors);
      setSubmitError(null);
      if (validation.firstErrorField) {
        focusFieldById(FIELD_DOM_IDS[validation.firstErrorField]);
      }
      return;
    }

    if (roleDenied) {
      setSubmitError({
        code: 'ROLE_DENIED',
        message: t('correctionModal.errorRoleDenied'),
      });
      return;
    }

    // Reuse idempotency key for identical retries; rotate only on material change.
    const draftPayload = buildTypedCorrectionPayload(form, context, '00000000-0000-4000-8000-000000000000');
    if (!draftPayload) {
      setSubmitError({
        code: 'VALIDATION_ERROR',
        message: t('correctionModal.errorValidation'),
      });
      return;
    }

    const { idempotencyKey: _unused, ...materialFields } = draftPayload;
    const fingerprint = computeTypedCorrectionFingerprint(materialFields);
    let key = idempotencyRef.current?.fingerprint === fingerprint ? idempotencyRef.current.key : '';
    if (!key) {
      key = crypto.randomUUID();
      idempotencyRef.current = { fingerprint, key };
    }

    const payload = buildTypedCorrectionPayload(form, context, key);
    if (!payload) return;

    submittingRef.current = true;
    setSubmitting(true);
    setFieldErrors({});
    setSubmitError(null);

    try {
      const confirmed = await submitHandler(payload);
      idempotencyRef.current = null;
      setReceipt(confirmed);
      onSubmitted?.(confirmed);
    } catch (error) {
      setSubmitError(mapSubmitErrorMessage(error));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }, [form, context, language, roleDenied, submitHandler, onSubmitted, mapSubmitErrorMessage, t]);

  const handleSafeClose = useCallback(() => {
    if (submittingRef.current) return;
    onClose();
  }, [onClose]);

  const singleAllocationDisplay = useMemo(() => {
    if (!selectedPayment) return t('correctionModal.selectPaymentFirst');
    if (context.hasConflict) return t('correctionModal.allocationConflictShort');
    if (context.allocation) {
      return context.isParentOnly
        ? `${t('correctionModal.parentOnlyAllocation')} · ${context.allocation.label}`
        : context.allocation.label;
    }
    return t('correctionModal.notRecorded');
  }, [selectedPayment, context, t]);

  const lockedPaymentDisplay = useMemo(() => {
    if (lockedEligible) return lockedEligible.selectorLabel;
    if (lockedPayment) {
      return lockedPayment.details?.receiptReference?.trim() || lockedPayment.id;
    }
    return '';
  }, [lockedEligible, lockedPayment]);

  const lockedPaymentIneligible = Boolean(isLockedMode && !lockedEligible);

  const footer = receipt ? (
    <PrimaryButton size="sm" onClick={handleSafeClose}>
      {t('correctionModal.close')}
    </PrimaryButton>
  ) : (
    <>
      <SecondaryButton size="sm" disabled={submitting} onClick={handleSafeClose}>
        {t('correctionModal.cancel')}
      </SecondaryButton>
      <PrimaryButton
        size="sm"
        disabled={submitting || roleDenied || lockedPaymentIneligible}
        onClick={() => void handleSubmit()}
      >
        {submitting ? t('correctionModal.submitting') : t('correctionModal.submit')}
      </PrimaryButton>
    </>
  );

  return (
    <AppModal
      open={open}
      title={t('correctionModal.title')}
      onClose={handleSafeClose}
      size="lg"
      layer={fromDrawer ? 'top' : 'default'}
      icon={<FileEdit size={16} />}
      footer={footer}
    >
      {receipt ? (
        <div
          className="office-correction-modal__receipt"
          role="status"
          aria-live="polite"
          data-testid="office-correction-receipt"
        >
          <div className="office-correction-modal__receipt-head">
            <CheckCircle2 size={20} aria-hidden="true" className="office-correction-modal__receipt-icon" />
            <div>
              <h3 className="office-correction-modal__receipt-title">
                {t('correctionModal.receiptTitle')}
              </h3>
              <p className="office-correction-modal__receipt-desc">
                {receipt.replayed
                  ? t('correctionModal.receiptReplayedBody')
                  : t('correctionModal.receiptBody')}
              </p>
            </div>
          </div>
          <dl className="office-correction-modal__receipt-dl">
            <div>
              <dt>{t('correctionModal.receiptCaseId')}</dt>
              <dd>{`COR-${receipt.caseId.slice(0, 8).toUpperCase()}`}</dd>
            </div>
            <div>
              <dt>{t('correctionModal.fieldPaymentReference')}</dt>
              <dd>{selectedPayment?.originalReference ?? lockedPaymentDisplay}</dd>
            </div>
            <div>
              <dt>{t('correctionModal.receiptStatus')}</dt>
              <dd>{t('correctionModal.receiptStatusQueued')}</dd>
            </div>
          </dl>
        </div>
      ) : (
        <form
          id="office-correction-request-form"
          className="office-correction-modal"
          noValidate
          onSubmit={event => {
            event.preventDefault();
            void handleSubmit();
          }}
        >
          {/* Distinct operational status notices — never conflate loading, API error, role denial, and empty data */}
          {paymentsLoading && !isLockedMode && (
            <p className="office-correction-modal__banner office-correction-modal__banner--info" role="status">
              {t('correctionModal.loadingPayments')}
            </p>
          )}
          {!paymentsLoading && paymentsError && !isLockedMode && (
            <div className="office-correction-modal__banner office-correction-modal__banner--error" role="alert">
              <span>{t('correctionModal.paymentsError', { detail: paymentsError })}</span>
              {onRetryPayments && (
                <SecondaryButton size="sm" onClick={onRetryPayments}>
                  {t('correctionModal.retry')}
                </SecondaryButton>
              )}
            </div>
          )}
          {!paymentsLoading && !paymentsError && !isLockedMode && eligiblePayments.length === 0 && (
            <p className="office-correction-modal__banner office-correction-modal__banner--info" role="status">
              {taxpayerScope
                ? t('correctionModal.noEligibleTaxpayerPayments')
                : t('correctionModal.noEligiblePayments')}
            </p>
          )}
          {lockedPaymentIneligible && (
            <p className="office-correction-modal__banner office-correction-modal__banner--error" role="alert">
              {t('correctionModal.lockedPaymentIneligible')}
            </p>
          )}
          {roleDenied && (
            <p className="office-correction-modal__banner office-correction-modal__banner--error" role="alert">
              {t('correctionModal.errorRoleDenied')}
            </p>
          )}
          {!roleDenied && correctionError && (
            <p className="office-correction-modal__banner office-correction-modal__banner--warning" role="status">
              {correctionError}
            </p>
          )}

          {/* Section 1: Payment details (Fields 1.1, 1.2, 1.3) */}
          <fieldset className="office-correction-modal__section" data-testid="correction-section-payment">
            <legend className="office-correction-modal__legend">
              {t('correctionModal.sectionPaymentDetails')}
            </legend>

            <div className="office-correction-modal__stack">
              {/* 1.1 Payment reference * */}
              <div className="office-correction-modal__field" data-testid="correction-field-payment">
                {isLockedMode ? (
                  <AppTextField
                    id="office-correction-payment"
                    label={t('correctionModal.fieldPaymentReference')}
                    value={lockedPaymentDisplay}
                    onChange={() => {}}
                    readOnly
                    required
                    error={fieldErrors.payment}
                  />
                ) : (
                  <AppSelectField
                    id="office-correction-payment"
                    label={t('correctionModal.fieldPaymentReference')}
                    value={form.paymentId}
                    onChange={handlePaymentChange}
                    options={paymentOptions}
                    searchableAfter={0}
                    required
                    disabled={submitting || paymentsLoading || eligiblePayments.length === 0}
                    error={fieldErrors.payment}
                    helper={t('correctionModal.paymentSearchHelper')}
                  />
                )}
              </div>

              {/* 1.2 Taxpayer e-TIN */}
              <div className="office-correction-modal__field office-correction-modal__readonly" data-testid="correction-field-tin">
                <AppTextField
                  id="office-correction-tin"
                  label={t('correctionModal.fieldTaxpayerTin')}
                  value={context.taxpayerTinDisplay}
                  onChange={() => {}}
                  readOnly
                  error={fieldErrors.taxpayerTin}
                />
              </div>

              {/* 1.3 Payment allocation (read-only if 1 eligible; required dropdown with * if >1) */}
              <div
                className={
                  context.selectionRequired
                    ? 'office-correction-modal__field'
                    : 'office-correction-modal__field office-correction-modal__readonly'
                }
                data-testid="correction-field-allocation"
              >
                {context.selectionRequired ? (
                  <AppSelectField
                    id="office-correction-allocation"
                    label={t('correctionModal.fieldPaymentAllocation')}
                    value={form.allocationKey}
                    onChange={handleAllocationChange}
                    options={allocationOptions}
                    required
                    disabled={submitting}
                    error={fieldErrors.allocation}
                  />
                ) : (
                  <AppTextField
                    id="office-correction-allocation"
                    label={t('correctionModal.fieldPaymentAllocation')}
                    value={singleAllocationDisplay}
                    onChange={() => {}}
                    readOnly
                    error={fieldErrors.allocation}
                    helper={
                      context.isParentOnly
                        ? t('correctionModal.parentOnlyHelper')
                        : undefined
                    }
                  />
                )}
              </div>

              {context.hasConflict && (
                <p className="office-correction-modal__inline-error" role="alert">
                  {t('correctionModal.allocationConflictDetail')}
                </p>
              )}
            </div>
          </fieldset>

          {/* Section 2: Requested changes (Fields 2.1 - 2.6 in paired current/proposed rows) */}
          <fieldset className="office-correction-modal__section" data-testid="correction-section-changes">
            <legend className="office-correction-modal__legend">
              {t('correctionModal.sectionRequestedChanges')}
            </legend>
            <p className="office-correction-modal__section-helper">
              {t('correctionModal.requestedChangesHelper')}
            </p>

            <div className="office-correction-modal__pairs">
              {/* Row 1: 2.1 Current assessment year | 2.2 Proposed assessment year */}
              <div className="office-correction-modal__pair">
                <div className="office-correction-modal__field office-correction-modal__readonly" data-testid="correction-field-current-ay">
                  <AppTextField
                    id="office-correction-current-ay"
                    label={t('correctionModal.fieldCurrentAy')}
                    value={context.currentAssessmentYearDisplay}
                    onChange={() => {}}
                    readOnly
                  />
                </div>
                <div className="office-correction-modal__field" data-testid="correction-field-proposed-ay">
                  <AppSelectField
                    id="office-correction-proposed-ay"
                    label={t('correctionModal.fieldProposedAy')}
                    value={form.proposedAssessmentYear}
                    onChange={val => handleProposedChange('proposedAssessmentYear', val)}
                    options={assessmentYearOptions}
                    disabled={!context.proposalsEnabled || submitting}
                    error={fieldErrors.proposedAssessmentYear}
                  />
                </div>
              </div>

              {/* Row 2: 2.3 Current circle | 2.4 Proposed circle */}
              <div className="office-correction-modal__pair">
                <div className="office-correction-modal__field office-correction-modal__readonly" data-testid="correction-field-current-circle">
                  <AppTextField
                    id="office-correction-current-circle"
                    label={t('correctionModal.fieldCurrentCircle')}
                    value={context.currentCircleDisplay}
                    onChange={() => {}}
                    readOnly
                  />
                </div>
                <div className="office-correction-modal__field" data-testid="correction-field-proposed-circle">
                  <AppTextField
                    id="office-correction-proposed-circle"
                    label={t('correctionModal.fieldProposedCircle')}
                    value={form.proposedCircle}
                    onChange={val => handleProposedChange('proposedCircle', val)}
                    placeholder={t('correctionModal.noChange')}
                    maxLength={CORRECTION_CIRCLE_MAX_LENGTH}
                    disabled={!context.proposalsEnabled || submitting}
                    error={fieldErrors.proposedCircle}
                  />
                </div>
              </div>

              {/* Row 3: 2.5 Current payment head | 2.6 Proposed payment head */}
              <div className="office-correction-modal__pair">
                <div className="office-correction-modal__field office-correction-modal__readonly" data-testid="correction-field-current-head">
                  <AppTextField
                    id="office-correction-current-head"
                    label={t('correctionModal.fieldCurrentHead')}
                    value={context.currentPaymentHeadDisplay}
                    onChange={() => {}}
                    readOnly
                  />
                </div>
                <div className="office-correction-modal__field" data-testid="correction-field-proposed-head">
                  <AppSelectField
                    id="office-correction-proposed-head"
                    label={t('correctionModal.fieldProposedHead')}
                    value={form.proposedPaymentHeadCode}
                    onChange={val => handleProposedChange('proposedPaymentHeadCode', val)}
                    options={paymentHeadOptions}
                    searchableAfter={4}
                    disabled={!context.proposalsEnabled || submitting}
                    error={fieldErrors.proposedPaymentHeadCode}
                  />
                </div>
              </div>
            </div>

            {fieldErrors.changes && (
              <p className="office-correction-modal__inline-error" role="alert" data-testid="correction-changes-error">
                {fieldErrors.changes}
              </p>
            )}
          </fieldset>

          {/* Section 3: Reason and supporting evidence (Field 3.1 only) */}
          <fieldset className="office-correction-modal__section" data-testid="correction-section-reason">
            <legend className="office-correction-modal__legend">
              {t('correctionModal.sectionReasonEvidence')}
            </legend>

            <div className="office-correction-modal__field" data-testid="correction-field-reason">
              <AppTextArea
                id="office-correction-reason"
                label={t('correctionModal.fieldReason')}
                value={form.reason}
                onChange={handleReasonChange}
                placeholder={t('correctionModal.reasonPlaceholder')}
                error={fieldErrors.reason}
                required
                disabled={submitting}
                rows={2}
              />
              <div className="office-correction-modal__counter-row">
                <span
                  className={
                    reasonOverLimit
                      ? 'office-correction-modal__counter office-correction-modal__counter--error'
                      : 'office-correction-modal__counter'
                  }
                  aria-live="polite"
                  data-testid="correction-reason-counter"
                >
                  {t('correctionModal.reasonCounter', {
                    count: formatLocalizedNumber(reasonTrimmedLength, language),
                    max: formatLocalizedNumber(CORRECTION_REASON_MAX_LENGTH, language),
                    min: formatLocalizedNumber(CORRECTION_REASON_MIN_LENGTH, language),
                  })}
                </span>
                {reasonUtf8Bytes > CORRECTION_REASON_MAX_UTF8_BYTES * 0.85 && (
                  <span
                    className={
                      reasonUtf8Bytes > CORRECTION_REASON_MAX_UTF8_BYTES
                        ? 'office-correction-modal__counter office-correction-modal__counter--error'
                        : 'office-correction-modal__counter'
                    }
                  >
                    {t('correctionModal.reasonByteCounter', {
                      bytes: formatLocalizedNumber(reasonUtf8Bytes, language),
                      maxBytes: formatLocalizedNumber(CORRECTION_REASON_MAX_UTF8_BYTES, language),
                    })}
                  </span>
                )}
              </div>
            </div>

            {context.isSimulated && (
              <div
                className="office-correction-modal__simulation-note"
                role="note"
                data-testid="correction-simulation-disclosure"
              >
                <Info size={16} aria-hidden="true" className="office-correction-modal__simulation-icon" />
                <span>{t('correctionModal.simulationDisclosure')}</span>
              </div>
            )}
          </fieldset>

          {submitError && (
            <div
              className="office-correction-modal__banner office-correction-modal__banner--error"
              role="alert"
              data-testid="office-correction-submit-error"
              data-error-code={submitError.code}
            >
              {submitError.message}
            </div>
          )}
        </form>
      )}
    </AppModal>
  );
}
