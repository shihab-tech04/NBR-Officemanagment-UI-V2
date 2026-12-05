import type { ChallanReceipt, Language, PaymentCategory } from '../types/tax';
import { CATEGORY_LABELS, MASTER_PAYMENT_HEADS } from '../data/paymentHeads';
import { classifySourceHeadReference } from '../data/v11SourceHeads';
import { parseGuestMinorUnits } from './guestAmount';
import { validCertificateTransactionId } from './transactionId';
import { INITIAL_RECEIPTS } from '../data/mockData';

export interface PaymentCertificateLine {
  recipientName: string;
  recipientTin?: string;
  /** Stable source allocation identity for reconciliation; never rendered as certificate content. */
  allocationId?: string;
  descriptionEn: string;
  descriptionBn: string;
  economicCode?: string;
  /** Separate source section reference when distinct from a treasury accounting code. */
  sectionReference?: string;
  assessmentYear?: string;
  amountMinor: number;
  passportMasked?: string;
  nationality?: string;
  country?: string;
  age?: number;
}

export interface PaymentCertificateModel {
  contractVersion: 1;
  paymentTransactionId: string;
  certificateReference: string;
  paymentReference: string;
  paymentDate: string;
  payerName: string;
  payerTin?: string;
  serviceEn: string;
  serviceBn: string;
  assessmentYears: string[];
  totalMinor: number;
  lines: PaymentCertificateLine[];
  travel?: NonNullable<ChallanReceipt['travelDetails']>;
  localPreview?: true;
}

/** Local notification certificates use the shared document renderer, but are
 * accepted only as explicitly labelled, internally reconciled sample models. */
export function isValidLocalSampleCertificateModel(value:unknown):value is PaymentCertificateModel{
  if(!value||typeof value!=='object'||Array.isArray(value))return false;
  const model=value as Partial<PaymentCertificateModel>;
  if(model.contractVersion!==1||model.localPreview!==true||
     typeof model.paymentTransactionId!=='string'||!validCertificateTransactionId(model.paymentTransactionId)||
     model.certificateReference!=='SAMPLE-PC-'+model.paymentTransactionId||
     typeof model.paymentReference!=='string'||!model.paymentReference.trim()||
     typeof model.paymentDate!=='string'||!Number.isFinite(Date.parse(model.paymentDate))||
     typeof model.payerName!=='string'||!model.payerName.trim()||
     typeof model.serviceEn!=='string'||!model.serviceEn.trim()||
     typeof model.serviceBn!=='string'||!model.serviceBn.trim()||
     !Array.isArray(model.assessmentYears)||model.assessmentYears.some(year=>typeof year!=='string'||!year.trim())||
     !Number.isSafeInteger(model.totalMinor)||Number(model.totalMinor)<=0||
     !Array.isArray(model.lines)||model.lines.length<1)return false;
  let total=0;
  for(const line of model.lines){
    if(!line||typeof line.recipientName!=='string'||!line.recipientName.trim()||
       typeof line.descriptionEn!=='string'||!line.descriptionEn.trim()||
       typeof line.descriptionBn!=='string'||!line.descriptionBn.trim()||
       typeof line.assessmentYear!=='string'||!line.assessmentYear.trim()||
       !Number.isSafeInteger(line.amountMinor)||line.amountMinor<=0)return false;
    total+=line.amountMinor;
    if(!Number.isSafeInteger(total))return false;
  }
  return total===model.totalMinor;
}

const validTin = (value: string | undefined): value is string =>
  typeof value === 'string' && /^\d{12,13}$/.test(value.trim());

const toMinor = (amount: number): number | null => {
  if (!Number.isFinite(amount) || amount < 0) return null;
  if (amount === 0) return 0;
  const minor = parseGuestMinorUnits(String(amount));
  return minor === null ? null : Number(minor);
};

const validYear = (value: string) => {
  const match = /^(20\d{2})-(\d{2})$/.exec(value.trim());
  return !!match && Number(match[2]) === (Number(match[1]) + 1) % 100;
};
const validTravelDate = (value: string) => {
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};

function paymentReference(receipt: ChallanReceipt, parentId: string): string {
  const candidate = receipt.challanNo.trim();
  // Synthetic/internal references must never leak from the test or preview
  // environment into the user-facing certificate.
  if (!candidate || /\b(?:SIM|SIMULATED|DEMO|QA|TEST)\b/i.test(candidate)) return parentId;
  return candidate;
}

type LocalTravelPreviewKind = 'transient'|'persisted';
/** A disconnected travel preview is explicitly local, never a server transaction. */
function localTravelPreview(receipt:ChallanReceipt):LocalTravelPreviewKind|null {
  const disabled=import.meta.env?.VITE_SUPABASE_DISABLED??(typeof process==='undefined'?undefined:process.env.VITE_SUPABASE_DISABLED);
  const token=/^SIM-TOKEN-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(receipt.tokenNumber);
  const gateway=/^SIM-TXN-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(receipt.gatewayTransactionId);
  if(String(disabled??'').trim().toLowerCase()!=='true' ||
    receipt.paymentCategory!=='TRAVEL_TAX' || receipt.isSimulatedDemo!==true ||
    !token || !gateway || token[1].toLowerCase()!==gateway[1].toLowerCase() ||
    receipt.treasuryStatus!=='GATEWAY_SUCCESS' || !receipt.completedAt) return null;
  if(receipt.paymentTransactionId===receipt.tokenNumber)return 'transient';
  if(validCertificateTransactionId(receipt.paymentTransactionId??''))return 'persisted';
  return null;
}
/** Public examples are shipped fictional records, not caller-supplied identities. */
function publicSampleModel(receipt:ChallanReceipt):PaymentCertificateModel|null {
  if(!INITIAL_RECEIPTS.includes(receipt)||receipt.isSimulatedDemo!==true||!receipt.completedAt)return null;
  const totalMinor=toMinor(receipt.totalAmount);
  const year=receipt.assessmentYear.replace(/^(20\d{2})-20(\d{2})$/,'$1-$2');
  if(totalMinor===null||totalMinor<=0||!validYear(year)||!Number.isFinite(Date.parse(receipt.completedAt)))return null;
  const labels=CATEGORY_LABELS[receipt.paymentCategory];
  const lines:PaymentCertificateLine[]=[];
  for(const item of receipt.items){
    const amountMinor=toMinor(item.totalAmount);
    if(amountMinor===null||!item.headNameEn.trim())return null;
    const matchingHeads=MASTER_PAYMENT_HEADS.filter(h=>h.id===item.headId&&h.nameEn===item.headNameEn);
    const masterHead=matchingHeads.length===1?matchingHeads[0]:undefined;
    const sectionRef=masterHead?.sectionOrdinance1984?.trim();
    const isAccounting=classifySourceHeadReference(item.economicCode,'economic-code').kind==='accounting-code';
    lines.push({recipientName:receipt.isWithholding?(receipt.deducteeName||'Synthetic demo payee'):receipt.payerName,
      recipientTin:receipt.isWithholding?receipt.deducteeTin:receipt.payerTin,
      descriptionEn:item.headNameEn,descriptionBn:masterHead?.nameBn||item.headNameEn,
      economicCode:item.economicCode,
      ...(isAccounting&&sectionRef&&sectionRef!=='—'&&sectionRef!==item.economicCode.trim()?{sectionReference:sectionRef}:{}),
      assessmentYear:year,amountMinor});
  }
  if(!lines.length||lines.reduce((sum,line)=>sum+line.amountMinor,0)!==totalMinor)return null;
  return {contractVersion:1,paymentTransactionId:receipt.id,certificateReference:'SAMPLE-PC-'+receipt.id,
    paymentReference:receipt.challanNo,paymentDate:receipt.completedAt,payerName:receipt.payerName,payerTin:receipt.payerTin,
    serviceEn:labels?.en||receipt.paymentCategory,serviceBn:labels?.bn||receipt.paymentCategory,
    assessmentYears:[year],totalMinor,lines,localPreview:true};
}
/** Build only from a completed parent and reconciled lines. Local previews remain non-verifiable. */
export function buildPaymentCertificateModel(receipt: ChallanReceipt): PaymentCertificateModel | null {
  if(receipt.paymentCategory==='GIFT_TAX')return null;
  if(INITIAL_RECEIPTS.includes(receipt))return publicSampleModel(receipt);
  const parentId = receipt.paymentTransactionId?.trim() ?? '';
  const localPreview=localTravelPreview(receipt);
  if ((!validCertificateTransactionId(parentId) && !localPreview) || !receipt.completedAt) return null;

  const totalMinor = toMinor(receipt.totalAmount);
  const paymentDate = receipt.completedAt || receipt.createdAt;
  const parsedDate = new Date(paymentDate);
  const payerName = receipt.payerName.trim();
  if (totalMinor === null || totalMinor <= 0 || Number.isNaN(parsedDate.getTime()) ||
      !payerName || payerName === '—') return null;

  const payerTin = validTin(receipt.payerTin) ? receipt.payerTin.trim() : undefined;
  const categoryLabels = CATEGORY_LABELS[receipt.paymentCategory as PaymentCategory];
  const serviceEn = categoryLabels?.en ?? receipt.paymentCategory;
  const serviceBn = categoryLabels?.bn ?? serviceEn;
  let lines: PaymentCertificateLine[] = [];
  let travel: PaymentCertificateModel['travel'];

  if (receipt.paymentCategory === 'TRAVEL_TAX') {
    const details = receipt.travelDetails;
    if (!details || !details.departurePort.trim() || !details.destination.trim() ||
        !validTravelDate(details.travelDate) ||
        !Array.isArray(details.passengers) || details.passengers.length < 1) return null;
    lines = details.passengers.map((passenger): PaymentCertificateLine | null => {
      const amountMinor = toMinor(passenger.amount);
      // Never print a plaintext passport or mislabel an invalid nationality in
      // an official-looking internal payment certificate. The disconnected
      // demo uses a fixed non-identifying suffix; connected previews retain the
      // established four-character masked suffix contract.
      if (amountMinor === null || !passenger.name.trim() ||
          (localPreview==='persisted'?passenger.passportMasked!=='••••DEMO':
            !/^••••[^\s\u0000-\u001F\u007F-\u009F]{4}$/.test(passenger.passportMasked)) ||
          !['BD', 'FOREIGN'].includes(passenger.nationality) ||
          (passenger.nationality === 'FOREIGN' && !passenger.country?.trim())) return null;
      return {
        recipientName: passenger.name.trim(),
        descriptionEn: 'Travel Tax',
        descriptionBn: 'ভ্রমণ কর',
        economicCode: details.economicCode,
        amountMinor,
        passportMasked: passenger.passportMasked,
        nationality: passenger.nationality === 'BD' ? 'Bangladeshi' : 'Foreign',
        country: passenger.country?.trim() || undefined,
        age: passenger.age,
      };
    }).filter((line): line is PaymentCertificateLine => line !== null);
    if (lines.length !== details.passengers.length) return null;
    // A displayed passenger certificate may be supported by a saved itemized
    // receipt. Check the *same passenger* against the *same* accounting row:
    // matching totals alone can conceal swapped names, wrong heads or fees.
    // Older snapshots without saved item rows retain their prior fallback.
    if (receipt.items.length > 0 && (
      receipt.items.length !== details.passengers.length ||
      receipt.items.some((item, index) => {
        const person = details.passengers[index];
        const value = toMinor(person.amount);
        return value === null || item.headId !== 155 + index ||
          item.headNameEn.trim() !== (localPreview==='persisted'?'Travel Tax':'Travel tax — ' + person.name.trim()) ||
          item.economicCode.trim() !== details.economicCode.trim() ||
          toMinor(item.totalAmount) !== value || toMinor(item.taxAmount) !== value ||
          toMinor(item.penaltyAmount) !== 0 || toMinor(item.surchargeAmount) !== 0 ||
          toMinor(item.interestAmount) !== 0;
      })
    )) return null;
    const lineTotal = lines.reduce((sum, line) => sum + line.amountMinor, 0);
    if (!Number.isSafeInteger(lineTotal) || lineTotal !== totalMinor) return null;
    travel = details;
  } else if (receipt.allocationItems) {
    if (receipt.allocationItems.length < 1) return null;
    // A combined certificate must not claim a different head, economic code,
    // recipient amount or row count from the saved itemized receipt.
    // Historical receipts with no saved head rows use reconciled allocations.
    if (receipt.items.length > 0 && (
      receipt.items.length !== receipt.allocationItems.length ||
      receipt.items.some((item, index) => {
        const allocation = receipt.allocationItems![index];
        return toMinor(item.totalAmount) !== allocation.amountMinor ||
          item.headNameEn.trim() !== allocation.paymentServiceEn.trim() ||
          (allocation.economicCode !== undefined && item.economicCode.trim() !== allocation.economicCode.trim());
      })
    )) return null;
    lines = receipt.allocationItems.map((allocation,index): PaymentCertificateLine | null => {
      const recipientTin = validTin(allocation.taxpayerTin) ? allocation.taxpayerTin.trim() : undefined;
      const assessmentYear = allocation.assessmentYear.trim() || receipt.assessmentYear.trim();
      const descriptionEn = allocation.paymentServiceEn.trim();
      const descriptionBn = allocation.paymentServiceBn.trim() || descriptionEn;
      const amountMinor = allocation.amountMinor;
      if (!recipientTin || !validYear(assessmentYear) || !descriptionEn ||
          !Number.isSafeInteger(amountMinor) || amountMinor < 0) return null;
      const candidateItem = receipt.items[index];
      const itemMatchesAllocation = (item: ChallanReceipt['items'][number] | undefined) => Boolean(
        item &&
        toMinor(item.totalAmount) === amountMinor &&
        item.headNameEn.trim() === descriptionEn &&
        (allocation.economicCode === undefined || item.economicCode.trim() === allocation.economicCode.trim())
      );
      const matchedItem = itemMatchesAllocation(candidateItem)
        ? candidateItem
        : (() => {
            const matches = receipt.items.filter(item => itemMatchesAllocation(item));
            return matches.length === 1 ? matches[0] : undefined;
          })();
      const ec = allocation.economicCode?.trim() || matchedItem?.economicCode.trim() || undefined;
      const matchingHeads = matchedItem
        ? MASTER_PAYMENT_HEADS.filter(head => head.id === matchedItem.headId && head.nameEn === matchedItem.headNameEn)
        : [];
      const masterHead = matchingHeads.length === 1 ? matchingHeads[0] : undefined;
      const sectionRef = masterHead?.sectionOrdinance1984?.trim();
      const isAccounting = classifySourceHeadReference(ec, 'economic-code').kind === 'accounting-code';
      return {
        ...(typeof allocation.allocationId === 'string' && allocation.allocationId.trim()
          ? { allocationId: allocation.allocationId } : {}),
        recipientName: allocation.taxpayerName.trim() || 'TIN ' + recipientTin,
        recipientTin,
        descriptionEn,
        descriptionBn,
        economicCode: ec,
        ...(isAccounting && sectionRef && sectionRef !== '—' && sectionRef !== ec ? { sectionReference: sectionRef } : {}),
        assessmentYear,
        amountMinor,
      };
    }).filter((line): line is PaymentCertificateLine => line !== null);
    if (lines.length !== receipt.allocationItems.length) return null;
  } else {
    const recipientTin = validTin(receipt.taxpayerTin) ? receipt.taxpayerTin.trim()
      : !receipt.isRepresentativePayment && validTin(receipt.payerTin) ? receipt.payerTin.trim() : undefined;
    if (!recipientTin || !validYear(receipt.assessmentYear)) return null;
    lines = receipt.items.map((item): PaymentCertificateLine | null => {
      const amountMinor = toMinor(item.totalAmount);
      if (amountMinor === null || !item.headNameEn.trim()) return null;
      const matchingHeads = MASTER_PAYMENT_HEADS.filter(head =>
        head.id === item.headId && head.nameEn === item.headNameEn);
      const masterHead = matchingHeads.length === 1 ? matchingHeads[0] : undefined;
      const ec = item.economicCode.trim() || undefined;
      const sectionRef = masterHead?.sectionOrdinance1984?.trim();
      const isAccounting = classifySourceHeadReference(ec, 'economic-code').kind === 'accounting-code';
      return {
        recipientName: receipt.taxpayerName?.trim() || (!receipt.isRepresentativePayment ? payerName : 'TIN ' + recipientTin),
        recipientTin,
        descriptionEn: item.headNameEn.trim(),
        descriptionBn: masterHead?.nameBn || item.headNameEn.trim(),
        economicCode: ec,
        ...(isAccounting && sectionRef && sectionRef !== '—' && sectionRef !== ec ? { sectionReference: sectionRef } : {}),
        assessmentYear: receipt.assessmentYear,
        amountMinor,
      };
    }).filter((line): line is PaymentCertificateLine => line !== null);
    if (!lines.length || lines.length !== receipt.items.length) return null;
  }

  const lineTotal = lines.reduce((sum, line) => sum + line.amountMinor, 0);
  if (!Number.isSafeInteger(lineTotal) || lineTotal !== totalMinor) return null;
  const lineAssessmentYears = [...new Set(lines.map(line => line.assessmentYear).filter((year): year is string => !!year))];
  const receiptYear = receipt.assessmentYear?.trim() ?? '';
  const assessmentYears =
    lineAssessmentYears.length > 0
      ? lineAssessmentYears
      : receipt.paymentCategory === 'TRAVEL_TAX' && validYear(receiptYear)
        ? [receiptYear]
        : [];
  return {
    contractVersion: 1,
    paymentTransactionId: parentId,
    certificateReference: (localPreview?'SAMPLE-PC-':'SK-PC-') + parentId,
    ...(localPreview?{localPreview:true as const}:{}),
    paymentReference: paymentReference(receipt, parentId),
    paymentDate,
    payerName,
    payerTin,
    serviceEn,
    serviceBn,
    assessmentYears,
    totalMinor,
    lines,
    travel,
  };
}

/** Distinguish real accounting codes from unverified catalogue section references on certificate lines. */
export function formatCertificateLineReferences(
  line: Pick<PaymentCertificateLine, 'economicCode' | 'sectionReference'>,
  language: Language,
): string[] {
  const bn = language === 'bn';
  const refs: string[] = [];
  const addUnique = (value: string) => {
    const trimmed = value.trim();
    if (trimmed && trimmed !== '—' && !refs.includes(trimmed)) refs.push(trimmed);
  };
  if (line.sectionReference?.trim()) {
    const sectionCls = classifySourceHeadReference(line.sectionReference, 'source-section');
    if (sectionCls.kind !== 'empty') addUnique(sectionCls.formatted);
  }
  if (line.economicCode?.trim()) {
    const codeCls = classifySourceHeadReference(line.economicCode, 'economic-code');
    if (codeCls.kind === 'accounting-code') {
      addUnique(`${bn ? 'অর্থনৈতিক কোড' : 'Economic code'}: ${codeCls.formatted}`);
    } else if (codeCls.kind !== 'empty') {
      addUnique(codeCls.formatted);
    }
  }
  return refs;
}

/** A saved payment can offer its own Sohojkor document, never a tax-credit/settlement claim. */
export function canViewPaymentCertificate(receipt: ChallanReceipt): boolean {
  if(INITIAL_RECEIPTS.includes(receipt))return publicSampleModel(receipt)!==null;
  return Boolean(validCertificateTransactionId(receipt.paymentTransactionId) || localTravelPreview(receipt)) &&
    Boolean(receipt.completedAt) &&
    (receipt.treasuryStatus === 'GATEWAY_SUCCESS' || receipt.treasuryStatus === 'TREASURY_SCROLLED') &&
    buildPaymentCertificateModel(receipt) !== null;
}
