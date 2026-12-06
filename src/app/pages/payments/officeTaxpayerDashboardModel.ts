import type {StoryPayment} from './story1OfficeApi';
import type {OfficeCorrectionInquiry,OfficeCorrectionQueue,OfficeInitiatedCorrection} from './correctionReviewApi';
import {
  NOT_RECORDED,
  overviewAuthorizedCorrections,
  overviewDate,
  overviewLines,
  overviewParents,
  recordedService,
  type OverviewLine,
} from './officePaymentReferenceModel';
import {demoTinFor} from './story1PaymentPresentation';

export type TaxpayerDashboardFilters={
  year:string;
  service:string;
  head:string;
  from:string;
  to:string;
};

export const emptyTaxpayerDashboardFilters:TaxpayerDashboardFilters={
  year:'',
  service:'',
  head:'',
  from:'',
  to:'',
};

export type TaxpayerResponsibilityKey=
  | 'Own Tax Payments'
  | 'Payments Facilitated for Others'
  | 'Payments Received from Others'
  | 'Mixed'
  | typeof NOT_RECORDED;

export const BASE_TAXPAYER_RESPONSIBILITY_KEYS=[
  'Own Tax Payments',
  'Payments Facilitated for Others',
  'Payments Received from Others',
] as const;

export type TaxpayerIdentityScope={
  tin:string;
  accountId?:string|null;
  verifiedTin?:string|null;
};

const validTin=(v:unknown):v is string=>typeof v==='string'&&/^\d{12,13}$/.test(v);
const cleanText=(v:unknown)=>typeof v==='string'?v.trim():'';

function buildTinSet(scope:TaxpayerIdentityScope):Set<string>{
  const tins=new Set<string>();
  if(validTin(scope.tin))tins.add(scope.tin);
  if(validTin(scope.verifiedTin))tins.add(scope.verifiedTin);
  return tins;
}

export type PayerResolution={payerKnown:boolean;isPayer:boolean};

export function resolveTaxpayerPayerRole(
  payment:StoryPayment,
  scope:TaxpayerIdentityScope,
  accountTinMap?:ReadonlyMap<string,string>,
):PayerResolution{
  const tins=buildTinSet(scope);
  if(!tins.size&&!cleanText(scope.accountId))return {payerKnown:false,isPayer:false};
  const d=payment.details;
  if(validTin(d?.payerTin)){
    return {payerKnown:true,isPayer:tins.has(d.payerTin)};
  }
  const payerId=cleanText(d?.payerId);
  if(payerId){
    if(scope.accountId&&payerId===scope.accountId){
      return {payerKnown:true,isPayer:true};
    }
    const mappedTin=accountTinMap?.get(payerId)||demoTinFor(payerId);
    if(validTin(mappedTin)){
      return {payerKnown:true,isPayer:tins.has(mappedTin)};
    }
    if(scope.accountId&&/^user(?:[1-9]|[1-4][0-9]|5[0-5])$/.test(payerId)){
      return {payerKnown:true,isPayer:false};
    }
  }
  return {payerKnown:false,isPayer:false};
}

/** Combined payer scope requires the recorded payer TIN or its verified Office binding. */
export function canViewTaxpayerPaymentParent(
  payment:StoryPayment,
  scope:TaxpayerIdentityScope,
  accountTinMap?:ReadonlyMap<string,string>,
):boolean{
  const recordedTin=cleanText(payment.details?.payerTin);
  if(validTin(recordedTin)){
    return recordedTin===scope.tin||recordedTin===scope.verifiedTin;
  }
  if(!scope.verifiedTin||!/^\d{12}$/.test(scope.verifiedTin))return false;
  return resolveTaxpayerPayerRole(payment,{tin:scope.verifiedTin,accountId:scope.accountId},accountTinMap).isPayer;
}

/** Collect OverviewLines belonging strictly to one taxpayer without leaking
 * combined-payment totals or other recipients' allocations to non-payer recipients. */
export function taxpayerScopedLines(
  payments:readonly StoryPayment[],
  scope:TaxpayerIdentityScope,
  accountTinMap?:ReadonlyMap<string,string>,
):OverviewLine[]{
  const tins=buildTinSet(scope);
  if(!tins.size)return [];
  const allLines=overviewLines(payments);
  const parentScope=new Map<string,boolean>();
  for(const line of allLines){
    if(!parentScope.has(line.parent.id)){
      parentScope.set(line.parent.id,canViewTaxpayerPaymentParent(line.parent,scope,accountTinMap));
    }
  }
  return allLines.filter(line=>{
    if(parentScope.get(line.parent.id))return true;
    return Boolean(line.tin&&tins.has(line.tin));
  });
}

export function filterTaxpayerDashboardLines(
  lines:readonly OverviewLine[],
  filters:TaxpayerDashboardFilters,
):OverviewLine[]{
  return lines.filter(line=>{
    const date=overviewDate(line.parent.createdAt);
    return (!filters.year||line.year===filters.year)&&
      (!filters.service||recordedService(line.parent)===filters.service)&&
      (!filters.head||line.headKey===filters.head)&&
      (!filters.from||Boolean(date)&&date>=filters.from)&&
      (!filters.to||Boolean(date)&&date<=filters.to);
  });
}

export type TaxpayerResponsibilityGroup={
  key:TaxpayerResponsibilityKey;
  count:number;
};

/** Classify each distinct payment in the scoped selection into exactly one
 * responsibility category, preserving Mixed payments without double counting. */
export function taxpayerResponsibilityGroups(
  allPayments:readonly StoryPayment[],
  scopedLines:readonly OverviewLine[],
  scope:TaxpayerIdentityScope,
  accountTinMap?:ReadonlyMap<string,string>,
):TaxpayerResponsibilityGroup[]{
  const tins=buildTinSet(scope);
  const allLines=overviewLines(allPayments);
  const linesByParent=new Map<string,OverviewLine[]>();
  for(const line of allLines){
    const existing=linesByParent.get(line.parent.id)??[];
    existing.push(line);
    linesByParent.set(line.parent.id,existing);
  }
  const parents=overviewParents(scopedLines);
  const counts=new Map<TaxpayerResponsibilityKey,number>();
  const add=(key:TaxpayerResponsibilityKey)=>counts.set(key,(counts.get(key)??0)+1);

  for(const payment of parents){
    const rows=linesByParent.get(payment.id)??[];
    const {payerKnown,isPayer}=resolveTaxpayerPayerRole(payment,scope,accountTinMap);
    const mode=payment.details?.payerMode;

    if(!payerKnown){
      const allOwn=rows.length>0&&rows.every(row=>row.tin&&tins.has(row.tin));
      if(mode==='SELF'&&allOwn){
        add('Own Tax Payments');
      }else if(mode==='OTHER'&&rows.some(row=>row.tin&&tins.has(row.tin))){
        add('Payments Received from Others');
      }else{
        add(NOT_RECORDED);
      }
      continue;
    }

    if(!isPayer){
      add('Payments Received from Others');
      continue;
    }

    const withTin=rows.filter(row=>validTin(row.tin));
    if(withTin.length>0&&withTin.length===rows.length){
      const hasOwn=withTin.some(row=>tins.has(row.tin));
      const hasOther=withTin.some(row=>!tins.has(row.tin));
      if(hasOwn&&hasOther){
        add('Mixed');
      }else if(hasOwn){
        add('Own Tax Payments');
      }else{
        add('Payments Facilitated for Others');
      }
      continue;
    }

    if(mode==='SELF'){
      add('Own Tax Payments');
    }else if(mode==='OTHER'){
      add('Payments Facilitated for Others');
    }else if(mode==='MIXED'){
      add('Mixed');
    }else{
      add(NOT_RECORDED);
    }
  }

  const result:TaxpayerResponsibilityGroup[]=BASE_TAXPAYER_RESPONSIBILITY_KEYS.map(key=>({
    key,
    count:counts.get(key)??0,
  }));
  const mixedCount=counts.get('Mixed')??0;
  if(mixedCount>0)result.push({key:'Mixed',count:mixedCount});
  const unrecordedCount=counts.get(NOT_RECORDED)??0;
  if(unrecordedCount>0)result.push({key:NOT_RECORDED,count:unrecordedCount});
  return result;
}

/** Match authorized correction inquiries strictly to payments inside the
 * applied taxpayer + filter scope without guessing ambiguous references. */
export function linkedScopedTaxpayerCorrections(
  queue:OfficeCorrectionQueue,
  allPayments:readonly StoryPayment[],
  scopedParentIds:ReadonlySet<string>,
):OfficeCorrectionInquiry[]|null{
  const authorized=overviewAuthorizedCorrections(queue);
  if(authorized===null)return null;
  if(!scopedParentIds.size)return [];

  const byId=new Map<string,StoryPayment[]>();
  const byReceipt=new Map<string,StoryPayment[]>();
  for(const payment of allPayments){
    if(!payment||typeof payment.id!=='string'||!payment.id.trim())continue;
    byId.set(payment.id,[...(byId.get(payment.id)??[]),payment]);
    const receipt=cleanText(payment.details?.receiptReference);
    if(receipt)byReceipt.set(receipt,[...(byReceipt.get(receipt)??[]),payment]);
  }

  const matched:OfficeCorrectionInquiry[]=[];
  const seen=new Set<string>();
  for(const inquiry of authorized){
    if(!inquiry||typeof inquiry.requestId!=='string'||!inquiry.requestId||seen.has(inquiry.requestId))continue;
    const parentId=inquiry.sourcePaymentId??null;
    const parentKind=inquiry.sourcePaymentKind??null;
    if((parentId===null)!==(parentKind===null))continue;
    let matchedPaymentId='';
    if(parentId!==null){
      if(parentKind!=='TAXPAY_STORY_PAYMENT')continue;
      const idMatches=byId.get(parentId)??[];
      if(idMatches.length!==1)continue;
      matchedPaymentId=idMatches[0].id;
    }else{
      const ref=cleanText(inquiry.originalReference);
      if(!ref)continue;
      const candidates=new Map([...(byId.get(ref)??[]),...(byReceipt.get(ref)??[])].map(p=>[p.id,p]));
      if(candidates.size!==1)continue;
      matchedPaymentId=[...candidates.values()][0].id;
    }
    if(!scopedParentIds.has(matchedPaymentId))continue;
    seen.add(inquiry.requestId);
    matched.push(inquiry);
  }
  return matched;
}

/** Match unconfirmed Office-initiated corrections strictly to the selected
 * taxpayer and active parent payment scope without duplicating confirmed queue items. */
export function linkedScopedOfficeInitiatedCorrections(
  initiated:readonly OfficeInitiatedCorrection[],
  scope:TaxpayerIdentityScope,
  scopedParentIds?:ReadonlySet<string>,
  alreadyLinked?:readonly OfficeCorrectionInquiry[]|null,
):OfficeInitiatedCorrection[]{
  const tins=buildTinSet(scope);
  if(!tins.size||!initiated.length)return [];
  const existingIds=new Set((alreadyLinked??[]).map(item=>item.requestId));
  const seen=new Set<string>();
  const matched:OfficeInitiatedCorrection[]=[];
  for(const item of initiated){
    if(!item||typeof item.caseId!=='string'||!item.caseId||item.sourceConfirmed)continue;
    if(existingIds.has(item.caseId)||seen.has(item.caseId))continue;
    if(!tins.has(item.taxpayerTin))continue;
    if(scopedParentIds!==undefined&&!scopedParentIds.has(item.sourcePaymentId))continue;
    seen.add(item.caseId);
    matched.push(item);
  }
  return matched.sort((a,b)=>
    (Date.parse(b.createdAt)||0)-(Date.parse(a.createdAt)||0)||
    a.caseId.localeCompare(b.caseId));
}
