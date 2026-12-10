import type { StoryPayment } from './story1OfficeApi';
import {
  CORRECTION_ASSESSMENT_YEARS,
  CORRECTION_CIRCLE_MAX_LENGTH,
  CORRECTION_REASON_MAX_LENGTH,
  CORRECTION_REASON_MIN_LENGTH,
  SELECTABLE_CORRECTION_PAYMENT_HEADS,
  findCorrectionPaymentHead,
  formatCurrentPaymentHeadDisplay,
  normalizeAssessmentYearForComparison,
  normalizeTextForComparison,
} from './officeCorrectionCatalogue';
import { officeMoney } from './officeTransactionDetails';
import { maskOverviewTin } from './officePaymentReferenceModel';
import { localizedServiceName } from './officeTaxpayer360Tables';
import { demoTinFor, verifiedGiftDetails } from './story1PaymentPresentation';

export const CORRECTION_REASON_MAX_UTF8_BYTES = 4000;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIN_PATTERN = /^\d{12,13}$/;

const cleanString = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : '';

// Resolve recorded jurisdiction with the same identity/array rules as
// payment_sync.recorded_allocation_jurisdiction. This is read-only data mapping,
// never an authorization check or a lookup of today's taxpayer profile.
type JsonRecord = Record<string, unknown>;
const jsonRecord = (v:unknown):JsonRecord|null =>
  v!==null&&typeof v==='object'&&!Array.isArray(v)?v as JsonRecord:null;
const own = (v:JsonRecord,k:string)=>Object.prototype.hasOwnProperty.call(v,k);
const recordedText = (v:unknown):string|null =>
  typeof v==='string'&&v.trim()&&v.trim()!=='—'?v.trim():null;
type JurisdictionKey = 'taxZone'|'taxRange'|'taxCircle';

function recordedSingleRecipient(d:JsonRecord,s:JsonRecord):JsonRecord|null {
  const row=jsonRecord(d.recipientIdentitySnapshot),printed=jsonRecord(s.recipientIdentitySnapshot);
  const fields=['version','taxpayerTin','taxpayerName','jurisdictionSource','taxZone','taxRange','taxCircle'];
  if(!row||!printed||row.version!==1||typeof row.taxpayerTin!=='string'||!TIN_PATTERN.test(row.taxpayerTin)||
     typeof row.taxpayerName!=='string'||!row.taxpayerName.trim()||row.taxpayerName.trim()!==row.taxpayerName||
     row.taxpayerName.length>256||Object.keys(row).some(k=>!fields.includes(k))||
     Object.keys(printed).length!==Object.keys(row).length||fields.some(k=>printed[k]!==row[k])||
     own(d,'allocations')||own(d,'jurisdictionContractVersion')||d.combinedPayment===true||own(s,'allocationItems')||
     typeof s.paymentCategory!=='string'||!s.paymentCategory||s.paymentCategory==='TRAVEL_TAX'||
     !Array.isArray(d.lines)||!d.lines.length||!Array.isArray(s.items)||!s.items.length)return null;
  for(const k of ['taxpayerTin','taxpayerName'])if(d[k]!==row[k]||s[k]!==row[k])return null;
  if(row.jurisdictionSource!=='DEMO_FIXTURE'&&row.jurisdictionSource!=='UNAVAILABLE')return null;
  for(const k of ['taxZone','taxRange','taxCircle']){
    let expected:unknown;
    if(row.jurisdictionSource==='UNAVAILABLE'){
      if(own(row,k))return null;
      expected=k==='taxRange'?undefined:'—';
    }else{
      const val=recordedText(row[k]);
      if(!val||row[k]!==val||val.length>256||val.includes(','))return null;
      expected=val;
    }
    if(d[k]!==expected||s[k]!==expected)return null;
  }
  if(d.lines.some(line=>{const x=jsonRecord(line);return !x||(own(x,'taxpayerTin')&&x.taxpayerTin!==row.taxpayerTin);}))return null;
  return row;
}

export function recordedOfficeAllocationJurisdiction(raw:unknown,index:number|null,key:JurisdictionKey):string|null {
  const d=jsonRecord(raw);if(!d)return null;
  const s=jsonRecord(own(d,'receiptSnapshot')?d.receiptSnapshot:{});if(!s)return null;
  const aa=own(d,'allocations')?d.allocations:[],ss=own(s,'allocationItems')?s.allocationItems:[],
    ll=own(d,'lines')?d.lines:[],ii=own(s,'items')?s.items:[];
  if(!Array.isArray(aa)||!Array.isArray(ss)||!Array.isArray(ll)||!Array.isArray(ii))return null;
  const n=Math.max(aa.length,ss.length,ll.length,ii.length);
  if(own(d,'recipientIdentitySnapshot')||own(s,'recipientIdentitySnapshot')){
    const single=recordedSingleRecipient(d,s);
    return single&&(index===null||(Number.isInteger(index)&&index>=0&&index<n))?recordedText(single[key]):null;
  }
  let tin:string|null=null;
  if(aa.length){
    if(index===null||!Number.isInteger(index)||index<0||index>=aa.length)return null;
    const a=jsonRecord(aa[index]);if(!a)return null;
    const aid=recordedText(a.allocationId);
    tin=recordedText(a.taxpayerTin);
    if(!tin||!TIN_PATTERN.test(tin)||aid&&aa.filter(x=>jsonRecord(x)?.allocationId===aid).length!==1)return null;
    let sa:JsonRecord|null=null;
    if(ss.length){
      if(ss.length!==aa.length)return null;
      sa=jsonRecord(ss[index]);
      if(!sa||aid&&sa.allocationId!==aid||
         recordedText(sa.taxpayerTin)&&sa.taxpayerTin!==tin||
         aid&&ss.filter(x=>jsonRecord(x)?.allocationId===aid).length!==1)return null;
    }
    if(a.jurisdictionSource==='UNAVAILABLE'||sa?.jurisdictionSource==='UNAVAILABLE'||
       own(a,key)&&typeof a[key]!=='string'||sa&&own(sa,key)&&typeof sa[key]!=='string')return null;
    const av=recordedText(a[key]),sv=recordedText(sa?.[key]);
    if(av&&sv&&av!==sv)return null;
    if(av)return av;
    if(sv&&aid&&sa?.taxpayerTin===tin)return sv;
    if(n!==1)return null;
  }else if(ss.length){
    if(index===null||!Number.isInteger(index)||index<0||index>=ss.length)return null;
    const sa=jsonRecord(ss[index]);if(!sa)return null;
    tin=recordedText(sa.taxpayerTin);const aid=recordedText(sa.allocationId);
    if(!tin||!TIN_PATTERN.test(tin)||aid&&ss.filter(x=>jsonRecord(x)?.allocationId===aid).length!==1||
       sa.jurisdictionSource==='UNAVAILABLE'||own(sa,key)&&typeof sa[key]!=='string')return null;
    const sv=recordedText(sa[key]);if(sv&&(n===1||aid))return sv;
    if(n!==1)return null;
  }else if(n>1||index!==null&&index!==0)return null;
  if(d.payerMode==='OTHER'||s.isRepresentativePayment===true)return null;
  const pt=recordedText(s.taxpayerTin),dt=recordedText(d.taxpayerTin),target=pt??dt;
  if(pt&&dt&&pt!==dt||!target||!TIN_PATTERN.test(target)||tin&&tin!==target)return null;
  if((recordedText(d.payerTin)??recordedText(s.payerTin)??target)!==target)return null;
  const pv=recordedText(s[key]),dv=recordedText(d[key]);
  return pv&&dv&&pv!==dv?null:pv??dv;
}

const isValidPositiveMinor = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0;

const amountMinorFromSource = (minorValue: unknown, takaValue: unknown): number | null => {
  let direct: number | null = null;
  if (minorValue !== undefined) {
    if (typeof minorValue !== 'number' || !Number.isSafeInteger(minorValue) || minorValue <= 0) return null;
    direct = minorValue;
  }
  let converted: number | null = null;
  if (takaValue !== undefined) {
    if (typeof takaValue !== 'number' || !Number.isFinite(takaValue) || takaValue <= 0) return null;
    converted = Math.round(takaValue * 100);
    if (!Number.isSafeInteger(converted) || Math.abs(converted / 100 - takaValue) > 1e-7 || converted <= 0) return null;
  }
  if (direct !== null && converted !== null && direct !== converted) return null;
  return direct ?? converted;
};

export function utf8ByteLength(value: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(value).length;
  }
  // Safe fallback for environments without TextEncoder
  let bytes = 0;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff) {
      bytes += 4;
      i += 1;
    } else bytes += 3;
  }
  return bytes;
}

export type CorrectionTaxpayerScope = Readonly<{
  /** Verified / scoped 12–13 digit TINs permitted for the active Taxpayer 360 context. */
  tins: readonly string[];
}>;

export type PaymentAllocationTarget = Readonly<{
  /** Stable selection key (`id:<allocationId>` when present, otherwise `idx:<allocationIndex>`, or `parent`). */
  key: string;
  allocationId: string | null;
  allocationIndex: number | null;
  isParentOnly: boolean;
  /** Strictly verified 12–13 digit taxpayer TIN; never defaulted to User1, payer, mock, or officer. */
  taxpayerTin: string | null;
  taxpayerName: string | null;
  assessmentYear: string | null;
  circle: string | null;
  paymentHeadId: number | null;
  paymentHeadCode: string | null;
  paymentHeadName: string | null;
  serviceCode: string | null;
  amountMinor: number;
  label: string;
}>;

export type PaymentAllocationResolution = Readonly<{
  integrity: 'OK' | 'CONFLICT';
  conflictReason: string | null;
  mode: 'ALLOCATIONS' | 'PARENT_ONLY';
  allocations: readonly PaymentAllocationTarget[];
  /** True only when more than one eligible allocation exists and officer must explicitly choose one. */
  selectionRequired: boolean;
}>;

export type EligibleCorrectionPayment = Readonly<{
  sourcePaymentId: string;
  /** Canonical display/submission reference (prefers receipt/challan reference over raw UUID). */
  originalReference: string;
  receiptReference: string | null;
  serviceCode: string;
  serviceLabel: string;
  amountMinor: number;
  amountFormatted: string;
  assessmentYearSummary: string | null;
  isSimulated: boolean;
  createdAt: string;
  /** Human-readable selector label: reference, payment description, amount, assessment year. */
  selectorLabel: string;
  /** Secondary line shown in searchable selector dropdown. */
  selectorSecondary: string;
  /** Search tokens covering reference, challan, UUID, service, and taxpayer TINs. */
  searchTerms: string;
  resolution: PaymentAllocationResolution;
}>;

export type TypedCorrectionFormState = Readonly<{
  paymentId: string;
  allocationKey: string;
  proposedAssessmentYear: string;
  proposedCircle: string;
  proposedPaymentHeadCode: string;
  reason: string;
}>;

export const INITIAL_TYPED_CORRECTION_FORM: TypedCorrectionFormState = {
  paymentId: '',
  allocationKey: '',
  proposedAssessmentYear: '',
  proposedCircle: '',
  proposedPaymentHeadCode: '',
  reason: '',
};

export type ResolvedCorrectionContext = Readonly<{
  payment: EligibleCorrectionPayment | null;
  allocation: PaymentAllocationTarget | null;
  isPendingAllocation: boolean;
  isParentOnly: boolean;
  hasConflict: boolean;
  conflictReason: string | null;
  selectionRequired: boolean;
  proposalsEnabled: boolean;
  isSimulated: boolean;
  rawTaxpayerTin: string | null;
  taxpayerTinDisplay: string;
  taxpayerTinAvailable: boolean;
  currentAssessmentYearRaw: string | null;
  currentAssessmentYearDisplay: string;
  currentCircleRaw: string | null;
  currentCircleDisplay: string;
  currentPaymentHeadCodeRaw: string | null;
  currentPaymentHeadDisplay: string;
}>;

export type TypedCorrectionFieldName =
  | 'payment'
  | 'allocation'
  | 'taxpayerTin'
  | 'proposedAssessmentYear'
  | 'proposedCircle'
  | 'proposedPaymentHeadCode'
  | 'changes'
  | 'reason';

export type TypedCorrectionValidationResult = Readonly<{
  valid: boolean;
  errors: Partial<Record<TypedCorrectionFieldName, string>>;
  firstErrorField: TypedCorrectionFieldName | null;
  hasGenuineChange: boolean;
  changedFields: Readonly<{
    assessmentYear: boolean;
    circle: boolean;
    paymentHead: boolean;
  }>;
  reasonTrimmedLength: number;
  reasonUtf8Bytes: number;
}>;

export type TypedCorrectionPayload = Readonly<{
  paymentId: string;
  sourcePaymentId: string;
  originalReference: string;
  taxpayerTin: string;
  allocationId: string | null;
  allocationIndex: number | null;
  currentAssessmentYear: string | null;
  proposedAssessmentYear: string | null;
  currentCircle: string | null;
  proposedCircle: string | null;
  currentPaymentHeadCode: string | null;
  proposedPaymentHeadCode: string | null;
  changedFields: Readonly<{
    assessmentYear: boolean;
    circle: boolean;
    paymentHead: boolean;
  }>;
  reason: string;
  idempotencyKey: string;
}>;

export function canonicalPaymentReference(payment: StoryPayment): string {
  const d = payment.details;
  const receipt = cleanString(d?.receiptReference);
  if (receipt) return receipt;
  const challan = cleanString(d?.receiptSnapshot?.challanNo);
  if (challan) return challan;
  const snapReceipt = cleanString(d?.receiptSnapshot?.receiptReference);
  if (snapReceipt) return snapReceipt;
  return payment.id;
}

export function isPaymentSimulated(payment: StoryPayment): boolean {
  return payment.status.toUpperCase().includes('SIMULATED');
}

function buildAllocationLabel(params: {
  taxpayerTin: string | null;
  taxpayerName: string | null;
  headDisplay: string | null;
  serviceCode: string | null;
  assessmentYear: string | null;
  amountMinor: number;
  language: 'en' | 'bn';
}): string {
  const tinMasked = params.taxpayerTin ? maskOverviewTin(params.taxpayerTin) : null;
  const identity = params.taxpayerName && tinMasked
    ? `${params.taxpayerName} (${tinMasked})`
    : tinMasked
      ? `e-TIN ${tinMasked}`
      : params.taxpayerName || (params.language === 'bn' ? 'করদাতা অনির্ধারিত' : 'Taxpayer unavailable');
  const head = params.headDisplay || (params.serviceCode ? localizedServiceName(params.serviceCode, params.language) : '');
  const parts = [
    identity,
    head,
    params.assessmentYear || (params.language === 'bn' ? 'তথ্য নেই' : 'Not recorded'),
    officeMoney(params.amountMinor, params.language),
  ].filter(Boolean);
  return parts.join(' · ');
}

/**
 * Resolve allocations for a connected SQL payment.
 * Fails closed (`integrity: 'CONFLICT'`) whenever source arrays disagree or amounts
 * do not reconcile — never infers attribution from array order alone.
 */
export function extractPaymentAllocations(
  payment: StoryPayment,
  language: 'en' | 'bn',
  scope?: CorrectionTaxpayerScope,
): PaymentAllocationResolution {
  if (!payment || !isValidPositiveMinor(payment.amountMinor)) {
    return {
      integrity: 'CONFLICT',
      conflictReason: 'Invalid payment amount',
      mode: 'PARENT_ONLY',
      allocations: [],
      selectionRequired: false,
    };
  }

  const d = payment.details ?? {};
  const detailsAny = d as NonNullable<StoryPayment['details']> & {
    allocationContractVersion?: number;
    receiptLines?: NonNullable<StoryPayment['details']>['lines'];
  };

  if (d.allocations !== undefined && !Array.isArray(d.allocations)) {
    return {
      integrity: 'CONFLICT',
      conflictReason: 'Malformed allocations payload',
      mode: 'ALLOCATIONS',
      allocations: [],
      selectionRequired: false,
    };
  }
  if (d.lines !== undefined && !Array.isArray(d.lines)) {
    return {
      integrity: 'CONFLICT',
      conflictReason: 'Malformed lines payload',
      mode: 'ALLOCATIONS',
      allocations: [],
      selectionRequired: false,
    };
  }

  const explicit = Array.isArray(d.allocations) ? d.allocations : [];
  const lines = Array.isArray(d.lines) ? d.lines : [];
  const receiptLines = Array.isArray(detailsAny.receiptLines) ? detailsAny.receiptLines : [];
  const snapAllocations = Array.isArray(d.receiptSnapshot?.allocationItems)
    ? d.receiptSnapshot.allocationItems
    : [];
  const circleFor=(index:number|null)=>recordedOfficeAllocationJurisdiction(d,index,'taxCircle');
  const scopeSet = scope ? new Set(scope.tins.filter(t => TIN_PATTERN.test(t))) : null;

  const filterByScope = (targets: PaymentAllocationTarget[]): PaymentAllocationResolution => {
    const scoped = scopeSet
      ? targets.filter(item => item.taxpayerTin !== null && scopeSet.has(item.taxpayerTin))
      : targets;
    return {
      integrity: 'OK',
      conflictReason: null,
      mode: scoped.length === 1 && scoped[0].isParentOnly ? 'PARENT_ONLY' : 'ALLOCATIONS',
      allocations: scoped,
      selectionRequired: scoped.length > 1,
    };
  };

  // Gift tax has a dedicated verified donor contract.
  if (payment.service === 'GIFT_TAX') {
    const gift = verifiedGiftDetails(payment);
    if (!gift) {
      return {
        integrity: 'CONFLICT',
        conflictReason: 'Unverified gift tax attribution',
        mode: 'PARENT_ONLY',
        allocations: [],
        selectionRequired: false,
      };
    }
    const ay = cleanString(d.assessmentYear) || null;
    const headCode = cleanString(d.economicCode) || null;
    const headDisplay = formatCurrentPaymentHeadDisplay({
      code: headCode,
      name: localizedServiceName('GIFT_TAX', language),
      language,
    });
    const target: PaymentAllocationTarget = {
      key: 'idx:0',
      allocationId: null,
      allocationIndex: 0,
      isParentOnly: false,
      taxpayerTin: gift.donor.tin,
      taxpayerName: gift.donor.name,
      assessmentYear: ay,
      circle: circleFor(0),
      paymentHeadId: null,
      paymentHeadCode: headCode,
      paymentHeadName: localizedServiceName('GIFT_TAX', language),
      serviceCode: 'GIFT_TAX',
      amountMinor: payment.amountMinor,
      label: buildAllocationLabel({
        taxpayerTin: gift.donor.tin,
        taxpayerName: gift.donor.name,
        headDisplay,
        serviceCode: 'GIFT_TAX',
        assessmentYear: ay,
        amountMinor: payment.amountMinor,
        language,
      }),
    };
    return filterByScope([target]);
  }

  // Case A: Explicit `details.allocations`
  if (explicit.length > 0) {
    const hasSyntheticLines = lines.some(l => typeof l?.beneficiary === 'string');

    // Cross-array integrity checks: fail closed if source arrays disagree.
    if (receiptLines.length > 0 && receiptLines.length !== explicit.length) {
      return {
        integrity: 'CONFLICT',
        conflictReason: 'Receipt lines count does not match allocations count',
        mode: 'ALLOCATIONS',
        allocations: [],
        selectionRequired: false,
      };
    }
    if (snapAllocations.length > 0 && snapAllocations.length !== explicit.length) {
      return {
        integrity: 'CONFLICT',
        conflictReason: 'Receipt snapshot allocations disagree with source allocations',
        mode: 'ALLOCATIONS',
        allocations: [],
        selectionRequired: false,
      };
    }
    if (hasSyntheticLines) {
      if (lines.length !== explicit.length || receiptLines.length !== explicit.length) {
        return {
          integrity: 'CONFLICT',
          conflictReason: 'Combined payment lines and allocations disagree',
          mode: 'ALLOCATIONS',
          allocations: [],
          selectionRequired: false,
        };
      }
    } else if (lines.length > 0) {
      // Non-synthetic lines must align with allocations (either exact positional headId match
      // or strictly fewer unique historical head summary lines matching the allocation's headId).
      if (lines.length > explicit.length) {
        return {
          integrity: 'CONFLICT',
          conflictReason: 'More payment lines than allocations',
          mode: 'ALLOCATIONS',
          allocations: [],
          selectionRequired: false,
        };
      }
      if (lines.some((line, idx) => !explicit[idx] || (line?.headId !== undefined && line.headId !== explicit[idx].headId))) {
        return {
          integrity: 'CONFLICT',
          conflictReason: 'Payment lines disagree with allocation head IDs',
          mode: 'ALLOCATIONS',
          allocations: [],
          selectionRequired: false,
        };
      }
    }

    let totalMinor = 0;
    const seenIds = new Set<string>();
    const targets: PaymentAllocationTarget[] = [];

    for (let index = 0; index < explicit.length; index++) {
      const alloc = explicit[index] as NonNullable<NonNullable<StoryPayment['details']>['allocations']>[number] & {
        allocationId?: string;
        taxCircle?: string;
        economicCode?: string;
        headNameEn?: string;
      };
      if (!alloc || typeof alloc !== 'object' || !isValidPositiveMinor(alloc.amountMinor)) {
        return {
          integrity: 'CONFLICT',
          conflictReason: 'Invalid allocation amount',
          mode: 'ALLOCATIONS',
          allocations: [],
          selectionRequired: false,
        };
      }
      if (typeof alloc.taxpayerTin !== 'string' || !TIN_PATTERN.test(alloc.taxpayerTin)) {
        return {
          integrity: 'CONFLICT',
          conflictReason: 'Allocation is missing a valid 12–13 digit taxpayer e-TIN',
          mode: 'ALLOCATIONS',
          allocations: [],
          selectionRequired: false,
        };
      }
      totalMinor += alloc.amountMinor;
      if (!Number.isSafeInteger(totalMinor)) {
        return {
          integrity: 'CONFLICT',
          conflictReason: 'Allocation total overflow',
          mode: 'ALLOCATIONS',
          allocations: [],
          selectionRequired: false,
        };
      }

      const snap = snapAllocations[index] as Record<string, unknown> | undefined;
      if (snap) {
        if (
          (snap.taxpayerTin !== undefined && snap.taxpayerTin !== alloc.taxpayerTin) ||
          (snap.amountMinor !== undefined && snap.amountMinor !== alloc.amountMinor) ||
          (snap.assessmentYear !== undefined && snap.assessmentYear !== alloc.assessmentYear)
        ) {
          return {
            integrity: 'CONFLICT',
            conflictReason: 'Receipt snapshot disagrees with allocation record',
            mode: 'ALLOCATIONS',
            allocations: [],
            selectionRequired: false,
          };
        }
      }

      const rawAllocId = cleanString(alloc.allocationId) || cleanString(snap?.allocationId) || null;
      if (rawAllocId) {
        if (seenIds.has(rawAllocId)) {
          return {
            integrity: 'CONFLICT',
            conflictReason: 'Duplicate allocation ID in source payment',
            mode: 'ALLOCATIONS',
            allocations: [],
            selectionRequired: false,
          };
        }
        seenIds.add(rawAllocId);
      }

      const rLine = receiptLines[index];
      const pLine = lines[index];

      if (hasSyntheticLines && pLine) {
        if (
          pLine.amountMinor !== alloc.amountMinor ||
          (pLine.taxpayerTin !== undefined && pLine.taxpayerTin !== alloc.taxpayerTin) ||
          (pLine.headId !== undefined && alloc.headId !== undefined && pLine.headId !== alloc.headId)
        ) {
          return {
            integrity: 'CONFLICT',
            conflictReason: 'Combined line disagrees with allocation record',
            mode: 'ALLOCATIONS',
            allocations: [],
            selectionRequired: false,
          };
        }
      }

      const headId = typeof alloc.headId === 'number' && Number.isSafeInteger(alloc.headId) && alloc.headId > 0
        ? alloc.headId
        : (typeof rLine?.headId === 'number' ? rLine.headId : typeof pLine?.headId === 'number' ? pLine.headId : null);

      const rawCode =
        cleanString(rLine?.economicCode) ||
        cleanString(pLine?.economicCode) ||
        cleanString(alloc.economicCode) ||
        cleanString(snap?.economicCode) ||
        null;

      const rawName =
        cleanString(rLine?.headNameEn) ||
        cleanString(pLine?.headNameEn) ||
        cleanString(alloc.headNameEn) ||
        cleanString(snap?.paymentServiceEn) ||
        null;

      const catalogueMatch = findCorrectionPaymentHead({ code: rawCode, headId });
      const resolvedCode = rawCode || catalogueMatch?.code || null;
      const headDisplay = formatCurrentPaymentHeadDisplay({
        code: resolvedCode,
        name: rawName,
        headId,
        language,
      });

      const ay = cleanString(alloc.assessmentYear) || cleanString(d.assessmentYear) || null;
      const circle = circleFor(index);
      const name = cleanString(alloc.taxpayerName) || null;
      const serviceCode = cleanString(alloc.serviceCode) || payment.service;

      targets.push({
        key: rawAllocId ? `id:${rawAllocId}` : `idx:${index}`,
        allocationId: rawAllocId,
        allocationIndex: index,
        isParentOnly: false,
        taxpayerTin: alloc.taxpayerTin,
        taxpayerName: name,
        assessmentYear: ay,
        circle,
        paymentHeadId: headId,
        paymentHeadCode: resolvedCode,
        paymentHeadName: rawName || catalogueMatch?.nameEn || null,
        serviceCode,
        amountMinor: alloc.amountMinor,
        label: buildAllocationLabel({
          taxpayerTin: alloc.taxpayerTin,
          taxpayerName: name,
          headDisplay,
          serviceCode,
          assessmentYear: ay,
          amountMinor: alloc.amountMinor,
          language,
        }),
      });
    }

    if (totalMinor !== payment.amountMinor) {
      return {
        integrity: 'CONFLICT',
        conflictReason: 'Allocation totals do not match payment total',
        mode: 'ALLOCATIONS',
        allocations: [],
        selectionRequired: false,
      };
    }

    return filterByScope(targets);
  }

  // Case B: Synthetic `details.lines` (beneficiary lines without explicit `allocations`)
  const hasSyntheticLines = lines.some(line => typeof line?.beneficiary === 'string');
  if (hasSyntheticLines) {
    let totalMinor = 0;
    const targets: PaymentAllocationTarget[] = [];
    for (let index = 0; index < lines.length; index++) {
      const line = lines[index];
      if (!line || typeof line.beneficiary !== 'string' || !isValidPositiveMinor(line.amountMinor)) {
        return {
          integrity: 'CONFLICT',
          conflictReason: 'Invalid beneficiary line record',
          mode: 'ALLOCATIONS',
          allocations: [],
          selectionRequired: false,
        };
      }
      totalMinor += line.amountMinor;
      const lineTinRaw = cleanString((line as { taxpayerTin?: unknown }).taxpayerTin);
      const beneficiaryClean = cleanString(line.beneficiary);
      const mappedTin = TIN_PATTERN.test(lineTinRaw)
        ? lineTinRaw
        : TIN_PATTERN.test(beneficiaryClean)
          ? beneficiaryClean
          : demoTinFor(beneficiaryClean);
      const validMappedTin = TIN_PATTERN.test(mappedTin) ? mappedTin : null;
      const ay = cleanString(line.assessmentYear) || cleanString(d.assessmentYear) || null;
      const headId = typeof line.headId === 'number' && Number.isSafeInteger(line.headId) && line.headId > 0
        ? line.headId
        : null;
      const rawCode = cleanString(line.economicCode) || null;
      const headName = cleanString(line.headNameEn) || null;
      const catalogueMatch = findCorrectionPaymentHead({ code: rawCode, headId });
      const headCode = rawCode || catalogueMatch?.code || null;
      const headDisplay = formatCurrentPaymentHeadDisplay({
        code: headCode,
        name: headName,
        headId,
        language,
      });
      const lineCircle = circleFor(index);
      const serviceCode = cleanString(line.category) || payment.service;
      targets.push({
        key: `idx:${index}`,
        allocationId: null,
        allocationIndex: index,
        isParentOnly: false,
        taxpayerTin: validMappedTin,
        taxpayerName: beneficiaryClean || null,
        assessmentYear: ay,
        circle: lineCircle,
        paymentHeadId: headId,
        paymentHeadCode: headCode,
        paymentHeadName: headName || catalogueMatch?.nameEn || null,
        serviceCode,
        amountMinor: line.amountMinor,
        label: buildAllocationLabel({
          taxpayerTin: validMappedTin,
          taxpayerName: beneficiaryClean || null,
          headDisplay,
          serviceCode,
          assessmentYear: ay,
          amountMinor: line.amountMinor,
          language,
        }),
      });
    }
    if (totalMinor !== payment.amountMinor) {
      return {
        integrity: 'CONFLICT',
        conflictReason: 'Beneficiary line totals do not match payment total',
        mode: 'ALLOCATIONS',
        allocations: [],
        selectionRequired: false,
      };
    }
    return filterByScope(targets);
  }

  // Case C: Non-synthetic `details.lines` (single-taxpayer line items)
  if (lines.length > 0) {
    const parentTin = TIN_PATTERN.test(cleanString(d.taxpayerTin)) ? cleanString(d.taxpayerTin) : null;
    const parentName = cleanString(d.taxpayerName) || null;
    let totalMinor = 0;
    const targets: PaymentAllocationTarget[] = [];

    for (let index = 0; index < lines.length; index++) {
      const line = lines[index];
      const minor = amountMinorFromSource(line?.amountMinor, line?.totalAmount);
      if (!line || minor === null) {
        return {
          integrity: 'CONFLICT',
          conflictReason: 'Invalid payment line amount',
          mode: 'ALLOCATIONS',
          allocations: [],
          selectionRequired: false,
        };
      }
      totalMinor += minor;
      const headId = typeof line.headId === 'number' && Number.isSafeInteger(line.headId) && line.headId > 0
        ? line.headId
        : null;
      const rawCode = cleanString(line.economicCode) || null;
      const rawName = cleanString(line.headNameEn) || null;
      const catalogueMatch = findCorrectionPaymentHead({ code: rawCode, headId });
      const resolvedCode = rawCode || catalogueMatch?.code || null;
      const headDisplay = formatCurrentPaymentHeadDisplay({
        code: resolvedCode,
        name: rawName,
        headId,
        language,
      });
      const ay = cleanString(line.assessmentYear) || cleanString(d.assessmentYear) || null;
      const serviceCode = cleanString(line.serviceCode) || payment.service;

      targets.push({
        key: `idx:${index}`,
        allocationId: null,
        allocationIndex: index,
        isParentOnly: false,
        taxpayerTin: parentTin,
        taxpayerName: parentName,
        assessmentYear: ay,
        circle: circleFor(index),
        paymentHeadId: headId,
        paymentHeadCode: resolvedCode,
        paymentHeadName: rawName || catalogueMatch?.nameEn || null,
        serviceCode,
        amountMinor: minor,
        label: buildAllocationLabel({
          taxpayerTin: parentTin,
          taxpayerName: parentName,
          headDisplay,
          serviceCode,
          assessmentYear: ay,
          amountMinor: minor,
          language,
        }),
      });
    }

    if (totalMinor !== payment.amountMinor) {
      return {
        integrity: 'CONFLICT',
        conflictReason: 'Payment line amounts do not reconcile to parent payment total',
        mode: 'ALLOCATIONS',
        allocations: [],
        selectionRequired: false,
      };
    }

    return filterByScope(targets);
  }

  // Case D: Parent-only historical record — keep restricted review path without fabricating missing values.
  const parentTin = TIN_PATTERN.test(cleanString(d.taxpayerTin)) ? cleanString(d.taxpayerTin) : null;
  const parentName = cleanString(d.taxpayerName) || null;
  const parentAy = cleanString(d.assessmentYear) || null;
  const parentCode = cleanString(d.economicCode) || null;
  const parentHeadDisplay = formatCurrentPaymentHeadDisplay({
    code: parentCode,
    name: null,
    language,
  });

  const parentTarget: PaymentAllocationTarget = {
    key: 'parent',
    allocationId: null,
    allocationIndex: null,
    isParentOnly: true,
    taxpayerTin: parentTin,
    taxpayerName: parentName,
    assessmentYear: parentAy,
    circle: circleFor(null),
    paymentHeadId: null,
    paymentHeadCode: parentCode,
    paymentHeadName: null,
    serviceCode: payment.service,
    amountMinor: payment.amountMinor,
    label: buildAllocationLabel({
      taxpayerTin: parentTin,
      taxpayerName: parentName,
      headDisplay: parentHeadDisplay,
      serviceCode: payment.service,
      assessmentYear: parentAy,
      amountMinor: payment.amountMinor,
      language,
    }),
  };

  return filterByScope([parentTarget]);
}

/**
 * Extract eligible connected SQL payments for the ordinary correction modal.
 * Only completed payments (`SIMULATED_SUCCESS`) with valid UUIDs are eligible.
 */
export function extractEligibleCorrectionPayments(
  payments: readonly StoryPayment[],
  language: 'en' | 'bn',
  scope?: CorrectionTaxpayerScope,
): EligibleCorrectionPayment[] {
  const result: EligibleCorrectionPayment[] = [];
  const seen = new Set<string>();

  for (const payment of payments) {
    if (!payment || !UUID_PATTERN.test(payment.id) || seen.has(payment.id)) continue;
    if (payment.status !== 'SIMULATED_SUCCESS') continue;
    if (!isValidPositiveMinor(payment.amountMinor)) continue;

    const resolution = extractPaymentAllocations(payment, language, scope);
    if (scope && (resolution.integrity !== 'OK' || resolution.allocations.length === 0)) {
      continue;
    }

    seen.add(payment.id);

    const originalReference = canonicalPaymentReference(payment);
    const receiptReference = cleanString(payment.details?.receiptReference) || null;
    const serviceLabel = localizedServiceName(payment.service, language);
    const amountFormatted = officeMoney(payment.amountMinor, language);

    const uniqueYears = Array.from(
      new Set(
        resolution.allocations
          .map(item => item.assessmentYear)
          .filter((year): year is string => Boolean(year)),
      ),
    );
    const assessmentYearSummary = uniqueYears.length === 1
      ? uniqueYears[0]
      : uniqueYears.length > 1
        ? uniqueYears.join(', ')
        : cleanString(payment.details?.assessmentYear) || null;

    const primaryParts = [
      originalReference,
      serviceLabel,
      amountFormatted,
      ...(assessmentYearSummary ? [assessmentYearSummary] : []),
    ];

    const allocationTins = Array.from(
      new Set(
        resolution.allocations
          .map(item => item.taxpayerTin)
          .filter((tin): tin is string => Boolean(tin)),
      ),
    );
    const maskedTins = allocationTins.map(maskOverviewTin);
    const secondaryParts = [
      ...(maskedTins.length ? [`e-TIN ${maskedTins.join(', ')}`] : []),
      ...(resolution.allocations.length > 1
        ? [language === 'bn'
            ? `${resolution.allocations.length}টি পরিশোধের অংশ`
            : `${resolution.allocations.length} allocations`]
        : []),
    ];

    const searchTerms = [
      originalReference,
      payment.id,
      receiptReference ?? '',
      cleanString(payment.details?.receiptSnapshot?.challanNo),
      serviceLabel,
      assessmentYearSummary ?? '',
      ...allocationTins,
      ...maskedTins,
    ]
      .filter(Boolean)
      .join(' ');

    result.push({
      sourcePaymentId: payment.id,
      originalReference,
      receiptReference,
      serviceCode: payment.service,
      serviceLabel,
      amountMinor: payment.amountMinor,
      amountFormatted,
      assessmentYearSummary,
      isSimulated: isPaymentSimulated(payment),
      createdAt: payment.createdAt,
      selectorLabel: primaryParts.join(' · '),
      selectorSecondary: secondaryParts.join(' · '),
      searchTerms,
      resolution,
    });
  }

  return result.sort(
    (a, b) =>
      (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0) ||
      a.sourcePaymentId.localeCompare(b.sourcePaymentId),
  );
}

/**
 * Resolve all read-only display values and proposal enablement from the selected
 * payment and allocation. Never fabricates missing source values.
 */
export function resolveSelectedCorrectionContext(
  payment: EligibleCorrectionPayment | null,
  allocationKey: string,
  language: 'en' | 'bn',
): ResolvedCorrectionContext {
  const notRecorded = language === 'bn' ? 'তথ্য নেই' : 'Not recorded';
  const selectAllocationFirst =
    language === 'bn' ? 'প্রথমে পরিশোধের অংশ নির্বাচন করুন' : 'Select an allocation first';
  const selectPaymentFirst =
    language === 'bn' ? 'প্রথমে পরিশোধ নির্বাচন করুন' : 'Select a payment first';
  const tinUnavailable =
    language === 'bn' ? 'পাওয়া যায়নি — পরিশোধের উৎস যাচাই করুন' : 'Unavailable — verify payment source';

  if (!payment) {
    return {
      payment: null,
      allocation: null,
      isPendingAllocation: false,
      isParentOnly: false,
      hasConflict: false,
      conflictReason: null,
      selectionRequired: false,
      proposalsEnabled: false,
      isSimulated: false,
      rawTaxpayerTin: null,
      taxpayerTinDisplay: selectPaymentFirst,
      taxpayerTinAvailable: false,
      currentAssessmentYearRaw: null,
      currentAssessmentYearDisplay: selectPaymentFirst,
      currentCircleRaw: null,
      currentCircleDisplay: selectPaymentFirst,
      currentPaymentHeadCodeRaw: null,
      currentPaymentHeadDisplay: selectPaymentFirst,
    };
  }

  if (payment.resolution.integrity === 'CONFLICT') {
    return {
      payment,
      allocation: null,
      isPendingAllocation: false,
      isParentOnly: false,
      hasConflict: true,
      conflictReason: payment.resolution.conflictReason,
      selectionRequired: false,
      proposalsEnabled: false,
      isSimulated: payment.isSimulated,
      rawTaxpayerTin: null,
      taxpayerTinDisplay: tinUnavailable,
      taxpayerTinAvailable: false,
      currentAssessmentYearRaw: null,
      currentAssessmentYearDisplay: notRecorded,
      currentCircleRaw: null,
      currentCircleDisplay: notRecorded,
      currentPaymentHeadCodeRaw: null,
      currentPaymentHeadDisplay: notRecorded,
    };
  }

  const { allocations, selectionRequired } = payment.resolution;
  const resolvedAllocation =
    allocations.length === 1
      ? allocations[0]
      : allocations.find(item => item.key === allocationKey) ?? null;

  if (selectionRequired && !resolvedAllocation) {
    return {
      payment,
      allocation: null,
      isPendingAllocation: true,
      isParentOnly: false,
      hasConflict: false,
      conflictReason: null,
      selectionRequired: true,
      proposalsEnabled: false,
      isSimulated: payment.isSimulated,
      rawTaxpayerTin: null,
      taxpayerTinDisplay: selectAllocationFirst,
      taxpayerTinAvailable: false,
      currentAssessmentYearRaw: null,
      currentAssessmentYearDisplay: selectAllocationFirst,
      currentCircleRaw: null,
      currentCircleDisplay: selectAllocationFirst,
      currentPaymentHeadCodeRaw: null,
      currentPaymentHeadDisplay: selectAllocationFirst,
    };
  }

  if (!resolvedAllocation) {
    return {
      payment,
      allocation: null,
      isPendingAllocation: false,
      isParentOnly: false,
      hasConflict: true,
      conflictReason: 'No eligible allocation available on this payment',
      selectionRequired: false,
      proposalsEnabled: false,
      isSimulated: payment.isSimulated,
      rawTaxpayerTin: null,
      taxpayerTinDisplay: tinUnavailable,
      taxpayerTinAvailable: false,
      currentAssessmentYearRaw: null,
      currentAssessmentYearDisplay: notRecorded,
      currentCircleRaw: null,
      currentCircleDisplay: notRecorded,
      currentPaymentHeadCodeRaw: null,
      currentPaymentHeadDisplay: notRecorded,
    };
  }

  const rawTin = resolvedAllocation.taxpayerTin;
  const tinAvailable = rawTin !== null && TIN_PATTERN.test(rawTin);
  const headDisplay = formatCurrentPaymentHeadDisplay({
    code: resolvedAllocation.paymentHeadCode,
    name: resolvedAllocation.paymentHeadName,
    headId: resolvedAllocation.paymentHeadId,
    language,
  });

  return {
    payment,
    allocation: resolvedAllocation,
    isPendingAllocation: false,
    isParentOnly: resolvedAllocation.isParentOnly,
    hasConflict: false,
    conflictReason: null,
    selectionRequired,
    proposalsEnabled: tinAvailable,
    isSimulated: payment.isSimulated,
    rawTaxpayerTin: tinAvailable ? rawTin : null,
    taxpayerTinDisplay: tinAvailable ? maskOverviewTin(rawTin!) : tinUnavailable,
    taxpayerTinAvailable: tinAvailable,
    currentAssessmentYearRaw: resolvedAllocation.assessmentYear,
    currentAssessmentYearDisplay: resolvedAllocation.assessmentYear || notRecorded,
    currentCircleRaw: resolvedAllocation.circle,
    currentCircleDisplay: resolvedAllocation.circle || notRecorded,
    currentPaymentHeadCodeRaw: resolvedAllocation.paymentHeadCode,
    currentPaymentHeadDisplay: headDisplay || notRecorded,
  };
}

const VALID_AY_SET = new Set<string>(CORRECTION_ASSESSMENT_YEARS);
const SELECTABLE_HEAD_CODE_SET = new Set<string>(
  SELECTABLE_CORRECTION_PAYMENT_HEADS.map(entry => entry.code),
);

/**
 * Field-by-field validation for the 10-field ordinary correction modal.
 * Rejects missing required fields, conflicting allocations, formatting-only no-ops,
 * circle > 120 chars, and reason outside 10–1,000 trimmed chars or UTF-8 byte guard.
 */
export function validateTypedCorrectionForm(
  state: TypedCorrectionFormState,
  context: ResolvedCorrectionContext,
  language: 'en' | 'bn',
): TypedCorrectionValidationResult {
  const bn = language === 'bn';
  const errors: Partial<Record<TypedCorrectionFieldName, string>> = {};
  const trimmedReason = state.reason.trim();
  const reasonTrimmedLength = trimmedReason.length;
  const reasonUtf8Bytes = utf8ByteLength(trimmedReason);

  if (!context.payment) {
    errors.payment = bn
      ? 'সংশোধনের জন্য একটি সংযুক্ত পরিশোধ নির্বাচন করুন।'
      : 'Select a connected payment reference.';
  } else if (context.hasConflict) {
    errors.payment = bn
      ? 'এই পরিশোধের বরাদ্দ তথ্য অসংগতিপূর্ণ। উৎস যাচাই ছাড়া আবেদন জমা দেওয়া যাবে না।'
      : 'This payment has conflicting allocation data and cannot be corrected until verified.';
  } else if (context.selectionRequired && !context.allocation) {
    errors.allocation = bn
      ? 'সংশোধনের জন্য পরিশোধের একটি অংশ নির্বাচন করুন।'
      : 'Select a payment allocation before proposing changes.';
  } else if (!context.taxpayerTinAvailable) {
    errors.taxpayerTin = bn
      ? 'এই পরিশোধের সাথে যাচাইকৃত ১২–১৩ সংখ্যার করদাতার ই-টিআইএন যুক্ত নেই।'
      : 'A verified 12–13 digit taxpayer e-TIN is required on this payment.';
  }

  const proposedAy = state.proposedAssessmentYear.trim();
  const proposedCircleRaw = state.proposedCircle;
  const proposedCircleTrimmed = proposedCircleRaw.trim();
  const proposedHead = state.proposedPaymentHeadCode.trim();

  if (proposedAy && !VALID_AY_SET.has(proposedAy)) {
    errors.proposedAssessmentYear = bn
      ? 'তালিকা থেকে একটি বৈধ করবর্ষ নির্বাচন করুন।'
      : 'Select a supported assessment year.';
  }

  if (proposedCircleRaw.length > CORRECTION_CIRCLE_MAX_LENGTH || proposedCircleTrimmed.length > CORRECTION_CIRCLE_MAX_LENGTH) {
    errors.proposedCircle = bn
      ? `প্রস্তাবিত সার্কেল সর্বোচ্চ ${CORRECTION_CIRCLE_MAX_LENGTH} অক্ষরের মধ্যে লিখুন।`
      : `Proposed circle must be ${CORRECTION_CIRCLE_MAX_LENGTH} characters or fewer.`;
  }

  if (proposedHead && !SELECTABLE_HEAD_CODE_SET.has(proposedHead)) {
    errors.proposedPaymentHeadCode = bn
      ? 'তালিকা থেকে একটি অনুমোদিত কর খাত নির্বাচন করুন।'
      : 'Select a supported payment head.';
  }

  const yearChanged = Boolean(
    proposedAy &&
      normalizeAssessmentYearForComparison(proposedAy) !==
        normalizeAssessmentYearForComparison(context.currentAssessmentYearRaw),
  );
  const circleChanged = Boolean(
    proposedCircleTrimmed &&
      normalizeTextForComparison(proposedCircleTrimmed) !==
        normalizeTextForComparison(context.currentCircleRaw),
  );
  const headChanged = Boolean(
    proposedHead &&
      normalizeTextForComparison(proposedHead) !==
        normalizeTextForComparison(context.currentPaymentHeadCodeRaw),
  );
  const hasGenuineChange = yearChanged || circleChanged || headChanged;

  if (context.proposalsEnabled && !errors.proposedAssessmentYear && !errors.proposedCircle && !errors.proposedPaymentHeadCode) {
    if (!hasGenuineChange) {
      const anyEntered = Boolean(proposedAy || proposedCircleTrimmed || proposedHead);
      errors.changes = anyEntered
        ? bn
          ? 'প্রস্তাবিত তথ্য বর্তমান পরিশোধের তথ্যের সাথে মিলে গেছে। অন্তত একটি ভিন্ন মান দিন।'
          : 'Proposed values match the current payment record. Change at least one value.'
        : bn
          ? 'জমা দেওয়ার আগে অন্তত একটি তথ্য সংশোধন করুন।'
          : 'Change at least one value before submitting.';
    }
  }

  if (reasonTrimmedLength < CORRECTION_REASON_MIN_LENGTH) {
    errors.reason = bn
      ? `সংশোধনের কারণ কমপক্ষে ${CORRECTION_REASON_MIN_LENGTH} অক্ষরের হতে হবে।`
      : `Enter a reason of at least ${CORRECTION_REASON_MIN_LENGTH} characters.`;
  } else if (reasonTrimmedLength > CORRECTION_REASON_MAX_LENGTH) {
    errors.reason = bn
      ? `সংশোধনের কারণ সর্বোচ্চ ${CORRECTION_REASON_MAX_LENGTH} অক্ষরের মধ্যে সীমাবদ্ধ রাখুন।`
      : `Reason must be ${CORRECTION_REASON_MAX_LENGTH} characters or fewer.`;
  } else if (reasonUtf8Bytes > CORRECTION_REASON_MAX_UTF8_BYTES) {
    errors.reason = bn
      ? 'সংশোধনের কারণ নির্ধারিত বাইট সীমা অতিক্রম করেছে। অনুগ্রহ করে সংক্ষিপ্ত করুন।'
      : 'Reason exceeds the maximum UTF-8 byte limit. Shorten the text.';
  }

  const fieldOrder: TypedCorrectionFieldName[] = [
    'payment',
    'allocation',
    'taxpayerTin',
    'proposedAssessmentYear',
    'proposedCircle',
    'proposedPaymentHeadCode',
    'changes',
    'reason',
  ];
  const firstErrorField = fieldOrder.find(field => Boolean(errors[field])) ?? null;

  return {
    valid: firstErrorField === null,
    errors,
    firstErrorField,
    hasGenuineChange,
    changedFields: {
      assessmentYear: yearChanged,
      circle: circleChanged,
      paymentHead: headChanged,
    },
    reasonTrimmedLength,
    reasonUtf8Bytes,
  };
}

/**
 * Build canonical typed submission payload.
 * Any blank proposed field defaults to the effective current source value without mutating
 * the source record.
 */
export function buildTypedCorrectionPayload(
  state: TypedCorrectionFormState,
  context: ResolvedCorrectionContext,
  idempotencyKey: string,
): TypedCorrectionPayload | null {
  if (!context.payment || !context.allocation || !context.rawTaxpayerTin) return null;
  const proposedAy = state.proposedAssessmentYear.trim();
  const proposedCircle = state.proposedCircle.trim();
  const proposedHead = state.proposedPaymentHeadCode.trim();

  const yearChanged = Boolean(
    proposedAy &&
      normalizeAssessmentYearForComparison(proposedAy) !==
        normalizeAssessmentYearForComparison(context.currentAssessmentYearRaw),
  );
  const circleChanged = Boolean(
    proposedCircle &&
      normalizeTextForComparison(proposedCircle) !==
        normalizeTextForComparison(context.currentCircleRaw),
  );
  const headChanged = Boolean(
    proposedHead &&
      normalizeTextForComparison(proposedHead) !==
        normalizeTextForComparison(context.currentPaymentHeadCodeRaw),
  );

  return {
    paymentId: context.payment.sourcePaymentId,
    sourcePaymentId: context.payment.sourcePaymentId,
    originalReference: context.payment.originalReference,
    taxpayerTin: context.rawTaxpayerTin,
    allocationId: context.allocation.allocationId,
    allocationIndex: context.allocation.allocationIndex,
    currentAssessmentYear: context.currentAssessmentYearRaw,
    proposedAssessmentYear: proposedAy || context.currentAssessmentYearRaw,
    currentCircle: context.currentCircleRaw,
    proposedCircle: proposedCircle || context.currentCircleRaw,
    currentPaymentHeadCode: context.currentPaymentHeadCodeRaw,
    proposedPaymentHeadCode: proposedHead || context.currentPaymentHeadCodeRaw,
    changedFields: {
      assessmentYear: yearChanged,
      circle: circleChanged,
      paymentHead: headChanged,
    },
    reason: state.reason.trim(),
    idempotencyKey,
  };
}

/**
 * Deterministic material fingerprint excluding `idempotencyKey`.
 * Identical retry reuses the same key; any material edit rotates the key.
 */
export function computeTypedCorrectionFingerprint(
  payload: Omit<TypedCorrectionPayload, 'idempotencyKey'>,
): string {
  return JSON.stringify([
    payload.sourcePaymentId,
    payload.originalReference,
    payload.taxpayerTin,
    payload.allocationId ?? null,
    payload.allocationIndex ?? null,
    payload.proposedAssessmentYear ?? null,
    payload.proposedCircle ?? null,
    payload.proposedPaymentHeadCode ?? null,
    payload.reason,
  ]);
}
