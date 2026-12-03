import {describe,it,expect} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {buildOverviewTrend,OfficePaymentOverviewCharts} from '../OfficePaymentOverviewCharts';
import type {StoryPayment} from '../story1OfficeApi';
const p=(id:string,createdAt:string,amountMinor:number,year='2026-27',status='SIMULATED_SUCCESS'):StoryPayment=>({id,createdAt,amountMinor,status,service:'OTHER_TAX_PAYMENT',details:{assessmentYear:year,paymentMethod:'BKASH'}});
describe('Office Overview source-backed charts',()=>{
  it('groups actual records by Bangladesh date, filters year and reconciles minor units',()=>{
    const items=[p('a','2026-12-02T18:00:00Z',1200),p('b','2026-12-03T02:00:00Z',3400),p('c','2026-12-03T03:00:00Z',900,'2025-26')];
    expect(buildOverviewTrend(items,'2026-27','daily')).toEqual([{key:'2026-12-03',count:2,amountMinor:4600}]);
    expect(buildOverviewTrend(items,'all','weekly')).toEqual([{key:'2026-11-30',count:3,amountMinor:5500}]);
    expect(buildOverviewTrend(items,'all','monthly')).toEqual([{key:'2026-12',count:3,amountMinor:5500}]);
    expect(buildOverviewTrend(items,'all','yearly')).toEqual([{key:'2026',count:3,amountMinor:5500}]);
  });
  it('does not estimate invalid or non-saved amounts or invalid dates',()=>{
    expect(buildOverviewTrend([p('a','2026-12-03T02:00:00Z',1200,'2026-27','FAILED')],'all','daily')?.[0].amountMinor).toBeNull();
    expect(buildOverviewTrend([p('a','not-a-date',1200)],'all','daily')).toBeNull();
  });
  it('does not display stale chart amounts when the feed is unavailable',()=>{
    const html=renderToStaticMarkup(<OfficePaymentOverviewCharts payments={[p('a','2026-12-03T02:00:00Z',1200)]} year="all" language="en" available={false} formatCount={String} onViewTransactions={()=>{}}/>);
    expect(html).toContain('Payment data unavailable.');
    expect(html).not.toContain('Other Tax Payment');
    expect(html).not.toContain('2026-12-03');
  });
});
