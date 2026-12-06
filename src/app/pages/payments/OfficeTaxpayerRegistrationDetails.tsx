import { useEffect, useState } from 'react';
import { Check, Copy, Eye, EyeOff } from 'lucide-react';
import type { TaxpayerRegistrationProfile, RegistrationField } from './officeTaxpayerRegistrationProfiles';

type Language = 'en' | 'bn';
type Label = readonly [string, string];
type Field = readonly [RegistrationField, Label];

/** Band A bottom 6-column summary strip: TIN Type | Tax Zone | Tax Range | Taxes Circle | Registered Since | Last Account Login */
const summaryStripFields: readonly Field[] = [
  ['tinType', ['TIN type', 'টিআইএন ধরন']],
  ['taxesZone', ['Tax zone', 'কর অঞ্চল']],
  ['taxesRange', ['Tax range', 'কর রেঞ্জ']],
  ['taxesCircle', ['Taxes circle', 'কর সার্কেল']],
  ['registeredOn', ['Registered since', 'নিবন্ধিত হওয়ার তারিখ']],
  ['lastLoginAt', ['Last account login', 'সর্বশেষ লগইন']],
];

/** Band B left card: Personal Information */
const personalFields: readonly Field[] = [
  ['taxpayerStatus', ['Taxpayer status', 'করদাতার অবস্থা']],
  ['tinSubtype', ['TIN classification', 'টিআইএন শ্রেণি']],
  ['userType', ['User type', 'ব্যবহারকারীর ধরন']],
  ['localTaxpayer', ['Local taxpayer', 'স্থানীয় করদাতা']],
];

/** Band B right card: Contact and Addresses */
const contactAddressFields: readonly Field[] = [
  ['mobileNumber', ['Mobile number', 'মোবাইল নম্বর']],
  ['emailAddress', ['Email address', 'ইমেইল ঠিকানা']],
  ['registeredAddress', ['Registered / permanent address', 'নিবন্ধিত / স্থায়ী ঠিকানা']],
  ['currentAddress', ['Current address', 'বর্তমান ঠিকানা']],
  ['district', ['District', 'জেলা']],
  ['country', ['Country', 'দেশ']],
];

/** Band C full-width card: Certificate Details */
const certificateFields: readonly Field[] = [
  ['previousTin', ['Previous TIN', 'পূর্ববর্তী টিআইএন']],
  ['certificateIssuedOn', ['Certificate issue date', 'সনদ ইস্যুর তারিখ']],
  ['certificateLastUpdatedOn', ['Certificate last updated', 'সনদ সর্বশেষ হালনাগাদ']],
  ['issuingOfficer', ['Issuing tax officer', 'সনদ ইস্যুকারী কর কর্মকর্তা']],
  ['taxOfficeAddress', ['Tax office address', 'কর অফিসের ঠিকানা']],
  ['taxOfficePhone', ['Tax office phone', 'কর অফিসের ফোন']],
];

const sensitiveFields = new Set<RegistrationField>([
  'tin',
  'previousTin',
  'mobileNumber',
  'emailAddress',
  'taxOfficePhone',
]);

/** Match Taxpayer's reviewed-source mask contract: no suffix digits or private email domain. */
export function maskOfficeProfileValue(input: string, kind: 'tin' | 'phone' | 'email' = 'tin'): string {
  const value = input.trim();
  if (!value) return '—';
  if (kind === 'email') {
    const at = value.indexOf('@');
    if (at < 1) return '****';
    const local = value.slice(0, at);
    return local.slice(0, 2) + '*'.repeat(Math.max(3, local.length - 2)) + '@****.***';
  }
  const digitCount = value.match(/[0-9]/g)?.length ?? 0;
  const visibleDigits = digitCount > 3 ? 3 : 0;
  let seen = 0;
  return [...value]
    .map((char) => {
      if (!/[0-9]/.test(char)) return char;
      seen++;
      return seen <= visibleDigits ? char : '*';
    })
    .join('');
}

function sensitiveKind(field: RegistrationField, value: string): 'tin' | 'phone' | 'email' | null {
  if ((field === 'tin' || field === 'previousTin') && (value.match(/[0-9]/g)?.length ?? 0) >= 8) return 'tin';
  if ((field === 'mobileNumber' || field === 'taxOfficePhone') && (value.match(/[0-9]/g)?.length ?? 0) >= 6) return 'phone';
  if (field === 'emailAddress' && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value)) return 'email';
  return null;
}

function initialsFromName(name: string | null): string {
  const clean = (name ?? '').trim();
  if (!clean) return 'TP';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function ProtectedOfficeValue({
  raw,
  label,
  language,
  kind,
  resetScope,
}: {
  raw: string;
  label: string;
  language: Language;
  kind: 'tin' | 'phone' | 'email';
  resetScope: string;
}) {
  const [revealed, setRevealed] = useState(false);
  const [copied, setCopied] = useState(false);
  const bn = language === 'bn';

  useEffect(() => {
    setRevealed(false);
    setCopied(false);
  }, [resetScope, raw]);

  return (
    <span className="office-profile__protected">
      <span className="office-profile__protected-value" data-masked={!revealed}>
        {revealed ? raw : maskOfficeProfileValue(raw, kind)}
      </span>
      <span className="office-profile__protected-actions">
        <button
          type="button"
          aria-label={(revealed ? (bn ? 'লুকান ' : 'Hide ') : (bn ? 'দেখুন ' : 'Reveal ')) + label}
          aria-pressed={revealed}
          title={revealed ? (bn ? 'লুকান' : 'Hide') : (bn ? 'দেখুন' : 'Reveal')}
          className="table-card__toolbar-btn office-profile__icon-btn"
          onClick={() => {
            setRevealed((value) => !value);
            setCopied(false);
          }}
        >
          {revealed ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
        </button>
        <button
          type="button"
          aria-label={(bn ? 'কপি করুন ' : 'Copy ') + label}
          title={bn ? 'কপি করুন' : 'Copy'}
          className="table-card__toolbar-btn office-profile__icon-btn"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(raw);
              setCopied(true);
            } catch {
              setCopied(false);
            }
          }}
        >
          {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
        </button>
        {copied && (
          <span role="status" className="office-profile__copied-note">
            {bn ? 'কপি হয়েছে' : 'Copied'}
          </span>
        )}
      </span>
    </span>
  );
}

export function OfficeTaxpayerRegistrationDetails({
  record,
  language,
}: {
  record: TaxpayerRegistrationProfile;
  language: Language;
}) {
  const bn = language === 'bn';
  const tr = (value: Label) => value[bn ? 1 : 0];
  const resetScope = `${record.accountId}:${record.tin}:${record.revision}`;
  const fieldValue = (field: RegistrationField) => record.profile[field]?.trim() || null;

  const renderValue = (field: RegistrationField, label: Label) => {
    const raw = fieldValue(field);
    if (raw === null) {
      return <span className="office-profile__unavailable">{bn ? 'পাওয়া যায়নি' : 'Not available'}</span>;
    }
    const kind = sensitiveFields.has(field) ? sensitiveKind(field, raw) : null;
    if (kind) {
      return (
        <ProtectedOfficeValue
          key={`${resetScope}:${field}:${raw}`}
          raw={raw}
          label={tr(label)}
          language={language}
          kind={kind}
          resetScope={resetScope}
        />
      );
    }
    return raw;
  };

  const renderFieldList = (fields: readonly Field[], listClassName: string) => (
    <dl className={listClassName}>
      {fields.map(([field, label]) => (
        <div key={field} className="office-profile__field-item" data-registration-field={field}>
          <dt className="office-profile__field-label">{tr(label)}</dt>
          <dd className="office-profile__field-value">{renderValue(field, label)}</dd>
        </div>
      ))}
    </dl>
  );

  const taxpayerName = fieldValue('taxpayerName');
  const isVerifiedSource = record.profile.source === 'NBR_TIN' || record.profile.source === 'REVIEWED_CERTIFICATE';

  return (
    <div
      className="office-profile"
      data-testid="office-taxpayer-registration-profile"
      aria-label={tr(['Taxpayer information', 'করদাতার তথ্য'])}
    >
      {/* Band A: Full-width identity & account card (3 sections) */}
      <section
        className="card payment-module__card office-profile__hero"
        aria-label={tr(['Taxpayer profile', 'করদাতার প্রোফাইল'])}
        data-testid="office-profile-band-a"
      >
        {/* Top section: Avatar, Account identifier, Taxpayer name */}
        <div className="office-profile__hero-top">
          <div className="office-profile__avatar" aria-hidden="true">
            {initialsFromName(taxpayerName)}
          </div>
          <div className="office-profile__identity-block">
            <div className="office-profile__identity-meta">
              {record.accountId && (
                <span className="office-profile__account-id">
                  {tr(['Account ID', 'অ্যাকাউন্ট আইডি'])}: {record.accountId}
                </span>
              )}
              <span
                className={`office-profile__source-tag ${
                  isVerifiedSource ? 'office-profile__source-tag--verified' : 'office-profile__source-tag--unverified'
                }`}
              >
                {isVerifiedSource
                  ? tr(['Verified registration source', 'যাচাইকৃত নিবন্ধন উৎস'])
                  : tr(['Registration record unavailable', 'পূর্ণ নিবন্ধন রেকর্ড অনুপলব্ধ'])}
              </span>
            </div>
            <dl className="office-profile__name-dl">
              <div data-registration-field="taxpayerName" className="office-profile__name-row">
                <dt className="office-profile__field-label">{tr(['Name', 'নাম'])}</dt>
                <dd className="office-profile__hero-name">{renderValue('taxpayerName', ['Name', 'নাম'])}</dd>
              </div>
            </dl>
          </div>
        </div>

        {/* Middle section: TIN with authorized reveal and copy actions */}
        <div className="office-profile__hero-tin">
          <dl className="office-profile__tin-dl">
            <div data-registration-field="tin" className="office-profile__tin-row">
              <dt className="office-profile__field-label">{tr(['TIN', 'টিআইএন'])}</dt>
              <dd className="office-profile__tin-value">{renderValue('tin', ['TIN', 'টিআইএন'])}</dd>
            </div>
          </dl>
        </div>

        {/* Bottom section: 6-column summary strip with subtle vertical dividers */}
        <div className="office-profile__hero-bottom">
          {renderFieldList(summaryStripFields, 'office-profile__summary-grid')}
        </div>
      </section>

      {/* Band B: Two side-by-side cards — Personal Information & Contact and Addresses */}
      <div className="office-profile__two-col" data-testid="office-profile-band-b">
        <section className="card payment-module__card office-profile__section">
          <h3 className="office-profile__section-title">
            {tr(['Personal information', 'ব্যক্তিগত তথ্য'])}
          </h3>
          {renderFieldList(personalFields, 'office-profile__detail-list')}
        </section>

        <section className="card payment-module__card office-profile__section">
          <h3 className="office-profile__section-title">
            {tr(['Contact and addresses', 'যোগাযোগ ও ঠিকানা'])}
          </h3>
          {renderFieldList(contactAddressFields, 'office-profile__detail-list')}
        </section>
      </div>

      {/* Band C: Full-width Certificate Details card */}
      <section
        className="card payment-module__card office-profile__section"
        data-testid="office-profile-band-c"
      >
        <h3 className="office-profile__section-title">
          {tr(['Certificate details', 'সনদের তথ্য'])}
        </h3>
        {renderFieldList(certificateFields, 'office-profile__certificate-grid')}
      </section>
    </div>
  );
}
