import React from 'react';
import qrcode from '../../vendor/qrcode-generator/qrcode.mjs';
import type { Language } from '../../types/tax';
import { validCertificateTransactionId } from '../../services/transactionId';

/** The QR contains a locator only, never TIN, a session token, or a grant of access. */
export function CertificateVerification({transactionId,language}:{transactionId:string;language:Language}){
  if(!validCertificateTransactionId(transactionId))return null;
  const url=new URL('https://shihab-tech04.github.io/nbr-taxpay/');
  url.searchParams.set('action','payment_details');
  url.searchParams.set('transactionId',transactionId);
  const href=url.toString();
  const qr=qrcode(0,'M');
  qr.addData(href,'Byte');qr.make();
  const bn=language==='bn';
  const label=bn?'অনুমোদিত পেমেন্ট রেকর্ড খুলুন':'Open authorized payment record';
  return <div className="payment-certificate-document__verification" data-testid="certificate-verification">
    <img className="payment-certificate-document__qr" width={112} height={112} src={qr.createDataURL(4,16)} alt={label}/>
    <div>
      <p>{bn?'কিউআর কোড স্ক্যান করে সংযুক্ত রেকর্ড খুলুন। অনুমোদিত অ্যাকাউন্ট বা মূল পেমেন্ট সেশন প্রয়োজন; এটি সরকারি সত্যতা বা নিষ্পত্তির প্রমাণ নয়।':'Scan to open the linked record. An authorized account or original payment session is required; this does not establish official authenticity or settlement.'}</p>
      <a href={href} className="no-print underline" data-testid="certificate-verification-link">{label}</a>
    </div>
  </div>;
}
