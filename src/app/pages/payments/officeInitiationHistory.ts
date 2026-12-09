import type {OfficeInitiatedCorrection} from './correctionReviewApi';

/** Keep direct, source-applied cases visible even when no ordinary queue mirror exists. */
export function visibleOfficeInitiations(items:readonly OfficeInitiatedCorrection[], existingIds:ReadonlySet<string>):OfficeInitiatedCorrection[]{
  const seen=new Set<string>();
  return items.filter(item=>{
    if(!item||!item.caseId||existingIds.has(item.caseId)||seen.has(item.caseId)||
      (item.sourceConfirmed&&!item.sourceAppliedCorrection))return false;
    seen.add(item.caseId);return true;
  });
}
export function officeInitiationStatus(item:OfficeInitiatedCorrection,language:'en'|'bn'):string{
  const bn=language==='bn';
  if(item.sourceAppliedCorrection)return bn?'অনুমোদিত':'Approved';
  if(item.deliveryState==='ACKNOWLEDGED'&&!item.typedCorrection)
    return bn?'করদাতার নিশ্চিতকরণের অপেক্ষায়':'Awaiting taxpayer claim';
  return bn?'Taxpayer SQL সিঙ্ক অপেক্ষমাণ':'Taxpayer SQL synchronization pending';
}
/** Read-only detail fields; never rewrite original payment or receipt. */
export function officeInitiationChangeFields(item:OfficeInitiatedCorrection,language:'en'|'bn'){
  const p=item.typedCorrection,a=item.sourceAppliedCorrection;
  if(!p)return {};
  const bn=language==='bn';
  const values=(year:string,circle:string,head:string)=>[
    (bn?'করবর্ষ':'Assessment year')+': '+(year||'—'),
    (bn?'সার্কেল':'Circle')+': '+(circle||'—'),
    (bn?'পেমেন্ট হেড':'Payment head')+': '+(head||'—'),
  ].join(' · ');
  return {
    old_value:values(p.currentAY,p.currentCircle,p.currentHeadCode),
    new_value:values(p.proposedAY,p.proposedCircle,p.proposedHeadCode),
    ...(a?{applied_value:values(a.assessmentYear,a.circle,a.headCode)}:{}),
  };
}
