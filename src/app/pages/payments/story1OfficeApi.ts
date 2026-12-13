/** Existing Office Payments screen data adapter for Story 1 simulated payments. */
import { getAuditSqlClient, isSharedAuditMode } from "../audit/auditSharedSql";
import { getOfficeCmsAuthClient } from "../../services/officeCmsBridge";
const ENDPOINT='https://ihbtabrvmyiwikqqbhrf.supabase.co/functions/v1/demo-story1-office';
export type GiftTaxDetails = {donor:{tin:string;name:string};donee:{tin:string;name:string;tag:string;relationship:string|null;otherLabel:string|null};giftAmountMinor:number;estimatedTaxMinor:number;giftDate:string;description:string;remarks:string};
export type RecordedJurisdiction = {jurisdictionSource?:'DEMO_FIXTURE'|'UNAVAILABLE';taxZone?:string;taxRange?:string;taxCircle?:string};
export type RecordedSingleRecipientIdentity = RecordedJurisdiction & {version:1;taxpayerTin:string;taxpayerName:string};
export type StoryPayment = {
  id:string;service:string;amountMinor:number;status:string;createdAt:string;certificateReference?:string;
  details?:{
    payerId?:string;payerName?:string;payerTin?:string;taxpayerName?:string;taxpayerTin?:string;assessmentYear?:string;
    taxZone?:string;taxRange?:string;taxCircle?:string;receiptReference?:string;
    jurisdictionContractVersion?:number;recipientIdentitySnapshot?:RecordedSingleRecipientIdentity;combinedPayment?:boolean;
    paymentChannel?:string;paymentMethod?:string;
    lines?:Array<{beneficiary?:string;amountMinor?:number;category?:string;assessmentYear?:string;authorizationId?:string;headId?:number;economicCode?:string;headNameEn?:string;serviceCode?:string;isWithholding?:boolean;totalAmount?:number;[key:string]:unknown}>;
    allocations?:Array<RecordedJurisdiction & {allocationId?:string;taxpayerTin?:string;taxpayerName?:string;headId?:number;amountMinor?:number;assessmentYear?:string;serviceCode?:string;isWithholding?:boolean}>;
    batchId?:string;batchItemId?:string;batchItemIndex?:number;batchItemCount?:number;
    receiptMobile?:string;noticeReference?:string;
    payerMode?:string;incomeTaxType?:string;travelRoute?:string;travelMode?:string;departurePort?:string;destination?:string;economicCode?:string;
    travelDate?:string;passengerName?:string;passportNumberMasked?:string|null;
    passengers?:Array<{passengerName?:string;name?:string;passportNumberMasked?:string|null;nationality?:string;country?:string;age?:number;amountMinor?:number;amount?:number}>;
    giftDetails?:GiftTaxDetails;challanRemarks?:string;
    receiptSnapshot?:{taxpayerTin?:string;taxpayerName?:string;payerTin?:string;isRepresentativePayment?:boolean;taxZone?:string;taxRange?:string;taxCircle?:string;recipientIdentitySnapshot?:RecordedSingleRecipientIdentity;giftDetails?:GiftTaxDetails;paymentCategory?:string;totalAmount?:number;challanNo?:string;receiptReference?:string;items?:Array<Record<string,unknown>>;allocationItems?:Array<Record<string,unknown>>;travelDetails?:{passengers?:Array<Record<string,unknown>>}};
  };
};
export type StoryNotice = {id:number;paymentId:string;type:string;createdAt:string};
/**
 * The verified 18-Oct browser-run fixture TIN is present in the legacy API
 * archive because old CI built against the live development endpoint. Exclude
 * only its closed 06:55–07:01 UTC interval from the operational UI.
 * Never delete/mutate source records or hide later payments using that TIN.
 */
const knownLegacyBrowserTest=(p:StoryPayment):boolean=>
  p.details?.payerName==='Taxpayer / withholding agent' &&
  p.details?.taxpayerTin==='123456789012' &&
  Number.isFinite(Date.parse(p.createdAt)) &&
  Date.parse(p.createdAt)>=Date.parse('2026-10-18T06:55:00Z') &&
  Date.parse(p.createdAt)<Date.parse('2026-10-18T07:01:00Z');

async function get<T>(path:string):Promise<T> {
  // Reuse the existing Office Auth connection; Audit shared mode is opt-in.
  const client=isSharedAuditMode()?getAuditSqlClient():getOfficeCmsAuthClient();
  const {data:identity,error:identityError}=await client.auth.getUser();
  if(identityError||!identity.user||identity.user.is_anonymous)
    throw Error('Verified Office officer sign-in is required');
  const {data:session,error:sessionError}=await client.auth.getSession();
  if(sessionError||!session.session||session.session.user.id!==identity.user.id||
     typeof session.session.access_token!=='string'||!session.session.access_token)
    throw Error('Office officer session changed; sign in again');
  const response=await fetch(ENDPOINT+path,{headers:{
    'Accept':'application/json','Authorization':'Bearer '+session.session.access_token
  },cache:'no-store',signal:AbortSignal.timeout(30000)});
  if(response.status===401||response.status===403)
    throw Error('Authorized Office payment officer access is required');
  if(!response.ok)throw Error('Office transactions temporarily unavailable');
  const json=await response.json() as {success:boolean;data:T};
  if(!json?.success||json.data==null)throw Error('Invalid Office payment response');
  return json.data;
}
/** All UI-submitted transactions; no fixed 100-record cut-off. */
export async function getStoryPayments():Promise<StoryPayment[]> {
  const records=new Map<string,StoryPayment>();
  const pageSize=100;
  // Follow the SQL-reported total instead of silently dropping records after
  // page 100. A bounded maximum protects browsers from erroneous API totals.
  const maxPages=2000;
  let total=0;
  for(let page=1;page<=maxPages;page++){
    const result=await get<{items:StoryPayment[];total:number;page:number}>('/payments?page='+page+'&perPage='+pageSize);
    if(!Array.isArray(result.items)||!Number.isSafeInteger(result.total)||result.total<0||
       result.page!==page||result.items.length>pageSize)
      throw Error('Invalid transaction page');
    total=Math.max(total,result.total);
    for(const payment of result.items) {
      if(!payment||typeof payment.id!=='string'||!payment.id)throw Error('Invalid payment identity');
      const prior=records.get(payment.id);
      // Offset pagination may overlap while new Office source rows arrive.
      // A repeated immutable parent is harmless only if its source snapshot
      // agrees exactly. Never silently replace a payment with a conflicting
      // amount/status/recipient projection and later report it as complete.
      if(prior&&JSON.stringify([
        prior.service,prior.status,prior.amountMinor,prior.createdAt,
        prior.certificateReference??null,prior.details??null,
      ])!==JSON.stringify([
        payment.service,payment.status,payment.amountMinor,payment.createdAt,
        payment.certificateReference??null,payment.details??null,
      ]))throw Error('Payment history changed during pagination; retry');
      if(!prior)records.set(payment.id,payment);
    }
    // Offset pages can change while new payments are arriving: never
    // represent missing or duplicated pages as a complete history.
    if(records.size>=total)return [...records.values()].filter(p=>!knownLegacyBrowserTest(p));
    if(result.items.length===0||page>=Math.ceil(total/pageSize)+2)
      throw Error('Payment history changed during pagination; retry');
  }
  throw Error('Payment history exceeds the safe retrieval limit');
}
/** One page paired with the Office bell's newest SQL events (not a history scan). */
export async function getRecentStoryPayments(): Promise<StoryPayment[]> {
  const page = await get<{items:StoryPayment[];total:number;page:number}>('/payments?page=1&perPage=100');
  if(!Array.isArray(page.items)||!Number.isSafeInteger(page.total)||page.total<0)
    throw Error('Invalid latest simulated transactions');
  return page.items.filter(payment=>!knownLegacyBrowserTest(payment));
}
export const getStoryNotices=()=>get<StoryNotice[]>('/notifications');
