import {beforeEach,afterEach,describe,expect,it,vi} from 'vitest';
import {getOfficeTaxpayerRegistrations,REGISTRATION_FIELDS} from '../officeTaxpayerRegistrationProfiles';

const authState=vi.hoisted(()=>({uid:'office-admin' as string|null,access:'office-token',anonymous:false}));
vi.mock('../../audit/auditSharedSql',()=>({isSharedAuditMode:()=>true,getAuditSqlClient:()=>({
  auth:{
    getUser:async()=>({data:{user:authState.uid?{id:authState.uid,is_anonymous:authState.anonymous}:null},error:null}),
    getSession:async()=>({data:{session:authState.uid?{user:{id:authState.uid},access_token:authState.access}:null},error:null})
  }
})}));
const sourceProfile=Object.fromEntries(REGISTRATION_FIELDS.map(k=>[k,'Value of '+k]));
const valid=()=>({accountId:'user1',tin:'577935451798',revision:1,updatedAt:'2026-11-11T10:59:20Z',
  profile:{...sourceProfile,tin:'577935451798',source:'REVIEWED_CERTIFICATE',sourceUpdatedAt:'2026-06-04T11:06:20Z'}});
const realFetch=globalThis.fetch;
beforeEach(()=>{authState.uid='office-admin';authState.access='office-token';authState.anonymous=false;globalThis.fetch=vi.fn();});
afterEach(()=>{globalThis.fetch=realFetch;vi.restoreAllMocks();});
const route=(url:unknown)=>String(url).includes('eyqhoavnitkrajvyqvxn')?'original':'v2';
const response=(sourceProject:string,profiles:unknown[])=>({ok:true,json:async()=>({success:true,sourceProject,profiles})} as Response);
const respond=(profiles:unknown[])=>{vi.mocked(globalThis.fetch).mockImplementation(async url=>response(route(url),profiles));};
const merged=(row:ReturnType<typeof valid>)=>({...row,sourceRecords:[
 {sourceProject:'original',revision:row.revision,updatedAt:row.updatedAt},
 {sourceProject:'v2',revision:row.revision,updatedAt:row.updatedAt}
]});
describe('Office canonical TaxPay SQL record validation',()=>{
 it('keeps 24 fields and source metadata without remapping values',async()=>{
   const row=valid();respond([row]);
   const result=await getOfficeTaxpayerRegistrations();
   expect(result).toEqual([merged(row)]);
   expect(Object.keys(result[0].profile).length).toBe(26);
   expect(vi.mocked(globalThis.fetch)).toHaveBeenCalledTimes(2);
   expect(vi.mocked(globalThis.fetch).mock.calls.map(([url])=>route(url))).toEqual(['original','v2']);
   const [url,options]=vi.mocked(globalThis.fetch).mock.calls[0];
   expect(String(url)).toContain('taxpay-office-registration-profiles');
   expect(options?.cache).toBe('no-store');
   expect((options?.headers as Record<string,string>).Authorization).toBe('Bearer office-token');
 });
 it('passes cache invalidation cancellation to both allowlisted source reads',async()=>{
   const row=valid();respond([row]);
   const controller=new AbortController();
   await getOfficeTaxpayerRegistrations(controller.signal);
   const calls=vi.mocked(globalThis.fetch).mock.calls;
   expect(calls).toHaveLength(2);
   expect(calls.every(([,options])=>options?.signal===controller.signal)).toBe(true);
 });
 it.each([
  ['missing source field',(r:ReturnType<typeof valid>)=>{delete (r.profile as Record<string,unknown>).taxesRange;}],
  ['extra mismatched field',(r:ReturnType<typeof valid>)=>{(r.profile as Record<string,unknown>).unexpected='x';}],
  ['TIN identity mismatch',(r:ReturnType<typeof valid>)=>{r.profile.tin='999999999999';}],
  ['invalid revision',(r:ReturnType<typeof valid>)=>{r.revision=0;}],
  ['invalid SQL updatedAt',(r:ReturnType<typeof valid>)=>{r.updatedAt='not-a-date';}],
  ['invalid provenance',(r:ReturnType<typeof valid>)=>{r.profile.source='UNKNOWN';}],
 ] as const)('rejects %s rather than display stale or unverified identity',async(_,mutate)=>{
   const r=valid();mutate(r);respond([r]);
   await expect(getOfficeTaxpayerRegistrations()).rejects.toThrow();
 });
 it.each(['switched','signed-out','anonymous'] as const)('rejects a successful profile response after session becomes %s',async(change)=>{
   vi.mocked(globalThis.fetch).mockImplementation(async url=>({ok:true,json:async()=>{
     if(change==='switched')authState.uid='another-officer';
     else if(change==='signed-out')authState.uid=null;
     else authState.anonymous=true;
     return {success:true,sourceProject:route(url),profiles:[valid()]};
   }} as Response));
   await expect(getOfficeTaxpayerRegistrations()).rejects.toThrow(/Office session changed|Sign in to Office/);
 });
 it('accepts token refresh for the same Office identity',async()=>{
   const row=valid();
   vi.mocked(globalThis.fetch).mockImplementation(async url=>({ok:true,json:async()=>{
     authState.access='refreshed-office-token';
     return {success:true,sourceProject:route(url),profiles:[row]};
   }} as Response));
   await expect(getOfficeTaxpayerRegistrations()).resolves.toEqual([merged(row)]);
 });
 it('rejects two rows bound to one TIN or account',async()=>{
   const a=valid();const b=valid();b.accountId='user2';respond([a,b]);
   await expect(getOfficeTaxpayerRegistrations()).rejects.toThrow('identity conflict');
 });
});
describe('Both-source registration reconciliation',()=>{
 it('retains independent source revisions of identical canonical profiles',async()=>{
   const original=valid();const replacement={...valid(),revision:3,updatedAt:'2026-12-01T00:00:00Z'};
   vi.mocked(globalThis.fetch).mockImplementation(async url=>response(route(url),[route(url)==='original'?original:replacement]));
   expect(await getOfficeTaxpayerRegistrations()).toEqual([{...replacement,sourceRecords:[
    {sourceProject:'original',revision:original.revision,updatedAt:original.updatedAt},
    {sourceProject:'v2',revision:replacement.revision,updatedAt:replacement.updatedAt}
   ]}]);
 });
 it('retains distinct verified source identities without inventing records',async()=>{
   const original=valid(),replacement={...valid(),accountId:'user2',tin:'123456789012',profile:{...valid().profile,tin:'123456789012'}};
   vi.mocked(globalThis.fetch).mockImplementation(async url=>response(route(url),[route(url)==='original'?original:replacement]));
   const rows=await getOfficeTaxpayerRegistrations();
   expect(rows.map(r=>[r.accountId,r.sourceRecords?.[0].sourceProject])).toEqual([['user1','original'],['user2','v2']]);
 });
 it.each(['account','tin','field'] as const)('rejects divergent cross-source %s',async kind=>{
   const a=valid(),b=valid();
   if(kind==='account')b.accountId='user2';
   if(kind==='tin'){b.tin='123456789012';b.profile.tin=b.tin;}
   if(kind==='field')b.profile.taxpayerName='Different source name';
   vi.mocked(globalThis.fetch).mockImplementation(async url=>response(route(url),[route(url)==='original'?a:b]));
   await expect(getOfficeTaxpayerRegistrations()).rejects.toThrow('identity conflict');
 });
 it.each(['unavailable','wrong-source','missing-source'] as const)('does not expose a partial list when a source is %s',async kind=>{
   vi.mocked(globalThis.fetch).mockImplementation(async url=>route(url)==='original'?
    ({ok:kind!=='unavailable',json:async()=>({success:true,sourceProject:kind==='wrong-source'?'v2':undefined,profiles:[valid()]})} as Response):
    response('v2',[valid()]));
   await expect(getOfficeTaxpayerRegistrations()).rejects.toThrow('source unavailable or mismatched');
 });
});
