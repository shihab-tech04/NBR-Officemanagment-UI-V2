import React from 'react';
/** One visual footer; its contents preserve the particular document's authority boundary. */
export function CertificateDocumentFooter({children}:{children:React.ReactNode}){
  return <footer className="payment-certificate-document__footer border-t border-slate-200 pt-3 text-xs leading-relaxed text-slate-700" data-testid="universal-certificate-footer">{children}</footer>;
}
