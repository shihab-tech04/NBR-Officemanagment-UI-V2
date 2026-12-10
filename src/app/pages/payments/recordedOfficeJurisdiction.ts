const TIN_PATTERN = /^\d{12,13}$/;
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

/** A parent summary may represent one value only when every recorded
 * allocation agrees. Never reuse the parent's payer jurisdiction for a
 * recipient-specific filter. */
export function recordedOfficeParentJurisdiction(raw:unknown,key:JurisdictionKey):string|null {
  const d=jsonRecord(raw);if(!d)return null;
  const s=jsonRecord(d.receiptSnapshot??{});
  const a=Array.isArray(d.allocations)?d.allocations:[],b=Array.isArray(s?.allocationItems)?s.allocationItems:[];
  const n=Math.max(a.length,b.length,Array.isArray(d.lines)?d.lines.length:0,Array.isArray(s?.items)?s.items.length:0);
  const values=Array.from({length:Math.max(1,n)},(_,i)=>recordedOfficeAllocationJurisdiction(d,i,key));
  return values.every(x=>x!==null&&x===values[0])?values[0]:null;
}

/** Preserve the existing parent-recorded self-payment analytics for a
 * historical same-taxpayer, multi-head payment with no allocation contract.
 * Never use that context for an individual correction or another recipient.
 */
export function recordedOfficeItemJurisdiction(raw:unknown,index:number,key:JurisdictionKey):string|null {
  const direct=recordedOfficeAllocationJurisdiction(raw,index,key);
  if(direct!==null)return direct;
  const d=jsonRecord(raw),s=jsonRecord(d?.receiptSnapshot??{});
  if(!d||!s||own(d,'recipientIdentitySnapshot')||own(s,'recipientIdentitySnapshot')||
     own(d,'allocations')||own(s,'allocationItems')||d.payerMode!=='SELF'||
     s.isRepresentativePayment===true||!Array.isArray(d.lines)||d.lines.length<2||
     index<0||index>=d.lines.length||typeof d.taxpayerTin!=='string'||!TIN_PATTERN.test(d.taxpayerTin)||
     d.payerTin!==d.taxpayerTin||(own(s,'taxpayerTin')&&s.taxpayerTin!==d.taxpayerTin))return null;
  if(d.lines.some(v=>{const x=jsonRecord(v);return !x||own(x,'beneficiary')||
     own(x,'taxpayerTin')&&x.taxpayerTin!==d.taxpayerTin;}))return null;
  if(s.items!==undefined&&(!Array.isArray(s.items)||s.items.length!==d.lines.length||s.items.some(v=>{
    const x=jsonRecord(v);return !x||own(x,'beneficiary')||own(x,'taxpayerTin')&&x.taxpayerTin!==d.taxpayerTin;
  })))return null;
  const p=recordedText(d[key]),q=recordedText(s[key]);
  return p&&q&&p!==q?null:p??q;
}
