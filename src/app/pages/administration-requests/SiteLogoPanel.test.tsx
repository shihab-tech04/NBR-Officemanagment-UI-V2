import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { SiteLogoPanel } from './SiteLogoPanel';
import { getTaxPayCmsPublicClient } from '../../services/taxpayCmsClient';
import { verifyPublicImage } from './verifyPublicImage';

const office = vi.hoisted(() => ({ verified: vi.fn(), call: vi.fn() }));
vi.mock('../../services/officeCmsBridge', () => ({
  isVerifiedOfficeCmsPublisher: office.verified,
  callOfficeCmsBridge: office.call,
}));
vi.mock('../../services/taxpayCmsClient', () => ({ getTaxPayCmsPublicClient: vi.fn() }));
vi.mock('./verifyPublicImage', () => ({ verifyPublicImage: vi.fn(async () => {}) }));
vi.mock('./ImageCropDialog', () => ({
  ImageCropDialog: ({ onApply }: { onApply: (file: File) => void }) =>
    <button type="button" onClick={() => onApply(new File([new Uint8Array([137,80,78,71])], 'cropped.png', {type:'image/png'}))}>
      Apply test crop
    </button>,
}));

type Logo = { id:'primary';image_path:string|null;image_width:number|null;image_height:number|null;version:number;updated_at:string };
function logoCms(mode:'ok'|'reject'|'conflict'|'publicStale'='ok', existingOfficeSession=false) {
  let row: Logo = {id:'primary',image_path:null,image_width:null,image_height:null,version:9,updated_at:'2026-10-29T00:00:00Z'};
  const from=vi.fn((name:string)=>{
    if(name!=='taxpay_site_logo') throw new Error('Unexpected table: '+name);
    return { select:vi.fn(()=>({eq:()=>({single:async()=>({data:row,error:null})})})) };
  });
  const client={
    from,channel:()=>({on:vi.fn().mockReturnThis(),subscribe:vi.fn().mockReturnThis()}),
    removeChannel:vi.fn(async()=>{}),
    storage:{from:()=>({getPublicUrl:(path:string)=>({data:{publicUrl:'https://images.test/'+path}})})},
  } as unknown as SupabaseClient;
  const stalePublicClient={
    from:()=>({select:()=>({eq:()=>({single:async()=>({data:{id:'primary',image_path:null,version:9,image_width:null,image_height:null},error:null})})})}),
  } as unknown as SupabaseClient;
  vi.mocked(getTaxPayCmsPublicClient).mockReturnValue(mode==='publicStale'?stalePublicClient:client);
  office.verified.mockResolvedValue(existingOfficeSession);
  office.call.mockImplementation(async (action:string,fields:{expectedVersion:number},files?:{image?:File})=>{
    if(mode==='reject') throw new Error('RLS denied');
    if(mode==='conflict') throw new Error('Logo changed in another session');
    if(fields.expectedVersion!==row.version) throw new Error('Logo changed in another session');
    if(action==='publish-logo') {
      expect(files?.image).toBeInstanceOf(File);
      row={...row,image_path:'logos/00000000-0000-4000-8000-000000000001.png',image_width:1469,image_height:496,version:row.version+1};
      return {logo:row};
    }
    if(action==='restore-logo') {
      row={...row,image_path:null,image_width:null,image_height:null,version:row.version+1};
      return {logo:row};
    }
    throw new Error('Unexpected Office CMS action: '+action);
  });
  return {client,from};
}
async function prepareLogo(user:ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button',{name:'Edit logo'}));
  await user.upload(screen.getByLabelText('Upload / replace logo'),
    new File([new Uint8Array([137,80,78,71])],'logo.png',{type:'image/png'}));
  await user.click(await screen.findByRole('button',{name:'Apply test crop'}));
}

describe('Site Logo Office-authenticated publishing and Korbritto parity',()=>{
  beforeEach(()=>{vi.clearAllMocks();vi.mocked(verifyPublicImage).mockResolvedValue(undefined);});
  it('uses exact Korbritto fallback when SQL has no uploaded logo',async()=>{
    const cms=logoCms();render(<SiteLogoPanel cms={cms.client}/>);
    await screen.findByRole('button',{name:'Edit logo'});
    expect(screen.getByRole('heading',{name:'Current TaxPay logo'})).toBeInTheDocument();
    expect(screen.getByText(/Current Korbritto brand/)).toBeInTheDocument();
    const src=screen.getByAltText('Korbritto TaxPay logo preview').getAttribute('src')||'';
    expect(src).toMatch(/korbritto-brand-locked|data:image/);
    expect(src).not.toContain('amar-kor');
    expect(cms.from).toHaveBeenCalledWith('taxpay_site_logo');
  });
  it('makes zero automatic logo reads after initialization, including remount after 24 hours', async () => {
    const cms = logoCms();
    const channel = vi.spyOn(cms.client, 'channel');
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    const start = Date.now();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(start);
    let view = render(<SiteLogoPanel cms={cms.client}/>);
    try {
      await screen.findByRole('button', { name: 'Edit logo' });
      expect(cms.from).toHaveBeenCalledTimes(1);
      clock.mockReturnValue(start + 24 * 60 * 60_000);
      await act(async () => { for (let i=0;i<200;i++) { window.dispatchEvent(new Event('focus')); window.dispatchEvent(new Event('online')); document.dispatchEvent(new Event('visibilitychange')); } });
      expect(cms.from).toHaveBeenCalledTimes(1);
      view.unmount();
      view = render(<SiteLogoPanel cms={cms.client}/>);
      await screen.findByRole('button', { name: 'Edit logo' });
      expect(cms.from).toHaveBeenCalledTimes(1);
      expect(channel).not.toHaveBeenCalled();
      view.unmount();
      clock.mockReturnValue(start + 48 * 60 * 60_000);
      await act(async () => { window.dispatchEvent(new Event('focus')); });
      expect(cms.from).toHaveBeenCalledTimes(1);
    } finally { view.unmount(); channel.mockRestore(); visibility.mockRestore(); clock.mockRestore(); }
  });
  it('falls back to approved brand on image-load error',async()=>{
    const user=userEvent.setup();const cms=logoCms();render(<SiteLogoPanel cms={cms.client} canPublish/>);
    await prepareLogo(user);await user.click(screen.getByRole('button',{name:'Publish to TaxPay'}));
    await screen.findByText(/verified in the public TaxPay logo feed/);
    const img=screen.getByAltText('Korbritto TaxPay logo preview');fireEvent.error(img);
    await waitFor(()=>expect(img.getAttribute('src')).toMatch(/korbritto-brand-locked|data:image/));
  });
  it('preserves draft without publishing when Office account is unverified',async()=>{
    const user=userEvent.setup();const cms=logoCms();render(<SiteLogoPanel cms={cms.client} canPublish={false}/>);
    await prepareLogo(user);await user.click(screen.getByRole('button',{name:'Publish to TaxPay'}));
    expect(await screen.findByText(/no active TaxPay publishing access/)).toBeInTheDocument();
    expect(screen.getByRole('heading',{name:'New logo preview (not yet published)'})).toBeInTheDocument();
    expect(screen.queryByRole('dialog',{name:/publishing/i})).not.toBeInTheDocument();
    expect(office.call).not.toHaveBeenCalled();
  });
  it('rechecks a stale Office permission state without a second login',async()=>{
    const user=userEvent.setup();const cms=logoCms('ok',true);
    render(<SiteLogoPanel cms={cms.client} canPublish={false}/>);
    await prepareLogo(user);await user.click(screen.getByRole('button',{name:'Publish to TaxPay'}));
    expect(await screen.findByText(/verified in the public TaxPay logo feed/)).toBeInTheDocument();
    expect(office.verified).toHaveBeenCalledOnce();
    expect(office.call).toHaveBeenCalledWith('publish-logo',{expectedVersion:9},{image:expect.any(File)});
  });
  it('allows ordinary Office users to crop and cancel without calling publishing API',async()=>{
    const user=userEvent.setup();const cms=logoCms();render(<SiteLogoPanel cms={cms.client} canPublish={false}/>);
    await prepareLogo(user);expect(screen.getByRole('button',{name:'Publish to TaxPay'})).toBeEnabled();
    expect(office.call).not.toHaveBeenCalled();await user.click(screen.getByRole('button',{name:'Cancel'}));
    expect(screen.getByRole('button',{name:'Edit logo'})).toBeInTheDocument();
  });
  it('sends cropped artwork and exact SQL version to Office publishing bridge',async()=>{
    const user=userEvent.setup();const cms=logoCms();render(<SiteLogoPanel cms={cms.client} canPublish/>);
    await prepareLogo(user);await user.click(screen.getByRole('button',{name:'Publish to TaxPay'}));
    await waitFor(()=>expect(office.call).toHaveBeenCalledWith('publish-logo',{expectedVersion:9},{image:expect.any(File)}));
    expect(await screen.findByText(/Logo saved to SQL and verified in the public TaxPay logo feed/)).toBeInTheDocument();
    expect(screen.getByAltText('Korbritto TaxPay logo preview').getAttribute('src')).toMatch(/^https:\/\/images\.test\/logos\//);
    expect(screen.getByRole('button',{name:'Edit logo'})).toBeInTheDocument();
  });
  it('restores original logo with Office-verified versioned server action',async()=>{
    const user=userEvent.setup();const cms=logoCms();render(<SiteLogoPanel cms={cms.client} canPublish/>);
    await prepareLogo(user);await user.click(screen.getByRole('button',{name:'Publish to TaxPay'}));
    await screen.findByText(/verified in the public TaxPay logo feed/);
    await user.click(screen.getByRole('button',{name:'Edit logo'}));
    await user.click(screen.getByRole('button',{name:'Restore original logo'}));
    await user.click(within(screen.getByRole('dialog')).getByRole('button',{name:'Restore original logo'}));
    expect(await screen.findByText(/Original Korbritto logo restored and verified/)).toBeInTheDocument();
    expect(office.call).toHaveBeenCalledWith('restore-logo',{expectedVersion:10});
    expect(screen.getByText(/Current Korbritto brand/)).toBeVisible();
  });
  it('reports incomplete public image readback after SQL commit instead of claiming success',async()=>{
    const user=userEvent.setup();const cms=logoCms();
    vi.mocked(verifyPublicImage).mockRejectedValueOnce(new Error('Public image cannot be decoded.'));
    render(<SiteLogoPanel cms={cms.client} canPublish/>);
    await prepareLogo(user);await user.click(screen.getByRole('button',{name:'Publish to TaxPay'}));
    expect(await screen.findByText(/Logo saved to SQL; public verification incomplete: Public image cannot be decoded/)).toBeInTheDocument();
    expect(office.call).toHaveBeenCalledOnce();
  });
  it('does not claim public publish when anonymous logo SQL feed is stale',async()=>{
    const user=userEvent.setup();const cms=logoCms('publicStale');render(<SiteLogoPanel cms={cms.client} canPublish/>);
    await prepareLogo(user);await user.click(screen.getByRole('button',{name:'Publish to TaxPay'}));
    expect(await screen.findByText(/Public TaxPay logo does not match the committed SQL version/)).toBeInTheDocument();
    expect(screen.queryByText(/verified in the public TaxPay logo feed/)).not.toBeInTheDocument();
  });
  it('preserves draft on authorization or SQL rejection',async()=>{
    const user=userEvent.setup();const cms=logoCms('reject');render(<SiteLogoPanel cms={cms.client} canPublish/>);
    await prepareLogo(user);await user.click(screen.getByRole('button',{name:'Publish to TaxPay'}));
    expect(await screen.findByText(/Logo not published: RLS denied/)).toBeInTheDocument();
    expect(screen.getByRole('button',{name:'Publish to TaxPay'})).toBeEnabled();
  });
  it('blocks stale SQL versions without replacing published logo',async()=>{
    const user=userEvent.setup();const cms=logoCms('conflict');render(<SiteLogoPanel cms={cms.client} canPublish/>);
    await prepareLogo(user);await user.click(screen.getByRole('button',{name:'Publish to TaxPay'}));
    expect(await screen.findByText(/Logo changed in another session/)).toBeInTheDocument();
    expect(screen.getByText(/Your cropped logo is preserved\. Use Refresh to load the latest saved version/i)).toBeInTheDocument();
    expect(screen.getByAltText('Korbritto TaxPay logo preview').getAttribute('src')).not.toContain('https://images.test/logos/');
  });
  it('renders all four placement previews including Public footer 120 x 40 px slot and version badge',async()=>{
    const cms=logoCms();render(<SiteLogoPanel cms={cms.client}/>);
    await screen.findByRole('button',{name:'Edit logo'});
    expect(screen.getByText('v9')).toBeInTheDocument();
    expect(screen.getByRole('heading',{name:'Desktop header'})).toBeInTheDocument();
    expect(screen.getByRole('heading',{name:'Mobile header'})).toBeInTheDocument();
    expect(screen.getByRole('heading',{name:'Public footer'})).toBeInTheDocument();
    expect(screen.getByText('120 × 40 px slot')).toBeInTheDocument();
    expect(screen.getByRole('heading',{name:'Taxpayer sidebar'})).toBeInTheDocument();
    expect(screen.getByAltText('Public footer logo preview')).toBeInTheDocument();
  });
  it('shows loading state and recovers via Retry when initial logo load fails',async()=>{
    const user=userEvent.setup();
    let failFirst=true;
    const client={
      from:vi.fn(()=>({select:vi.fn(()=>({eq:()=>({single:async()=>{
        if(failFirst){failFirst=false;return {data:null,error:new Error('Logo read failed')};}
        return {data:{id:'primary',image_path:null,image_width:null,image_height:null,version:9,updated_at:'2026-10-29T00:00:00Z'},error:null};
      }})}))})),
      channel:()=>({on:vi.fn().mockReturnThis(),subscribe:vi.fn().mockReturnThis()}),
      removeChannel:vi.fn(async()=>{}),
      storage:{from:()=>({getPublicUrl:(path:string)=>({data:{publicUrl:'https://images.test/'+path}})})},
    } as unknown as SupabaseClient;
    render(<SiteLogoPanel cms={client}/>);
    expect(await screen.findByText('Could not load the current TaxPay site logo.')).toBeInTheDocument();
    expect(screen.queryByText(/Current Korbritto brand/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button',{name:'Retry'}));
    expect(await screen.findByRole('button',{name:'Edit logo'})).toBeInTheDocument();
    expect(screen.getByText('120 × 40 px slot')).toBeInTheDocument();
  });
  it('classifies partial public verification warnings as warning even if error text mentions verified',async()=>{
    const user=userEvent.setup();const cms=logoCms();
    vi.mocked(verifyPublicImage).mockRejectedValueOnce(new Error('Image not yet verified in the public TaxPay logo feed'));
    render(<SiteLogoPanel cms={cms.client} canPublish/>);
    await prepareLogo(user);await user.click(screen.getByRole('button',{name:'Publish to TaxPay'}));
    const status=await screen.findByRole('status');
    expect(status).toHaveTextContent(/Logo saved to SQL; public verification incomplete/);
    expect(status).toHaveClass('cms-message--warning');
    expect(status).not.toHaveClass('cms-message--success');
  });
  it('recovers from logo version conflict by refreshing latest version while keeping the cropped logo',async()=>{
    const user=userEvent.setup();
    let version=9;
    let conflictOnce=true;
    const client={
      from:vi.fn(()=>({select:vi.fn(()=>({eq:()=>({single:async()=>({
        data:{id:'primary',image_path:null,image_width:null,image_height:null,version,updated_at:'2026-10-29T00:00:00Z'},
        error:null,
      })})}))})),
      channel:()=>({on:vi.fn().mockReturnThis(),subscribe:vi.fn().mockReturnThis()}),
      removeChannel:vi.fn(async()=>{}),
      storage:{from:()=>({getPublicUrl:(path:string)=>({data:{publicUrl:'https://images.test/'+path}})})},
    } as unknown as SupabaseClient;
    vi.mocked(getTaxPayCmsPublicClient).mockReturnValue({
      from:()=>({select:()=>({eq:()=>({single:async()=>({
        data:{id:'primary',image_path:'logos/recovered.png',image_width:1469,image_height:496,version},
        error:null,
      })})})}),
    } as unknown as SupabaseClient);
    office.verified.mockResolvedValue(true);
    office.call.mockImplementation(async (action:string,fields:{expectedVersion:number})=>{
      if(action==='publish-logo' && conflictOnce){
        conflictOnce=false;
        version=10;
        throw new Error('Logo changed in another session (PT409)');
      }
      version=fields.expectedVersion+1;
      return {logo:{id:'primary',image_path:'logos/recovered.png',image_width:1469,image_height:496,version,updated_at:'2026-10-29T00:00:00Z'}};
    });
    render(<SiteLogoPanel cms={client} canPublish/>);
    await prepareLogo(user);
    await user.click(screen.getByRole('button',{name:'Publish to TaxPay'}));
    const warning=await screen.findByText(/Your cropped logo is preserved\. Use Refresh/);
    expect(warning).toHaveClass('cms-message--warning');
    await user.click(screen.getByRole('button',{name:'Refresh site logo'}));
    expect(await screen.findByText('v10')).toBeInTheDocument();
    expect(screen.getByRole('button',{name:'Publish to TaxPay'})).toBeEnabled();
    await user.click(screen.getByRole('button',{name:'Publish to TaxPay'}));
    const success=await screen.findByText(/Logo saved to SQL and verified/);
    expect(success).toHaveClass('cms-message--success');
    expect(office.call).toHaveBeenLastCalledWith('publish-logo',{expectedVersion:10},{image:expect.any(File)});
  });
});
