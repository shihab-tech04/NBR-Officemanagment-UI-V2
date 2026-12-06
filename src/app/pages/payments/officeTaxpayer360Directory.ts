import type {StoryPayment} from './story1OfficeApi';
import type {OfficePreviewTaxpayer,TaxpayerRegistrationProfile} from './officeTaxpayerRegistrationProfiles';
import {resolveVerifiedOfficeLedgerTin} from './officeVerifiedLedgerIdentity';
import {buildTaxpayer360PaymentProjection} from './officeTaxpayer360Tables';
import type {TaxpayerIdentityScope} from './officeTaxpayerDashboardModel';
import {formatLocalizedDateTime} from '../../utils/localeFormatting';

/** The directory and detail table must use the same authorized parent/recipient
 * scope, including a source-verified canonical TIN. The sample identifier remains
 * the stable route key; it is never promoted to a verified registration TIN. */
export function buildTaxpayer360DirectoryRows(
  previewAccounts:readonly OfficePreviewTaxpayer[],
  registrationProfiles:readonly TaxpayerRegistrationProfile[],
  payments:readonly StoryPayment[],
  accountTinMap:ReadonlyMap<string,string>,
  language:'en'|'bn',
  available:boolean,
){
  const bn=language==='bn';
  return previewAccounts.map(preview=>{
    const profile=registrationProfiles.find(item=>item.accountId===preview.accountId);
    const scope={tin:preview.sampleTin,accountId:preview.accountId,
      verifiedTin:resolveVerifiedOfficeLedgerTin(preview.sampleTin,preview.accountId,profile??null)||null};
    return buildTaxpayer360DirectoryRecord(scope,bn?preview.nameBn:preview.nameEn,preview.sampleTin,
      payments,accountTinMap,language,available);
  });
}

/** Direct verified routes and preview routes share the exact detail projection.
 * Keep a numeric date for the existing directory sort, without exposing extra data. */
export function buildTaxpayer360DirectoryRecord(
  scope:TaxpayerIdentityScope,
  name:string,
  displayTin:string,
  payments:readonly StoryPayment[],
  accountTinMap:ReadonlyMap<string,string>,
  language:'en'|'bn',
  available:boolean,
){
  const records=available?buildTaxpayer360PaymentProjection(payments,scope,accountTinMap,language).rows:[];
  const linked=new Set(records.map(row=>String(row.payment_ref??'')).filter(Boolean));
  const latest=records.reduce<number|null>((max,row)=>{
    const date=row.sort_date;
    return typeof date==='number'&&Number.isFinite(date)&&(max===null||date>max)?date:max;
  },null);
  return {
    key:scope.tin,tin:displayTin,taxpayer_name:name,
    records:available?linked.size:'—',
    last_activity:available&&latest!==null?formatLocalizedDateTime(new Date(latest).toISOString(),language,'Asia/Dhaka'):'—',
    sort_date:available?latest:null,
  };
}
