import { formatLocalizedDateTime, formatLocalizedNumber } from '../../utils/localeFormatting';
import type { ColDef, FilterDef, MobileCardMapping, TableRow } from '../modulePageUtils';
import { maskOverviewTin, overviewHeadLabel, overviewLines, recordedService, safeOverviewName } from './officePaymentReferenceModel';
import { resolveTaxpayerPayerRole, type TaxpayerIdentityScope } from './officeTaxpayerDashboardModel';
import { localizedServiceName } from './officeTaxpayer360Tables';
import { getOfficePaymentItems, officeMoney } from './officeTransactionDetails';
import type { StoryPayment } from './story1OfficeApi';
import { verifiedGiftDetails } from './story1PaymentPresentation';

export type OfficeBeneficiaryDirectoryRow = {
  id: string;
  paymentId: string;
  taxpayerTin: string;
  taxpayerName: string;
  allocation: string;
  assessmentYear: string;
  amountMinor: number;
  paymentDate: string;
};

const validTin = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{12,13}$/.test(value);

const cleanText = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : '';

function taxpayerNameFromItem(value: string, tin: string): string {
  const normalized = value.trim();
  const suffix = ' · ' + tin;
  if (normalized === 'TIN ' + tin) return '—';
  return normalized.endsWith(suffix) ? normalized.slice(0, -suffix.length).trim() || '—' : normalized || '—';
}

/**
 * Office beneficiary rows come only from the guarded payment SQL projection.
 * A saved list, tag, or address-book row cannot create a directory entry.
 */
export function buildOfficeBeneficiaryDirectoryRows(
  payments: readonly StoryPayment[],
  taxpayerTin: string,
  assessmentYear = 'all',
): OfficeBeneficiaryDirectoryRow[] {
  if (!validTin(taxpayerTin)) return [];
  const rows: OfficeBeneficiaryDirectoryRow[] = [];
  for (const payment of payments) {
    if (payment.status !== 'SIMULATED_SUCCESS') continue;
    for (const [index, item] of getOfficePaymentItems(payment, { taxpayerTin, assessmentYear }).entries()) {
      if (!validTin(item.taxpayerTin)) continue;
      const service = item.service.trim();
      const economicCode = item.economicCode?.trim();
      rows.push({
        id: payment.id + ':' + index,
        paymentId: payment.id,
        taxpayerTin: item.taxpayerTin,
        taxpayerName: taxpayerNameFromItem(item.taxpayer, item.taxpayerTin),
        allocation: economicCode ? service + ' · ' + economicCode : service,
        assessmentYear: item.assessmentYear.trim() || '—',
        amountMinor: item.amountMinor,
        paymentDate: payment.createdAt,
      });
    }
  }
  return rows.sort((left, right) => {
    const leftDate = Date.parse(left.paymentDate);
    const rightDate = Date.parse(right.paymentDate);
    return (Number.isFinite(rightDate) ? rightDate : -Infinity) -
      (Number.isFinite(leftDate) ? leftDate : -Infinity) || left.id.localeCompare(right.id);
  });
}

const GIFT_TAG_LABELS: Record<string, [string, string]> = {
  clients: ['Clients', 'ক্লায়েন্ট'],
  friends_family: ['Friends & family members', 'বন্ধু ও পরিবারের সদস্য'],
  others: ['Others', 'অন্যান্য'],
};

const GIFT_RELATIONSHIP_LABELS: Record<string, [string, string]> = {
  father: ['Father', 'বাবা'],
  mother: ['Mother', 'মা'],
  siblings: ['Siblings', 'ভাইবোন'],
  son: ['Son', 'ছেলে'],
  daughter: ['Daughter', 'মেয়ে'],
  spouse: ['Spouse', 'স্বামী/স্ত্রী'],
  friends: ['Friends', 'বন্ধু'],
};

function formatGiftTag(tag: string | null | undefined, bn: boolean): string {
  const key = cleanText(tag).toLowerCase();
  if (!key) return '';
  return GIFT_TAG_LABELS[key]?.[bn ? 1 : 0] ?? cleanText(tag);
}

function formatGiftRelationship(
  relationship: string | null | undefined,
  otherLabel: string | null | undefined,
  bn: boolean,
): string {
  const relKey = cleanText(relationship).toLowerCase();
  if (relKey && GIFT_RELATIONSHIP_LABELS[relKey]) {
    return GIFT_RELATIONSHIP_LABELS[relKey][bn ? 1 : 0];
  }
  if (cleanText(relationship)) return cleanText(relationship);
  if (cleanText(otherLabel)) return cleanText(otherLabel);
  return '';
}

export type Taxpayer360BeneficiariesProjection = {
  columns: ColDef[];
  rows: TableRow[];
  filters: FilterDef[];
  mobileMapping: MobileCardMapping;
};

export const TAXPAYER_360_BENEFICIARIES_MOBILE_MAPPING: MobileCardMapping = {
  primary: 'beneficiary',
  identifier: 'masked_tin',
  meta: ['relationship', 'associated_payments', 'allocation_info'],
  date: 'latest_payment_date',
  amount: 'amount',
};

export function buildTaxpayer360BeneficiaryColumns(language: 'en' | 'bn'): ColDef[] {
  const bn = language === 'bn';
  const lbl = (en: string, be: string) => (bn ? be : en);
  return [
    { type: 'col', col: { key: 'beneficiary', label: lbl('Beneficiary', 'সুবিধাভোগী'), truncate: 'none' } },
    { type: 'col', col: { key: 'relationship', label: lbl('Relationship', 'সম্পর্ক'), truncate: 'none' } },
    { type: 'col', col: { key: 'tags', label: lbl('Tags', 'ট্যাগ'), truncate: 'none' } },
    { type: 'col', col: { key: 'groups', label: lbl('Groups', 'গ্রুপ'), truncate: 'none' } },
    { type: 'col', col: { key: 'associated_payments', label: lbl('Associated Payments', 'সংশ্লিষ্ট পেমেন্ট'), truncate: 'none' } },
    { type: 'col', col: { key: 'allocation_info', label: lbl('Allocation Info', 'বরাদ্দের তথ্য'), truncate: 'none' } },
    { type: 'col', col: { key: 'amount', label: lbl('Allocated Amount (৳)', 'বরাদ্দকৃত পরিমাণ (৳)'), align: 'right', truncate: 'none' } },
  ];
}

type BeneficiaryGroupAccumulator = {
  tin: string;
  names: Set<string>;
  relationships: Set<string>;
  tags: Set<string>;
  paymentIds: Set<string>;
  paymentRefs: Set<string>;
  paymentBreakdown: string[];
  services: Set<string>;
  heads: Set<string>;
  years: Set<string>;
  allocatedMinor: number;
  hasTaxAllocation: boolean;
  latestDateMs: number;
  latestDateIso: string;
};

/**
 * Consolidate authorized beneficiary records per beneficiary TIN for Taxpayer 360.
 * Never reads saved TaxPay address-book tables (taxpay_beneficiary_lists / taxpay_beneficiaries)
 * and fails closed without a verified canonical ledger TIN.
 */
export function buildTaxpayer360BeneficiaryProjection(
  payments: readonly StoryPayment[],
  scope: TaxpayerIdentityScope,
  accountTinMap: ReadonlyMap<string, string> | undefined,
  language: 'en' | 'bn',
): Taxpayer360BeneficiariesProjection {
  const bn = language === 'bn';
  const tr = (en: string, be: string) => (bn ? be : en);
  const columns = buildTaxpayer360BeneficiaryColumns(language);
  const mobileMapping = TAXPAYER_360_BENEFICIARIES_MOBILE_MAPPING;

  if (!validTin(scope.verifiedTin)) {
    return { columns, rows: [], filters: [], mobileMapping };
  }

  const tins = new Set<string>([scope.verifiedTin]);
  if (validTin(scope.tin)) tins.add(scope.tin);

  const linesByPayment = new Map<string, ReturnType<typeof overviewLines>>();
  for (const line of overviewLines(payments)) {
    const bucket = linesByPayment.get(line.parent.id) ?? [];
    bucket.push(line);
    linesByPayment.set(line.parent.id, bucket);
  }

  const groups = new Map<string, BeneficiaryGroupAccumulator>();
  const ensureGroup = (tin: string): BeneficiaryGroupAccumulator => {
    const existing = groups.get(tin);
    if (existing) return existing;
    const created: BeneficiaryGroupAccumulator = {
      tin,
      names: new Set(),
      relationships: new Set(),
      tags: new Set(),
      paymentIds: new Set(),
      paymentRefs: new Set(),
      paymentBreakdown: [],
      services: new Set(),
      heads: new Set(),
      years: new Set(),
      allocatedMinor: 0,
      hasTaxAllocation: false,
      latestDateMs: -Infinity,
      latestDateIso: '',
    };
    groups.set(tin, created);
    return created;
  };

  const trackPaymentTiming = (group: BeneficiaryGroupAccumulator, payment: StoryPayment) => {
    const ms = Date.parse(payment.createdAt);
    if (Number.isFinite(ms) && ms >= group.latestDateMs) {
      group.latestDateMs = ms;
      group.latestDateIso = payment.createdAt;
    }
  };

  for (const payment of payments) {
    if (payment.status !== 'SIMULATED_SUCCESS') continue;
    const { isPayer } = resolveTaxpayerPayerRole(payment, scope, accountTinMap);
    const gift = payment.service === 'GIFT_TAX' ? verifiedGiftDetails(payment) : null;

    if (gift && tins.has(gift.donor.tin) && !tins.has(gift.donee.tin)) {
      const group = ensureGroup(gift.donee.tin);
      const safeName = safeOverviewName(gift.donee.name);
      if (safeName && safeName !== '—') group.names.add(safeName);
      const rel = formatGiftRelationship(gift.donee.relationship, gift.donee.otherLabel, bn);
      if (rel) group.relationships.add(rel);
      const tag = formatGiftTag(gift.donee.tag, bn);
      if (tag) group.tags.add(tag);
      group.paymentIds.add(payment.id);
      const ref = cleanText(payment.details?.receiptReference) || cleanText(payment.certificateReference) || payment.id;
      group.paymentRefs.add(ref);
      group.services.add('GIFT_TAX');
      group.heads.add(tr('Gift Tax (donee record)', 'দানকর (গ্রহীতা রেকর্ড)'));
      const ay = cleanText(payment.details?.assessmentYear);
      if (ay) group.years.add(ay.replace(/–/g, '-'));
      group.paymentBreakdown.push(
        `${ref} · ${tr('Gift Tax', 'দানকর')} (${tr('Gift value', 'দানের পরিমাণ')}: ${officeMoney(gift.giftAmountMinor, language)})`,
      );
      trackPaymentTiming(group, payment);
      continue;
    }

    if (!isPayer) continue;

    const items = getOfficePaymentItems(payment);
    const parentLines = linesByPayment.get(payment.id) ?? [];
    const serviceCode = recordedService(payment);
    const ref = cleanText(payment.details?.receiptReference) || cleanText(payment.certificateReference) || payment.id;

    for (const [index, item] of items.entries()) {
      if (!validTin(item.taxpayerTin) || tins.has(item.taxpayerTin)) continue;
      const group = ensureGroup(item.taxpayerTin);
      const cleanName = safeOverviewName(taxpayerNameFromItem(item.taxpayer, item.taxpayerTin));
      if (cleanName && cleanName !== '—') group.names.add(cleanName);
      group.paymentIds.add(payment.id);
      group.paymentRefs.add(ref);
      group.services.add(serviceCode);

      const matchedLine = parentLines[index];
      const headText = matchedLine
        ? overviewHeadLabel(matchedLine, language)
        : (item.economicCode ? `${item.economicCode} · ${item.service}` : item.service);
      group.heads.add(headText);

      const ay = cleanText(item.assessmentYear);
      if (ay && ay !== '—') group.years.add(ay.replace(/–/g, '-'));

      group.allocatedMinor += item.amountMinor;
      group.hasTaxAllocation = true;
      group.paymentBreakdown.push(
        `${ref} · ${headText}${ay && ay !== '—' ? ` · AY ${ay}` : ''} · ${officeMoney(item.amountMinor, language)}`,
      );
      trackPaymentTiming(group, payment);
    }
  }

  const privateLabel = tr('Not available (private)', 'অপ্রাপ্য (ব্যক্তিগত)');
  const unrecordedLabel = tr('Not recorded', 'নথিভুক্ত নয়');
  const rows: TableRow[] = [];

  const relationshipOptions = new Set<string>();
  const serviceOptions = new Set<string>();
  const yearOptions = new Set<string>();

  for (const group of groups.values()) {
    const maskedTin = maskOverviewTin(group.tin);
    const name = [...group.names][0] || unrecordedLabel;
    const beneficiaryCell = `${name}\nTIN ${maskedTin}`;
    const relationship = group.relationships.size ? [...group.relationships].join(', ') : privateLabel;
    const tags = group.tags.size ? [...group.tags].join(', ') : privateLabel;
    const groupsText = privateLabel;

    relationshipOptions.add(relationship);
    for (const s of group.services) serviceOptions.add(s);
    for (const y of group.years) yearOptions.add(y);

    const refsList = [...group.paymentRefs];
    const refsPreview = refsList.length > 2
      ? `${refsList.slice(0, 2).join(', ')} (+${formatLocalizedNumber(refsList.length - 2, language)})`
      : refsList.join(', ');
    const paymentCount = group.paymentIds.size;
    const countLabel = formatLocalizedNumber(paymentCount, language) + ' ' +
      (paymentCount === 1 ? tr('payment', 'টি পেমেন্ট') : tr('payments', 'টি পেমেন্ট'));
    const associatedPaymentsCell = `${countLabel}\n${refsPreview}`;

    const headsList = [...group.heads];
    const headsPreview = headsList.length > 2
      ? `${headsList.slice(0, 2).join(', ')} (+${formatLocalizedNumber(headsList.length - 2, language)})`
      : headsList.join(', ');
    const yearsList = [...group.years].sort();
    const ayText = yearsList.length
      ? `${tr('AY', 'করবর্ষ')} ${yearsList.join(', ')}`
      : `${tr('AY', 'করবর্ষ')}: ${unrecordedLabel}`;
    const allocationInfoCell = `${headsPreview}\n${ayText}`;

    const amountStr = group.hasTaxAllocation ? officeMoney(group.allocatedMinor, language) : '—';
    const latestDateFormatted = group.latestDateIso
      ? formatLocalizedDateTime(group.latestDateIso, language, 'Asia/Dhaka')
      : '—';

    rows.push({
      key: 'beneficiary:' + group.tin,
      beneficiary: beneficiaryCell,
      beneficiary_name: name,
      masked_tin: maskedTin,
      relationship,
      tags,
      groups: groupsText,
      associated_payments: associatedPaymentsCell,
      allocation_info: allocationInfoCell,
      amount: amountStr,
      sort_amount: group.hasTaxAllocation ? group.allocatedMinor : null,
      sort_date: Number.isFinite(group.latestDateMs) ? group.latestDateMs : null,
      // Filter & drawer metadata
      assessment_year: yearsList.join(', ') || '—',
      associated_payments_count: countLabel,
      latest_payment_date: latestDateFormatted,
      payment_references: group.paymentBreakdown.join(' | '),
      privacy_notice: tr(
        'Derived only from reconciled SQL payment allocations. Saved contact lists, groups, and private tags require taxpay_portal_admins authorization and remain private.',
        'শুধু মিলানো SQL পেমেন্ট বরাদ্দ থেকে সংকলিত। সংরক্ষিত যোগাযোগের তালিকা, গ্রুপ ও ব্যক্তিগত ট্যাগের জন্য taxpay_portal_admins অনুমোদন প্রয়োজন এবং তা ব্যক্তিগতই থাকে।',
      ),
      __filter_services: [...group.services].join('|'),
    });
  }

  rows.sort((a, b) => {
    const leftAmount = typeof a.sort_amount === 'number' ? a.sort_amount : -1;
    const rightAmount = typeof b.sort_amount === 'number' ? b.sort_amount : -1;
    if (rightAmount !== leftAmount) return rightAmount - leftAmount;
    return String(a.beneficiary_name ?? '').localeCompare(String(b.beneficiary_name ?? ''));
  });

  const sortedYears = [...yearOptions].sort().reverse();
  const sortedServices = [...serviceOptions].sort();
  const sortedRelationships = [...relationshipOptions].sort();

  const filters: FilterDef[] = [
    {
      key: 'assessment_year',
      label: tr('Assessment Year', 'করবর্ষ'),
      type: 'select',
      options: ['', ...sortedYears],
      useProvidedOptions: true,
      optionLabels: Object.fromEntries([['', tr('All', 'সব')], ...sortedYears.map(y => [y, y])]),
    },
    {
      key: 'service',
      label: tr('Tax Service', 'কর সেবা'),
      type: 'select',
      options: ['', ...sortedServices],
      useProvidedOptions: true,
      optionLabels: Object.fromEntries([
        ['', tr('All', 'সব')],
        ...sortedServices.map(s => [s, localizedServiceName(s, language)]),
      ]),
    },
    {
      key: 'relationship',
      label: tr('Relationship', 'সম্পর্ক'),
      type: 'select',
      options: ['', ...sortedRelationships],
      useProvidedOptions: true,
      optionLabels: Object.fromEntries([
        ['', tr('All', 'সব')],
        ...sortedRelationships.map(r => [r, r]),
      ]),
    },
  ];

  return { columns, rows, filters, mobileMapping };
}

