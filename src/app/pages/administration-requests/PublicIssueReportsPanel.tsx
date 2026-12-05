import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import enReport from '../../locales/en/report.json';
import bnReport from '../../locales/bn/report.json';
import { callOfficeCmsBridge } from '../../services/officeCmsBridge';

type SupportReport = {
 id: string; category: 'payment'|'reference'|'security'; details: string;
 status: 'received'|'in_review'|'resolved'|'closed';
 review_note: string|null; submitted_at: string; updated_at: string;
};
const statusOptions = ['received','in_review','resolved','closed'] as const;
// Use the application's existing language selection and report locale namespace.
export function usePublicReportCopy(){
 const {i18n}=useTranslation('report');
 const bn=i18n.language?.toLowerCase().startsWith('bn');
 return {copy:bn?bnReport.publicIssue:enReport.publicIssue,locale:bn?'bn-BD':'en-BD'};
}
function referenceFromId(id:string){ return 'KRB-'+id.replace(/-/g,'').slice(0,12).toUpperCase(); }

/** Uses the existing verified Office identity; no browser access to private SQL. */
export function PublicIssueReportsPanel(){
 const {copy,locale}=usePublicReportCopy();
 const [rows,setRows]=useState<SupportReport[]>([]);
 const [filter,setFilter]=useState('');
 const [status,setStatus]=useState<'all'|SupportReport['status']>('all');
 const [selected,setSelected]=useState<string|null>(null);
 const [draftRevision,setDraftRevision]=useState<string|null>(null);
 const [draftStatus,setDraftStatus]=useState<SupportReport['status']>('received');
 const [draftNote,setDraftNote]=useState('');
 const [loading,setLoading]=useState(false);
 const [saving,setSaving]=useState(false);
 const [error,setError]=useState<'loadError'|'saveError'|''>('');
 const [message,setMessage]=useState(false);
 const [errorDetail,setErrorDetail]=useState('');
 const refresh=useCallback(async()=>{
   setLoading(true);setError('');setMessage(false);
   try{
     const {reports}=await callOfficeCmsBridge<{reports:SupportReport[]}>('list-public-reports');
     if(!Array.isArray(reports))throw new Error('Invalid report list');
     setRows(reports);
   }catch(e){
     // A failed verified read must not keep a previously authorized queue visible.
     setRows([]);setSelected(null);setDraftRevision(null);setDraftNote('');
     setErrorDetail(e instanceof Error?e.message:'');setError('loadError');
   }
   finally{setLoading(false);}
 },[]);
 useEffect(()=>{void refresh();},[refresh]);
 const visible=useMemo(()=>rows.filter(row=>
   (status==='all'||row.status===status) &&
   (!filter.trim()||[referenceFromId(row.id),row.category,copy.categories[row.category],row.details].some(value=>value.toLowerCase().includes(filter.trim().toLowerCase())))
 ),[filter,rows,status,copy]);
 const current=rows.find(row=>row.id===selected)||null;
 const revisionConflict=!!current&&current.updated_at!==draftRevision;
 const choose=(row:SupportReport)=>{
   if(saving||loading)return;
   setSelected(row.id);setDraftRevision(row.updated_at);setDraftStatus(row.status);setDraftNote(row.review_note||'');setError('');setMessage(false);
 };
 const save=async()=>{
   if(!current||saving||loading||revisionConflict||!draftRevision)return;
   setSaving(true);setError('');setMessage(false);
   try{
     const {report:data}=await callOfficeCmsBridge<{report:SupportReport}>('review-public-report',{
       reportId:current.id,expectedUpdatedAt:draftRevision,status:draftStatus,note:draftNote.trim(),
     });
     if(!data || data.id!==current.id || data.status!==draftStatus)throw new Error('Report review could not be confirmed.');
     setRows(prev=>prev.map(row=>row.id===data.id?data as SupportReport:row));
     setDraftRevision(data.updated_at);
     setDraftNote(data.review_note||'');
     setMessage(true);
   }catch(e){setErrorDetail(e instanceof Error?e.message:'');setError('saveError');}
   finally{setSaving(false);}
 };
 return <section className="cms-panel cms-reports" aria-label={copy.region}>
   <div className="cms-panel__heading"><h2>{copy.title} <span className="cms-count">{visible.length}</span></h2>
     <button type="button" disabled={loading||saving} onClick={()=>void refresh()}>{copy.refresh}</button>
   </div>
   <p>{copy.disclaimer}</p>
   <div className="cms-reports__filters">
     <label htmlFor="cms-report-search">{copy.search}
       <input id="cms-report-search" type="search" value={filter} onChange={e=>setFilter(e.target.value)} placeholder={copy.placeholder}/>
     </label>
     <label htmlFor="cms-report-filter">{copy.status}
       <select id="cms-report-filter" value={status} onChange={e=>setStatus(e.target.value as typeof status)}>
         <option value="all">{copy.all}</option>{statusOptions.map(x=><option value={x} key={x}>{copy.statuses[x]}</option>)}
       </select>
     </label>
   </div>
   {loading&&<p role="status">{copy.loading}</p>}
   {error&&<p role="alert">{copy[error]}{errorDetail?': '+errorDetail:''}</p>}
   {message&&<p role="status">{copy.saved}</p>}
   {!loading&&visible.length===0&&<p>{copy.empty}</p>}
   {visible.length>0&&<div className="cms-reports__table-scroll" role="region" aria-label={copy.list} tabIndex={0}>
     <table className="cms-reports__table">
       <thead><tr><th scope="col">{copy.reference}</th><th scope="col">{copy.type}</th><th scope="col">{copy.received}</th><th scope="col">{copy.status}</th><th scope="col">{copy.details}</th></tr></thead>
       <tbody>{visible.map(row=><tr key={row.id}>
         <td><button type="button" aria-pressed={selected===row.id} disabled={saving||loading} onClick={()=>choose(row)}>{referenceFromId(row.id)}</button></td>
         <td>{copy.categories[row.category]}</td>
         <td>{new Date(row.submitted_at).toLocaleString(locale)}</td>
         <td>{copy.statuses[row.status]}</td>
         <td>{row.details}</td>
       </tr>)}</tbody>
     </table>
   </div>}
   {current&&<section className="cms-reports__review" aria-labelledby="cms-review-heading">
     <h3 id="cms-review-heading">{copy.review} {referenceFromId(current.id)}</h3>
     <p>{current.details}</p>
     {revisionConflict&&<p role="alert">{copy.conflict}</p>}
     <label htmlFor="cms-review-status">{copy.reviewStatus}
       <select id="cms-review-status" value={draftStatus} disabled={saving}
         onChange={e=>setDraftStatus(e.target.value as SupportReport['status'])}>
         {statusOptions.map(x=><option key={x} value={x}>{copy.statuses[x]}</option>)}
       </select>
     </label>
     <label htmlFor="cms-review-note">{copy.note}
       <textarea id="cms-review-note" rows={3} maxLength={500} disabled={saving}
         value={draftNote} onChange={e=>setDraftNote(e.target.value)}/>
     </label>
     <div className="cms-actions">
       <button type="button" onClick={()=>setSelected(null)} disabled={saving}>{copy.close}</button>
       <button className="cms-primary" type="button" disabled={saving||loading||revisionConflict}
         onClick={()=>void save()}>{saving?copy.saving:copy.save}</button>
     </div>
   </section>}
 </section>;
}
