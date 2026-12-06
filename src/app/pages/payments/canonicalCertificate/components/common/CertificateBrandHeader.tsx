import React from 'react';
import { SiteLogo } from '../layout/SiteLogo';
import nbrArtwork from '../../assets/nbr-original-ws01.png';
import type { Language } from '../../types/tax';

/** Shared STS-inspired branding. This is a document layout, never a claim of government issuance. */
export function CertificateBrandHeader({language,title,subtitle,year}:{
  language:Language;title:string;subtitle?:string;year?:string;
}){
  const bn=language==='bn';
  return <div className="payment-certificate-document__brand-row">
    <img className="payment-certificate-document__nbr" src={nbrArtwork} alt={bn?'জাতীয় রাজস্ব বোর্ড, বাংলাদেশ':'National Board of Revenue, Bangladesh'} width={793} height={157}/>
    <div className="payment-certificate-document__heading">
      <h3>{title}</h3>
      {subtitle&&<p>{subtitle}</p>}
      {year&&<p>{year}</p>}
    </div>
    <SiteLogo className="payment-certificate-document__logo" alt={bn?'সহজকর':'Sohojkor'} crossOrigin="anonymous"/>
  </div>;
}
