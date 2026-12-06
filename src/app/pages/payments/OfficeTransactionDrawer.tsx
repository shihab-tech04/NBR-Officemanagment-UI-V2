import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FileText } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { DynamicDetailsDrawer } from '../../components/drawers/DynamicDetailsDrawer';
import { PrimaryButton } from '../../components/buttons/PrimaryButton';
import { SecondaryButton } from '../../components/buttons/SecondaryButton';
import type { TableRow } from '../modulePageUtils';
import type { StoryPayment } from './story1OfficeApi';
import { getOfficePaymentItems, officeMoney, parseOfficeMoneyMinor, type OfficeReceiptInfo } from './officeTransactionDetails';
import {verifiedGiftDetails} from './story1PaymentPresentation';
import { OfficeReceiptModal } from './OfficeReceiptModal';
import { OfficePaymentCertificateModal } from './OfficePaymentCertificateModal';
import { officeCertificateReceipt } from './officeCertificateProjection';
import { OfficeAllocationTable } from './OfficeAllocationTable';
import { loadGuardedOfficeChallanRemarks, officeChallanRemarksRowValue, supportsOfficeChallanRemarks } from './officeChallanRemarks';

type Props = { row: TableRow | null; source: StoryPayment | null; scopeTin?:string; scopeYear?:string; onClose: () => void; onBackToCase?: () => void; onStartCorrection?: () => void };
const display = (value: unknown) => typeof value === 'string' && value.trim() ? value.trim() : '—';

/** Office register details use exactly the shared DynamicDetailsDrawer design.
 * Receipt is a separate shared AppModal document, never another drawer layout. */
export function OfficeTransactionDrawer({ row, source, scopeTin, scopeYear, onClose, onBackToCase, onStartCorrection }: Props) {
  const { t, i18n } = useTranslation('payment');
  const [receipt, setReceipt] = useState(false);
  const [certificateKey,setCertificateKey]=useState<string|null>(null);
  const remarksRequestVersion = useRef(0);
  const [guardedRemarks, setGuardedRemarks] = useState<{
    paymentId: string; status: 'idle' | 'loading' | 'ready' | 'error'; text: string | null
  }>({ paymentId: '', status: 'idle', text: null });
  const language = i18n.resolvedLanguage || 'en';
  const bn = language.startsWith('bn');
  const label = (en: string, bangla: string) => bn ? bangla : en;
  const ref = display(row?.payment_ref);
  const receiptReference=source?.details?.receiptReference?.trim()||'';
  const gift=source&&row?.payment_ref===source.id?verifiedGiftDetails(source):null;
  const certificateReference=source?.service==='GIFT_TAX'?'':source?.certificateReference?.trim()||'';
  useEffect(() => { setReceipt(false); setCertificateKey(null); }, [ref,scopeTin,scopeYear]);
  // Never attach a guarded source read to a different selected table row.
  const isChallanPayment = row?.payment_ref === source?.id &&
    supportsOfficeChallanRemarks(source?.service);
  // Never render the previous record's private remarks during the render before
  // the source-change effect resets asynchronous state.
  const currentRemarks = guardedRemarks.paymentId === source?.id ? guardedRemarks :
    { paymentId: source?.id ?? '', status: 'idle' as const, text: null };
  const requestGuardedRemarks = useCallback(async (paymentId: string, requestVersion: number) => {
    setGuardedRemarks({ paymentId, status: 'loading', text: null });
    try {
      const text = await loadGuardedOfficeChallanRemarks(paymentId);
      if (remarksRequestVersion.current === requestVersion)
        setGuardedRemarks({ paymentId, status: 'ready', text });
    } catch {
      if (remarksRequestVersion.current === requestVersion)
        setGuardedRemarks({ paymentId, status: 'error', text: null });
    }
  }, []);
  useEffect(() => {
    const paymentId = source?.id ?? '';
    const requestVersion = ++remarksRequestVersion.current;
    setGuardedRemarks({ paymentId, status: 'idle', text: null });
    if (!row || !source || !isChallanPayment) return;
    void requestGuardedRemarks(paymentId, requestVersion);
    return () => {
      if (remarksRequestVersion.current === requestVersion)
        remarksRequestVersion.current += 1;
    };
  }, [source?.id, row?.payment_ref, isChallanPayment, requestGuardedRemarks]);
  const retryGuardedRemarks = () => {
    if (!row || !source || !isChallanPayment) return;
    const requestVersion = ++remarksRequestVersion.current;
    void requestGuardedRemarks(source.id, requestVersion);
  };
  const items = useMemo(() => getOfficePaymentItems(source, scopeTin
    ? {taxpayerTin:scopeTin,assessmentYear:scopeYear}:undefined), [source,scopeTin,scopeYear]);
  // In Taxpayer 360 the projected amount must equal only this beneficiary's
  // reconciled SQL allocations; never export the full parent payment total.
  const scopedMinor = items.reduce((total,item)=>total+item.amountMinor,0);
  const sourceAmountMinor = parseOfficeMoneyMinor(row?.amount);
  const itemTotalCorrect = !scopeTin || (items.length>0 && Number.isSafeInteger(scopedMinor) &&
    Number.isSafeInteger(sourceAmountMinor) && scopedMinor===sourceAmountMinor);
  const receiptItems = itemTotalCorrect ? items : [];
  const certificate=useMemo(()=>officeCertificateReceipt(source,row?.payment_ref,row?.amount,scopeTin,scopeYear),[source,row?.payment_ref,row?.amount,scopeTin,scopeYear]);
  const currentCertificateKey=JSON.stringify([ref,scopeTin,scopeYear]);
  const showCertificate=!!certificate&&certificateKey===currentCertificateKey;
  const info: OfficeReceiptInfo = {
    reference: ref, date: display(row?.date), payer: display(row?.payer_name),
    taxpayer: display(row?.taxpayer_name), service: display(row?.payment_type),
    year: display(row?.assessment_year),
    amount: sourceAmountMinor===null?display(row?.amount):officeMoney(sourceAmountMinor,language),
    paymentStatus: display(row?.financial_receipt_status),
    creditStatus: display(row?.ledger_status), method: display(row?.payment_channel),
    ...(receiptReference?{receiptReference}:{}),
    ...(certificateReference?{certificateReference}:{}),
    ...(gift?{giftDetails:gift}:{}),
    ...(typeof source?.details?.batchId==='string'&&/^[0-9a-f-]{36}$/i.test(source.details.batchId)
      ? {batchId:source.details.batchId}:{}),
    ...(Number.isSafeInteger(source?.details?.batchItemIndex)&&Number.isSafeInteger(source?.details?.batchItemCount)
      ? {batchItemIndex:source?.details?.batchItemIndex,batchItemCount:source?.details?.batchItemCount}:{}),
  };

  // Explicit presentation whitelist: never pass serialized allocation JSON,
  // audit internals, or arbitrary database fields to the shared drawer.
  const detailRow: TableRow | null = row ? {
    taxpayer_name: info.taxpayer,
    status: info.paymentStatus,
    tin: display(row.tin),
    date: info.date,
    payer_name: info.payer,
    payment_type: info.service,
    assessment_year: info.year,
    amount: info.amount,
    payment_channel: info.method,
    ledger_status: info.creditStatus,
    ...(isChallanPayment ? { challan_remarks: officeChallanRemarksRowValue(currentRemarks.text, label('Office SQL remarks','অফিস SQL মন্তব্য')) } : {}),
    ...(gift?{gift_donor:gift.donor.name,gift_donor_tin:gift.donor.tin,gift_donee:gift.donee.name,gift_donee_tin:gift.donee.tin,gift_relationship:gift.donee.relationship??gift.donee.otherLabel??gift.donee.tag,gift_amount:officeMoney(gift.giftAmountMinor,language),gift_date:gift.giftDate,gift_description:gift.description,gift_remarks:gift.remarks}:{}),
    ...(receiptItems.length ? { allocation_items: String(receiptItems.length) } : {}),
    payment_ref: info.reference,
    tax_event_id: '—',
    payment_transaction_id: source?.id ?? '—',
    payer_tin: '—',
    income_year: '—',
    tax_zone: display(source?.details?.taxZone),
    tax_circle: display(source?.details?.taxCircle),
    payment_lifecycle: source ? 'recorded' : '—',
    activity_history: source ? 'recorded' : '—',
    tax_treatment: label('Not verified','যাচাই হয়নি'),
    where_this_counts: label('Recorded payment, not verified tax credit','পেমেন্ট নথিভুক্ত; কর ক্রেডিট যাচাই হয়নি'),
    acs_reference: display(row.acs_reference),
    // Source-backed deterministic reference only; not a claim that an
    // independently issued government certificate has been verified.
    certificate_reference: display(certificateReference),
    notice_reference: display(row.notice_reference),
  } : null;
  const groups: Array<[string, string, string]> = [
    ['payer_name', t('colPayer'), label('Payer & taxpayer','পরিশোধকারী ও করদাতা')],
    ['payer_tin', 'Payer TIN',label('Payer & taxpayer','পরিশোধকারী ও করদাতা')],
    ['tax_event_id',label('Tax event ID','কর ঘটনার আইডি'),label('Payment identity','পেমেন্ট পরিচিতি')],
    ['payment_transaction_id',label('Payment transaction ID','পেমেন্ট লেনদেন আইডি'),label('Payment identity','পেমেন্ট পরিচিতি')],
    ['income_year',label('Income year','আয়বর্ষ'),label('Payment information','পেমেন্টের তথ্য')],
    ['tax_zone',label('Tax zone','কর অঞ্চল'),label('Payment information','পেমেন্টের তথ্য')],
    ['tax_circle',label('Tax circle','কর সার্কেল'),label('Payment information','পেমেন্টের তথ্য')],
    ['payment_lifecycle',label('Payment lifecycle','পেমেন্টের ধাপসমূহ'),label('Payment lifecycle','পেমেন্টের ধাপসমূহ')],
    ['activity_history',label('Activity history','কার্যক্রমের ইতিহাস'),label('Activity history','কার্যক্রমের ইতিহাস')],
    ['tax_treatment',label('Tax treatment','কর সমন্বয়'),label('Tax treatment','কর সমন্বয়')],
    ['where_this_counts',label('Where this payment counts','এই পেমেন্ট কোথায় গণনা হয়'),label('Tax treatment','কর সমন্বয়')],
    ['payment_type', t('Service'), label('Payment information','পেমেন্টের তথ্য')],
    ['assessment_year', t('ay'), label('Payment information','পেমেন্টের তথ্য')],
    ['amount', t('colAmount'), label('Payment information','পেমেন্টের তথ্য')],
    ['payment_channel', label('Payment method','পেমেন্ট পদ্ধতি'),label('Payment information','পেমেন্টের তথ্য')],
    ...(isChallanPayment ? [
      ['challan_remarks', label('Challan remarks','চালানের মন্তব্য'), label('Payment information','পেমেন্টের তথ্য')],
    ] as Array<[string,string,string]> : []),
    ...(gift?[
      ['gift_donor',label('Donor','দাতা')],['gift_donor_tin',label('Donor TIN','দাতার টিআইএন')],['gift_donee',label('Donee','গ্রহীতা')],['gift_donee_tin',label('Donee TIN','গ্রহীতার টিআইএন')],['gift_relationship',label('Relationship','সম্পর্ক')],['gift_amount',label('Gift amount','দানের পরিমাণ')],['gift_date',label('Gift date','দানের তারিখ')],['gift_description',label('Description','দানের বিবরণ')],['gift_remarks',label('Remarks','মন্তব্য')],
    ].map(([key,name])=>[key,name,label('Gift details','দানের তথ্য')] as [string,string,string]):[]),
    ['ledger_status',label('Tax credit status','কর ক্রেডিটের অবস্থা'),label('Payment status','পেমেন্টের অবস্থা')],
    ['allocation_items',source?.service==='TRAVEL_TAX'
      ?label('Passengers and amounts','যাত্রী ও পরিমাণ'):label('Taxpayer allocations','করদাতা অনুযায়ী বণ্টন'),
      label('Payment breakdown','পেমেন্ট বিবরণ')],
    ['payment_ref',label('Transaction ID','লেনদেন আইডি'),label('References','রেফারেন্স')],
    ['acs_reference',label('Receipt reference','রসিদ রেফারেন্স'),label('References','রেফারেন্স')],
    ['certificate_reference',label('Payment certificate reference','পেমেন্ট সনদের রেফারেন্স'),label('References','রেফারেন্স')],
    ['notice_reference',label('Notice reference','নোটিশ রেফারেন্স'),label('References','রেফারেন্স')],
  ];

  const renderValue = (key: string) => key === 'challan_remarks' ? (
    <div aria-live="polite" data-testid="office-guarded-challan-remarks">
      {currentRemarks.status === 'loading' ? label('Loading verified remarks…','যাচাইকৃত মন্তব্য লোড হচ্ছে…') :
       currentRemarks.status === 'error' ? <div role="alert">
         <p>{label('Authorized Office remarks read unavailable','অনুমোদিত অফিস মন্তব্য পাওয়া যাচ্ছে না')}</p>
         <SecondaryButton size="sm" onClick={retryGuardedRemarks}>
           {label('Retry','আবার চেষ্টা করুন')}
         </SecondaryButton>
       </div> : currentRemarks.status === 'ready' && currentRemarks.text !== null ?
         <span style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{currentRemarks.text || '—'}</span> : '—'}
    </div>
  ) : key === 'payment_lifecycle' || key === 'activity_history' ? (
    <ol aria-label={key==='payment_lifecycle'?label('Payment lifecycle','পেমেন্টের ধাপসমূহ'):label('Activity history','কার্যক্রমের ইতিহাস')} className="space-y-2">
      {source && <li className="border-l-2 border-current pl-3 text-sm">
        <p className="font-semibold">{label('Payment record created','পেমেন্ট রেকর্ড তৈরি হয়েছে')}</p>
        <p>{Number.isFinite(Date.parse(source.createdAt))?new Date(source.createdAt).toLocaleString(bn?'bn-BD':'en-GB'):'—'}</p>
        <p>{label('Source: TaxPay SQL payment feed','উৎস: ট্যাক্সপে SQL পেমেন্ট ফিড')}</p>
      </li>}
      {source && <li className="border-l-2 border-current pl-3 text-sm">
        <p className="font-semibold">{label('Recorded status','নথিভুক্ত অবস্থা')}: {source.status.replace(/_/g,' ')}</p>
        <p>{label('No Treasury-settlement or tax-credit event confirmed','ট্রেজারি নিষ্পত্তি বা কর ক্রেডিট নিশ্চিত নয়')}</p>
      </li>}
    </ol>
  ) : key === 'allocation_items' ? (
    source?.service!=='TRAVEL_TAX'
      ? <OfficeAllocationTable items={receiptItems} language={language} total={info.amount} showAuthorization/>
      : <div className="office-shared-allocation-list">
      {receiptItems.map((item, index) => (
        <div className="office-shared-allocation-list__item" key={index}>
          <p><strong>{item.taxpayer}</strong><strong>{officeMoney(item.amountMinor, language)}</strong></p>
          <p>{item.service} · {item.assessmentYear}</p>
          {item.economicCode && <p>{label('Economic code', 'অর্থনৈতিক কোড')}: {item.economicCode}</p>}
          {item.authorization && <p>{label('Authorization', 'অনুমোদন')}: {item.authorization}</p>}
        </div>
      ))}
    </div>
  ) : undefined;

  return (
    <>
      <DynamicDetailsDrawer
        open={!!detailRow && !receipt && !showCertificate}
        onClose={onClose}
        title={label('Record Details','রেকর্ডের বিবরণ')}
        rowData={receipt || showCertificate ? null : detailRow}
        columns={[
          { key:'taxpayer_name',label:t('colTaxpayer'),groupLabel:'' },
          { key:'status',label:label('Payment status','পেমেন্টের অবস্থা'),groupLabel:'' },
          { key:'tin',label:'TIN',groupLabel:'' },
          { key:'date',label:t('colDate'),groupLabel:'' },
          ...groups.map(([key, fieldLabel, groupLabel]) => ({ key, label: fieldLabel, groupLabel, includeWhenEmpty: key === 'challan_remarks' })),
        ]}
        showActions={false}
        renderValue={renderValue}
        extraFooterActions={<>
          {onBackToCase&&<SecondaryButton size="sm" onClick={onBackToCase}>{label('Back to case','আবেদনে ফিরে যান')}</SecondaryButton>}
          {onStartCorrection&&itemTotalCorrect&&<SecondaryButton size="sm" onClick={onStartCorrection}>{label('Start correction','সংশোধন শুরু করুন')}</SecondaryButton>}
          {itemTotalCorrect
          ? <><PrimaryButton size="sm" icon={FileText} onClick={() => setReceipt(true)}>
              {label('View receipt','রসিদ দেখুন')}
            </PrimaryButton>{certificate&&<SecondaryButton size="sm" icon={FileText} onClick={()=>setCertificateKey(currentCertificateKey)}>{label('View payment certificate','পেমেন্ট সনদ দেখুন')}</SecondaryButton>}</>
          : <p role="alert" className="text-sm text-red-700">{label(
              'Payment allocation mismatch — receipt unavailable','পেমেন্টের বরাদ্দ মেলেনি — রসিদ অনুপলব্ধ')}</p>}
        </>}
      />
      {showCertificate&&certificate&&<OfficePaymentCertificateModal key={currentCertificateKey} receipt={certificate} language={language} onBack={()=>setCertificateKey(null)} onClose={()=>{setCertificateKey(null);onClose();}}/>}
      <OfficeReceiptModal
        open={!!detailRow && receipt}
        info={info}
        items={receiptItems}
        language={language}
        onBack={() => setReceipt(false)}
        onClose={() => { setReceipt(false); onClose(); }}
      />
    </>
  );
}
