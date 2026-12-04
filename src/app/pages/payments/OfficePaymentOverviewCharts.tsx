import {useState} from 'react';
import type {StoryPayment} from './story1OfficeApi';
import {officePaymentAnalytics} from './officePaymentAnalytics';
import {officeMoney} from './officeTransactionDetails';

type Period='daily'|'weekly'|'monthly'|'yearly';
type Bucket={key:string;count:number;amountMinor:number|null};
const periods:Period[]=['daily','weekly','monthly','yearly'];
const dhakaDate=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Dhaka',year:'numeric',month:'2-digit',day:'2-digit'});
function bucketKey(value:string,period:Period):string|null{
  const time=Date.parse(value);
  if(!Number.isFinite(time))return null;
  const parts=dhakaDate.formatToParts(time);
  const part=(type:string)=>parts.find(p=>p.type===type)?.value??'';
  const y=part('year'),m=part('month'),d=part('day');
  if(period==='yearly')return y;
  if(period==='monthly')return y+'-'+m;
  if(period==='daily')return y+'-'+m+'-'+d;
  const monday=new Date(Date.UTC(Number(y),Number(m)-1,Number(d)));
  monday.setUTCDate(monday.getUTCDate()-((monday.getUTCDay()+6)%7));
  return monday.toISOString().slice(0,10);
}
/** Each group uses the same assessment-year and fail-closed financial semantics
 * as the existing Office overview. Never use prototype estimates. */
export function buildOverviewTrend(payments:readonly StoryPayment[],year:string,period:Period):Bucket[]|null{
  const groups=new Map<string,StoryPayment[]>();
  for(const p of payments){
    if(!officePaymentAnalytics([p],year).total)continue;
    const key=bucketKey(p.createdAt,period);
    if(!key)return null;
    const group=groups.get(key)??[];group.push(p);groups.set(key,group);
  }
  return [...groups.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([key,group])=>{
    const result=officePaymentAnalytics(group,year);
    return {key,count:result.total,amountMinor:result.amountMinor};
  });
}
type Props={payments:readonly StoryPayment[];year:string;language:'en'|'bn';available:boolean;formatCount:(n:number)=>string;onViewTransactions:()=>void};
const colors=['var(--color-primary)','#7784c7','#d4a45f','#6e9d8a','#9a839d','#8296ad'];
export function OfficePaymentOverviewCharts({payments,year,language,available,formatCount,onViewTransactions}:Props){
  const [period,setPeriod]=useState<Period>('daily');
  const bn=language==='bn';
  const t=(en:string,be:string)=>bn?be:en;
  const trend=available?buildOverviewTrend(payments,year,period):null;
  const shown=trend?.slice(-12)??[];
  const amountAvailable=trend!==null&&trend.every(x=>x.amountMinor!==null);
  const max=Math.max(1,...shown.map(x=>x.amountMinor??0));
  const analysis=available?officePaymentAnalytics(payments,year):null;
  const groups=analysis?.services??[];
  let offset=0;
  const segments=groups.map(([name,count],i)=>{const share=analysis?.total?100*count/analysis.total:0;const segment={name,count,share,offset,color:colors[i%colors.length]};offset+=share;return segment;});
  const periodLabels={daily:t('Daily','দৈনিক'),weekly:t('Weekly','সাপ্তাহিক'),monthly:t('Monthly','মাসিক'),yearly:t('Yearly','বার্ষিক')};
  const empty=t('No matching payment records.','মিলে যায় এমন পেমেন্ট রেকর্ড নেই।');
  const unavailable=t('Payment data unavailable.','পেমেন্টের তথ্য অনুপলব্ধ।');
  return <div className="office-overview-chart-grid">
    <section className="card payment-dashboard__panel office-overview-trend" aria-label={t('Payment Trend','পেমেন্ট প্রবণতা')}>
      <div className="payment-dashboard__section-head"><h3>{t('Payment Trend','পেমেন্ট প্রবণতা')}</h3>
        <div className="office-overview-periods" role="group" aria-label={t('Trend interval','প্রবণতার সময়কাল')}>
          {periods.map(p=><button key={p} type="button" aria-pressed={period===p} onClick={()=>setPeriod(p)}>{periodLabels[p]}</button>)}
        </div>
      </div>
      <p className="payment-dashboard__hint">{t('Recorded amounts by date in Dhaka time. Latest 12 recorded periods.','ঢাকার সময় অনুযায়ী নথিভুক্ত পরিমাণ। সর্বশেষ ১২টি নথিভুক্ত সময়কাল।')}</p>
      {!available?<p>{unavailable}</p>:!trend||!amountAvailable?<p role="status">{t('Recorded amounts cannot be verified for this selection.','এই নির্বাচনে নথিভুক্ত পরিমাণ যাচাই করা যাচ্ছে না।')}</p>:!shown.length?<p>{empty}</p>:
        <div className="office-overview-trend-scroll">
          <div className="office-overview-trend-bars" style={{gridTemplateColumns:'repeat('+shown.length+',minmax(72px,1fr))'}}>
            {shown.map(b=><div className="office-overview-trend-item" key={b.key}>
              <strong>{officeMoney(b.amountMinor!,language)}</strong>
              <div className="office-overview-bar-track" aria-hidden="true"><div style={{height:((b.amountMinor??0)/max*100)+'%'}}/></div>
              <span>{b.key}</span><small>{formatCount(b.count)} {t('records','রেকর্ড')}</small>
            </div>)}
          </div>
        </div>}
    </section>
    <section className="card payment-dashboard__panel" aria-label={t('Payments by service','সেবা অনুযায়ী পেমেন্ট')}>
      <div className="payment-dashboard__section-head"><h3>{t('Payments by service','সেবা অনুযায়ী পেমেন্ট')}</h3><button type="button" className="payment-dashboard__year-link" onClick={onViewTransactions}>{t('View transactions','লেনদেন দেখুন')}</button></div>
      {!analysis?<p>{unavailable}</p>:!analysis.total?<p>{empty}</p>:<>
        <div className="office-overview-donut">
          <svg viewBox="0 0 140 140" aria-hidden="true">
            <circle cx="70" cy="70" r="52" fill="none" stroke="var(--color-border)" strokeWidth="18"/>
            {segments.map(s=><circle key={s.name} cx="70" cy="70" r="52" fill="none" stroke={s.color} strokeWidth="18" pathLength="100" strokeDasharray={s.share+' '+(100-s.share)} strokeDashoffset={-s.offset} transform="rotate(-90 70 70)"/>)}
          </svg>
          <div><strong>{formatCount(analysis.total)}</strong><small>{t('Payment records','পেমেন্ট রেকর্ড')}</small></div>
        </div>
        <div className="payment-dashboard__quality">
          {segments.map(s=><div key={s.name}><span className="office-overview-legend"><i aria-hidden="true" style={{background:s.color}}/>{s.name}</span><strong>{formatCount(s.count)} · {new Intl.NumberFormat(bn?'bn-BD':'en-BD',{maximumFractionDigits:1}).format(s.share)}%</strong></div>)}
        </div>
      </>}
    </section>
  </div>;
}
