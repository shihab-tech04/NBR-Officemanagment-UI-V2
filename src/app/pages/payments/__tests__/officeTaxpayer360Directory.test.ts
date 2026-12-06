import {describe,it,expect} from 'vitest';
import type {StoryPayment} from '../story1OfficeApi';
import type {OfficePreviewTaxpayer,TaxpayerRegistrationProfile} from '../officeTaxpayerRegistrationProfiles';
import {buildTaxpayer360DirectoryRows,buildTaxpayer360DirectoryRecord} from '../officeTaxpayer360Directory';
import {buildTaxpayer360PaymentProjection} from '../officeTaxpayer360Tables';
import {taxpayerScopedLines} from '../officeTaxpayerDashboardModel';
import {overviewParents,sumOverview} from '../officePaymentReferenceModel';

const a='1111111111111',b='2222222222222',c='3333333333333',canonical='123456789012';
const previews:OfficePreviewTaxpayer[]=[a,b,c].map((sampleTin,i)=>({accountId:`user${i+1}`,sampleTin,nameEn:`Account ${i+1}`,nameBn:`অ্যাকাউন্ট ${i+1}`,roleCode:'TAXPAYER_INDIVIDUAL',profileFocusEn:null,jurisdictionLabel:null}));
const map=new Map(previews.map(p=>[p.accountId,p.sampleTin]));
const verified={accountId:'user1',tin:canonical,revision:1,updatedAt:'2026-12-01T00:00:00Z',profile:{tin:canonical,source:'REVIEWED_CERTIFICATE',sourceUpdatedAt:'2026-12-01T00:00:00Z',taxpayerName:'Verified account'}} as TaxpayerRegistrationProfile;
const payments:StoryPayment[]=[
 {id:'own-canonical',service:'TAX_WITH_RETURN',status:'SIMULATED_SUCCESS',amountMinor:10000,createdAt:'2026-12-01T20:00:00Z',details:{payerId:'user1',payerTin:canonical,taxpayerTin:canonical,assessmentYear:'2026-27',lines:[{headId:125,headNameEn:'Tax with Return',amountMinor:10000}]}},
 {id:'facilitated',service:'ADVANCE_TAX',status:'SIMULATED_SUCCESS',amountMinor:20000,createdAt:'2026-12-02T20:00:00Z',details:{payerId:'user2',payerTin:b,taxpayerTin:canonical,assessmentYear:'2026-27',lines:[{headId:133,headNameEn:'Advance Tax',amountMinor:20000}]}},
 {id:'combined',service:'OTHER_TAX_PAYMENT',status:'SIMULATED_SUCCESS',amountMinor:50000,createdAt:'2026-12-03T20:00:00Z',details:{payerId:'user2',payerTin:b,lines:[{headId:131,headNameEn:'Advance tax'},{headId:132,headNameEn:'Penalty'}],allocations:[{taxpayerTin:canonical,headId:131,assessmentYear:'2025-26',amountMinor:30000},{taxpayerTin:b,headId:132,assessmentYear:'2026-27',amountMinor:20000}]}},
 {id:'unrelated',service:'ADVANCE_TAX',status:'SIMULATED_SUCCESS',amountMinor:70000,createdAt:'2026-12-04T20:00:00Z',details:{payerTin:'999999999999',taxpayerTin:'999999999999',assessmentYear:'2026-27',lines:[{headId:133,amountMinor:70000}]}},
];

describe('Taxpayer 360 directory reconciles to authorized detail rows',()=>{
 it('includes verified canonical identity, facilitated parents, recipients, and zero-activity accounts',()=>{
  const rows=buildTaxpayer360DirectoryRows(previews,[verified],payments,map,'en',true);
  expect(rows.map(r=>r.records)).toEqual([3,2,0]);
  expect(rows[0].taxpayer_name).toBe('Account 1');
  expect(rows[0].key).toBe(a);
  expect(rows[2].last_activity).toBe('—');
 });
 it('matches unfiltered Payments and Dashboard per parent, with recipient-only amount',()=>{
  const rows=buildTaxpayer360DirectoryRows(previews,[verified],payments,map,'en',true);
  const scope={tin:a,accountId:'user1',verifiedTin:canonical};
  const detail=buildTaxpayer360PaymentProjection(payments,scope,map,'en');
  const lines=taxpayerScopedLines(payments,scope,map);
  expect(rows[0].records).toBe(detail.rows.length);
  expect(rows[0].records).toBe(overviewParents(lines).length);
  expect(detail.rows.map(row=>row.payment_ref).sort()).toEqual(['combined','facilitated','own-canonical']);
  expect(detail.rows.find(row=>row.payment_ref==='combined')?.sort_amount).toBe(30000);
  expect(sumOverview(lines)).toBe(60000);
 });
 it('does not promote synthetic registration to a canonical TIN or leak unrelated rows',()=>{
  const synthetic={...verified,profile:{...verified.profile,source:'SYNTHETIC'}};
  const rows=buildTaxpayer360DirectoryRows(previews,[synthetic],payments,map,'en',true);
  expect(rows.map(row=>row.records)).toEqual([0,2,0]);
 });
 it('retains stable route keys and shows unavailable rather than a false zero during source failure',()=>{
  const rows=buildTaxpayer360DirectoryRows(previews,[],payments,map,'bn',false);
  expect(rows.map(row=>row.key)).toEqual([a,b,c]);
  expect(rows.every(row=>row.records==='—'&&row.last_activity==='—')).toBe(true);
  expect(rows[1].taxpayer_name).toBe('অ্যাকাউন্ট 2');
 });
 it('uses Dhaka-local last activity and excludes a later unrelated payment',()=>{
  const rows=buildTaxpayer360DirectoryRows(previews,[verified],payments,map,'en',true);
  expect(rows[0].last_activity).toContain('04 Dec 2026');
  expect(rows[0].last_activity).toContain('02:00');
  expect(rows[1].last_activity).toBe(rows[0].last_activity);
 });
});

describe('Directory reconciliation with verified direct routes and sorting',()=>{
 it('keeps the masked display TIN and exact direct detail parent count',()=>{
  const scope={tin:canonical,accountId:null,verifiedTin:canonical};
  const row=buildTaxpayer360DirectoryRecord(scope,'Verified account','123****',payments,map,'en',true);
  const detail=buildTaxpayer360PaymentProjection(payments,scope,map,'en');
  expect(row.key).toBe(canonical);
  expect(row.tin).toBe('123****');
  expect(row.records).toBe(detail.rows.length);
  expect(row.records).toBe(3);
  expect(row.sort_date).toBe(Date.parse('2026-12-03T20:00:00Z'));
 });
 it('retains numeric sort dates on preview rows and clears dates on unavailable reads',()=>{
  const rows=buildTaxpayer360DirectoryRows(previews,[verified],payments,map,'en',true);
  expect(rows.map(r=>r.sort_date)).toEqual([Date.parse('2026-12-03T20:00:00Z'),Date.parse('2026-12-03T20:00:00Z'),null]);
  expect(buildTaxpayer360DirectoryRows(previews,[verified],payments,map,'en',false).every(r=>r.sort_date===null)).toBe(true);
 });
});
