import { describe,it,expect } from 'vitest';
import { officeCertificateReceipt } from '../officeCertificateProjection';
import { buildPaymentCertificateModel } from '../canonicalCertificate/services/paymentCertificateModel';
import type { StoryPayment } from '../story1OfficeApi';
const id='3f3a5de8-1f5b-45a4-8a76-87c53e72c001';
const base:StoryPayment={id,service:'PENALTY',amountMinor:5000,status:'SIMULATED_SUCCESS',createdAt:'2026-11-12T04:30:00Z',certificateReference:'SK-PC-'+id,
 details:{payerName:'Payer One',payerTin:'111111111111',taxpayerName:'Recipient One',taxpayerTin:'222222222222',assessmentYear:'2026-27',payerMode:'OTHER',receiptReference:'CH-2026-00051',
 lines:[{headId:120,headNameEn:'Penalty',economicCode:'1-1001-0000-1201',taxAmount:0,penaltyAmount:50,surchargeAmount:0,interestAmount:0,totalAmount:50,amountMinor:5000}]}};
describe('Office canonical certificate',()=>{
 it('uses the canonical parent-linked model for a reconciled authorized row',()=>{
   const r=officeCertificateReceipt(base,id,'৳50');expect(r).not.toBeNull();
   expect(buildPaymentCertificateModel(r!)?.certificateReference).toBe('SK-PC-'+id);
   expect(buildPaymentCertificateModel(r!)?.totalMinor).toBe(5000);
   expect(officeCertificateReceipt(base,id,'৳50','222222222222')).not.toBeNull();
 });
 it('fails closed for different row, scope, displayed amount, missing ref or ineligible payment',()=>{
   expect(officeCertificateReceipt(base,'wrong','৳50')).toBeNull();
   expect(officeCertificateReceipt(base,id,'৳51')).toBeNull();
   expect(officeCertificateReceipt(base,id,'৳50','999999999999')).toBeNull();
   expect(officeCertificateReceipt({...base,certificateReference:undefined},id,'৳50')).toBeNull();
   expect(officeCertificateReceipt({...base,status:'PENDING'},id,'৳50')).toBeNull();
   expect(officeCertificateReceipt({...base,service:'GIFT_TAX'},id,'৳50')).toBeNull();
 });
});


describe('Canonical exact minor units',()=>{
 it('rejects fractional-paisa saved head values',()=>{
   const invalid={...base,details:{...base.details,lines:[{...base.details!.lines![0],totalAmount:50.001}]}};
   expect(officeCertificateReceipt(invalid,id,'৳50')).toBeNull();
 });
});

describe('Latest shared certificate contract',()=>{
 it('rejects hidden sub-paisa precision and preserves exact valid paisa',()=>{
   const receipt=officeCertificateReceipt(base,id,'৳50')!;
   for(const invalid of [50.001,50.00000001,1e-8,90071992547410,-1,NaN,Infinity]){
     expect(buildPaymentCertificateModel({...receipt,totalAmount:invalid})).toBeNull();
     expect(buildPaymentCertificateModel({...receipt,items:receipt.items.map(item=>({...item,totalAmount:invalid}))})).toBeNull();
   }
   const exact={...receipt,totalAmount:50.01,items:receipt.items.map(item=>({...item,totalAmount:50.01,penaltyAmount:50.01}))};
   expect(buildPaymentCertificateModel(exact)?.totalMinor).toBe(5001);
 });
 it('preserves the parent assessment year for a valid Travel tax certificate',()=>{
   const receipt=officeCertificateReceipt(base,id,'৳50')!;
   const travel:typeof receipt={...receipt,paymentCategory:'TRAVEL_TAX',assessmentYear:'2026-27',
     totalAmount:50,items:[{headId:155,economicCode:'1144102',headNameEn:'Travel tax — Passenger One',taxAmount:50,penaltyAmount:0,surchargeAmount:0,interestAmount:0,totalAmount:50}],travelDetails:{mode:'LAND',departurePort:'Benapole',destination:'India',
       travelDate:'2026-11-20',economicCode:'1144102',
       passengers:[{name:'Passenger One',passportMasked:'••••1234',nationality:'BD',ageBand:'ADULT',age:32,amount:50}]}};
   expect(buildPaymentCertificateModel(travel)?.assessmentYears).toEqual(['2026-27']);
   expect(buildPaymentCertificateModel({...travel,assessmentYear:'invalid'})?.assessmentYears).toEqual([]);
 });
});


describe('Authorized correction attribution readback boundary',()=>{
 const original=officeCertificateReceipt(base,id,'৳50')!;
 const heads=[{...original.items[0],headNameEn:'Penalty',totalAmount:50,penaltyAmount:50},{...original.items[0],headNameEn:'Penalty',totalAmount:25,penaltyAmount:25}];
 const allocations=[{allocationId:'line-a',taxpayerTin:'222222222222',taxpayerName:'Recipient One',assessmentYear:'2026-27',amountMinor:5000,headId:120},{allocationId:'line-b',taxpayerTin:'333333333333',taxpayerName:'Recipient Two',assessmentYear:'2026-27',amountMinor:2500,headId:120}];
 const snapshot={...original,totalAmount:75,items:heads,allocationItems:allocations.map(a=>({allocationId:a.allocationId,taxpayerTin:a.taxpayerTin,taxpayerName:a.taxpayerName,assessmentYear:a.assessmentYear,amountMinor:a.amountMinor,paymentServiceEn:'Penalty',paymentServiceBn:'Penalty',economicCode:heads[0].economicCode}))};
 const combined={...base,amountMinor:7500,details:{...base.details,allocationContractVersion:3,allocations,lines:heads,receiptSnapshot:snapshot}};
 const rows=allocations.map((a,index)=>({paymentId:id,allocationId:a.allocationId,allocationIndex:index,receiptReference:original.challanNo,amountMinor:a.amountMinor,originalAttribution:{assessmentYear:'2026-27',circle:'Circle A',headCode:heads[0].economicCode},correctedAttribution:{assessmentYear:'2025-26',circle:'Circle A',headCode:heads[0].economicCode},decisions:[{caseId:'90000000-0000-4000-8000-00000000000'+(index+1),decisionMessageId:'90000000-0000-4000-8000-00000000002'+(index+1),sourceProject:'original',occurredAt:'2026-12-05T10:00:00Z',changes:{assessmentYear:'2025-26'}}],conflictingFields:[],status:'APPLIED',financialEffectMinor:null}));
 it('retains exact separately returned whole-parent attribution and the immutable original amounts, reference and years',()=>{
   const receipt=officeCertificateReceipt({...combined,correctionAttributions:rows},id,'৳75');
   expect(receipt).not.toBeNull();expect(receipt?.correctionAttributions).toEqual(rows);
   expect(receipt?.allocationItems?.map(a=>[a.allocationId,a.assessmentYear,a.amountMinor])).toEqual([['line-a','2026-27',5000],['line-b','2026-27',2500]]);
   expect(buildPaymentCertificateModel(receipt!)?.totalMinor).toBe(7500);expect(receipt?.challanNo).toBe(original.challanNo);
 });
 it('revalidates exact scoped allocation without exposing the other recipient or resetting its parent index',()=>{
   const receipt=officeCertificateReceipt({...combined,correctionAttributions:rows},id,'৳25','333333333333','2026-27');
   expect(receipt).not.toBeNull();expect(receipt?.correctionAttributions).toEqual([rows[1]]);
   expect(receipt?.allocationItems?.map(a=>a.allocationId)).toEqual(['line-b']);expect(buildPaymentCertificateModel(receipt!)?.totalMinor).toBe(2500);
   expect(officeCertificateReceipt({...combined,correctionAttributions:[rows[0]]},id,'৳25','333333333333')?.correctionAttributions).toBeUndefined();
 });
 it('ignores forged snapshot attribution and rejects malformed, wrong allocation, parent, amount or reference readback',()=>{
   const forged={...combined,details:{...combined.details,receiptSnapshot:{...snapshot,correctionAttributions:rows}}};
   const receipt=officeCertificateReceipt(forged,id,'৳75');expect(receipt).not.toBeNull();expect(receipt?.correctionAttributions).toBeUndefined();
   for(const bad of [{...rows[0],allocationId:'unrelated'},{...rows[0],amountMinor:1},{...rows[0],receiptReference:'wrong'},{...rows[0],paymentId:rows[0].decisions[0].caseId},{...rows[0],financialEffectMinor:1},{...rows[0],allocationIndex:1}])expect(officeCertificateReceipt({...combined,correctionAttributions:[bad]},id,'৳75')).toBeNull();
 });
});
