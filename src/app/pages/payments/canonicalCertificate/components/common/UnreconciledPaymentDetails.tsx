import React from 'react';
import { Copy, Info } from 'lucide-react';
import { maskTinForDisplay } from '../../services/tinDisplay';
import { formatCurrency } from '../../services/numberFormat';
import { beneficiaryFinalTagLabel, type BeneficiaryRelation } from '../../services/beneficiaryTags';
import { MASTER_PAYMENT_HEADS, CATEGORY_LABELS } from '../../data/paymentHeads';
import { groupReceiptAllocations } from '../../services/receiptAllocationGroups';
import { classifySourceHeadReference, formatSourceHeadSection } from '../../data/v11SourceHeads';
import type { ChallanReceipt, Language } from '../../types/tax';
type GiftDetails = {doneeName:string;doneeTin:string;relationship:string;giftAmount:number;giftDate:string;description:string;remarks:string};
interface Props {receipt:ChallanReceipt;language:Language;giftSimulationDetails?:GiftDetails;simulationServiceName?:string}
/** Record-only source details within the shared document frame. Never an issued certificate. */
export function UnreconciledPaymentDetails({receipt,language,giftSimulationDetails:giftSimulationDetailsProp,simulationServiceName}:Props){
  const bn=language==='bn';
  const embedded=true;
  const travelPreview=receipt.paymentCategory==='TRAVEL_TAX'&&!!receipt.isSimulatedDemo;
  const recordedAt=new Date(receipt.completedAt||receipt.createdAt);
  const readableDate=Number.isNaN(recordedAt.getTime())?(receipt.completedAt||receipt.createdAt||'—'):new Intl.DateTimeFormat(bn?'bn-BD':'en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Dhaka'}).format(recordedAt);
  const gift=receipt.giftDetails;
  const giftSimulationDetails=giftSimulationDetailsProp??(gift&&receipt.paymentCategory==='GIFT_TAX'?{
    doneeName:gift.donee.name,doneeTin:gift.donee.tin,relationship:beneficiaryFinalTagLabel(gift.donee.tag,gift.donee.relationship as BeneficiaryRelation|null,language,gift.donee.otherLabel)??'—',
    giftAmount:gift.giftAmountMinor/100,giftDate:gift.giftDate,description:gift.description,remarks:gift.remarks,
  }:undefined);
  const labels = bn ? {
    back: 'রেকর্ডে ফিরুন', print: 'সনদ প্রিন্ট', export: 'ডাউনলোড', payAgain: 'আবার পরিশোধ', applyCorrection: 'সংশোধনের আবেদন',
    title: 'সহজকর — পেমেন্টের বিবরণ',
    challan: 'পেমেন্ট রেফারেন্স', token: 'টোকেন নম্বর', timestamp: 'তারিখ ও সময়', copy: 'রেফারেন্স কপি করুন',
    payerDetails: 'করদাতা ও পরিশোধকারীর তথ্য', payer: 'পরিশোধকারীর নাম', tin: 'ই-টিআইএন', year: 'করবর্ষ', service: 'পেমেন্টের ধরন',
    zone: 'কর অঞ্চল', circle: 'কর সার্কেল', treasurySection: 'নিষ্পত্তির তথ্য',
    paymentMethod: 'পেমেন্ট পদ্ধতি', transaction: 'লেনদেন রেফারেন্স',
    scroll: 'ট্রেজারি স্ক্রল রেফারেন্স', pendingScroll: 'স্ক্রল রেফারেন্স নেই',
    withholdingTitle: 'উৎসে কর জমার নোটিশ', deductedFor: 'কর কর্তনগ্রহীতার টিআইএন-এর পক্ষে জমা:',
    noAgentCredit: 'এই রেকর্ডে কর কর্তনকারীর ব্যক্তিগত কর ক্রেডিট প্রতিষ্ঠিত হয় না।',
    allocations: 'করদাতাভিত্তিক পেমেন্ট বরাদ্দ', allocationTaxpayer: 'করদাতা / ই-টিআইএন', allocationAmount: 'বরাদ্দের পরিমাণ', taxpayerSubtotal: 'করদাতার মোট',
    breakdown: 'পেমেন্টের বিবরণ ও খাত', headCode: 'অর্থনৈতিক খাত কোড', description: 'খাতের বিবরণ',
    tax: 'কর (টাকা)', penalty: 'জরিমানা', surcharge: 'সারচার্জ', interest: 'সুদ', total: 'মোট (টাকা)', grandTotal: 'মোট অর্থ:',
    noAgentEntitlement: 'এজেন্টের স্বয়ংক্রিয় ক্রেডিট নয়; কর কর্তনগ্রহীতার অধিকার আলাদাভাবে যাচাই করতে হবে।'
  } : {
    back: 'Back to records', print: 'Print certificate', export: 'Download', payAgain: 'Pay again', applyCorrection: 'Apply for correction',
    title: 'Sohojkor — Payment details',
    challan: 'Payment reference', token: 'Token number', timestamp: 'Date and time', copy: 'Copy reference',
    payerDetails: 'Payer and taxpayer details', payer: 'Payer name', tin: 'e-TIN', year: 'Assessment year', service: 'Payment service',
    zone: 'Taxes zone', circle: 'Taxes circle', treasurySection: 'Settlement details',
    paymentMethod: 'Payment method', transaction: 'Transaction reference',
    scroll: 'Treasury scroll reference', pendingScroll: 'No scroll reference',
    withholdingTitle: 'Withholding deposit notice', deductedFor: 'Deposit for deductee TIN:',
    noAgentCredit: 'Withholding-agent tax credit is not established by this record.',
    allocations: 'Taxpayer payment allocations', allocationTaxpayer: 'Taxpayer / e-TIN', allocationAmount: 'Allocated amount (৳)', taxpayerSubtotal: 'Taxpayer subtotal',
    breakdown: 'Payment breakdown and head classification', headCode: 'Economic head code', description: 'Head description',
    tax: 'Tax (৳)', penalty: 'Penalty', surcharge: 'Surcharge', interest: 'Interest', total: 'Total (৳)', grandTotal: 'Total amount:',
    noAgentEntitlement: 'No automatic agent credit; deductee entitlement requires separate verification.'
  };
  const paymentMethodLabels = {
    BKASH: 'bKash', NAGAD: 'Nagad', ROCKET: 'Rocket', SONALI_E_SHEBA: 'Sonali e-Sheba',
    A_CHALLAN_CARD: 'A-Challan card', BEFTN_RTGS: 'BEFTN / RTGS',
    INTERNET_BANKING: 'Internet Banking', VISA: 'Visa', MASTERCARD: 'Mastercard', BANK_BRANCH: 'Bank branch', SIMULATED: 'Payment'
  }[receipt.paymentMethod];

  const handleCopy = (text: string) => {
    navigator.clipboard?.writeText(text);
  };
  const itemName = (item: ChallanReceipt['items'][number]) => bn
    ? MASTER_PAYMENT_HEADS.find(head => head.id === item.headId && head.nameEn === item.headNameEn)?.nameBn || item.headNameEn
    : item.headNameEn;

  const allocationItems = receipt.allocationItems ?? [];
  const taxpayerGroups = groupReceiptAllocations(allocationItems);
  const batchLabel=receipt.batchId&&receipt.batchItemIndex&&receipt.batchItemCount
    ? (bn ? `ব্যাচ ${receipt.batchItemIndex} / ${receipt.batchItemCount}` : `Batch item ${receipt.batchItemIndex} of ${receipt.batchItemCount}`)
    : null;
  const defaultService = bn
    ? (CATEGORY_LABELS[receipt.paymentCategory]?.bn ?? receipt.paymentCategory)
    : (CATEGORY_LABELS[receipt.paymentCategory]?.en ?? receipt.paymentCategory);
  const serviceNames = Array.from(new Set(allocationItems
    .map(item => bn ? item.paymentServiceBn : item.paymentServiceEn)
    .filter(name => name.trim().length > 0)));
  const serviceSummary = simulationServiceName && receipt.isSimulatedDemo ? simulationServiceName : serviceNames.length ? serviceNames.join(', ') : defaultService;
  const assessmentYears = Array.from(new Set(allocationItems
    .map(item => item.assessmentYear)
    .filter(year => year.trim().length > 0)));
  const assessmentYearSummary = assessmentYears.length ? assessmentYears.join(', ') : receipt.assessmentYear;
  const taxpayerTins = Array.from(new Set(allocationItems.map(item => item.taxpayerTin || '—')));
  const taxpayerTinSummary = allocationItems.length
    ? taxpayerTins.join(', ')
    : (receipt.taxpayerTin || receipt.payerTin);

  const allocationBreakdown = allocationItems.length > 0 ? (
    <div className="receipt-view__breakdown">
      <h3 className="receipt-view__section-title">{labels.allocations}</h3>
      <div className="receipt-view__breakdown-content">
        <div className="receipt-view__table receipt-view__allocation-scroll" data-testid="receipt-allocation-table" role="region" aria-label={labels.allocations} tabIndex={0}>
          <table className="receipt-view__financial-table receipt-view__allocation-table" aria-label={labels.allocations}>
            <thead className="bg-slate-50 text-slate-600 font-semibold text-left">
              <tr>
                <th scope="col">{labels.allocationTaxpayer}</th>
                <th scope="col">{labels.service}</th>
                <th scope="col">{labels.year}</th>
                <th scope="col" className="text-right">{labels.allocationAmount}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {taxpayerGroups.flatMap(group => group.items.map((item, index) => (
                <tr key={`${group.key}:${index}`} data-testid="receipt-taxpayer-head-row" className="hover:bg-slate-50/50">
                  {index === 0 && <td rowSpan={group.items.length} className="align-top" data-testid="receipt-taxpayer-cell">
                    <div className="font-medium text-slate-900">{group.taxpayerName}</div>
                    {group.taxpayerTin && <div className="mt-1 break-all font-mono-plex text-xs text-slate-700">{group.taxpayerTin}</div>}
                    {group.items.length > 1 && <div className="mt-2 text-xs font-semibold text-taxpay-dark">{labels.taxpayerSubtotal}: {formatCurrency(group.totalMinor / 100, language)}</div>}
                  </td>}
                  <td className="receipt-view__allocation-service text-slate-800">{bn ? item.paymentServiceBn : item.paymentServiceEn}{item.economicCode && (() => {
                    const cls = classifySourceHeadReference(item.economicCode, 'economic-code');
                    return <small className="receipt-view__allocation-code">{cls.kind === 'accounting-code' ? `${bn ? 'অর্থনৈতিক কোড' : 'Economic code'}: ${cls.formatted}` : cls.formatted}</small>;
                  })()}</td>
                  <td className="receipt-view__allocation-year">{item.assessmentYear}</td>
                  <td className="receipt-view__allocation-amount font-mono-plex font-bold text-slate-900">{formatCurrency(item.amountMinor / 100, language)}</td>
                </tr>
              )))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={3} className="text-right uppercase">{labels.grandTotal}</td>
                <td className="font-mono-plex text-right">{formatCurrency(receipt.totalAmount, language)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  ) : null;

  return <>
        {batchLabel&&<div className="receipt-view__batch-meta" data-testid="receipt-batch-identity">
          <strong>{batchLabel}</strong><span className="break-all">{receipt.batchId}</span>
        </div>}

        {/* Challan Identifiers Ribbon */}
        <div className="receipt-view__reference-strip">
          <div>
            <span className="text-slate-700 block">{embedded ? (bn ? 'রেফারেন্স' : 'Reference') : labels.challan}:</span>
            <div className="flex items-center gap-1.5 mt-0.5">
              <span className="receipt-view__reference-number font-mono-plex">
                {receipt.challanNo}
              </span>
              <button
                onClick={() => handleCopy(receipt.challanNo)}
                type="button"
                aria-label={labels.copy}
                title={labels.copy}
                className="receipt-view__copy no-print"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {!travelPreview && <div>
            <span className="text-slate-700 block">{embedded ? (bn ? 'টোকেন' : 'Token') : labels.token}:</span>
            <span className="font-mono-plex font-bold text-sm text-slate-900 mt-0.5 block">
              {receipt.tokenNumber}
            </span>
          </div>}

          <div>
            <span className="text-slate-700 block">{embedded ? (bn ? 'তারিখ ও সময়' : 'Date & time') : labels.timestamp}:</span>
            <span className="font-mono-plex font-medium text-slate-800 mt-0.5 block">
              {readableDate}
            </span>
          </div>
        </div>

        {receipt.isSimulatedDemo && giftSimulationDetails && <section className="gift-tax-sample-receipt" data-testid="gift-tax-sample-receipt">
          <h3 className="receipt-view__section-title">{bn ? 'দানকরের বিবরণ' : 'Gift tax details'}</h3>
          <dl className="gift-tax-sample-receipt__fields">
            <div><dt>{bn ? 'মাধ্যম (কলাম ২)' : 'Through (Column 2)'}</dt><dd>{giftSimulationDetails.doneeName} · {maskTinForDisplay(giftSimulationDetails.doneeTin)}</dd></div>
            <div><dt>{bn ? 'যার পক্ষে (কলাম ৩)' : 'On Behalf Of (Column 3)'}</dt><dd>{receipt.payerName} · {maskTinForDisplay(receipt.payerTin)}</dd></div>
            <div><dt>{bn ? 'সম্পর্ক' : 'Relationship'}</dt><dd>{giftSimulationDetails.relationship}</dd></div>
            <div><dt>{bn ? 'দানের পরিমাণ' : 'Gift amount'}</dt><dd>{formatCurrency(giftSimulationDetails.giftAmount,language)}</dd></div>
            <div><dt>{bn ? 'দানের তারিখ' : 'Gift date'}</dt><dd>{giftSimulationDetails.giftDate}</dd></div>
            <div><dt>{bn ? 'দানের বিবরণ' : 'Description'}</dt><dd>{giftSimulationDetails.description||'—'}</dd></div>
            {giftSimulationDetails.remarks && <div><dt>{bn ? 'মন্তব্য' : 'Remarks'}</dt><dd>{giftSimulationDetails.remarks}</dd></div>}
          </dl>
        </section>}
        {/* Two-Column Parties & Jurisdictions */}
        <div className="receipt-view__parties payment-certificate-document__metadata">
          <div className="space-y-2">
            <h3 className="receipt-view__section-title">
              {labels.payerDetails}
            </h3>
            <div className="receipt-view__detail">
              <span className="text-slate-700">{labels.payer}:</span>
              <strong className="col-span-2 font-semibold text-slate-900">{receipt.payerName}</strong>
            </div>
            {receipt.receiptEmail && <div className="receipt-view__detail">
              <span className="text-slate-700">{bn ? 'পেমেন্টের ইমেইল' : 'Payment email'}:</span>
              <strong className="col-span-2 break-all text-slate-800">{receipt.receiptEmail}</strong>
            </div>}
            {receipt.paymentCategory !== 'TRAVEL_TAX' && <div className="receipt-view__detail">
              <span className="text-slate-700">{labels.tin}:</span>
              <strong className="col-span-2 font-mono-plex font-bold text-emerald-900">{taxpayerTinSummary}</strong>
            </div>}
            <div className="receipt-view__detail">
              <span className="text-slate-700">{labels.service}:</span>
              <strong className="col-span-2 font-semibold text-slate-900">{serviceSummary}</strong>
            </div>
            <div className="receipt-view__detail">
              <span className="text-slate-700">{labels.year}:</span>
              <strong className="col-span-2 font-bold text-slate-800">{assessmentYearSummary}</strong>
            </div>
            {receipt.paymentCategory !== 'TRAVEL_TAX' && <>
              <div className="receipt-view__detail">
                <span className="text-slate-700">{labels.zone}:</span>
                <strong className="col-span-2 text-slate-800">{receipt.taxZone}</strong>
              </div>
              <div className="receipt-view__detail">
                <span className="text-slate-700">{labels.circle}:</span>
                <strong className="col-span-2 text-slate-800">{receipt.taxCircle}</strong>
              </div>
            </>}
          </div>

          <div className="space-y-2">
            <h3 className="receipt-view__section-title">
              {receipt.isSimulatedDemo ? (bn ? 'পেমেন্ট রেকর্ডের অবস্থা' : 'Payment record status') : labels.treasurySection}
            </h3>
            <div className="receipt-view__detail">
              <span className="text-slate-700">{labels.paymentMethod}:</span>
              <strong className="col-span-2 font-medium text-slate-900">{paymentMethodLabels}</strong>
            </div>
            {!travelPreview && <div className="receipt-view__detail">
              <span className="text-slate-700">{labels.transaction}:</span>
              <strong className="col-span-2 font-mono-plex text-slate-700">{receipt.gatewayTransactionId}</strong>
            </div>}
            {!travelPreview && receipt.taxEventId && <div className="receipt-view__detail">
              <span className="text-slate-700">{bn ? 'কর ইভেন্ট আইডি:' : 'Tax event ID:'}</span>
              <strong className="col-span-2 font-mono-plex text-slate-700 break-all">{receipt.taxEventId}</strong>
            </div>}
            {(!travelPreview) && receipt.paymentTransactionId && <div className="receipt-view__detail">
              <span className="text-slate-700">{bn ? 'পেমেন্ট ট্রানজেকশন আইডি:' : 'Payment transaction ID:'}</span>
              <strong className="col-span-2 font-mono-plex text-slate-700 break-all">{receipt.paymentTransactionId}</strong>
            </div>}
            {!travelPreview && <div className="receipt-view__detail">
              <span className="text-slate-700">{labels.scroll}:</span>
              <strong className="col-span-2 font-mono-plex font-semibold text-emerald-900">
                {receipt.isSimulatedDemo ? (bn ? 'ট্রেজারি স্ক্রল ইস্যু হয়নি' : 'No Treasury scroll issued') : receipt.treasuryScrollNo || labels.pendingScroll}
              </strong>
            </div>}

            {travelPreview && <p className="receipt-view__summary-subtitle" role="status">{bn ? 'এটি সরকারি A-Challan বা ট্রেজারি নিষ্পত্তি নয়। ট্রেজারি স্ক্রল ইস্যু হয়নি।' : 'Not a government A-Challan or Treasury settlement. No Treasury scroll issued.'}</p>}
            {/* WITHHOLDING SPECIFIC SEPARATION */}
            {receipt.isWithholding && (
              <div className="mt-3 p-2 rounded bg-amber-50 border border-amber-200 text-[11px] space-y-1">
                <span className="font-bold text-amber-900 block flex items-center gap-1">
                  <Info className="w-3.5 h-3.5 text-amber-700" />
                  {labels.withholdingTitle}
                </span>
                <p className="text-amber-800 leading-tight">
                  {labels.deductedFor} <strong className="font-mono">{receipt.deducteeTin || (bn ? 'উল্লেখ নেই' : 'Unspecified')}</strong>. {labels.noAgentCredit}
                </p>
              </div>
            )}
          </div>
        </div>

        {receipt.travelDetails && <section className="receipt-view__breakdown" data-testid="travel-family-challan">
          <h3 className="receipt-view__section-title">{bn ? 'যাত্রীভিত্তিক ভ্রমণ কর' : 'Passenger-wise travel tax'}</h3>
          <div className="receipt-view__table">
            <table className="receipt-view__financial-table" aria-label={bn ? 'এক চালানে সব যাত্রীর কর' : 'All passengers in one challan'}>
              <thead><tr>
                <th scope="col">{bn ? 'যাত্রী' : 'Passenger'}</th>
                <th scope="col">{bn ? 'পাসপোর্ট' : 'Passport'}</th>
                <th scope="col">{bn ? 'বয়স' : 'Age'}</th>
                <th scope="col">{bn ? 'কর' : 'Tax'}</th>
              </tr></thead>
              <tbody>{receipt.travelDetails.passengers.map((item,index) => <tr key={index}>
                <td>{item.name}</td>
                <td>{item.passportMasked}</td>
                <td>{item.age ?? item.ageBand}{typeof item.age === 'number' && item.age <= 5 && <p className="receipt-view__summary-subtitle">{bn ? 'বয়সভিত্তিক করছাড়; যাচাই সাপেক্ষে' : 'Age-based exemption; subject to verification'}</p>}</td>
                <td>{formatCurrency(item.amount, language)}</td>
              </tr>)}</tbody>
              <tfoot><tr><th scope="row" colSpan={3}>{bn ? 'সর্বমোট ভ্রমণ কর' : 'Combined travel tax'}</th>
                <td>{formatCurrency(receipt.totalAmount, language)}</td></tr></tfoot>
            </table>
          </div>
          <dl className="receipt-view__detail receipt-view__travel-meta">
            <div><dt>{bn ? 'যাত্রার মাধ্যম' : 'Travel mode'}</dt><dd>{receipt.travelDetails.mode === 'LAND' ? (bn ? 'স্থলপথে' : 'Land') : (bn ? 'নৌপথে' : 'Water')}</dd></div>
            <div><dt>{bn ? 'যাত্রা বন্দর' : 'Departure port'}</dt><dd>{receipt.travelDetails.departurePort}</dd></div>
            <div><dt>{bn ? 'গন্তব্য ও তারিখ' : 'Destination and date'}</dt><dd>{receipt.travelDetails.destination} · {receipt.travelDetails.travelDate}</dd></div>
            <div><dt>{bn ? 'অর্থনৈতিক কোড' : 'Economic code'}</dt><dd>{formatSourceHeadSection(receipt.travelDetails.economicCode, 'economic-code')}</dd></div>
          </dl>
          <p className="receipt-view__summary-subtitle">{bn
            ? 'এই সংরক্ষিত রেকর্ড সরকারি A-Challan ইস্যু বা ট্রেজারি নিষ্পত্তির প্রমাণ নয়।'
            : 'This saved record is not proof of government A-Challan issuance or Treasury settlement.'}</p>
        </section>}
        {/* Keep one financial document view for both standard heads and reconciled allocations. */}
        {allocationBreakdown || (!receipt.travelDetails && (
        <div className="receipt-view__breakdown">
          <h3 className="receipt-view__section-title">
            {labels.breakdown}
          </h3>
          <div className="receipt-view__breakdown-content">
            <div className="receipt-view__cards" data-testid="receipt-breakdown-mobile">
              {receipt.items.map((item, idx) => (
                <article key={idx} className="p-3 space-y-3">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-700">{labels.headCode}</p>
                    <p className="break-all font-mono-plex text-xs font-semibold text-emerald-900">{formatSourceHeadSection(item.economicCode, 'economic-code')}</p>
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold leading-snug text-slate-900">{itemName(item)}</h4>
                    {item.note && <p className="mt-1 break-words text-[11px] leading-snug text-slate-600">{item.note}</p>}
                  </div>
                  <dl className="grid grid-cols-2 gap-x-3 gap-y-2 border-t border-slate-200 pt-3 text-xs">
                    <div><dt className="text-slate-700">{labels.tax}</dt><dd className="font-mono-plex font-medium text-slate-900">{formatCurrency(item.taxAmount, language)}</dd></div>
                    <div><dt className="text-slate-700">{labels.penalty}</dt><dd className="font-mono-plex font-medium text-slate-900">{formatCurrency(item.penaltyAmount, language)}</dd></div>
                    <div><dt className="text-slate-700">{labels.surcharge}</dt><dd className="font-mono-plex font-medium text-slate-900">{formatCurrency(item.surchargeAmount, language)}</dd></div>
                    <div><dt className="text-slate-700">{labels.interest}</dt><dd className="font-mono-plex font-medium text-slate-900">{formatCurrency(item.interestAmount, language)}</dd></div>
                  </dl>
                  <div className="flex items-center justify-between gap-3 border-t border-emerald-200 pt-2 font-semibold text-emerald-950">
                    <span>{labels.total}</span><span className="shrink-0 font-mono-plex">{formatCurrency(item.totalAmount, language)}</span>
                  </div>
                </article>
              ))}
              <div className="flex items-center justify-between gap-3 bg-emerald-50 px-3 py-3 text-sm font-bold text-emerald-950">
                <span>{labels.grandTotal}</span><span className="shrink-0 font-mono-plex">{formatCurrency(receipt.totalAmount, language)}</span>
              </div>
            </div>
            <div className="receipt-view__table" data-testid="receipt-breakdown-table">
            <table className="receipt-view__financial-table">
              <thead className="bg-slate-50 text-slate-600 font-semibold text-left">
                <tr>
                  <th scope="col" className="px-3 py-2.5">{labels.headCode}</th>
                  <th scope="col" className="px-3 py-2.5">{labels.description}</th>
                  <th scope="col" className="px-3 py-2.5 text-right">{labels.tax}</th>
                  <th scope="col" className="px-3 py-2.5 text-right">{labels.penalty}</th>
                  <th scope="col" className="px-3 py-2.5 text-right">{labels.surcharge}</th>
                  <th scope="col" className="px-3 py-2.5 text-right">{labels.interest}</th>
                  <th scope="col" className="px-3 py-2.5 text-right font-bold">{labels.total}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {receipt.items.map((item, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/50">
                    <td className="px-3 py-2 font-mono-plex text-emerald-900 font-medium whitespace-nowrap">
                      {formatSourceHeadSection(item.economicCode, 'economic-code')}
                    </td>
                    <td className="px-3 py-2 text-slate-800">
                      <div className="font-medium">
                        {itemName(item)}
                      </div>
                      {item.note && <div className="text-[11px] text-slate-700 italic">{item.note}</div>}
                    </td>
                    <td className="px-3 py-2 text-right font-mono-plex">{formatCurrency(item.taxAmount, language)}</td>
                    <td className="px-3 py-2 text-right font-mono-plex">{formatCurrency(item.penaltyAmount, language)}</td>
                    <td className="px-3 py-2 text-right font-mono-plex">{formatCurrency(item.surchargeAmount, language)}</td>
                    <td className="px-3 py-2 text-right font-mono-plex">{formatCurrency(item.interestAmount, language)}</td>
                    <td className="px-3 py-2 text-right font-mono-plex font-bold text-slate-900">
                      {formatCurrency(item.totalAmount, language)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-emerald-50/60 font-bold border-t-2 border-slate-300">
                <tr>
                  <td colSpan={6} className="px-3 py-2.5 text-right text-emerald-950 uppercase">
                    {labels.grandTotal}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono-plex text-sm text-emerald-950">
                    {formatCurrency(receipt.totalAmount, language)}
                  </td>
                </tr>
              </tfoot>
            </table>
            </div>
          </div>
        </div>
        ))}

  {receipt.paymentRemarks && <section className="receipt-view__breakdown" data-testid="receipt-payment-remarks">
    <h3 className="receipt-view__section-title">{bn?'চালানের মন্তব্য':'Challan remarks'}</h3>
    <p className="whitespace-pre-wrap break-words text-sm text-slate-700">{receipt.paymentRemarks}</p>
  </section>}
  </>;
}
