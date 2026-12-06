import { useEffect, useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import { Eye, Filter, Download, Printer } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { AppSearchField } from '../../components/forms/AppSearchField';
import { MobileSearchFilter } from '../../components/shared/MobileSearchFilter';
import { FilterPanel } from '../../components/filters/FilterPanel';
import { MobileFilterOverlay } from '../../components/filters/MobileFilterOverlay';
import { AppliedFilterChips } from '../../components/filters/AppliedFilterChips';
import { Pagination } from '../../components/shared/Pagination';
import { ResponsiveTable } from '../../components/tables/ResponsiveTable';
import { useUIState } from '../../hooks/useUI';
import { downloadPaymentTableCsv, paymentFilterMatches } from './paymentRecordExport';
import type { ColDef, FilterDef, MobileCardMapping, TableRow } from '../modulePageUtils';

/** Parse the controlled Payment snapshot's human-readable dates, never sort them lexicographically. */
export function paymentDateOrdinal(value:unknown):number|null {
  if(typeof value !== 'string')return null;
  const match=/^(\d{1,2})\s+([A-Za-z]{3,4})\s+(\d{4})$/.exec(value.trim());
  if (!match) return null;
  const months=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const month=months.indexOf(match[2].slice(0,3));
  if(month<0)return null;
  const day=Number(match[1]); const year=Number(match[3]);
  const date=new Date(Date.UTC(year,month,day));
  if(date.getUTCMonth()!==month||date.getUTCDate()!==day)return null;
  return date.getTime();
}

export type PaymentListPosition = {page:number;pageSize:number;sort:string};

type Props = {
  title: string; rows: TableRow[]; columns: ColDef[];
  filters?: FilterDef[]; mobileMapping?: MobileCardMapping;
  kind: 'transactions' | 'corrections' | 'offline-events' | 'incidents' | 'taxpayers' | 'taxpayer-payments' | 'taxpayer-beneficiaries' | 'taxpayer-corrections' | 'taxpayer-notices';
  exportKind?: string;
  initialFilters?: Record<string, string>;
  emptyMessage?: string;
  tableNote?: string;
  onFiltersChange?: (applied: Record<string, string>) => void;
  onOpen: (record: TableRow) => void;
  search?: {value:string;onChange:(value:string)=>void};
  position?: {value:PaymentListPosition;onChange:(value:PaymentListPosition)=>void};
  overview?: {onFilter:()=>void;filterOpen:boolean;onViewAll:()=>void;exportColumns?:ColDef[];hasActiveFilters?:boolean};
};

/** Standard Office Management table + filter workflow, Payment-configured. */
export function PaymentRecordList({ title, rows, columns, filters = [], mobileMapping, kind, exportKind, initialFilters, emptyMessage, tableNote, onFiltersChange, onOpen, overview, search, position }: Props) {
  const { t, i18n } = useTranslation('payment');
  const { t: tc } = useTranslation('common');
  const { isDesktop } = useUIState();
  const [localQuery, setLocalQuery] = useState('');
  const query=search?.value??localQuery;
  const setQuery=search?.onChange??setLocalQuery;
  const isDirectory=kind==='taxpayers';
  const [showFilters, setShowFilters] = useState(false);
  const [draftFilters, setDraftFilters] = useState<Record<string,string>>(() => initialFilters ? { ...initialFilters } : {});
  const [applied, setApplied] = useState<Record<string,string>>(() => initialFilters ? { ...initialFilters } : {});
  const [localPage, setLocalPage] = useState(1);
  const [localPageSize, setLocalPageSize] = useState(overview?5:10);
  const [localSort, setLocalSort] = useState('');
  const {page,pageSize,sort}=position?.value??{page:localPage,pageSize:localPageSize,sort:localSort};
  const setPage=(page:number)=>position?position.onChange({page,pageSize,sort}):setLocalPage(page);
  const setPageSize=(pageSize:number)=>position?position.onChange({page:1,pageSize,sort}):setLocalPageSize(pageSize);
  const setSort=(sort:string)=>position?position.onChange({page:1,pageSize,sort}):setLocalSort(sort);
  const [isPrinting, setIsPrinting] = useState(false);

  useEffect(() => {
    const onBeforePrint = () => flushSync(() => setIsPrinting(true));
    const onAfterPrint = () => setIsPrinting(false);
    window.addEventListener('beforeprint', onBeforePrint);
    window.addEventListener('afterprint', onAfterPrint);
    return () => {
      window.removeEventListener('beforeprint', onBeforePrint);
      window.removeEventListener('afterprint', onAfterPrint);
    };
  }, []);

  const handlePrint = () => {
    flushSync(() => setIsPrinting(true));
    try {
      window.print();
    } finally {
      setIsPrinting(false);
    }
  };

  const dateInvalid = Boolean(draftFilters.from && draftFilters.to && draftFilters.from > draftFilters.to);
  const effectiveFilters = useMemo<FilterDef[]>(() => {
    if (!dateInvalid) return filters;
    const errorMsg = i18n.resolvedLanguage?.startsWith('bn')
      ? 'শেষ তারিখ শুরুর তারিখের আগে হতে পারবে না।'
      : 'To date must be on or after From date.';
    return filters.map(f => (f.key === 'to' ? { ...f, error: errorMsg } : f));
  }, [filters, dateInvalid, i18n.resolvedLanguage]);

  const filtered = useMemo(() => {
    const search = query.trim().toLocaleLowerCase();
    const wantedYear = (applied.assessment_year || '').trim().replace(/–/g, '-');
    const wantedHead = (applied.head || '').trim();
    const checkJointAllocation = Boolean(wantedYear && wantedYear !== 'All' && wantedHead && wantedHead !== 'All');
    const filteredRows = rows.filter(row => {
      if (search && !Object.entries(row).some(([k, val]) => !k.startsWith('__') && !k.startsWith('sort_') && String(val ?? '').toLocaleLowerCase().includes(search))) return false;
      if (!Object.entries(applied).every(([key,value]) => paymentFilterMatches(row,key,value))) return false;
      if (checkJointAllocation && typeof row.__allocation_tuples === 'string') {
        const expectedTuple = `${wantedYear}::${wantedHead}`;
        if (!row.__allocation_tuples.split('|').includes(expectedTuple)) return false;
      }
      return true;
    });
    if (!sort) return filteredRows;
    const desc = sort.startsWith('-');
    const key = desc ? sort.slice(1) : sort;
    return [...filteredRows].sort((a,b) => {
      if(key==='date'||key==='last_activity'||key==='submitted_at') {
        const dateValue=(row:TableRow)=>typeof row.sort_date==='number'&&Number.isFinite(row.sort_date)?row.sort_date:paymentDateOrdinal(row[key]);
        const left=dateValue(a),right=dateValue(b);
        if(left===null)return right===null?0:1;
        if(right===null)return -1;
        return (left-right)*(desc?-1:1);
      }
      if(key==='amount') {
        const parse=(v:unknown)=>{const raw=String(v??'').replace(/[,৳\s]/g,''); return /^-?\d+(?:\.\d+)?$/.test(raw)?Number(raw):null;};
        const left=typeof a.sort_amount==='number'&&Number.isFinite(a.sort_amount)?a.sort_amount:parse(a[key]),right=typeof b.sort_amount==='number'&&Number.isFinite(b.sort_amount)?b.sort_amount:parse(b[key]);
        if(left===null)return right===null?0:1;
        if(right===null)return -1;
        return (left-right)*(desc?-1:1);
      }
      return String(a[key] ?? '').localeCompare(String(b[key] ?? ''), undefined, { numeric:true }) * (desc ? -1 : 1);
    });
  }, [rows, query, applied, sort]);
  const signature = JSON.stringify(applied);
  useEffect(() => { setLocalPage(1); }, [query, signature, localPageSize, localSort]);
  const visiblePage=Math.min(page,Math.max(1,Math.ceil(filtered.length/pageSize)));
  const paged = isPrinting ? filtered : filtered.slice((visiblePage-1)*pageSize,visiblePage*pageSize);
  const apply = () => {
    if (dateInvalid) return;
    const {__paymentSort,...filterValues}=draftFilters;
    setApplied(filterValues);
    onFiltersChange?.(filterValues);
    if(!isDesktop) setSort(__paymentSort ?? '');
    setShowFilters(false);
  };
  const reset = () => {
    setDraftFilters({});
    setApplied({});
    onFiltersChange?.({});
    if(!isDesktop)setSort('');
    if(!position||isDesktop)setPage(1);
    setShowFilters(false);
  };
  const change = (key:string,value:string) => setDraftFilters(s => ({...s,[key]:value}));
  const toggle = () => { setDraftFilters({...applied,__paymentSort:sort});setShowFilters(s=>!s); };
  const actions = [{id:'view',label:t('viewDetails'),icon:Eye}];
  const searchLabel = t('search_' + kind.replace(/-/g, '_'));
  const sortedKey = sort.replace(/^-/, '');
  const sortDirection = sort.startsWith('-') ? 'descending' as const : 'ascending' as const;
  const sortColumn = (key:string) => {
    if (key === 'date'||key==='last_activity'||key==='submitted_at') {
      // Newest → oldest → default; don't skip the ascending state.
      setSort(sort === '-'+key ? key : sort === key ? '' : '-'+key);
      return;
    }
    setSort(sort === key ? '-'+key : sort === '-'+key ? '' : key);
  };
  const hasActiveFilters = Object.values(applied).some(value=>Boolean(value)&&value!=='All') || (!isDesktop && !!sort);
  const sortOptions = isDirectory
    ? ['', '-last_activity','last_activity','taxpayer_name','-taxpayer_name']
    : kind === 'taxpayer-payments'
    ? ['', '-date', 'date', 'payment_head', '-payment_head', 'amount', '-amount']
    : kind === 'taxpayer-beneficiaries'
      ? ['', 'beneficiary', '-beneficiary', 'amount', '-amount', 'date', '-date']
      : kind === 'taxpayer-corrections'
        ? ['', '-submitted_at', 'submitted_at', 'id', '-id', 'status', '-status']
        : kind === 'taxpayer-notices'
          ? ['', '-date', 'date', 'notice_case_type', '-notice_case_type', 'reference', '-reference', 'status', '-status']
          : (kind === 'transactions' || kind === 'taxpayers')
            ? ['', '-date','date','taxpayer_name','-taxpayer_name','amount','-amount']
            : kind === 'incidents'
              ? ['', '-date','date','taxpayer','-taxpayer','id','-id']
              : ['', 'taxpayer','-taxpayer','id','-id','amount','-amount'];
  const sortOptionKeys:Record<string,string>={
    '':'paymentSort.default','-date':'paymentSort.newest','date':'paymentSort.oldest',
    '-last_activity':'paymentSort.newest','last_activity':'paymentSort.oldest',
    '-submitted_at':'paymentSort.newest','submitted_at':'paymentSort.oldest',
    taxpayer:'paymentSort.taxpayerAsc','-taxpayer':'paymentSort.taxpayerDesc',
    taxpayer_name:'paymentSort.taxpayerAsc','-taxpayer_name':'paymentSort.taxpayerDesc',
    payment_head:'paymentSort.headAsc','-payment_head':'paymentSort.headDesc',
    beneficiary:'paymentSort.beneficiaryAsc','-beneficiary':'paymentSort.beneficiaryDesc',
    notice_case_type:'paymentSort.typeAsc','-notice_case_type':'paymentSort.typeDesc',
    reference:'paymentSort.recordAsc','-reference':'paymentSort.recordDesc',
    status:'paymentSort.statusAsc','-status':'paymentSort.statusDesc',
    id:'paymentSort.recordAsc','-id':'paymentSort.recordDesc',
    amount:'paymentSort.amountAsc','-amount':'paymentSort.amountDesc'
  };
  const mobileFilters:FilterDef[]=[...effectiveFilters,{
    key:'__paymentSort', label:t('sort'), type:'select', options:sortOptions, optionKeys:sortOptionKeys
  }];

  return <>
    <MobileSearchFilter searchValue={query} onSearchChange={setQuery} onFilterClick={overview?.onFilter??toggle} hasActiveFilters={overview?.hasActiveFilters??hasActiveFilters} placeholder={searchLabel}/>
    <section className="table-card payment-module__table-card" aria-label={title}>
      <div className="table-card__toolbar">
        <div className="table-card__title-group"><h2 className="table-card__title">{title}</h2><span className="table-card__count" aria-live="polite">{filtered.length} {t('records')}</span></div>
        <div className="table-card__search-wrapper"><AppSearchField value={query} onChange={setQuery} label={searchLabel} placeholder={searchLabel} size="compact" clearable/></div>
        {(filters.length > 0||overview||(isDirectory&&!isDesktop)) && <button type="button" className={`table-card__toolbar-btn${(overview?.filterOpen??showFilters)?' table-card__toolbar-btn--active':''}`} onClick={overview?.onFilter??toggle} aria-expanded={overview?.filterOpen??showFilters}>
          <Filter size={13} aria-hidden="true"/>{t('filters')}
        </button>}
        <button type="button" className="table-card__toolbar-btn table-card__toolbar-btn--download" disabled={filtered.length===0} onClick={()=>downloadPaymentTableCsv(exportKind??kind,overview?.exportColumns??columns,filtered)}><Download size={13} aria-hidden="true"/>{tc('actions.export')}</button>
        <button type="button" className="table-card__toolbar-btn table-card__toolbar-btn--print" onClick={handlePrint}><Printer size={13} aria-hidden="true"/>{tc('actions.print')}</button>
      </div>
      {isDesktop && showFilters && effectiveFilters.length > 0 && <div className="table-card__filter-panel"><FilterPanel filters={effectiveFilters} values={draftFilters} onChange={change} onApply={apply} onReset={reset} applyDisabled={dateInvalid}/></div>}
      <AppliedFilterChips inCard values={applied} filters={filters} onClear={reset}/>
      {tableNote && <p className="table-page__desc">{tableNote}</p>}
      <ResponsiveTable cols={columns} rows={paged} actions={actions} onActionClick={(_,row)=>onOpen(row)} onRowClick={onOpen}
        mobileCardMapping={mobileMapping} noCard aria-label={title} emptyMessage={emptyMessage}
        sortKey={sortedKey || undefined} sortDirection={sortDirection} onSortColumn={sortColumn}/>
      <div className="table-card__pagination"><Pagination page={visiblePage} total={filtered.length} perPage={pageSize} onPage={setPage}
        perPageOptions={[5,10,20,50]} onPerPageChange={setPageSize}/>{overview&&<button className="table-card__toolbar-btn" type="button" onClick={overview.onViewAll}>{t('viewAll',{defaultValue:t('transactions')})}</button>}</div>
    </section>
    {!isDesktop && (effectiveFilters.length > 0||isDirectory) && <MobileFilterOverlay isOpen={showFilters} filters={mobileFilters} values={draftFilters}
      onChange={change} onApply={apply} onReset={reset} onClose={()=>setShowFilters(false)} applyDisabled={dateInvalid}/>}
  </>;
}
