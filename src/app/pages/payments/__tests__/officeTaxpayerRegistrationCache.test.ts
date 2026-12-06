/** @vitest-environment jsdom */
import {act,cleanup,renderHook,waitFor} from '@testing-library/react';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import type {TaxpayerRegistrationProfile} from '../officeTaxpayerRegistrationProfiles';
import {useOfficeTaxpayerRegistrationCache} from '../officeTaxpayerRegistrationCache';

const testState=vi.hoisted(()=>({
  authListener:null as ((event:string,session:unknown)=>void)|null,
  load:vi.fn<(signal?:AbortSignal)=>Promise<unknown>>(),
  unsubscribe:vi.fn()
}));
vi.mock('../../audit/auditSharedSql',()=>({
  isSharedAuditMode:()=>true,
  getAuditSqlClient:()=>({auth:{onAuthStateChange:(listener:(event:string,session:unknown)=>void)=>{
    testState.authListener=listener;
    return {data:{subscription:{unsubscribe:testState.unsubscribe}}};
  }}})
}));
vi.mock('../../../services/officeCmsBridge',()=>({getOfficeCmsAuthClient:vi.fn()}));
vi.mock('../officeTaxpayerRegistrationProfiles',()=>({
  getOfficeTaxpayerRegistrations:testState.load
}));
const profile=(accountId:string,name:string)=>({
  accountId,tin:'577935451798',revision:1,updatedAt:'2026-12-05T10:00:00Z',
  profile:{taxpayerName:name}
} as unknown as TaxpayerRegistrationProfile);
const session=(id:string,anonymous=false)=>({user:{id,is_anonymous:anonymous}});
function deferred<T>(){
  let resolve!:(value:T)=>void;
  const promise=new Promise<T>(done=>{resolve=done});
  return {promise,resolve};
}
function emit(event:string,value:unknown){
  if(!testState.authListener)throw Error('Office Auth listener is not mounted');
  act(()=>testState.authListener?.(event,value));
}
beforeEach(()=>{
  testState.authListener=null;
  testState.load.mockReset();
  testState.load.mockResolvedValue([]);
  testState.unsubscribe.mockReset();
});
afterEach(()=>cleanup());

describe('Office taxpayer registration cache identity boundary',()=>{
  it('clears immediately on account change, aborts and ignores stale reads, and refreshes the same owner',async()=>{
    const first=profile('user1','Officer A source record');
    const second=profile('user2','Officer B source record');
    const rotated=profile('user2','Officer B refreshed source record');
    const remoteUpdate=profile('user2','Officer B cross-device update');
    const stale=deferred<unknown>();
    const switched=deferred<unknown>();
    testState.load.mockResolvedValueOnce([first]);
    const {result,unmount}=renderHook(()=>useOfficeTaxpayerRegistrationCache(true));
    emit('INITIAL_SESSION',session('office-a'));
    await waitFor(()=>expect(result.current.profiles).toEqual([first]));

    testState.load.mockReturnValueOnce(stale.promise);
    act(()=>window.dispatchEvent(new Event('focus')));
    await waitFor(()=>expect(testState.load).toHaveBeenCalledTimes(2));
    const oldSignal=testState.load.mock.calls[1]?.[0];
    expect(oldSignal).toBeInstanceOf(AbortSignal);

    testState.load.mockReturnValueOnce(switched.promise);
    emit('SIGNED_IN',session('office-b'));
    expect(result.current.profiles).toEqual([]);
    expect(result.current.loading).toBe(true);
    expect(oldSignal?.aborted).toBe(true);
    await waitFor(()=>expect(testState.load).toHaveBeenCalledTimes(3));

    await act(async()=>{stale.resolve([first]);await Promise.resolve();});
    expect(result.current.profiles).toEqual([]);
    await act(async()=>{switched.resolve([second]);await Promise.resolve();});
    await waitFor(()=>expect(result.current.profiles).toEqual([second]));

    testState.load.mockResolvedValue([rotated]);
    emit('TOKEN_REFRESHED',session('office-b'));
    expect(result.current.profiles).toEqual([second]);
    await waitFor(()=>expect(result.current.profiles).toEqual([rotated]));

    testState.load.mockResolvedValueOnce([remoteUpdate]);
    act(()=>window.dispatchEvent(new Event('focus')));
    await waitFor(()=>expect(result.current.profiles).toEqual([remoteUpdate]));

    emit('SIGNED_OUT',null);
    expect(result.current.profiles).toEqual([]);
    expect(result.current.error).toBe('Sign in to Office to view taxpayer profiles.');
    unmount();
    expect(testState.unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('clears authenticated data on an anonymous session transition',async()=>{
    const first=profile('user1','Officer A source record');
    testState.load.mockResolvedValueOnce([first]);
    const {result}=renderHook(()=>useOfficeTaxpayerRegistrationCache(true));
    emit('INITIAL_SESSION',session('office-a'));
    await waitFor(()=>expect(result.current.profiles).toEqual([first]));
    emit('SIGNED_IN',session('anonymous-owner',true));
    expect(result.current.profiles).toEqual([]);
    expect(result.current.error).toBe('Sign in to Office to view taxpayer profiles.');
  });
});
