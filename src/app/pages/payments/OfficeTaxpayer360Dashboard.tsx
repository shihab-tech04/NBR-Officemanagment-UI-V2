import {useEffect,useMemo,useRef,useState} from 'react';
import {Wallet,CreditCard,FileCheck,FilePenLine,Filter,Download,Printer} from 'lucide-react';
import type {StoryPayment} from './story1OfficeApi';
import type {OfficeCorrectionQueue,OfficeInitiatedCorrection} from './correctionReviewApi';
import {StatCard} from '../../components/cards/StatCard';
import {formatKpiDisplayValue} from '../../components/cards/KpiRow';
import {FilterPanel} from '../../components/filters/FilterPanel';
import {MobileFilterOverlay} from '../../components/filters/MobileFilterOverlay';
import {AppliedFilterChips} from '../../components/filters/AppliedFilterChips';
import {useUIState} from '../../hooks/useUI';
import type {ColDef,FilterDef,TableRow} from '../modulePageUtils';
import {officeMoney} from './officeTransactionDetails';
import {downloadPaymentTableCsv} from './paymentRecordExport';
import {
  groupOverview,
  NOT_RECORDED,
  overviewHeadLabel,
  overviewParents,
  recordedService,
  serviceLabel,
  sumOverview,
  type OverviewGroup,
} from './officePaymentReferenceModel';
import {
  emptyTaxpayerDashboardFilters,
  filterTaxpayerDashboardLines,
  linkedScopedOfficeInitiatedCorrections,
  linkedScopedTaxpayerCorrections,
  taxpayerResponsibilityGroups,
  taxpayerScopedLines,
  type TaxpayerDashboardFilters,
} from './officeTaxpayerDashboardModel';
import {
  OfficeAssessmentYearCard,
  OfficePaymentHeadCard,
  OfficeProgressBreakdownCard,
  OfficeServiceDonutCard,
} from './OfficeAnalyticsSharedCards';

type Props={
  tin:string;
  accountId?:string|null;
  verifiedTin?:string|null;
  accountTinMap?:ReadonlyMap<string,string>;
  payments:readonly StoryPayment[];
  loading:boolean;
  error:string;
  correctionQueue:OfficeCorrectionQueue;
  officeInitiated?:readonly OfficeInitiatedCorrection[];
  correctionLoading:boolean;
  correctionError:string;
  language:'en'|'bn';
  showSummary:boolean;
  formatCount:(n:number)=>string;
  onViewPayments:(filters:TaxpayerDashboardFilters)=>void;
  onViewCorrections:(filters:TaxpayerDashboardFilters)=>void;
  onRetry:()=>void;
};

const uniq=(values:string[])=>[...new Set(values.filter(Boolean))].sort();
const recorded=(v:unknown)=>typeof v==='string'?v.trim():'';

export function OfficeTaxpayer360Dashboard({
  tin,
  accountId,
  verifiedTin,
  accountTinMap,
  payments,
  loading,
  error,
  correctionQueue,
  officeInitiated=[],
  correctionLoading,
  correctionError,
  language,
  showSummary,
  formatCount,
  onViewPayments,
  onViewCorrections,
  onRetry,
}:Props){
  const bn=language==='bn';
  const t=(en:string,be:string)=>bn?be:en;
  const {isDesktop}=useUIState();
  const [filterOpen,setFilterOpen]=useState(false);
  const scrollToFilters=useRef(false);
  const [filters,setFilters]=useState<TaxpayerDashboardFilters>(()=>(
    {...emptyTaxpayerDashboardFilters}
  ));
  const [draft,setDraft]=useState<TaxpayerDashboardFilters>(filters);

  useEffect(()=>{
    if(filterOpen&&isDesktop&&scrollToFilters.current){
      document.getElementById('office-taxpayer-filters')?.scrollIntoView({block:'nearest'});
      scrollToFilters.current=false;
    }
  },[filterOpen,isDesktop]);

  const available=!loading&&!error;
  const identityScope=useMemo(
    ()=>({tin,accountId,verifiedTin}),
    [tin,accountId,verifiedTin],
  );
  const lines=useMemo(
    ()=>available?taxpayerScopedLines(payments,identityScope,accountTinMap):[],
    [available,payments,identityScope,accountTinMap],
  );
  const scoped=useMemo(
    ()=>filterTaxpayerDashboardLines(lines,filters),
    [lines,filters],
  );
  const parents=useMemo(()=>overviewParents(scoped),[scoped]);
  const parentIds=useMemo(()=>new Set(parents.map(p=>p.id)),[parents]);

  const cases=useMemo(
    ()=>available&&!correctionError
      ?linkedScopedTaxpayerCorrections(correctionQueue,payments,parentIds)
      :null,
    [available,correctionError,correctionQueue,payments,parentIds],
  );
  const unconfirmedInitiated=useMemo(
    ()=>cases!==null
      ?linkedScopedOfficeInitiatedCorrections(officeInitiated,identityScope,parentIds,cases)
      :[],
    [cases,officeInitiated,identityScope,parentIds],
  );

  const total=useMemo(()=>sumOverview(scoped),[scoped]);
  const financialAvailable=total!==null;
  const counts=(value:number)=>available?formatCount(value):'—';
  const amount=(value:number|null)=>available&&value!==null?officeMoney(value,language):'—';
  const unknown=t('Not recorded','নথিভুক্ত নয়');
  const service=(key:string)=>key===NOT_RECORDED?unknown:serviceLabel(key);
  const empty=t('No matching payment records.','মিলে যায় এমন পেমেন্ট রেকর্ড নেই।');
  const unavailable=t('Payment data unavailable.','পেমেন্টের তথ্য অনুপলব্ধ।');

  const headLabels=useMemo(
    ()=>new Map(lines.map(l=>[l.headKey,l.head===NOT_RECORDED?unknown:overviewHeadLabel(l,language)])),
    [lines,language,unknown],
  );
  const headLabel=(key:string)=>headLabels.get(key)??unknown;

  const serviceGroups=useMemo(
    ()=>groupOverview(scoped,l=>recordedService(l.parent),'allocation'),
    [scoped],
  );
  const heads=useMemo(
    ()=>groupOverview(scoped,l=>l.headKey,'allocation'),
    [scoped],
  );
  const yearGroups=useMemo(
    ()=>groupOverview(scoped,l=>l.year,'allocation'),
    [scoped],
  );
  const responsibilityGroups=useMemo(
    ()=>taxpayerResponsibilityGroups(payments,scoped,identityScope,accountTinMap),
    [payments,scoped,identityScope,accountTinMap],
  );

  const responsibilityLabels:Record<string,string>={
    'Own Tax Payments':t('Own Tax Payments','নিজের কর পরিশোধ'),
    'Payments Facilitated for Others':t('Payments Facilitated for Others','অন্যের জন্য পরিশোধ সহায়তা'),
    'Payments Received from Others':t('Payments Received from Others','অন্যের কাছ থেকে প্রাপ্ত পরিশোধ'),
    Mixed:t('Mixed','মিশ্র'),
  };
  const responsibilityLabel=(key:string)=>key===NOT_RECORDED?unknown:responsibilityLabels[key]??key;

  const certificateCount=useMemo(
    ()=>new Set(
      parents
        .filter(p=>p.status==='SIMULATED_SUCCESS'&&p.service!=='GIFT_TAX')
        .map(p=>recorded(p.certificateReference))
        .filter(Boolean),
    ).size,
    [parents],
  );

  const compactMoney=(minor:number|null)=>{
    if(!available||minor===null)return '—';
    const taka=minor/100;
    if(taka<1000)return amount(minor);
    const [unit,suffix]=taka>=10000000?[10000000,'Cr'] as const:taka>=100000?[100000,'L'] as const:[1000,'K'] as const;
    return formatKpiDisplayValue('৳'+Number((taka/unit).toFixed(1))+suffix,language);
  };

  const totalCorrectionCount=cases===null?null:cases.length+unconfirmedInitiated.length;
  const pendingCorrectionCount=cases===null
    ?0
    :cases.filter(c=>c.pendingDelivery||['PENDING_OFFICER','MAKER_ACKNOWLEDGED','REVIEWER_VERIFIED'].includes(c.reviewState)||c.reviewState.startsWith('PENDING')).length+unconfirmedInitiated.filter(item=>!item.sourceAppliedCorrection).length;

  const kpis=[
    {
      label:t('Total Recorded Amount','মোট নথিভুক্ত পরিমাণ'),
      value:compactMoney(total),
      fullValue:amount(total),
      Icon:Wallet,
      tone:'primary' as const,
      action:undefined,
      loading,
      subInfo:undefined,
    },
    {
      label:t('Total Transactions','মোট লেনদেন'),
      value:counts(parents.length),
      fullValue:undefined,
      Icon:CreditCard,
      tone:'success' as const,
      action:()=>onViewPayments(filters),
      loading,
      subInfo:undefined,
    },
    {
      label:t('Certificate References','সনদের রেফারেন্স'),
      value:counts(certificateCount),
      fullValue:undefined,
      Icon:FileCheck,
      tone:'warning' as const,
      action:undefined,
      loading,
      subInfo:undefined,
    },
    {
      label:t('Correction Requests','সংশোধন আবেদন'),
      value:totalCorrectionCount===null?'—':formatCount(totalCorrectionCount),
      fullValue:undefined,
      Icon:FilePenLine,
      tone:'primary' as const,
      action:()=>onViewCorrections(filters),
      loading:loading||correctionLoading,
      subInfo:correctionLoading
        ?t('Loading…','লোড হচ্ছে…')
        :totalCorrectionCount===null
          ?t('Source unavailable','উৎস অনুপলব্ধ')
          :formatCount(pendingCorrectionCount)+' '+t('pending','অপেক্ষমাণ'),
    },
  ];

  const activeFilters=Object.values(filters).some(Boolean);
  const dateInvalid=Boolean(draft.from&&draft.to&&draft.from>draft.to);
  const filterDef=(key:keyof TaxpayerDashboardFilters,label:string,options:string[],format:(v:string)=>string=v=>v):FilterDef=>({
    key,
    label,
    type:'select',
    options:['',...options],
    useProvidedOptions:true,
    optionLabels:Object.fromEntries([['',t('All','সব')],...options.map(v=>[v,format(v)])]),
  });

  const allHeadOptions=uniq(lines.map(l=>l.headKey));
  const draftHeadOptions=uniq(
    lines
      .filter(l=>!draft.service||recordedService(l.parent)===draft.service)
      .map(l=>l.headKey),
  );

  const filterDefs:FilterDef[]=[
    filterDef('year',t('Assessment Year','করবর্ষ'),uniq(lines.map(l=>l.year))),
    filterDef('service',t('Tax Service','কর সেবা'),uniq(lines.map(l=>recordedService(l.parent))),service),
    filterDef('head',t('Payment Head','পেমেন্ট হেড'),draftHeadOptions,headLabel),
    {key:'from',label:t('From Date','শুরুর তারিখ'),type:'date'},
    {
      key:'to',
      label:t('To Date','শেষ তারিখ'),
      type:'date',
      error:dateInvalid?t('To date must be on or after From date.','শেষ তারিখ শুরুর তারিখের আগে হতে পারবে না।'):undefined,
    },
  ];

  const chipFilters:FilterDef[]=filterDefs.map(def=>
    def.key==='head'
      ?{
        ...def,
        options:['',...allHeadOptions],
        optionLabels:Object.fromEntries([['',t('All','সব')],...allHeadOptions.map(v=>[v,headLabel(v)])]),
      }
      :def,
  );

  const changeDraft=(key:string,value:string)=>{
    setDraft(prev=>{
      if(key==='service'){
        const validHeads=new Set(
          lines
            .filter(l=>!value||recordedService(l.parent)===value)
            .map(l=>l.headKey),
        );
        return {
          ...prev,
          service:value,
          head:prev.head&&validHeads.has(prev.head)?prev.head:'',
        };
      }
      return {...prev,[key]:value};
    });
  };

  const apply=()=>{
    if(dateInvalid)return;
    setFilters({...draft});
    setFilterOpen(false);
  };

  const changeFilter=()=>{
    if(!filterOpen)setDraft(filters);
    else scrollToFilters.current=false;
    setFilterOpen(v=>!v);
  };

  const clear=()=>{
    setDraft({...emptyTaxpayerDashboardFilters});
    setFilters({...emptyTaxpayerDashboardFilters});
    setFilterOpen(false);
  };

  const selectService=(serviceKey:string)=>{
    const validHeads=new Set(
      lines
        .filter(l=>recordedService(l.parent)===serviceKey)
        .map(l=>l.headKey),
    );
    const next={
      ...filters,
      service:serviceKey,
      head:filters.head&&validHeads.has(filters.head)?filters.head:'',
    };
    setFilters(next);
    setDraft(next);
  };

  const selectHead=(headKey:string)=>{
    const next={...filters,head:headKey};
    setFilters(next);
    setDraft(next);
  };

  const selectYear=(yearKey:string)=>{
    const next={...filters,year:yearKey};
    setFilters(next);
    setDraft(next);
  };

  const exportAnalytics=()=>{
    const reportColumns:ColDef[]=[
      {type:'col',col:{key:'dimension',label:t('Dimension','বিভাগ')}},
      {type:'col',col:{key:'name',label:t('Category','শ্রেণি')}},
      {type:'col',col:{key:'count',label:t('Transactions','লেনদেন')}},
      {type:'col',col:{key:'amount',label:t('Recorded amount (৳)','নথিভুক্ত পরিমাণ (৳)')}},
    ];
    const records:TableRow[]=[];
    const appendGroup=(dimension:string,groups:readonly OverviewGroup[],formatName:(key:string)=>string)=>{
      for(const g of groups){
        records.push({
          dimension,
          name:formatName(g.key),
          count:g.count,
          amount:g.amountMinor===null?'—':(g.amountMinor/100).toFixed(2),
        });
      }
    };
    appendGroup(t('Tax Service','কর সেবা'),serviceGroups,service);
    appendGroup(t('Payment Head','পেমেন্ট হেড'),heads,headLabel);
    appendGroup(t('Assessment Year','করবর্ষ'),yearGroups,k=>k===NOT_RECORDED?unknown:k);

    const scopedByResponsibility=new Map<string,typeof scoped>();
    const allParentsLines=new Map<string,typeof scoped>();
    for(const l of scoped){
      allParentsLines.set(l.parent.id,[...(allParentsLines.get(l.parent.id)??[]),l]);
    }
    for(const g of responsibilityGroups){
      scopedByResponsibility.set(g.key,[]);
    }
    const respParents=taxpayerResponsibilityGroups(payments,scoped,identityScope,accountTinMap);
    // Compute exact line-level amount sums for each responsibility category without double-counting.
    const parentRespLookup=new Map<string,string>();
    for(const parent of parents){
      const single=taxpayerResponsibilityGroups(payments,allParentsLines.get(parent.id)??[],identityScope,accountTinMap)
        .find(item=>item.count>0);
      if(single)parentRespLookup.set(parent.id,single.key);
    }
    for(const line of scoped){
      const respKey=parentRespLookup.get(line.parent.id);
      if(respKey){
        scopedByResponsibility.set(respKey,[...(scopedByResponsibility.get(respKey)??[]),line]);
      }
    }
    for(const g of respParents){
      const groupLines=scopedByResponsibility.get(g.key)??[];
      const groupMinor=g.count===0?0:sumOverview(groupLines);
      records.push({
        dimension:t('Payment Responsibility','পেমেন্টের দায়িত্ব'),
        name:responsibilityLabel(g.key),
        count:g.count,
        amount:groupMinor===null?'—':(groupMinor/100).toFixed(2),
      });
    }
    downloadPaymentTableCsv('taxpayer-payment-analytics',reportColumns,records);
  };

  return (
    <div className="office-ref-overview" data-testid="office-taxpayer-360-dashboard">
      <div
        id="kpi-section-panel"
        hidden={!showSummary}
        className="office-ref-kpis office-ref-kpis--four"
      >
        {kpis.map(({label,value,fullValue,Icon,tone,action,loading:cardLoading,subInfo})=>(
          <StatCard
            key={label}
            icon={Icon}
            value={value}
            fullValue={fullValue}
            label={label}
            tone={tone}
            onClick={action}
            loading={cardLoading}
            subInfo={subInfo}
          />
        ))}
      </div>

      <section className="office-ref-report">
        <div className="office-ref-toolbar">
          <h2 className="dash-section__title-text">{t('Payment Analytics','পেমেন্ট বিশ্লেষণ')}</h2>
          <div className="office-ref-actions">
            <button
              type="button"
              className="table-card__toolbar-btn"
              aria-expanded={filterOpen}
              aria-controls={isDesktop?'office-taxpayer-filters':undefined}
              onClick={changeFilter}
            >
              <Filter size={15}/>
              {t('Filter','ফিল্টার')}
              {activeFilters?' •':''}
            </button>
            <button
              type="button"
              className="table-card__toolbar-btn"
              disabled={!available||!scoped.length}
              onClick={exportAnalytics}
            >
              <Download size={15}/>
              {t('Download','ডাউনলোড')}
            </button>
            <button
              type="button"
              className="table-card__toolbar-btn"
              onClick={()=>window.print()}
            >
              <Printer size={15}/>
              {t('Print','প্রিন্ট')}
            </button>
          </div>
        </div>

        {isDesktop&&filterOpen&&(
          <div id="office-taxpayer-filters" className="card table-card__filter-panel office-ref-filter">
            <FilterPanel
              filters={filterDefs}
              values={draft}
              onChange={changeDraft}
              onApply={apply}
              onReset={clear}
              applyDisabled={dateInvalid}
              applyLabel={t('Apply filters','ফিল্টার প্রয়োগ করুন')}
              resetLabel={t('Clear all','সব মুছুন')}
            />
          </div>
        )}

        {!isDesktop&&(
          <MobileFilterOverlay
            isOpen={filterOpen}
            filters={filterDefs}
            values={draft}
            onChange={changeDraft}
            onApply={apply}
            onReset={clear}
            onClose={()=>{setFilterOpen(false);setDraft(filters);}}
            applyDisabled={dateInvalid}
            applyLabel={t('Apply filters','ফিল্টার প্রয়োগ করুন')}
            resetLabel={t('Clear all','সব মুছুন')}
          />
        )}

        <AppliedFilterChips
          values={filters}
          filters={chipFilters}
          onClear={clear}
          clearLabel={t('Clear all','সব মুছুন')}
        />

        {!available&&(
          <div className="office-ref-source" role={loading?'status':'alert'}>
            {loading?t('Loading payment records…','পেমেন্ট রেকর্ড লোড হচ্ছে…'):unavailable}
            {!loading&&(
              <button className="table-card__toolbar-btn" type="button" onClick={onRetry}>
                {t('Retry','আবার চেষ্টা করুন')}
              </button>
            )}
          </div>
        )}

        <div className="office-ref-analytics">
          <div className="office-taxpayer-analytics-grid">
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
              onSelectService={selectService}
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
            <OfficePaymentHeadCard
              title={t('Payment Head','পেমেন্ট হেড')}
              available={available}
              hasData={scoped.length>0}
              unavailableText={unavailable}
              emptyText={empty}
              heads={heads}
              allocationTotalMinor={total}
              formatHeadLabel={headLabel}
              formatMoney={amount}
              formatCount={formatCount}
              onSelectHead={selectHead}
            />
            <OfficeProgressBreakdownCard
              title={t('Payment Responsibility','পেমেন্টের দায়িত্ব')}
              available={available}
              hasData={scoped.length>0}
              unavailableText={unavailable}
              emptyText={empty}
              items={responsibilityGroups}
              totalCount={parents.length}
              language={language}
              formatItemLabel={responsibilityLabel}
              formatCount={formatCount}
            />
          </div>
          <p className="office-ref-note">
            {t(
              'Recorded payments only; not Treasury settlement or statutory tax credit.',
              'শুধু নথিভুক্ত পেমেন্ট; ট্রেজারি নিষ্পত্তি বা আইনগত কর ক্রেডিট নয়।',
            )}
          </p>
        </div>
      </section>
    </div>
  );
}
