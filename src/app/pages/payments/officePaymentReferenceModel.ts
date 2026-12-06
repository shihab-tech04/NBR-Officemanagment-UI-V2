import type {StoryPayment} from './story1OfficeApi';
import type {OfficeCorrectionQueue,OfficeCorrectionInquiry} from './correctionReviewApi';
import {partitionOfficeCorrectionCases} from './officeCorrectionCaseCategories';
import {getOfficePaymentItems,type OfficePaymentItem} from './officeTransactionDetails';
import {OVERVIEW_SOURCE_HEADS} from './officeOverviewSourceHeads';
import {paymentServiceName,toStoryPaymentRow} from './story1PaymentPresentation';

export type OverviewFilters={year:string;zone:string;circle:string;service:string;head:string;from:string;to:string};
export const emptyOverviewFilters:OverviewFilters={year:'',zone:'',circle:'',service:'',head:'',from:'',to:''};
export const NOT_RECORDED='__not_recorded__';
export type OverviewLine={parent:StoryPayment;index:number;head:string;headKey:string;headCode?:string;headBn?:string;year:string;recipient:string;tin:string;amountMinor:number|null;allocation:boolean};
export type OverviewGroup={key:string;count:number;amountMinor:number|null};
const validTin=(v:unknown):v is string=>typeof v==='string'&&/^\d{12,13}$/.test(v);
export const maskOverviewTin=(tin:string)=>validTin(tin)?tin.slice(0,3)+'*'.repeat(tin.length-6)+tin.slice(-3):'';
export const safeOverviewName=(name:string|undefined)=>String(name??'').replace(/\b\d{12,13}\b/g,match=>maskOverviewTin(match)).trim();
export const normOverviewYear=(value:unknown)=>typeof value==='string'&&/^20\d{2}[-–]\d{2}$/.test(value.trim())?value.trim().replace('–','-'):'';
const text=(v:unknown)=>typeof v==='string'?v.trim():'';
const dateFormatter=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Dhaka',year:'numeric',month:'2-digit',day:'2-digit'});
export function overviewDate(value:string):string{
  const time=Date.parse(value);if(!Number.isFinite(time))return '';
  const parts=dateFormatter.formatToParts(time);
  const get=(type:string)=>parts.find(p=>p.type===type)?.value??'';
  return get('year')+'-'+get('month')+'-'+get('day');
}
export function recordedService(p:StoryPayment){return text(p.service)||NOT_RECORDED;}
export function serviceLabel(code:string){return code===NOT_RECORDED?'Not recorded':paymentServiceName[code]??code.replace(/_/g,' ');}
const method=(p:StoryPayment)=>text(p.details?.paymentMethod)||text(p.details?.paymentChannel)||NOT_RECORDED;
const methodNames:Record<string,string>={BKASH:'bKash',NAGAD:'Nagad',ROCKET:'Rocket',INTERNET_BANKING:'Internet banking',SONALI_E_SHEBA:'Sonali e-Sheba',BANK_BRANCH:'Bank branch',BEFTN_RTGS:'BEFTN / RTGS',VISA:'Visa',MASTERCARD:'Mastercard',NOW:'Pay online',OTC:'Bank branch'};
export const overviewMethod=(p:StoryPayment)=>methodNames[method(p)]??method(p);
const money=(p:StoryPayment,minor:number)=>p.status==='SIMULATED_SUCCESS'&&Number.isSafeInteger(minor)&&(p.service==='TRAVEL_TAX'?minor>=0:minor>0)?minor:null;
const catalogueById=new Map(OVERVIEW_SOURCE_HEADS.map(h=>[h.id,h]));
const normalizedHeadName=(v:unknown)=>text(v).replace(/\s+/g,' ').toLocaleLowerCase('en');
function headIdentity(p:StoryPayment,item:OfficePaymentItem,index:number,itemCount:number):Pick<OverviewLine,'head'|'headKey'|'headCode'|'headBn'>{
  const head=text(item.service)||NOT_RECORDED;
  if(p.service==='GIFT_TAX'||p.service==='TRAVEL_TAX')return {head,headKey:'service:'+p.service};
  const d=p.details,allocations=d?.allocations,lines=d?.lines;
  // The shared adapter already reconciles the allocations. Use a positional ID
  // only where the adapter preserves the one-to-one source order.
  const a=Array.isArray(allocations)&&allocations.length===itemCount?allocations[index]:undefined;
  const line=Array.isArray(lines)&&lines.length===itemCount?lines[index]:undefined;
  const id=a?.headId??line?.headId;
  const code=text(item.economicCode)||text(line?.economicCode);
  if(typeof id==='number'&&Number.isSafeInteger(id)&&id>0){
    const source=catalogueById.get(id);
    // The old illustrative catalogue overlaps v11 IDs. Verify the source code
    // (or exact source name if the code is absent) before using v11 labels.
    const matched=source&&(code?code===source.codeEn:normalizedHeadName(head)===normalizedHeadName(source.en));
    if(matched&&source)return {head:source.en,headKey:'v11:'+id+':'+source.codeEn,headCode:source.codeEn,...(source.bn?{headBn:source.bn}:{})};
    // Preserve the recorded identity, not a guessed legal/source crosswalk.
    return {head,headKey:'recorded:'+id+':'+encodeURIComponent(code)};
  }
  // An unidentified historical head is not silently joined to a legal identity.
  return {head,headKey:'unidentified:'+p.service+':'+encodeURIComponent(normalizedHeadName(head))};
}
export function overviewHeadLabel(line:OverviewLine,language:'en'|'bn'):string{
  const name=language==='bn'?(line.headBn||line.head):line.head;
  return line.headCode?line.headCode+' · '+name:name;
}
export function overviewLines(payments:readonly StoryPayment[]):OverviewLine[]{
  const result:OverviewLine[]=[];
  for(const p of payments){
    const d=p.details??{},items=getOfficePaymentItems(p);
    if(items.length){
      for(const [index,item] of items.entries()){
        // The existing verified adapter reconciles all allocation/passenger
        // amounts to the immutable parent. Travel has a parent-recorded AY.
        result.push({parent:p,index,...headIdentity(p,item,index,items.length),
          year:normOverviewYear(p.service==='TRAVEL_TAX'?d.assessmentYear:item.assessmentYear),
          recipient:safeOverviewName(item.taxpayer),tin:validTin(item.taxpayerTin)?item.taxpayerTin:'',
          amountMinor:money(p,item.amountMinor),allocation:true});
      }
    }else{
      // Retain legacy parents without inventing allocation lines, heads or identities.
      // A failed/unreconciled item payload must not produce an allocation amount.
      const hasItems=Boolean(d.lines?.length||d.allocations?.length||d.passengers?.length||d.receiptSnapshot?.allocationItems?.length);
      const row=toStoryPaymentRow(p);
      result.push({parent:p,index:0,head:NOT_RECORDED,headKey:NOT_RECORDED,year:normOverviewYear(d.assessmentYear),
        recipient:safeOverviewName(row.taxpayer_name),tin:!hasItems&&validTin(d.taxpayerTin)?d.taxpayerTin:'',
        amountMinor:hasItems?null:money(p,p.amountMinor),allocation:false});
    }
  }
  return result.sort((a,b)=>(Date.parse(b.parent.createdAt)||0)-(Date.parse(a.parent.createdAt)||0)||a.parent.id.localeCompare(b.parent.id)||a.index-b.index);
}
export function filterOverviewLines(lines:readonly OverviewLine[],f:OverviewFilters):OverviewLine[]{
  return lines.filter(l=>{
    const p=l.parent,d=p.details,date=overviewDate(p.createdAt);
    return (!f.year||l.year===f.year)&&(!f.zone||text(d?.taxZone)===f.zone)&&(!f.circle||text(d?.taxCircle)===f.circle)&&
      (!f.service||recordedService(p)===f.service)&&(!f.head||l.headKey===f.head)&&
      (!f.from||Boolean(date)&&date>=f.from)&&(!f.to||Boolean(date)&&date<=f.to);
  });
}
export const overviewParents=(lines:readonly OverviewLine[])=>[...new Map(lines.map(l=>[l.parent.id,l.parent])).values()];
export function sumOverview(lines:readonly OverviewLine[]):number|null{
  let total=0;
  for(const l of lines){if(l.amountMinor===null||!Number.isSafeInteger(total+l.amountMinor))return null;total+=l.amountMinor;}
  return total;
}
/** Parent-level measures must not depend on the allocation parser.
 * Keep allocation measures strict when the selected dimension splits a parent. */
export type OverviewAmountScope='parent'|'allocation';
export function overviewAmountScope(filters:OverviewFilters):OverviewAmountScope{
  return filters.year||filters.head||filters.zone||filters.circle?'allocation':'parent';
}
export function sumOverviewParents(lines:readonly OverviewLine[]):number|null{
  const seen=new Map<string,StoryPayment>();
  let total=0;
  for(const {parent:p} of lines){
    if(!p.id.trim())return null;
    const prior=seen.get(p.id);
    if(prior){
      if(prior.amountMinor!==p.amountMinor||prior.status!==p.status||prior.service!==p.service||prior.createdAt!==p.createdAt)return null;
      continue;
    }
    seen.set(p.id,p);
    const minor=money(p,p.amountMinor);
    if(minor===null||!Number.isSafeInteger(total+minor))return null;
    total+=minor;
  }
  return total;
}
export function sumOverviewAmount(lines:readonly OverviewLine[],scope:OverviewAmountScope):number|null{
  return scope==='parent'?sumOverviewParents(lines):sumOverview(lines);
}
export function groupOverview(lines:readonly OverviewLine[],key:(l:OverviewLine)=>string,scope:OverviewAmountScope='allocation'):OverviewGroup[]{
  const groups=new Map<string,OverviewLine[]>();
  for(const l of lines){const k=key(l)||NOT_RECORDED;const v=groups.get(k)??[];v.push(l);groups.set(k,v);}
  return [...groups].map(([key,rows])=>({key,count:overviewParents(rows).length,amountMinor:sumOverviewAmount(rows,scope)})).sort((a,b)=>b.count-a.count||a.key.localeCompare(b.key));
}
export type OverviewPeriod='daily'|'weekly'|'monthly'|'yearly';
export function overviewTrend(lines:readonly OverviewLine[],period:OverviewPeriod,scope:OverviewAmountScope='allocation'):OverviewGroup[]{
  const key=(l:OverviewLine)=>{
    const date=overviewDate(l.parent.createdAt);if(!date)return NOT_RECORDED;
    if(period==='yearly')return date.slice(0,4);
    if(period==='monthly')return date.slice(0,7);
    if(period==='daily')return date;
    const monday=new Date(date+'T00:00:00Z');monday.setUTCDate(monday.getUTCDate()-((monday.getUTCDay()+6)%7));return monday.toISOString().slice(0,10);
  };
  return groupOverview(lines,key,scope).sort((a,b)=>a.key.localeCompare(b.key));
}
export function overviewProfile(all:readonly OverviewLine[],selected:readonly OverviewLine[]){
  const parents=overviewParents(selected);
  const responsibility=(p:StoryPayment)=>{
    const rows=all.filter(l=>l.parent.id===p.id);
    const payer=p.details?.payerTin;
    if(validTin(payer)&&rows.length&&rows.every(r=>validTin(r.tin))){
      const own=rows.some(r=>r.tin===payer),other=rows.some(r=>r.tin!==payer);
      return own&&other?'Mixed':own?'Own tax':'Facilitated tax';
    }
    const mode=p.details?.payerMode;
    return mode==='SELF'?'Own tax':mode==='OTHER'?'Facilitated tax':mode==='MIXED'?'Mixed':NOT_RECORDED;
  };
  const access=(p:StoryPayment)=>{
    // Taxpayer bindPreviewStoryPayer and taxpay_demo_story1_submit bind the
    // explicit payerId to a capability-backed preview profile. The existing
    // 55-profile migration extends the same contract; this is a reporting
    // classification, never an authorization or real-account assertion.
    // Historical absence of payerId is not proof of guest access.
    const d=p.details as (NonNullable<StoryPayment['details']>&{accessMode?:string})|undefined;
    const mode=text(d?.accessMode).toUpperCase();
    const profile=/^user(?:[1-9]|[1-4][0-9]|5[0-5])$/.test(d?.payerId??'');
    if(mode==='WALK_IN')return profile?NOT_RECORDED:'Walk-in';
    if(mode==='SIGNED_IN'||(!mode&&profile))return 'Signed-in';
    return NOT_RECORDED;
  };
  const structure=(p:StoryPayment)=>{
    const rows=all.filter(r=>r.parent.id===p.id);
    const d=p.details as (NonNullable<StoryPayment['details']>&{combinedPayment?:boolean})|undefined;
    if(['TRAVEL_TAX','GIFT_TAX','TAX_WITH_RETURN'].includes(p.service))return 'Single payment';
    if(d?.combinedPayment===true)return rows.length>0&&rows.every(r=>r.allocation)?'Combined payment':NOT_RECORDED;
    if(d?.combinedPayment===false)return 'Single payment';
    if(p.service==='OTHER_TAX_PAYMENT'&&d?.allocations&&d.allocations.length>1&&rows.length===d.allocations.length&&rows.every(r=>r.allocation))return 'Combined payment';
    if(rows.length===1&&rows[0].allocation)return 'Single payment';
    return NOT_RECORDED;
  };
  const count=(key:(p:StoryPayment)=>string)=>{
    const m=new Map<string,number>();for(const p of parents){const k=key(p);m.set(k,(m.get(k)??0)+1);}
    return [...m].map(([key,count])=>({key,count}));
  };
  const complete=(keys:string[],groups:{key:string;count:number}[])=>[...keys.map(key=>({key,count:groups.find(g=>g.key===key)?.count??0})),...groups.filter(g=>!keys.includes(g.key))];
  return [complete(['Own tax','Facilitated tax','Mixed'],count(responsibility)),complete(['Signed-in','Walk-in'],count(access)),complete(['Single payment','Combined payment'],count(structure))];
}

/** A direct Super Admin response can prove zero ordinary corrections only
 * after its ordinary correction lane was read and validated. */
export function overviewAuthorizedCorrections(
  queue:OfficeCorrectionQueue,
  scope?:{lines:readonly OverviewLine[];selected:readonly OverviewLine[];byAllocation:boolean},
):OfficeCorrectionInquiry[]|null{
  if(!queue.enabled||!queue.role||(queue.role==='SUPER_ADMIN'&&!queue.ordinaryCorrectionsRead))return null;
  const corrections=partitionOfficeCorrectionCases(queue.items).corrections;
  if(!scope)return corrections;
  const selectedByParent=new Map<string,OverviewLine[]>();
  for(const line of scope.selected){
    const selected=selectedByParent.get(line.parent.id)??[];
    selected.push(line);
    selectedByParent.set(line.parent.id,selected);
  }
  if(!scope.byAllocation)return corrections.filter(item=>item.sourcePaymentId!==null&&selectedByParent.has(item.sourcePaymentId));

  const lineCounts=new Map<string,number>();
  for(const line of scope.lines)lineCounts.set(line.parent.id,(lineCounts.get(line.parent.id)??0)+1);
  return corrections.filter(item=>{
    const selected=item.sourcePaymentId===null?undefined:selectedByParent.get(item.sourcePaymentId);
    if(!selected?.length||item.sourcePaymentKind!=='TAXPAY_STORY_PAYMENT')return false;
    const parent=selected[0].parent;
    const lineCount=lineCounts.get(parent.id);
    // A legacy parent-only case can be attributed when the complete parent is in scope.
    if(!item.targetAllocationId)return selected.length===lineCount;
    const allocations=parent.details?.allocations;
    if(!allocations||allocations.length!==lineCount)return false;
    const matching=allocations.flatMap((allocation,index)=>allocation.allocationId===item.targetAllocationId?[index]:[]);
    if(matching.length!==1)return false;
    const index=matching[0];
    const snapshot=parent.details?.receiptSnapshot?.allocationItems;
    return (!snapshot||snapshot[index]?.allocationId===item.targetAllocationId)&&selected.some(line=>line.allocation&&line.index===index);
  });
}
