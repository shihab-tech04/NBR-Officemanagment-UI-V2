import React from 'react';
import { Copy } from 'lucide-react';
import { CertificateBrandHeader } from './CertificateBrandHeader';
import { CertificateVerification } from './CertificateVerification';
import { CertificateDocumentFooter } from './CertificateDocumentFooter';
import { UnreconciledPaymentDetails } from './UnreconciledPaymentDetails';
import type { ChallanReceipt, Language } from '../../types/tax';
import { formatCurrency } from '../../services/numberFormat';
import { buildPaymentCertificateModel, canViewPaymentCertificate, formatCertificateLineReferences, isValidLocalSampleCertificateModel, type PaymentCertificateModel } from '../../services/paymentCertificateModel';
import '../../styles/payment-certificate-document.css';

interface Props {
  receipt: ChallanReceipt;
  language: Language;
  giftSimulationDetails?: React.ComponentProps<typeof UnreconciledPaymentDetails>['giftSimulationDetails'];
  simulationServiceName?: string;
  modelOverride?:PaymentCertificateModel;
}

export const PaymentCertificateDocument: React.FC<Props> = ({ receipt, language, giftSimulationDetails, simulationServiceName,modelOverride }) => {
  const model = modelOverride??buildPaymentCertificateModel(receipt);
  const bn = language === 'bn';
  const certificateAvailable=modelOverride?isValidLocalSampleCertificateModel(modelOverride):canViewPaymentCertificate(receipt);
  if (!model || !certificateAvailable) return (
    <article className="payment-certificate-document space-y-4" data-testid="payment-record-readonly" aria-label={bn?'পেমেন্টের বিবরণ':'Payment details'}>
      <header className="payment-certificate-document__header" data-testid="universal-certificate-header">
        <CertificateBrandHeader language={language} title={bn?'পেমেন্টের বিবরণ':'Payment details'}
          subtitle={bn?'সনদ পাওয়া যাচ্ছে না':'Certificate unavailable'}/>
        <div className="receipt-view__amount payment-certificate-document__total">
          <span>{bn?'রেকর্ডে মোট অর্থ':'Recorded total'}</span>
          <strong>{Number.isFinite(receipt.totalAmount)?formatCurrency(receipt.totalAmount,language):'—'}</strong>
        </div>
      </header>
      <UnreconciledPaymentDetails receipt={receipt} language={language} giftSimulationDetails={giftSimulationDetails} simulationServiceName={simulationServiceName}/>
      <CertificateDocumentFooter>
        <p role="status" data-testid="payment-certificate-unavailable">{bn?'এই রেকর্ডের সনদ পাওয়া যাচ্ছে না। সংরক্ষিত তথ্য শুধু দেখার জন্য।':'A payment certificate is not available for this record. Saved details are shown for reference only.'}</p>
        {receipt.isSimulatedDemo&&<p data-testid="certificate-record-type">{bn?'রেকর্ডের ধরন: নমুনা পেমেন্ট।':'Record type: Simulated payment.'}</p>}
        <p>{bn?'সরকারি কর-ক্রেডিট বা ব্যাংক/ট্রেজারি নিষ্পত্তির প্রমাণ নয়।':'Not proof of government tax credit or bank or Treasury settlement.'}</p>
      </CertificateDocumentFooter>
    </article>
  );

  const paymentDate = new Intl.DateTimeFormat(bn ? 'bn-BD' : 'en-GB', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Dhaka',
  }).format(new Date(model.paymentDate));
  const labels = bn ? {
    title: model.localPreview?'নমুনা পেমেন্ট সনদ':'পেমেন্ট সনদ',
    certificateRef: 'সনদ রেফারেন্স',
    paymentRef: 'পেমেন্ট রেফারেন্স',
    paymentDate: 'পেমেন্টের তারিখ',
    service: 'পেমেন্টের ধরন',
    assessmentYear: 'করবর্ষ',
    payer: 'পরিশোধকারী',
    payerTin: 'পরিশোধকারীর ই-টিআইএন',
    allocations: 'প্রাপক ও পেমেন্ট বরাদ্দ',
    recipient: model.travel ? 'যাত্রী' : 'করদাতা / ই-টিআইএন',
    taxHead: 'খাত / বিবরণ',
    year: model.travel ? 'যাত্রার তারিখ' : 'করবর্ষ',
    amount: 'বরাদ্দের পরিমাণ',
    total: 'মোট অর্থ',
    travel: 'ভ্রমণের তথ্য',
    mode: 'মাধ্যম',
    port: 'যাত্রা বন্দর',
    destination: 'গন্তব্য',
    travelDate: 'যাত্রার তারিখ',
    passport: 'পাসপোর্ট',
    nationality: 'জাতীয়তা',
    country: 'দেশ',
    age: 'বয়স',
    bangladeshi: 'বাংলাদেশি',
    foreign: 'বিদেশি',
    land: 'স্থলপথে',
    water: 'নৌপথে',
    note: 'এই সহজকর পেমেন্ট সনদটি সংরক্ষিত পেমেন্টের তথ্য নথিভুক্ত করে। এটি সরকারি কর-ক্রেডিট সনদ বা ব্যাংক/ট্রেজারি নিষ্পত্তির প্রমাণ নয়।',
    copy: 'সনদ রেফারেন্স কপি করুন',
  } : {
    title: model.localPreview?'Sample payment certificate':'Payment certificate',
    certificateRef: 'Certificate reference',
    paymentRef: 'Payment reference',
    paymentDate: 'Payment date',
    service: 'Payment service',
    assessmentYear: 'Assessment year',
    payer: 'Paid by',
    payerTin: 'Payer e-TIN',
    allocations: 'Recipients and payment allocations',
    recipient: model.travel ? 'Passenger' : 'Taxpayer / e-TIN',
    taxHead: 'Tax head / description',
    year: model.travel ? 'Travel date' : 'Assessment year',
    amount: 'Allocated amount',
    total: 'Total amount',
    travel: 'Travel details',
    mode: 'Travel mode',
    port: 'Departure port',
    destination: 'Destination',
    travelDate: 'Travel date',
    passport: 'Passport',
    nationality: 'Nationality',
    country: 'Country',
    age: 'Age',
    bangladeshi: 'Bangladeshi',
    foreign: 'Foreign',
    land: 'Land',
    water: 'Water',
    note: 'This Sohojkor payment certificate records the linked payment. It is not a government tax-credit certificate or proof of bank or Treasury settlement.',
    copy: 'Copy certificate reference',
  };
  const jurisdiction = !model.travel && model.lines.every(line => line.recipientTin === receipt.taxpayerTin)
    ? [receipt.taxCircle,receipt.taxZone].filter(value=>value?.trim() && value.trim()!=='—').join(', ') : '';
  const paymentMethods = {
    BKASH:'bKash',NAGAD:'Nagad',ROCKET:'Rocket',SONALI_E_SHEBA:'Sonali e-Sheba',
    A_CHALLAN_CARD:'A-Challan card',BEFTN_RTGS:'BEFTN / RTGS',INTERNET_BANKING:'Internet Banking',
    VISA:'Visa',MASTERCARD:'Mastercard',BANK_BRANCH:'Bank branch',SIMULATED:bn?'নমুনা পেমেন্ট':'Simulated payment',
  };
  const numberLabel = (value: number) => value === undefined ? '—'
    : value.toLocaleString(bn ? 'bn-BD' : 'en-BD');

  return (
    <article className="payment-certificate-document space-y-4" data-testid="payment-certificate-document"
      aria-label={labels.title}>
      <header className="payment-certificate-document__header" data-testid="universal-certificate-header">
        <CertificateBrandHeader language={language} title={labels.title} subtitle={bn ? model.serviceBn : model.serviceEn}
          year={model.assessmentYears.length ? labels.assessmentYear + ': ' + model.assessmentYears.join(', ') : undefined}/>
        <div className="receipt-view__amount payment-certificate-document__total">
          <span>{labels.total}</span>
          <strong data-testid="payment-certificate-total">{formatCurrency(model.totalMinor / 100, language)}</strong>
        </div>
      </header>

      <section className="receipt-view__reference-strip" aria-label={labels.title}>
        <div data-testid="payment-certificate-reference">
          <span className="text-slate-700 block">{labels.certificateRef}</span>
          <div className="flex items-center gap-1.5 mt-0.5">
            <strong className="receipt-view__reference-number font-mono-plex break-all">{model.certificateReference}</strong>
            <button type="button" className="receipt-view__copy no-print" aria-label={labels.copy}
              title={labels.copy} onClick={() => navigator.clipboard?.writeText(model.certificateReference)}>
              <Copy className="w-3.5 h-3.5" aria-hidden="true"/>
            </button>
          </div>
        </div>
        <div>
          <span className="text-slate-700 block">{labels.paymentRef}</span>
          <strong className="font-mono-plex break-all">{model.paymentReference}</strong>
        </div>
        <div>
          <span className="text-slate-700 block">{labels.paymentDate}</span>
          <strong>{paymentDate}</strong>
        </div>
      </section>

      <section className="receipt-view__parties payment-certificate-document__metadata" aria-label={labels.payer}>
        <div className="space-y-2">
          <h3 className="receipt-view__section-title">{labels.payer}</h3>
          <div className="receipt-view__detail">
            <span className="text-slate-700">{labels.payer}:</span>
            <strong className="col-span-2 text-slate-900">{model.payerName}</strong>
          </div>
          {model.payerTin && <div className="receipt-view__detail">
            <span className="text-slate-700">{labels.payerTin}:</span>
            <strong className="col-span-2 font-mono-plex text-slate-900">{model.payerTin}</strong>
          </div>}
          <div className="receipt-view__detail">
            <span className="text-slate-700">{labels.service}:</span>
            <strong className="col-span-2 text-slate-900">{bn ? model.serviceBn : model.serviceEn}</strong>
          </div>
          {receipt.paymentMethod && <div className="receipt-view__detail">
            <span className="text-slate-700">{bn?'পেমেন্ট পদ্ধতি':'Payment method'}:</span>
            <strong className="col-span-2 text-slate-900">{paymentMethods[receipt.paymentMethod] || '—'}</strong>
          </div>}
          {model.localPreview && !model.travel && receipt.tokenNumber && <div className="receipt-view__detail">
            <span className="text-slate-700">{bn?'নমুনা অনুসন্ধান রেফারেন্স':'Sample lookup reference'}:</span>
            <strong className="col-span-2 font-mono-plex break-all">{receipt.tokenNumber}</strong>
          </div>}
          {receipt.receiptEmail && <div className="receipt-view__detail">
            <span className="text-slate-700">{bn?'পেমেন্টের ইমেইল':'Payment email'}:</span>
            <strong className="col-span-2 text-slate-900 break-all">{receipt.receiptEmail}</strong>
          </div>}
          {jurisdiction && <div className="receipt-view__detail">
            <span className="text-slate-700">{bn?'কর অধিক্ষেত্র':'Taxpayer jurisdiction'}:</span>
            <strong className="col-span-2 text-slate-900">{jurisdiction}</strong>
          </div>}
          {model.assessmentYears.length > 0 && <div className="receipt-view__detail">
            <span className="text-slate-700">{labels.assessmentYear}:</span>
            <strong className="col-span-2 text-slate-900">{model.assessmentYears.join(', ')}</strong>
          </div>}
        </div>
        {model.travel && <div className="space-y-2" data-testid="payment-certificate-travel-details">
          <h3 className="receipt-view__section-title">{labels.travel}</h3>
          <div className="receipt-view__detail">
            <span className="text-slate-700">{labels.mode}:</span>
            <strong className="col-span-2">{model.travel.mode === 'LAND' ? labels.land : labels.water}</strong>
          </div>
          <div className="receipt-view__detail">
            <span className="text-slate-700">{labels.port}:</span>
            <strong className="col-span-2">{model.travel.departurePort}</strong>
          </div>
          <div className="receipt-view__detail">
            <span className="text-slate-700">{labels.destination}:</span>
            <strong className="col-span-2">{model.travel.destination}</strong>
          </div>
          <div className="receipt-view__detail">
            <span className="text-slate-700">{labels.travelDate}:</span>
            <strong className="col-span-2">{model.travel.travelDate}</strong>
          </div>
        </div>}
      </section>

      <section className="receipt-view__breakdown">
        <h3 className="receipt-view__section-title">{labels.allocations}</h3>
        <div className="payment-certificate-document__allocation-table" data-testid="payment-certificate-allocation-table-wrap">
          <table className="receipt-view__financial-table payment-certificate-document__table"
            data-testid="payment-certificate-allocation-table" aria-label={labels.allocations}>
            <thead>
              <tr>
                <th scope="col">{labels.recipient}</th>
                <th scope="col">{labels.taxHead}</th>
                <th scope="col">{labels.year}</th>
                <th scope="col" className="text-right">{labels.amount}</th>
              </tr>
            </thead>
            <tbody>
              {model.lines.map((line, index) => (
                <tr key={model.paymentTransactionId + ':' + index} data-testid="payment-certificate-line-row">
                  <td>
                    <strong>{line.recipientName}</strong>
                    {line.recipientTin && <span className="block break-all font-mono-plex text-xs">{line.recipientTin}</span>}
                    {line.passportMasked && <span className="block text-xs">{labels.passport}: {line.passportMasked}</span>}
                    {line.nationality && <span className="block text-xs">
                      {labels.nationality}: {line.nationality === 'Bangladeshi' ? labels.bangladeshi : labels.foreign}
                      {line.country ? ' · ' + labels.country + ': ' + line.country : ''}
                    </span>}
                    {line.age !== undefined && <span className="block text-xs">{labels.age}: {numberLabel(line.age)}</span>}
                  </td>
                  <td>
                    <span>{bn ? line.descriptionBn : line.descriptionEn}</span>
                    {formatCertificateLineReferences(line, language).map(ref => (
                      <span key={ref} className="block font-mono-plex text-xs">{ref}</span>
                    ))}
                  </td>
                  <td>{line.assessmentYear ?? model.travel?.travelDate ?? '—'}</td>
                  <td className="text-right font-mono-plex font-semibold">{formatCurrency(line.amountMinor / 100, language)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" colSpan={3} className="text-right">{labels.total}</th>
                <td className="text-right font-mono-plex font-bold" data-testid="payment-certificate-total-row">
                  {formatCurrency(model.totalMinor / 100, language)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
        <div className="payment-certificate-document__mobile-lines" data-testid="payment-certificate-mobile-lines">
          {model.lines.map((line, index) => (
            <article key={model.paymentTransactionId + ':mobile:' + index}
              className="border-b border-slate-200 px-3 py-3 last:border-b-0"
              data-testid="payment-certificate-line-card">
              <div className="space-y-1">
                <strong className="block break-words text-slate-900">{line.recipientName}</strong>
                {line.recipientTin && <span className="block break-all font-mono-plex text-xs text-slate-700">{line.recipientTin}</span>}
                {line.passportMasked && <span className="block text-xs">{labels.passport}: {line.passportMasked}</span>}
                {line.nationality && <span className="block text-xs">
                  {labels.nationality}: {line.nationality === 'Bangladeshi' ? labels.bangladeshi : labels.foreign}
                  {line.country ? ' · ' + labels.country + ': ' + line.country : ''}
                </span>}
                {line.age !== undefined && <span className="block text-xs">{labels.age}: {numberLabel(line.age)}</span>}
              </div>
              <dl className="mt-2 grid grid-cols-2 gap-2 text-xs">
                <div className="col-span-2"><dt className="text-slate-700">{labels.taxHead}</dt>
                  <dd className="mt-1 break-words font-medium text-slate-900">{bn ? line.descriptionBn : line.descriptionEn}
                    {formatCertificateLineReferences(line, language).map(ref => (
                      <span key={ref} className="block font-mono-plex">{ref}</span>
                    ))}
                  </dd>
                </div>
                <div><dt className="text-slate-700">{labels.year}</dt>
                  <dd className="mt-1 font-medium text-slate-900">{line.assessmentYear ?? model.travel?.travelDate ?? '—'}</dd>
                </div>
                <div className="text-right"><dt className="text-slate-700">{labels.amount}</dt>
                  <dd className="mt-1 font-mono-plex font-bold text-taxpay-dark">{formatCurrency(line.amountMinor / 100, language)}</dd>
                </div>
              </dl>
            </article>
          ))}
          <div className="flex items-center justify-between gap-3 bg-taxpay-light px-3 py-3 text-sm font-bold text-taxpay-dark">
            <span>{labels.total}</span><span className="shrink-0 font-mono-plex">{formatCurrency(model.totalMinor / 100, language)}</span>
          </div>
        </div>
      </section>

      {receipt.paymentRemarks && <section className="receipt-view__breakdown" data-testid="receipt-payment-remarks">
        <h3 className="receipt-view__section-title">{bn?'পেমেন্টের মন্তব্য':'Payment remarks'}</h3>
        <p className="whitespace-pre-wrap break-words">{receipt.paymentRemarks}</p>
      </section>}
      <CertificateDocumentFooter>
        {receipt.isSimulatedDemo && <p data-testid="certificate-record-type">{bn?'রেকর্ডের ধরন: নমুনা পেমেন্ট।':'Record type: Simulated payment.'}</p>}
        <p>{labels.note}</p>
        {receipt.isSimulatedDemo && <p>{bn?'ট্রেজারি স্ক্রল ইস্যু হয়নি':'No Treasury scroll issued'}</p>}
        {receipt.isWithholding && <p>{bn?'এই রেকর্ডে কর কর্তনকারীর ব্যক্তিগত কর ক্রেডিট প্রতিষ্ঠিত হয় না।':'Withholding-agent tax credit is not established by this record.'}</p>}
        {model.localPreview?<p data-testid="certificate-local-preview">{bn?'স্থানীয় নমুনা; সার্ভারে যাচাইযোগ্য নয়।':'Local sample; no server verification is available.'}</p>:<CertificateVerification transactionId={model.paymentTransactionId} language={language}/>}
        <p className="font-mono-plex break-all">{model.certificateReference}</p>
      </CertificateDocumentFooter>
    </article>
  );
};
