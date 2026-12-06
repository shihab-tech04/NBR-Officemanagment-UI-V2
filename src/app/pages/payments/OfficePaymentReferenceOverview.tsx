import {useEffect,useMemo,useRef,useState} from 'react';
import {Wallet,CreditCard,Users,FileCheck,FilePenLine,Filter,Download,Printer} from 'lucide-react';
import type {StoryPayment} from './story1OfficeApi';
import {StatCard} from '../../components/cards/StatCard';
import {formatKpiDisplayValue} from '../../components/cards/KpiRow';
import {listOfficeCorrectionInquiries,type OfficeCorrectionInquiry} from './correctionReviewApi';
import {officeMoney} from './officeTransactionDetails';
import {toStoryPaymentRow} from './story1PaymentPresentation';
import {PaymentRecordList} from './PaymentRecordList';
import {downloadPaymentTableCsv} from './paymentRecordExport';
import {FilterPanel} from '../../components/filters/FilterPanel';
import {MobileFilterOverlay} from '../../components/filters/MobileFilterOverlay';
import {AppliedFilterChips} from '../../components/filters/AppliedFilterChips';
import {useUIState} from '../../hooks/useUI';
import {emptyOverviewFilters,filterOverviewLines,groupOverview,maskOverviewTin,NOT_RECORDED,overviewLines,overviewAuthorizedCorrections,overviewHeadLabel,overviewMethod,overviewParents,overviewProfile,overviewTrend,recordedService,safeOverviewName,serviceLabel,sumOverview,sumOverviewAmount,overviewAmountScope,type OverviewFilters,type OverviewGroup,type OverviewPeriod} from './officePaymentReferenceModel';
import {OfficeAssessmentYearCard,OfficePaymentHeadCard,OfficeProgressBreakdownCard,OfficeServiceDonutCard,formatChartAxisAmount,formatChartPercent} from './OfficeAnalyticsSharedCards';
import type {ColDef,FilterDef,TableRow} from '../modulePageUtils';

type Props={payments:readonly StoryPayment[];year:string;onSelectYear:(v:string)=>void;language:'en'|'bn';loading:boolean;error:string;showSummary:boolean;formatCount:(n:number)=>string;formatDate:(v:string)=>string;onOpenPayment:(row:TableRow)=>void;onViewTransactions:()=>void;onViewCorrections:()=>void;onRetry:()=>void};
const periods:OverviewPeriod[]=['daily','weekly','monthly','yearly'];
const uniq=(values:string[])=>[...new Set(values.filter(Boolean))].sort();
const recorded=(v:unknown)=>typeof v==='string'?v.trim():'';
export function OfficePaymentReferenceOverview({payments,year,onSelectYear,language,loading,error,showSummary,formatCount,formatDate,onOpenPayment,onViewTransactions,onViewCorrections,onRetry}:Props){
  const bn=language==='bn',t=(en:string,be:string)=>bn?be:en;
  const {isDesktop}=useUIState();
  const [filterOpen,setFilterOpen]=useState(false);
  const scrollToFilters=useRef(false);
  useEffect(()=>{if(filterOpen&&isDesktop&&scrollToFilters.current){document.getElementById('office-ref-filters')?.scrollIntoView({block:'nearest'});scrollToFilters.current=false;}},[filterOpen,isDesktop]);
  const [filters,setFilters]=useState<OverviewFilters>(()=>({...emptyOverviewFilters,year:year==='all'?'':year}));
  const [draft,setDraft]=useState(filters);
  const [period,setPeriod]=useState<OverviewPeriod>('daily');
  const [corrections,setCorrections]=useState<OfficeCorrectionInquiry[]|null>(null);
  const [correctionLoading,setCorrectionLoading]=useState(true);
  useEffect(()=>{
    let active=true,request=0;
    const refresh=()=>{const current=++request;setCorrectionLoading(true);setCorrections(null);void listOfficeCorrectionInquiries().then(q=>{
      if(active&&request===current){setCorrections(overviewAuthorizedCorrections(q));setCorrectionLoading(false);}
    }).catch(()=>{if(active&&request===current){setCorrections(null);setCorrectionLoading(false);}});};
    refresh();window.addEventListener('focus',refresh);
    return()=>{active=false;window.removeEventListener('focus',refresh);};
  },[]);
  const available=!loading&&!error;
  const lines=useMemo(()=>available?overviewLines(payments):[],[available,payments]);
  const scoped=useMemo(()=>filterOverviewLines(lines,filters),[lines,filters]);
  const parents=overviewParents(scoped);
  const parentIds=new Set(parents.map(p=>p.id));
  const activeFilters=Object.values(filters).some(Boolean);
  const cases=available&&corrections!==null?corrections.filter(c=>!activeFilters||Boolean(c.sourcePaymentId&&parentIds.has(c.sourcePaymentId))):null;
  const amountScope=overviewAmountScope(filters);
  const total=sumOverviewAmount(scoped,amountScope);
  const allocationTotal=sumOverview(scoped);
  const counts=(value:number)=>available?formatCount(value):'—';
  const amount=(value:number|null)=>available&&value!==null?officeMoney(value,language):'—';
  const axisAmount=(minor:number)=>formatChartAxisAmount(minor,language);
  const percent=(value:number,base:number)=>formatChartPercent(value,base,language);
  const unknown=t('Not recorded','নথিভুক্ত নয়');
  const groupNames:Record<string,string>={'Own tax':t('Own tax','নিজের কর'),'Facilitated tax':t('Facilitated tax','অন্যের কর'),'Mixed':t('Mixed','মিশ্র'),'Signed-in':t('Signed-in','লগইন করা'),'Walk-in':t('Walk-in','লগইন ছাড়া'),'Single payment':t('Single payment','একক পেমেন্ট'),'Combined payment':t('Combined payment','সমন্বিত পেমেন্ট')};
  const named=(key:string)=>key===NOT_RECORDED?unknown:groupNames[key]??key;
  const service=(key:string)=>key===NOT_RECORDED?unknown:serviceLabel(key);
  const empty=t('No matching payment records.','মিলে যায় এমন পেমেন্ট রেকর্ড নেই।');
  const unavailable=t('Payment data unavailable.','পেমেন্টের তথ্য অনুপলব্ধ।');
  const serviceGroups=groupOverview(scoped,l=>recordedService(l.parent),amountScope);
  const heads=groupOverview(scoped,l=>l.headKey);
  const headLabels=useMemo(()=>new Map(lines.map(l=>[l.headKey,l.head===NOT_RECORDED?unknown:overviewHeadLabel(l,language)])),[lines,language,unknown]);
  const headLabel=(key:string)=>headLabels.get(key)??unknown;
  const yearGroups=groupOverview(scoped,l=>l.year);
  const methods=groupOverview(scoped,l=>overviewMethod(l.parent),amountScope);
  const profiles=overviewProfile(lines,scoped);
  const trend=overviewTrend(scoped,period,amountScope);
  const plot=trend.filter(g=>g.key!==NOT_RECORDED).slice(-12);
  const max=Math.max(1,...plot.map(g=>g.amountMinor??0));
  const financialAvailable=total!==null;
  const compactMoney=(minor:number|null)=>{
    if(!available||minor===null)return '—';
    const taka=minor/100;
    if(taka<1000)return amount(minor);
    const [unit,suffix]=taka>=10000000?[10000000,'Cr'] as const:taka>=100000?[100000,'L'] as const:[1000,'K'] as const;
    return formatKpiDisplayValue('৳'+Number((taka/unit).toFixed(1))+suffix,language);
  };
  const kpis=[
    {label:t('Total recorded amount','মোট নথিভুক্ত পরিমাণ'),value:compactMoney(total),fullValue:amount(total),Icon:Wallet,tone:'primary' as const,action:undefined},
    {label:t('Total transactions','মোট লেনদেন'),value:counts(parents.length),Icon:CreditCard,tone:'success' as const,action:onViewTransactions},
    {label:t('Identified taxpayers','শনাক্ত করদাতা'),value:counts(new Set(scoped.map(l=>l.tin).filter(Boolean)).size),Icon:Users,tone:'neutral' as const,action:undefined},
    {label:t('Certificate references','সনদের রেফারেন্স'),value:counts(new Set(parents.filter(p=>p.status==='SIMULATED_SUCCESS').map(p=>recorded(p.certificateReference)).filter(Boolean)).size),Icon:FileCheck,tone:'warning' as const,action:undefined},
    {label:t('Correction requests','সংশোধন আবেদন'),value:cases===null?'—':formatCount(cases.length),Icon:FilePenLine,tone:'primary' as const,action:onViewCorrections},
  ];
  const columns:ColDef[]=[
    {type:'col',col:{key:'payment_head',label:t('Payment head','পেমেন্ট হেড'),truncate:'long'}},
    {type:'col',col:{key:'date',label:t('Date & time / AY','তারিখ ও সময় / করবর্ষ'),truncate:'normal'}},
    {type:'col',col:{key:'payer_name',label:t('Facilitated by','পেমেন্টকারী'),truncate:'normal'}},
    {type:'col',col:{key:'taxpayer_name',label:t('Facilitated for','যার জন্য পেমেন্ট'),truncate:'normal'}},
    {type:'col',col:{key:'status',label:t('Status','অবস্থা'),badge:true}},
    {type:'col',col:{key:'amount',label:t('Amount (৳)','পরিমাণ (৳)'),align:'right',truncate:'none'}},
  ];
  const rows:TableRow[]=scoped.map(l=>{
    const p=l.parent,d=p.details,base=toStoryPaymentRow(p),reference=recorded(d?.receiptReference)||recorded(p.certificateReference);
    const recipient=l.recipient||unknown;
    return {key:p.id+':'+l.index,parent_id:p.id,sort_date:Date.parse(p.createdAt),sort_amount:l.amountMinor,
      payment_head:[l.head===NOT_RECORDED?service(recordedService(p)):headLabel(l.headKey),!l.allocation?t('Parent record','মূল রেকর্ড'):''].filter(Boolean).join(' · '),
      payment_ref:reference,
      date:[Number.isFinite(Date.parse(p.createdAt))?formatDate(p.createdAt):unknown,l.year?('AY '+l.year):unknown].join(' · '),
      payer_name:safeOverviewName(d?.payerName)||(/^user(?:[1-9]|[12][0-9]|30)$/.test(d?.payerId??'')?d!.payerId!:unknown),
      taxpayer_name:[recipient,l.tin&&!recipient.includes(maskOverviewTin(l.tin))?'TIN '+maskOverviewTin(l.tin):''].filter(Boolean).join(' · '),
      status:p.status==='SIMULATED_SUCCESS'?'Completed':base.financial_receipt_status,amount:amount(l.amountMinor)};
  });
  const dateInvalid=Boolean(draft.from&&draft.to&&draft.from>draft.to);
  const filterDef=(key:keyof OverviewFilters,label:string,options:string[],format:(v:string)=>string=(v)=>v):FilterDef=>({
    key,label,type:'select',options:['',...options],useProvidedOptions:true,
    optionLabels:Object.fromEntries([['',t('All','সব')],...options.map(v=>[v,format(v)])])
  });
  const filterDefs:FilterDef[]=[
    filterDef('year',t('Assessment Year','করবর্ষ'),uniq(lines.map(l=>l.year))),
    filterDef('zone',t('Tax Zone','কর অঞ্চল'),uniq(lines.map(l=>recorded(l.parent.details?.taxZone)))),
    filterDef('circle',t('Tax Circle','কর সার্কেল'),uniq(lines.filter(l=>!draft.zone||l.parent.details?.taxZone===draft.zone).map(l=>recorded(l.parent.details?.taxCircle)))),
    filterDef('service',t('Tax Service','কর সেবা'),uniq(lines.map(l=>recordedService(l.parent))),service),
    filterDef('head',t('Payment Head','পেমেন্ট হেড'),uniq(lines.filter(l=>!draft.service||recordedService(l.parent)===draft.service).map(l=>l.headKey)),headLabel),
    {key:'from',label:t('From date','শুরুর তারিখ'),type:'date'},
    {key:'to',label:t('To date','শেষ তারিখ'),type:'date',error:dateInvalid?t('To date must be on or after From date.','শেষ তারিখ শুরুর তারিখের আগে হতে পারবে না।'):undefined},
  ];
  const changeDraft=(key:string,value:string)=>setDraft(prev=>({...prev,[key]:value,...(key==='zone'?{circle:''}:key==='service'?{head:''}:{})}));
  const apply=()=>{if(dateInvalid)return;setFilters({...draft});onSelectYear(draft.year||'all');setFilterOpen(false);};
  const selectYear=(value:string)=>{const next={...filters,year:value};setFilters(next);setDraft(next);onSelectYear(value||'all');};
  const changeFilter=()=>{if(!filterOpen)setDraft(filters);setFilterOpen(v=>!v);};
  const clear=()=>{setDraft({...emptyOverviewFilters});setFilters({...emptyOverviewFilters});onSelectYear('all');setFilterOpen(false);};
  const exportAnalytics=()=>{
    const reportColumns:ColDef[]=[{type:'col',col:{key:'dimension',label:t('Dimension','বিভাগ')}},{type:'col',col:{key:'name',label:t('Category','শ্রেণি')}},{type:'col',col:{key:'count',label:t('Transactions','লেনদেন')}},{type:'col',col:{key:'amount',label:t('Recorded amount (৳)','নথিভুক্ত পরিমাণ (৳)')}}];
    const records:TableRow[]=[];
    for(const [dimension,groups] of [[t('Tax service','কর সেবা'),serviceGroups],[t('Payment head','পেমেন্ট হেড'),heads],[t('Assessment year','করবর্ষ'),yearGroups],[t('Payment method','পেমেন্ট পদ্ধতি'),methods]] as [string,OverviewGroup[]][]){
      for(const g of groups)records.push({dimension,name:dimension===t('Tax service','কর সেবা')?service(g.key):dimension===t('Payment head','পেমেন্ট হেড')?headLabel(g.key):named(g.key),count:g.count,amount:g.amountMinor===null?'—':(g.amountMinor/100).toFixed(2)});
    }
    downloadPaymentTableCsv('payment-analytics',reportColumns,records);
  };
  const section=(title:string,children:React.ReactNode)=><section className="card office-ref-card"><h2 className="dash-section__title-text">{title}</h2>{!available?<p>{unavailable}</p>:!scoped.length?<p>{empty}</p>:children}</section>;
  const lineLabel=(g:OverviewGroup)=>named(g.key)+' · '+amount(g.amountMinor)+' · '+formatCount(g.count);
  return <div className="office-ref-overview" data-testid="office-reference-overview">
    <div id="kpi-section-panel" hidden={!showSummary} className="office-ref-kpis">
      {kpis.map(({label,value,fullValue,Icon,tone,action},index)=><StatCard key={label}
        icon={Icon} value={value} fullValue={fullValue} label={label} tone={tone} onClick={action}
        compactValue={index===0} loading={index===4?loading||correctionLoading:loading}
        subInfo={index===4?(correctionLoading?t('Loading…','লোড হচ্ছে…'):cases===null?t('Source unavailable','উৎস অনুপলব্ধ'):formatCount(cases.filter(c=>['PENDING_OFFICER','MAKER_ACKNOWLEDGED','REVIEWER_VERIFIED'].includes(c.reviewState)||c.reviewState.startsWith('PENDING')).length)+' '+t('pending','অপেক্ষমাণ')):undefined}/>)} 
    </div>
    <section className="office-ref-report">
      <div className="office-ref-toolbar"><h2 className="dash-section__title-text">{t('Payment Analytics','পেমেন্ট বিশ্লেষণ')}</h2><div className="office-ref-actions">
        <button type="button" className="table-card__toolbar-btn" aria-expanded={filterOpen} aria-controls={isDesktop?"office-ref-filters":undefined} onClick={changeFilter}><Filter size={15}/>{t('Filter','ফিল্টার')}{activeFilters?' •':''}</button>
        <button type="button" className="table-card__toolbar-btn" disabled={!available||!scoped.length} onClick={exportAnalytics}><Download size={15}/>{t('Download','ডাউনলোড')}</button>
        <button type="button" className="table-card__toolbar-btn" onClick={()=>window.print()}><Printer size={15}/>{t('Print','প্রিন্ট')}</button>
      </div></div>
      {isDesktop&&filterOpen&&<div id="office-ref-filters" className="card table-card__filter-panel office-ref-filter">
        <FilterPanel filters={filterDefs} values={draft} onChange={changeDraft} onApply={apply} onReset={clear}
          applyDisabled={dateInvalid} applyLabel={t('Apply filters','ফিল্টার প্রয়োগ করুন')} resetLabel={t('Clear all','সব মুছুন')}/>
      </div>}
      {!isDesktop&&<MobileFilterOverlay isOpen={filterOpen} filters={filterDefs} values={draft} onChange={changeDraft} onApply={apply} onReset={clear}
        onClose={()=>{setFilterOpen(false);setDraft(filters);}} applyDisabled={dateInvalid} applyLabel={t('Apply filters','ফিল্টার প্রয়োগ করুন')} resetLabel={t('Clear all','সব মুছুন')}/>}
      <AppliedFilterChips values={filters} filters={filterDefs} onClear={clear} clearLabel={t('Clear all','সব মুছুন')}/>
      {!available&&<div className="office-ref-source" role={loading?'status':'alert'}>{loading?t('Loading payment records…','পেমেন্ট রেকর্ড লোড হচ্ছে…'):unavailable}{!loading&&<button className="table-card__toolbar-btn" type="button" onClick={onRetry}>{t('Retry','আবার চেষ্টা করুন')}</button>}</div>}
      <div className="office-ref-analytics">
        <div className="office-ref-top">
          <section className="card office-ref-card office-ref-trend"><div className="office-ref-heading"><div><h2 className="dash-section__title-text">{t('Payment Trend','পেমেন্ট প্রবণতা')}</h2></div><div className="office-ref-periods" role="group" aria-label={t('Trend interval','প্রবণতার সময়কাল')}>{periods.map((p,i)=><button type="button" key={p} aria-pressed={period===p} onClick={()=>setPeriod(p)}>{[t('Daily','দৈনিক'),t('Weekly','সাপ্তাহিক'),t('Monthly','মাসিক'),t('Yearly','বার্ষিক')][i]}</button>)}</div></div>
          {!available?<p>{unavailable}</p>:!scoped.length?<p>{empty}</p>:!financialAvailable||trend.some(g=>g.key===NOT_RECORDED)?<p>{t('Recorded amounts or dates cannot be verified for this selection.','এই নির্বাচনের নথিভুক্ত পরিমাণ বা তারিখ যাচাই করা যাচ্ছে না।')}</p>:<div className="office-ref-chart-scroll"><div className="office-ref-bar-chart"><div className="office-ref-axis">{[1,.75,.5,.25,0].map(v=><span key={v}>{axisAmount(Math.round(max*v))}</span>)}</div><div className="office-ref-bars" style={{gridTemplateColumns:'repeat('+Math.max(1,plot.length)+',minmax(38px,1fr))'}}>{plot.map(g=><div className="office-ref-bar-column" key={g.key}><div className="office-ref-bar-track"><div tabIndex={0} role="img" aria-label={lineLabel(g)} title={lineLabel(g)} style={{height:(g.amountMinor??0)/max*100+'%'}}/></div><span>{g.key}</span></div>)}</div></div></div>}
          </section>
          <OfficeServiceDonutCard
            title={t('Payment by Tax Service','কর সেবা অনুযায়ী পেমেন্ট')}
            available={available}
            hasData={scoped.length>0}
            unavailableText={unavailable}
            emptyText={empty}
            serviceGroups={serviceGroups}
            totalMinor={total}
            financialAvailable={financialAvailable}
            language={language}
            formatServiceLabel={service}
            formatMoney={amount}
            onSelectService={key=>{const f={...filters,service:key,head:''};setFilters(f);setDraft(f);}}
          />
        </div>
        <div className="office-ref-three">
          <OfficePaymentHeadCard
            title={t('Payment Head','পেমেন্ট হেড')}
            available={available}
            hasData={scoped.length>0}
            unavailableText={unavailable}
            emptyText={empty}
            heads={heads}
            allocationTotalMinor={allocationTotal}
            formatHeadLabel={headLabel}
            formatMoney={amount}
            formatCount={formatCount}
            onSelectHead={key=>{const f={...filters,head:key};setFilters(f);setDraft(f);}}
          />
          <OfficeAssessmentYearCard
            title={t('Assessment Year','করবর্ষ')}
            available={available}
            hasData={scoped.length>0}
            unavailableText={unavailable}
            emptyText={empty}
            yearGroups={yearGroups}
            language={language}
            formatMoney={amount}
            formatCount={formatCount}
            onSelectYear={selectYear}
          />
          <OfficeProgressBreakdownCard
            title={t('Payment Method','পেমেন্ট পদ্ধতি')}
            available={available}
            hasData={scoped.length>0}
            unavailableText={unavailable}
            emptyText={empty}
            items={methods}
            totalCount={parents.length}
            language={language}
            formatItemLabel={named}
            formatCount={formatCount}
          />
        </div>
        {section(t('Payment Profile','পেমেন্ট প্রোফাইল'),<div className="office-ref-profile">{profiles.map((group,i)=><section key={i}><h3>{[t('Responsibility','পেমেন্টের দায়িত্ব'),t('Access','পেমেন্ট প্রবেশাধিকার'),t('Payment Type','পেমেন্টের ধরন')][i]}</h3>{group.map(g=>{const incomplete=group.some(v=>v.key===NOT_RECORDED&&v.count>0);const unknownZero=incomplete&&g.key!==NOT_RECORDED&&g.count===0;return <div key={g.key}><span>{named(g.key)}</span><strong>{unknownZero?'—':formatCount(g.count)}</strong><em>{unknownZero?'—':percent(g.count,parents.length)}</em></div>;})}</section>)}</div>)}
        <p className="office-ref-note">{t('Recorded payments only; not Treasury settlement or statutory tax credit.','শুধু নথিভুক্ত পেমেন্ট; ট্রেজারি নিষ্পত্তি বা আইনগত কর ক্রেডিট নয়।')}</p>
      </div>
    </section>
    <div className="office-ref-activity">
      <PaymentRecordList key={JSON.stringify(filters)} kind="transactions" title={t('Payment Activity','পেমেন্ট কার্যক্রম')} rows={rows} columns={columns} overview={{onFilter:()=>{if(!filterOpen)setDraft(filters);if(isDesktop&&filterOpen)document.getElementById('office-ref-filters')?.scrollIntoView({block:'nearest'});else scrollToFilters.current=isDesktop;setFilterOpen(true);},filterOpen,onViewAll:onViewTransactions,hasActiveFilters:activeFilters,exportColumns:[...columns,{type:'col',col:{key:'payment_ref',label:t('Payment reference','পেমেন্ট রেফারেন্স')}}]}} mobileMapping={{primary:'payment_head',identifier:'taxpayer_name',meta:['payer_name','amount'],date:'date',status:'status',amount:'amount'}} onOpen={row=>{const p=parents.find(x=>x.id===row.parent_id);if(p)onOpenPayment(toStoryPaymentRow(p));}}/>
    </div>
  </div>;
}
