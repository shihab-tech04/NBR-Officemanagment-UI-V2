import {describe,it,expect} from 'vitest';
import type {StoryPayment} from '../story1OfficeApi';
import {overviewLines,filterOverviewLines,emptyOverviewFilters,sumOverview,overviewParents,overviewTrend,overviewProfile,maskOverviewTin,groupOverview,NOT_RECORDED} from '../officePaymentReferenceModel';
const p:StoryPayment={id:'a',service:'OTHER_TAX_PAYMENT',status:'SIMULATED_SUCCESS',amountMinor:3000,createdAt:'2026-12-02T18:00:00Z',details:{taxpayerTin:'123456789012',payerTin:'123456789012',payerMode:'SELF',assessmentYear:'2026-27',taxZone:'Zone A',taxCircle:'Circle 1',lines:[{headNameEn:'Sec. 64',amountMinor:1000},{headNameEn:'Sec. 63',amountMinor:2000}]}};
describe('reference overview uses reconciled source data',()=>{
 it('filters allocation head, source jurisdiction and Bangladesh date without duplicating parent amount',()=>{
   const lines=overviewLines([p]);expect(lines).toHaveLength(2);expect(overviewParents(lines)).toHaveLength(1);expect(sumOverview(lines)).toBe(3000);
   const selected=filterOverviewLines(lines,{...emptyOverviewFilters,head:'Sec. 64',year:'2026-27',zone:'Zone A',circle:'Circle 1',from:'2026-12-03',to:'2026-12-03'});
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
