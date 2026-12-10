import {recordedOfficeParentJurisdiction} from './recordedOfficeJurisdiction';
import type { StoryPayment } from './story1OfficeApi';
import { getOfficePaymentItems, officeMoney } from './officeTransactionDetails';
import { paymentServiceName } from './story1PaymentPresentation';
import type { TableRow } from '../modulePageUtils';

const text = (value:unknown):string => typeof value==='string'&&value.trim() ? value.trim() : '—';
const money = (value:unknown):string => typeof value==='number'&&Number.isSafeInteger(value)&&value>=0?officeMoney(value):'—';
const assessmentYear=(value:string)=>value||'—';

/** The same mirrored SQL payment records used by Office Payments.
 * Never infer a government credit, debit, demand or running tax balance from a
 * saved payment or a Treasury-looking receipt. No synthetic TIN attribution. */
export function projectMirroredTaxLedgerRows(records:readonly StoryPayment[]):TableRow[]{
  return records.flatMap(payment=>{
    const items=getOfficePaymentItems(payment);
    const d=payment.details;
    const date=Number.isFinite(Date.parse(payment.createdAt))
      ?new Date(payment.createdAt).toISOString().slice(0,10):'—';
    const hasUnresolvedAllocations=Boolean(d?.allocations?.length||d?.receiptSnapshot?.allocationItems?.length||
      d?.lines?.some(line=>typeof line?.beneficiary==='string'));
    const sourceRows=items.length
      ?items.map((item,index)=>({
        id:payment.id+':'+index,
        name:item.taxpayer,
        tin:typeof item.taxpayerTin==='string'&&/^\d{12,13}$/.test(item.taxpayerTin)?item.taxpayerTin:'—',
        particulars:item.service+(item.economicCode?' · '+item.economicCode:''),
        ay:assessmentYear(item.assessmentYear),
        amount:money(item.amountMinor),
        economic_code:item.economicCode||'—',
        tax_zone:text(item.taxZone),tax_range:text(item.taxRange),tax_circle:text(item.taxCircle)
      }))
      :[{
        id:payment.id, name:text(d?.taxpayerName),
        tin:!hasUnresolvedAllocations&&/^\d{12,13}$/.test(d?.taxpayerTin||'')?d!.taxpayerTin!:'—',
        particulars:paymentServiceName[payment.service]||payment.service,
        ay:text(d?.assessmentYear),amount:money(payment.amountMinor),
        economic_code:'—',
        tax_zone:hasUnresolvedAllocations||payment.service==='TRAVEL_TAX'?'—':text(recordedOfficeParentJurisdiction(d,'taxZone')),
        tax_range:hasUnresolvedAllocations||payment.service==='TRAVEL_TAX'?'—':text(recordedOfficeParentJurisdiction(d,'taxRange')),
        tax_circle:hasUnresolvedAllocations||payment.service==='TRAVEL_TAX'?'—':text(recordedOfficeParentJurisdiction(d,'taxCircle'))
      }];
    return sourceRows.map(item=>({
      ...item,
      transaction_date:date,
      reference:payment.id,
      payment_transaction_id:payment.id,
      tax_event_id:'—',
      payer_name:text(d?.payerName)!=='—'?text(d?.payerName):text(d?.payerId),
      payment_type:paymentServiceName[payment.service]||payment.service,
      assessment_year:item.ay,
      income_year:'—',
      zone:item.tax_zone,range:item.tax_range,circle:item.tax_circle,
      payment_channel:text(d?.paymentChannel)!=='—'?text(d?.paymentChannel):text(d?.paymentMethod),
      receipt_reference:text(d?.receiptReference),
      receipt_status:payment.status.replaceAll('_',' '),
      credit_status:'Tax credit not verified',
      debit:'—',credit:'—',balance:'—',
      liability_settled:'Not verified',remaining_balance:'Not verified',
      activity_history:(date==='—'?'Date unavailable':date)+' · Payment record created · '+payment.status.replaceAll('_',' '),
      where_this_counts:'Recorded payment only. A source-confirmed tax-ledger credit is not available.',
      status:payment.status.replaceAll('_',' '),
      source:'TaxPay → SQL → Office payment mirror'
    }));
  });
}
