import {useSyncExternalStore} from 'react';

type TaxpayerBreadcrumbState={tin:string;name:string};

let state:TaxpayerBreadcrumbState={tin:'',name:''};
const listeners=new Set<()=>void>();

export function setTaxpayerBreadcrumb(tin:string,name:string){
  if(state.tin===tin&&state.name===name)return;
  state={tin,name};
  for(const listener of listeners)listener();
}

export function getTaxpayerBreadcrumbSnapshot(){
  return state;
}

export function subscribeTaxpayerBreadcrumb(listener:()=>void){
  listeners.add(listener);
  return()=>{listeners.delete(listener);};
}

export function useTaxpayerBreadcrumbName(tin:string):string{
  const current=useSyncExternalStore(
    subscribeTaxpayerBreadcrumb,
    getTaxpayerBreadcrumbSnapshot,
    getTaxpayerBreadcrumbSnapshot,
  );
  return tin&&current.tin===tin?current.name:'';
}
