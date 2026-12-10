import {describe,it,expect} from 'vitest';
import type {StoryPayment} from '../story1OfficeApi';
import type {OfficeCorrectionInquiry} from '../correctionReviewApi';
import {overviewLines,filterOverviewLines,emptyOverviewFilters,sumOverview,overviewParents,overviewTrend,overviewProfile,maskOverviewTin,groupOverview,NOT_RECORDED,sumOverviewParents,sumOverviewAmount,overviewAmountScope,overviewHeadLabel,overviewAuthorizedCorrections} from '../officePaymentReferenceModel';
const p:StoryPayment={id:'a',service:'OTHER_TAX_PAYMENT',status:'SIMULATED_SUCCESS',amountMinor:3000,createdAt:'2026-12-02T18:00:00Z',details:{taxpayerTin:'123456789012',payerTin:'123456789012',payerMode:'SELF',assessmentYear:'2026-27',taxZone:'Zone A',taxCircle:'Circle 1',lines:[{headNameEn:'Sec. 64',amountMinor:1000},{headNameEn:'Sec. 63',amountMinor:2000}]}};
describe('reference overview uses reconciled source data',()=>{
 it('filters allocation head, source jurisdiction and Bangladesh date without duplicating parent amount',()=>{
   const lines=overviewLines([p]);expect(lines).toHaveLength(2);expect(overviewParents(lines)).toHaveLength(1);expect(sumOverview(lines)).toBe(3000);
   const selected=filterOverviewLines(lines,{...emptyOverviewFilters,head:lines[0].headKey,year:'2026-27',zone:'Zone A',circle:'Circle 1',from:'2026-12-03',to:'2026-12-03'});
   expect(selected).toHaveLength(1);expect(sumOverview(selected)).toBe(1000);expect(overviewParents(selected)).toHaveLength(1);
   expect(filterOverviewLines(lines,{...emptyOverviewFilters,circle:'Circle 2'})).toEqual([]);
   expect(overviewTrend(lines,'daily')).toEqual([{key:'2026-12-03',count:1,amountMinor:3000}]);
 });
 it('keeps failed/unreconciled source amounts unavailable and legacy records explicit',()=>{
   expect(sumOverview(overviewLines([{...p,status:'FAILED'}]))).toBeNull();
   expect(sumOverview(overviewLines([{...p,amountMinor:100}]))).toBeNull();
   const legacy=overviewLines([{...p,details:{taxpayerTin:'123456789012',assessmentYear:'2026-27'}}]);
   expect(legacy[0].allocation).toBe(false);expect(legacy[0].head).toBe(NOT_RECORDED);expect(sumOverview(legacy)).toBe(3000);
 });
 it('does not guess access, distinguishes combined rows, masks TIN and groups distinct parent IDs',()=>{
   const lines=overviewLines([p]);expect(overviewProfile(lines,lines)).toEqual([[{key:'Own tax',count:1},{key:'Facilitated tax',count:0},{key:'Mixed',count:0}],[{key:'Signed-in',count:0},{key:'Walk-in',count:0},{key:NOT_RECORDED,count:1}],[{key:'Single payment',count:0},{key:'Combined payment',count:0},{key:NOT_RECORDED,count:1}]]);
   const travel={...p,service:'TRAVEL_TAX'};const travelLines=overviewLines([travel]);expect(overviewProfile(travelLines,travelLines)[2]).toEqual([{key:'Single payment',count:1},{key:'Combined payment',count:0}]);
   expect(groupOverview(lines,()=>p.service)).toEqual([{key:p.service,count:1,amountMinor:3000}]);
   expect(maskOverviewTin('123456789012')).toBe('123******012');
 });
});

describe('Overview parent amounts and allocation scope',()=>{
 it('keeps valid parent totals and date/service groups when an allocation cannot reconcile',()=>{
   const bad={...p,id:'b',amountMinor:20290000};
   const lines=overviewLines([p,bad]);
   expect(sumOverview(lines)).toBeNull();
   expect(sumOverviewParents(lines)).toBe(20293000);
   expect(groupOverview(lines,l=>l.parent.service,'parent')).toEqual([{key:p.service,count:2,amountMinor:20293000}]);
   expect(overviewTrend(lines,'daily','parent')).toEqual([{key:'2026-12-03',count:2,amountMinor:20293000}]);
   expect(groupOverview(lines,l=>l.headKey).find(g=>g.key===NOT_RECORDED)?.amountMinor).toBeNull();
 });
 it('preserves split allocation amounts under dimension filters',()=>{
   const lines=overviewLines([p]);
   const f={...emptyOverviewFilters,head:lines[0].headKey};
   expect(overviewAmountScope(f)).toBe('allocation');
   expect(sumOverviewAmount(filterOverviewLines(lines,f),overviewAmountScope(f))).toBe(1000);
   expect(overviewAmountScope({...emptyOverviewFilters,from:'2026-12-03',service:p.service})).toBe('parent');
   expect(sumOverviewAmount(lines,'parent')).toBe(3000);
 });
 it('rejects failed, inconsistent and unsafe parent totals, preserving valid travel zero',()=>{
   expect(sumOverviewParents(overviewLines([{...p,status:'FAILED'}]))).toBeNull();
   expect(sumOverviewParents(overviewLines([{...p,amountMinor:0}]))).toBeNull();
   expect(sumOverviewParents(overviewLines([{...p,service:'TRAVEL_TAX',amountMinor:0}]))).toBe(0);
   expect(sumOverviewParents(overviewLines([p,{...p,amountMinor:4000}]))).toBeNull();
   expect(sumOverviewParents(overviewLines([p,{...p,id:'overflow',amountMinor:Number.MAX_SAFE_INTEGER}]))).toBeNull();
 });
});

describe('Recorded payment head identity',()=>{
 it('keeps distinct source IDs with identical names apart and exposes the correct source codes',()=>{
   const lines=overviewLines([{...p,details:{...p.details,lines:[
     {headId:5,headNameEn:'Tax on undisclosed investment in flat, house,land',economicCode:'19AAAAA',amountMinor:1000},
     {headId:6,headNameEn:'Tax on undisclosed investment in flat, house,land',economicCode:'19BBBBB',amountMinor:2000}
   ]}}]);
   expect(lines.map(l=>l.headKey)).toEqual(['v11:5:19AAAAA','v11:6:19BBBBB']);
   expect(groupOverview(lines,l=>l.headKey)).toHaveLength(2);
   expect(overviewHeadLabel(lines[0],'en')).toContain('19AAAAA');
   expect(overviewHeadLabel(lines[1],'bn')).toContain('19BBBBB');
   expect(sumOverview(filterOverviewLines(lines,{...emptyOverviewFilters,head:lines[1].headKey}))).toBe(2000);
 });
 it('groups aliases by the corroborated source ID and code, not their display strings',()=>{
   const a={...p,id:'a',amountMinor:1000,details:{...p.details,lines:[{headId:125,headNameEn:'Tax with return',economicCode:'74',amountMinor:1000}]}};
   const b={...a,id:'b',details:{...a.details,lines:[{...a.details.lines[0],headNameEn:'Tax with Return'}]}};
   const lines=overviewLines([a,b]);
   expect(groupOverview(lines,l=>l.headKey)).toEqual([{key:'v11:125:74',count:2,amountMinor:2000}]);
   expect(overviewHeadLabel(lines[0],'en')).toContain('74');
 });
 it('does not translate an overlapping illustrative catalogue ID or invent a missing head code',()=>{
   const lines=overviewLines([{...p,details:{...p.details,lines:[{headId:1,headNameEn:'Different catalogue',economicCode:'1-1141-0010-0101',amountMinor:1000},{headNameEn:'Unidentified',amountMinor:2000}]}}]);
   expect(lines[0].headKey).toBe('recorded:1:1-1141-0010-0101');
   expect(lines[0].headCode).toBeUndefined();
   expect(lines[1].headKey).toContain('unidentified:');
   expect(lines[1].headCode).toBeUndefined();
 });
});

describe('Payment Profile recorded access evidence',()=>{
 it('uses the capability-bound payer identifier without assuming missing payer means walk-in',()=>{
   const rows=overviewLines([
     {...p,id:'known',details:{...p.details,payerId:'user1'}},
     {...p,id:'extended',details:{...p.details,payerId:'user55'}},
     {...p,id:'unknown',details:{...p.details,payerId:undefined}},
     {...p,id:'invalid',details:{...p.details,payerId:'user56'}},
   ]);
   expect(overviewProfile(rows,rows)[1]).toEqual([{key:'Signed-in',count:2},{key:'Walk-in',count:0},{key:NOT_RECORDED,count:2}]);
 });
 it('honors an explicit access marker and keeps contradictory evidence unclassified',()=>{
   const details=(payerId:string|undefined,accessMode:string)=>({...p.details,payerId,accessMode}) as NonNullable<StoryPayment['details']>;
   const rows=overviewLines([
     {...p,id:'guest',details:details(undefined,'WALK_IN')},
     {...p,id:'signed',details:details(undefined,'SIGNED_IN')},
     {...p,id:'conflict',details:details('user1','WALK_IN')},
   ]);
   expect(overviewProfile(rows,rows)[1]).toEqual([{key:'Signed-in',count:1},{key:'Walk-in',count:1},{key:NOT_RECORDED,count:1}]);
 });
});

describe('Overview correction queue scope',()=>{
 const correction:OfficeCorrectionInquiry={requestId:'c1',sourceEventId:'e1',sourceEventType:'CORRECTION_SUBMITTED',sourcePaymentId:'a',sourcePaymentKind:'TAXPAY_STORY_PAYMENT',caseKind:'CORRECTION_REVIEW',originalReference:'test-ref',reason:'Wrong allocation',requestedOutcome:'Review',evidenceState:'PENDING_EVIDENCE',changeKind:null,oldValue:null,newValue:null,createdAt:'2026-12-03T00:00:00Z',reviewState:'PENDING',reviewRevision:1,reviewUpdatedAt:'2026-12-03T00:00:00Z',decisionHistory:[],pendingDelivery:false,deliveryState:null,lastDeliveryError:null,availableActions:[]};
 const report:OfficeCorrectionInquiry={...correction,requestId:'r1',caseKind:'UNSOLICITED_PAYMENT_REPORT'};
 it('never reports zero corrections from a disabled or report-only queue',()=>{
   expect(overviewAuthorizedCorrections({enabled:false,role:null,items:[]})).toBeNull();
   expect(overviewAuthorizedCorrections({enabled:true,role:'SUPER_ADMIN',items:[report]})).toBeNull();
   expect(overviewAuthorizedCorrections({enabled:true,role:'SUPER_ADMIN',items:[]})).toBeNull();
 });
 it('preserves a true empty authorized review queue and separates reports',()=>{
   for(const role of ['MAKER','REVIEWER','APPROVER'] as const){
     expect(overviewAuthorizedCorrections({enabled:true,role,items:[]})).toEqual([]);
     expect(overviewAuthorizedCorrections({enabled:true,role,items:[correction,report]})).toEqual([correction]);
   }
 });
});

it('filters combined recipients by their own recorded jurisdiction and amount, not parent payer',()=>{
 const payment:StoryPayment={...p,details:{...p.details,taxZone:'Parent Zone',taxCircle:'Parent Circle',
   allocations:[
     {allocationId:'a',taxpayerTin:'111111111111',taxpayerName:'First',headId:1,assessmentYear:'2026-27',amountMinor:1000,taxZone:'Zone A',taxRange:'Range A',taxCircle:'Circle A'},
     {allocationId:'b',taxpayerTin:'222222222222',taxpayerName:'Second',headId:2,assessmentYear:'2026-27',amountMinor:2000,taxZone:'Zone B',taxRange:'Range B',taxCircle:'Circle B'},
   ],lines:[{headId:1,headNameEn:'First head',amountMinor:1000},{headId:2,headNameEn:'Second head',amountMinor:2000}]}};
 const lines=overviewLines([payment]);
 expect(lines.map(l=>[l.zone,l.range,l.circle])).toEqual([['Zone A','Range A','Circle A'],['Zone B','Range B','Circle B']]);
 expect(sumOverview(filterOverviewLines(lines,{...emptyOverviewFilters,zone:'Zone B',circle:'Circle B'}))).toBe(2000);
 expect(filterOverviewLines(lines,{...emptyOverviewFilters,circle:'Parent Circle'})).toEqual([]);
 delete payment.details!.allocations![1].taxCircle;
 expect(overviewLines([payment])[1].circle).toBe('');
});
