import {useEffect,useState} from 'react';
import {getAuditSqlClient,isSharedAuditMode} from '../audit/auditSharedSql';
import {getOfficeCmsAuthClient} from '../../services/officeCmsBridge';
import {getOfficeTaxpayerRegistrations,type TaxpayerRegistrationProfile} from './officeTaxpayerRegistrationProfiles';

export type OfficeTaxpayerRegistrationCacheState={
  profiles:TaxpayerRegistrationProfile[];
  loading:boolean;
  error:string;
};
const signInRequired='Sign in to Office to view taxpayer profiles.';

/** Keep privileged profile rows scoped to the currently verified Office identity. */
export function useOfficeTaxpayerRegistrationCache(enabled:boolean):OfficeTaxpayerRegistrationCacheState{
  const [state,setState]=useState<OfficeTaxpayerRegistrationCacheState>({
    profiles:[],loading:false,error:''
  });
  useEffect(()=>{
    if(!enabled){
      setState({profiles:[],loading:false,error:''});
      return;
    }
    let active=true;
    let sessionReady=false;
    let ownerUid:string|null=null;
    let generation=0;
    let deferredRefresh:number|undefined;
    const controllers=new Map<number,AbortController>();
    const inFlight=new Set<number>();
    setState({profiles:[],loading:true,error:''});

    const refresh=async()=>{
      if(!active||!sessionReady||!ownerUid||document.visibilityState==='hidden')return;
      const requestOwner=ownerUid;
      const requestGeneration=generation;
      if(inFlight.has(requestGeneration))return;
      inFlight.add(requestGeneration);
      const controller=new AbortController();
      controllers.set(requestGeneration,controller);
      try{
        const profiles=await getOfficeTaxpayerRegistrations(controller.signal);
        if(active&&requestGeneration===generation&&requestOwner===ownerUid)
          setState({profiles,loading:false,error:''});
      }catch(error){
        if(active&&requestGeneration===generation&&requestOwner===ownerUid)
          setState({profiles:[],loading:false,
            error:error instanceof Error?error.message:'Profile source unavailable'});
      }finally{
        inFlight.delete(requestGeneration);
        controllers.delete(requestGeneration);
        if(active&&requestGeneration===generation)
          setState(previous=>({...previous,loading:false}));
      }
    };
    const scheduleRefresh=()=>{
      if(deferredRefresh!==undefined)window.clearTimeout(deferredRefresh);
      deferredRefresh=window.setTimeout(()=>{
        deferredRefresh=undefined;
        void refresh();
      },0);
    };
    const clearForIdentity=(uid:string|null)=>{
      setState({profiles:[],loading:Boolean(uid),error:uid?'':signInRequired});
    };
    const auth=isSharedAuditMode()?getAuditSqlClient():getOfficeCmsAuthClient();
    const {data:{subscription}}=auth.auth.onAuthStateChange((event,session)=>{
      const nextUid=session?.user?.is_anonymous?null:session?.user?.id??null;
      if(!sessionReady){
        sessionReady=true;
        ownerUid=nextUid;
        generation++;
        clearForIdentity(nextUid);
        if(nextUid)scheduleRefresh();
        return;
      }
      if(nextUid!==ownerUid){
        ownerUid=nextUid;
        generation++;
        for(const controller of controllers.values())controller.abort();
        controllers.clear();
        clearForIdentity(nextUid);
        if(nextUid)scheduleRefresh();
        return;
      }
      // Supabase Auth callbacks must remain synchronous; refresh after the
      // callback returns. Same-owner token rotation keeps the current rows.
      if(event==='TOKEN_REFRESHED'&&nextUid)scheduleRefresh();
    });
    const onFocus=()=>void refresh();
    const onVisible=()=>{if(document.visibilityState==='visible')void refresh();};
    const interval=window.setInterval(()=>void refresh(),30000);
    window.addEventListener('focus',onFocus);
    document.addEventListener('visibilitychange',onVisible);
    return()=>{
      active=false;
      generation++;
      if(deferredRefresh!==undefined)window.clearTimeout(deferredRefresh);
      window.clearInterval(interval);
      window.removeEventListener('focus',onFocus);
      document.removeEventListener('visibilitychange',onVisible);
      for(const controller of controllers.values())controller.abort();
      controllers.clear();
      subscription.unsubscribe();
    };
  },[enabled]);
  return state;
}
