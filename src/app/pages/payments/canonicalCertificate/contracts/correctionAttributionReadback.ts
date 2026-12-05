/**
 * Read-only, allocation-scoped G04 attribution. Never a tax posting or
 * permission proof; the existing server owner and receipt checks run first.
 */
export type AttributionField='assessmentYear'|'circle'|'headCode';
type AttributionValues=Readonly<Record<AttributionField,string>>;
export type CorrectionAttribution=Readonly<{
 paymentId:string;allocationId:string;allocationIndex:number;
 receiptReference:string;amountMinor:number;
 originalAttribution:AttributionValues;
 correctedAttribution:Readonly<Record<AttributionField,string|null>>;
 decisions:ReadonlyArray<Readonly<{
  caseId:string;decisionMessageId:string;sourceProject:'original'|'v2';
  occurredAt:string;changes:Readonly<Partial<Record<AttributionField,string>>>;
 }>>;
 conflictingFields:ReadonlyArray<AttributionField>;
 status:'APPLIED'|'REQUIRES_RECONCILIATION';
 financialEffectMinor:null;
}>;
type Scope={
 paymentTransactionId?:string;challanNo:string;
 allocationItems?:ReadonlyArray<{allocationId?:string;amountMinor:number;assessmentYear:string;economicCode?:string}>;
};
const fields:AttributionField[]=['assessmentYear','circle','headCode'];
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const record=(v:unknown):v is Record<string,unknown>=>Boolean(v&&typeof v==='object'&&!Array.isArray(v));
const validId=(v:unknown):v is string=>typeof v==='string'&&uuid.test(v);
const exactKeys=(v:Record<string,unknown>,keys:readonly string[])=>Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const fail=():never=>{throw Error('Corrected payment attribution could not be verified');};

/** Validate the separately returned server projection against the original
 * immutable allocation scope. Parent indexes cannot be compared to grouped
 * recipient positions, which contain only a subset of the parent allocations.
 * No snapshot or caller-supplied correction may replace the server overlay.
 */
export function verifiedCorrectionAttributions(raw:unknown,scope:Scope,wholeParent=false):CorrectionAttribution[]|undefined {
 if(raw===undefined)return undefined; // historical, uncorrected SQL response
 if(!Array.isArray(raw)||!scope.allocationItems?.length||raw.length>scope.allocationItems.length)return fail();
 const originals=new Map(scope.allocationItems.map((a,index)=>[a.allocationId,{a,index}]));
 if(originals.has(undefined)||originals.size!==scope.allocationItems.length)return fail();
 const seen=new Set<string>();
 const seenIndexes=new Set<number>();
 for(const x of raw){
  if(!record(x)||!exactKeys(x,['paymentId','allocationId','allocationIndex','receiptReference','amountMinor','originalAttribution','correctedAttribution','decisions','conflictingFields','status','financialEffectMinor'])||
   !validId(x.paymentId)||x.paymentId!==scope.paymentTransactionId||
   typeof x.allocationId!=='string'||!x.allocationId||seen.has(x.allocationId)||
   typeof x.allocationIndex!=='number'||!Number.isSafeInteger(x.allocationIndex)||x.allocationIndex<0||
   seenIndexes.has(x.allocationIndex)||x.receiptReference!==scope.challanNo||
   x.financialEffectMinor!==null||typeof x.amountMinor!=='number'||!Number.isSafeInteger(x.amountMinor)||x.amountMinor<=0)return fail();
  const matched=originals.get(x.allocationId);
  if(!matched||matched.a.amountMinor!==x.amountMinor||(wholeParent&&matched.index!==x.allocationIndex))return fail();
  const base=x.originalAttribution,applied=x.correctedAttribution;
  if(!record(base)||!record(applied)||!exactKeys(base,fields)||!exactKeys(applied,fields)||
     fields.some(k=>typeof base[k]!=='string'||(typeof applied[k]!=='string'&&applied[k]!==null))||
     base.assessmentYear!==matched.a.assessmentYear||
     !matched.a.economicCode||base.headCode!==matched.a.economicCode)return fail();
  if(!Array.isArray(x.decisions)||!x.decisions.length||!Array.isArray(x.conflictingFields)||
     x.conflictingFields.some(k=>!fields.includes(k))||new Set(x.conflictingFields).size!==x.conflictingFields.length)return fail();
  const decisions=new Set<string>();
  const changed:Record<AttributionField,Set<string>>={assessmentYear:new Set(),circle:new Set(),headCode:new Set()};
  for(const d of x.decisions){
   if(!record(d)||!exactKeys(d,['caseId','decisionMessageId','sourceProject','occurredAt','changes'])||
      !validId(d.caseId)||!validId(d.decisionMessageId)||decisions.has(d.decisionMessageId)||
      (d.sourceProject!=='original'&&d.sourceProject!=='v2')||
      typeof d.occurredAt!=='string'||!Number.isFinite(Date.parse(d.occurredAt))||
      !record(d.changes)||!Object.keys(d.changes).length)return fail();
   decisions.add(d.decisionMessageId);
   for(const [field,value] of Object.entries(d.changes)){
    if(!fields.includes(field as AttributionField)||typeof value!=='string')return fail();
    changed[field as AttributionField].add(value);
   }
  }
  const conflicts=fields.filter(k=>changed[k].size>1);
  const conflictingFields=x.conflictingFields;
  if(conflicts.length!==conflictingFields.length||conflicts.some(k=>!conflictingFields.includes(k))||
     x.status!==(conflicts.length?'REQUIRES_RECONCILIATION':'APPLIED'))return fail();
  for(const k of fields){
   const expected=changed[k].size>1?null:changed[k].size===1?[...changed[k]][0]:base[k];
   if(applied[k]!==expected)return fail();
  }
  seen.add(x.allocationId);seenIndexes.add(x.allocationIndex);
 }
 return raw as CorrectionAttribution[];
}
