import type {ReactNode} from 'react';
import {NOT_RECORDED,type OverviewGroup} from './officePaymentReferenceModel';

export const OVERVIEW_CHART_PALETTE=['var(--chart-1)','var(--chart-2)','var(--chart-3)','var(--chart-4)','var(--chart-5)'] as const;
export const OVERVIEW_SERVICE_COLORS:Record<string,string>={
  OTHER_TAX_PAYMENT:OVERVIEW_CHART_PALETTE[0],
  TAX_WITH_RETURN:OVERVIEW_CHART_PALETTE[1],
  TRAVEL_TAX:OVERVIEW_CHART_PALETTE[2],
  GIFT_TAX:OVERVIEW_CHART_PALETTE[3],
};

export function formatChartAxisAmount(minor:number,language:'en'|'bn'):string{
  const bn=language==='bn';
  const n=minor/100;
  const unit=n>=10000000?10000000:n>=1000?1000:1;
  const number=new Intl.NumberFormat(bn?'bn-BD':'en-BD',{maximumFractionDigits:1}).format(n/unit);
  return '৳'+number+(unit===10000000?(bn?' কোটি':'Cr'):unit===1000?(bn?' হাজার':'K'):'');
}

export function formatChartPercent(value:number,base:number,language:'en'|'bn'):string{
  const bn=language==='bn';
  return new Intl.NumberFormat(bn?'bn-BD':'en-BD',{maximumFractionDigits:1}).format(base?value/base*100:0)+'%';
}

export function OfficeAnalyticsSectionCard({
  title,
  available,
  hasData,
  unavailableText,
  emptyText,
  children,
}:{
  title:string;
  available:boolean;
  hasData:boolean;
  unavailableText:string;
  emptyText:string;
  children:ReactNode;
}){
  return (
    <section className="card office-ref-card">
      <h2 className="dash-section__title-text">{title}</h2>
      {!available?<p>{unavailableText}</p>:!hasData?<p>{emptyText}</p>:children}
    </section>
  );
}

export function OfficeServiceDonutCard({
  title,
  available,
  hasData,
  unavailableText,
  emptyText,
  serviceGroups,
  totalMinor,
  financialAvailable,
  language,
  formatServiceLabel,
  formatMoney,
  onSelectService,
}:{
  title:string;
  available:boolean;
  hasData:boolean;
  unavailableText:string;
  emptyText:string;
  serviceGroups:readonly OverviewGroup[];
  totalMinor:number|null;
  financialAvailable:boolean;
  language:'en'|'bn';
  formatServiceLabel:(key:string)=>string;
  formatMoney:(minor:number|null)=>string;
  onSelectService:(serviceKey:string)=>void;
}){
  const bn=language==='bn';
  const t=(en:string,be:string)=>bn?be:en;
  let offset=0;
  let extraIndex=0;
  const segments=serviceGroups.map(g=>{
    const share=financialAvailable&&totalMinor&&g.amountMinor!==null?g.amountMinor/totalMinor*100:0;
    const knownColor=OVERVIEW_SERVICE_COLORS[g.key];
    const color=knownColor??OVERVIEW_CHART_PALETTE[(4+extraIndex++)%OVERVIEW_CHART_PALETTE.length];
    const segment={...g,share,offset,color};
    offset+=share;
    return segment;
  });

  return (
    <OfficeAnalyticsSectionCard
      title={title}
      available={available}
      hasData={hasData}
      unavailableText={unavailableText}
      emptyText={emptyText}
    >
      {financialAvailable&&totalMinor!==null&&totalMinor>0?(
        <div className="office-ref-donut">
          <svg viewBox="0 0 140 140" role="img" aria-label={t('Payment amount by tax service','কর সেবা অনুযায়ী পরিমাণ')}>
            <circle cx="70" cy="70" r="53" fill="none" stroke="var(--color-border)" strokeWidth="18"/>
            {segments.map(s=>(
              <circle
                key={s.key}
                cx="70"
                cy="70"
                r="53"
                fill="none"
                stroke={s.color}
                strokeWidth="18"
                pathLength="100"
                strokeDasharray={s.share+' '+(100-s.share)}
                strokeDashoffset={-s.offset}
                transform="rotate(-90 70 70)"
              >
                <title>{formatServiceLabel(s.key)+' '+formatMoney(s.amountMinor)+' '+formatChartPercent(s.amountMinor??0,totalMinor,language)}</title>
              </circle>
            ))}
          </svg>
          <div>
            <strong title={formatMoney(totalMinor)}>{formatChartAxisAmount(totalMinor,language)}</strong>
            <small>{t('Recorded','নথিভুক্ত')}</small>
          </div>
        </div>
      ):(
        <p>
          {financialAvailable&&totalMinor===0
            ?t('No payable amount.','পরিশোধযোগ্য পরিমাণ নেই।')
            :t('Amount distribution unavailable.','পরিমাণের বিভাজন অনুপলব্ধ।')}
        </p>
      )}
      <div className="office-ref-financial-list">
        {segments.map(s=>(
          <button type="button" key={s.key} onClick={()=>onSelectService(s.key)}>
            <span><i style={{background:s.color}}/>{formatServiceLabel(s.key)}</span>
            <strong>{formatMoney(s.amountMinor)}</strong>
            <em>{financialAvailable&&totalMinor?formatChartPercent(s.amountMinor??0,totalMinor,language):'—'}</em>
          </button>
        ))}
      </div>
    </OfficeAnalyticsSectionCard>
  );
}

export function OfficePaymentHeadCard({
  title,
  available,
  hasData,
  unavailableText,
  emptyText,
  heads,
  allocationTotalMinor,
  formatHeadLabel,
  formatMoney,
  formatCount,
  onSelectHead,
}:{
  title:string;
  available:boolean;
  hasData:boolean;
  unavailableText:string;
  emptyText:string;
  heads:readonly OverviewGroup[];
  allocationTotalMinor:number|null;
  formatHeadLabel:(key:string)=>string;
  formatMoney:(minor:number|null)=>string;
  formatCount:(n:number)=>string;
  onSelectHead:(headKey:string)=>void;
}){
  return (
    <OfficeAnalyticsSectionCard
      title={title}
      available={available}
      hasData={hasData}
      unavailableText={unavailableText}
      emptyText={emptyText}
    >
      {allocationTotalMinor!==null&&allocationTotalMinor>0&&(
        <div className="office-ref-distribution">
          {heads.map((g,i)=>(
            <div
              key={g.key}
              title={formatHeadLabel(g.key)+' · '+formatMoney(g.amountMinor)+' · '+formatCount(g.count)}
              style={{
                width:(g.amountMinor??0)/allocationTotalMinor*100+'%',
                background:OVERVIEW_CHART_PALETTE[i%OVERVIEW_CHART_PALETTE.length],
              }}
            />
          ))}
        </div>
      )}
      <div className="office-ref-financial-list">
        {heads.map(g=>(
          <button type="button" key={g.key} onClick={()=>onSelectHead(g.key)}>
            <span className="office-ref-head-label" title={formatHeadLabel(g.key)}>{formatHeadLabel(g.key)}</span>
            <strong>{formatCount(g.count)}</strong>
            <em>{formatMoney(g.amountMinor)}</em>
          </button>
        ))}
      </div>
    </OfficeAnalyticsSectionCard>
  );
}

export function OfficeAssessmentYearCard({
  title,
  available,
  hasData,
  unavailableText,
  emptyText,
  yearGroups,
  language,
  formatMoney,
  formatCount,
  onSelectYear,
}:{
  title:string;
  available:boolean;
  hasData:boolean;
  unavailableText:string;
  emptyText:string;
  yearGroups:readonly OverviewGroup[];
  language:'en'|'bn';
  formatMoney:(minor:number|null)=>string;
  formatCount:(n:number)=>string;
  onSelectYear:(yearKey:string)=>void;
}){
  const bn=language==='bn';
  const t=(en:string,be:string)=>bn?be:en;
  const years=yearGroups.filter(g=>g.key!==NOT_RECORDED).sort((a,b)=>a.key.localeCompare(b.key));
  const hasUnrecorded=yearGroups.some(g=>g.key===NOT_RECORDED);
  const rawMax=Math.max(0,...years.map(g=>g.amountMinor??0));
  const yearMax=rawMax>0?rawMax:1;
  const points=years.map((g,i)=>({
    x:years.length===1?180:16+i*328/(years.length-1),
    y:rawMax===0?140:140-(g.amountMinor??0)/yearMax*130,
    g,
  }));
  const pointLabel=(g:OverviewGroup)=>g.key+' · '+formatMoney(g.amountMinor)+' · '+formatCount(g.count);

  return (
    <OfficeAnalyticsSectionCard
      title={title}
      available={available}
      hasData={hasData}
      unavailableText={unavailableText}
      emptyText={emptyText}
    >
      {years.length>0&&!years.some(g=>g.amountMinor===null)?(
        <div className="office-ref-year-chart">
          <div className="office-ref-axis">
            {[1,.5,0].map(v=>(
              <span key={v}>
                {rawMax===0&&v>0?'\u00A0':formatChartAxisAmount(Math.round(rawMax*v),language)}
              </span>
            ))}
          </div>
          <div>
            <svg viewBox="0 0 360 150" role="img" aria-label={t('Recorded amount by assessment year','করবর্ষ অনুযায়ী নথিভুক্ত পরিমাণ')}>
              <g stroke="var(--color-border)">
                {[10,75,140].map(y=><line key={y} x1="0" y1={y} x2="360" y2={y}/>)}
              </g>
              {points.length>1&&(
                <polyline
                  points={points.map(p=>p.x+','+p.y).join(' ')}
                  fill="none"
                  stroke="var(--color-primary)"
                  strokeWidth="2.5"
                />
              )}
              {points.map(p=>(
                <circle
                  key={p.g.key}
                  cx={p.x}
                  cy={p.y}
                  r="5"
                  fill="var(--color-surface)"
                  stroke="var(--color-primary)"
                  strokeWidth="2"
                >
                  <title>{pointLabel(p.g)}</title>
                </circle>
              ))}
            </svg>
            <div className={`office-ref-year-labels${years.length===1?' office-ref-year-labels--single':''}`}>
              {years.map(g=>(
                <button
                  className="office-ref-link"
                  type="button"
                  key={g.key}
                  title={pointLabel(g)}
                  onClick={()=>onSelectYear(g.key)}
                >
                  {g.key}
                </button>
              ))}
            </div>
          </div>
        </div>
      ):(
        <p>
          {years.length===0&&hasUnrecorded
            ?t('Assessment year not recorded for these payments.','এই পেমেন্টগুলোর করবর্ষ নথিভুক্ত নয়।')
            :t('Assessment-year amounts unavailable.','করবর্ষভিত্তিক পরিমাণ অনুপলব্ধ।')}
        </p>
      )}
      {years.length>0&&hasUnrecorded&&(
        <p>{t('Assessment year not recorded for some payments.','কিছু পেমেন্টের করবর্ষ নথিভুক্ত নয়।')}</p>
      )}
    </OfficeAnalyticsSectionCard>
  );
}

export function OfficeProgressBreakdownCard({
  title,
  available,
  hasData,
  unavailableText,
  emptyText,
  items,
  totalCount,
  language,
  formatItemLabel,
  formatCount,
}:{
  title:string;
  available:boolean;
  hasData:boolean;
  unavailableText:string;
  emptyText:string;
  items:readonly {key:string;count:number}[];
  totalCount:number;
  language:'en'|'bn';
  formatItemLabel:(key:string)=>string;
  formatCount:(n:number)=>string;
}){
  return (
    <OfficeAnalyticsSectionCard
      title={title}
      available={available}
      hasData={hasData}
      unavailableText={unavailableText}
      emptyText={emptyText}
    >
      <div className="office-ref-method-list">
        {items.map(g=>{
          const itemLabel=formatItemLabel(g.key);
          const pct=formatChartPercent(g.count,totalCount,language);
          return (
            <div key={g.key}>
              <div>
                <span>{itemLabel}</span>
                <strong>{formatCount(g.count)}</strong>
                <em>{pct}</em>
              </div>
              <div
                className="office-ref-method-track"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={Math.max(1,totalCount)}
                aria-valuenow={g.count}
                aria-label={itemLabel+' '+pct}
              >
                <span style={{width:(totalCount?g.count/totalCount*100:0)+'%'}}/>
              </div>
            </div>
          );
        })}
      </div>
    </OfficeAnalyticsSectionCard>
  );
}
