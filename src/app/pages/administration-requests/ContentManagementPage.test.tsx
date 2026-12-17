import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { verifyPublicImage } from './verifyPublicImage';
import { BannerFullPreview } from './BannerFullPreview';

const deps = vi.hoisted(() => ({ createClient: vi.fn(), officeClient: vi.fn(), verified: vi.fn(), bridge: vi.fn() }));
vi.mock('../../services/officeCmsBridge', () => ({
  getOfficeCmsAuthClient: deps.officeClient,
  isVerifiedOfficeCmsPublisher: deps.verified,
  callOfficeCmsBridge: deps.bridge,
}));
vi.mock('./verifyPublicImage', () => ({ verifyPublicImage: vi.fn(async () => {}) }));
vi.mock('@supabase/supabase-js', () => ({ createClient: deps.createClient }));
// Isolate the page's upload/readback contract from the separately tested
// canvas crop implementation; live Chromium exercises the real crop dialog.
vi.mock('./ImageCropDialog', () => ({
  ImageCropDialog: ({ onApply, onCancel }: { onApply: (file: File) => void; onCancel: () => void }) =>
    <div>
      <button type="button" onClick={() => onApply(new File([new Uint8Array(128)], 'cms-cropped.png', { type: 'image/png' }))}>
        Apply crop
      </button>
      <button type="button" onClick={onCancel}>
        Cancel crop
      </button>
    </div>,
}));

function row() {
  return {
    id: 'intro', service_code: null, sort_order: 0, published: true,
    heading_en: 'Tax payments, without the confusion', heading_bn: 'কর পরিশোধে আর বিভ্রান্তি নয়।',
    description_en: 'Choose a tax payment.', description_bn: 'কর পরিশোধ করুন।',
    mobile_heading_en: 'Pay tax', mobile_heading_bn: 'কর দিন',
    mobile_description_en: 'Choose and pay.', mobile_description_bn: 'কর পরিশোধ করুন।',
    action_en: 'Pay Tax', action_bn: 'কর পরিশোধ',
    desktop_image_path: null, mobile_image_path: null,
    version: 8, updated_at: '2026-11-01T00:00:00Z', updated_by: null,
  };
}

function makeClient(authorized: boolean, hasSession = authorized, options: { rejectWrite?: boolean; staleReadback?: boolean; stalePublicReadback?: boolean; versionConflictOnce?: boolean; deleteConflictOnce?: boolean; extraBanner?: boolean } = {}) {
  const banners: Record<string, unknown>[] = [row()];
  if (options.extraBanner) banners.push({ ...row(), id:'service-1', service_code:'SOURCE_TAX', sort_order:1, published:false, heading_en:'Withholding tax banner', version:4 });
  const upload = vi.fn(async () => ({ error: null }));
  let conflictPending = options.versionConflictOnce === true;
  let deleteConflictPending = options.deleteConflictOnce === true;
  let sessionActive = hasSession;
  let onAuthChange: (() => void) | null = null;
  const query: Record<string, unknown> = {};
  query.order = vi.fn(() => query);
  query.eq = vi.fn(() => query);
  query.then = (onFulfilled: (value: unknown) => unknown) =>
    Promise.resolve({ data: banners, error: null }).then(onFulfilled);
  const rpc = vi.fn(async (name: string, args?: unknown) => {
    if (name === 'taxpay_is_verified_portal_admin') return { data: authorized, error: null };
    if (name === 'taxpay_save_banner') {
      if (options.rejectWrite) return { data: null, error: new Error('SQL rejected banner write') };
      const changes = (args as { p_banner: Record<string, unknown> }).p_banner;
      const saved = { ...banners[0], ...changes, version: Number(banners[0].version) + 1 };
      if (!options.staleReadback) banners[0] = saved;
      return { data: saved, error: null };
    }
    throw new Error('Unexpected RPC: ' + name);
  });
  const client = {
    auth: {
      getSession: vi.fn(async () => ({ data: { session: sessionActive ? { user: { id: 'verified-user' } } : null }, error: null })),
      onAuthStateChange: vi.fn((callback: () => void) => {
        onAuthChange = callback;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      }),
      signInWithPassword: vi.fn(),
      signInWithOtp: vi.fn(),
      verifyOtp: vi.fn(),
      signOut: vi.fn(),
    },
    rpc,
    channel: vi.fn(() => ({ on: vi.fn().mockReturnThis(), subscribe: vi.fn().mockReturnThis() })),
    removeChannel: vi.fn(async () => 'ok'),
    from: vi.fn(() => ({ select: vi.fn(() => query) })),
    storage: { from: vi.fn(() => ({
      getPublicUrl: (path: string) => ({ data: { publicUrl: 'https://storage.test/' + path } }),
      upload,
      remove: vi.fn(async () => ({ error: null })),
    })) },
  };
  deps.officeClient.mockReturnValue(client);
  deps.verified.mockResolvedValue(authorized && hasSession);
  deps.bridge.mockImplementation(async (action:string, fields:Record<string,unknown> = {}, files:Record<string,File|null> = {}) => {
    if (action === 'list-banners') return { banners: banners.map(b=>({...b})) };
    if (action === 'status') return { authorized:true,officeUid:'verified-user' };
    if (action === 'publish-banner') {
      if (options.rejectWrite) throw new Error('SQL rejected banner write');
      const changes = JSON.parse(String(fields.banner)) as Record<string,unknown>;
      if (conflictPending) {
        conflictPending = false;
        banners[0] = { ...banners[0], heading_en:'Latest saved headline', version:Number(banners[0].version)+1 };
        throw new Error('BANNER_VERSION_CONFLICT');
      }
      for (const device of ['desktop','mobile']) if (files[device]) {
        changes[device+'_image_path'] = 'banners/'+changes.id+'/'+device+'-00000000-0000-4000-8000-000000000001.png';
      }
      const targetIndex = Math.max(0, banners.findIndex(b => b.id === changes.id));
      const saved = { ...banners[targetIndex], ...changes, version: Number(banners[targetIndex].version) + 1 };
      if (!options.staleReadback) banners[targetIndex] = saved;
      return { banner: saved };
    }
    if (action === 'delete-banner') {
      const index = banners.findIndex(b=>b.id===fields.bannerId);
      if (index===-1) throw new Error('Banner not found');
      if (deleteConflictPending) {
        deleteConflictPending = false;
        banners[index] = { ...banners[index], heading_en:'Latest saved service headline', version:Number(banners[index].version)+1 };
        throw new Error('BANNER_VERSION_CONFLICT');
      }
      banners.splice(index,1);
      return { removed:fields.bannerId };
    }
    throw new Error('Unexpected Office CMS bridge action: '+action);
  });
  const publicQuery: Record<string, unknown> = {};
  publicQuery.eq = vi.fn(() => publicQuery);
  publicQuery.order = vi.fn(() => publicQuery);
  publicQuery.then = (onFulfilled: (value: unknown) => unknown) => Promise.resolve({
    data: options.stalePublicReadback ? [row()] : banners.filter(banner => banner.published),
    error: null,
  }).then(onFulfilled);
  const publicClient = {
    from: vi.fn(() => ({ select: vi.fn(() => publicQuery) })),
  };
  return { client, publicClient, rpc, upload, setSession(isActive: boolean) {
    sessionActive = isActive;
    deps.verified.mockResolvedValue(authorized && isActive);
    onAuthChange?.();
  } };
}

describe('verified TaxPay banner CMS', () => {
  beforeEach(() => {
    // Reset queued constructor responses as well as call counts: a failed
    // render must not leak a public viewer mock into the next CMS test.
    deps.createClient.mockReset();
    deps.officeClient.mockReset();
    deps.verified.mockReset();
    deps.bridge.mockReset();
    vi.mocked(verifyPublicImage).mockResolvedValue(undefined);
    vi.resetModules();
    vi.stubEnv('VITE_TAXPAY_CMS_SUPABASE_URL', 'https://cms.test.supabase.co');
    vi.stubEnv('VITE_TAXPAY_CMS_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test');
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });

  it('renders the published SQL banner list for Office preview without a second login', async () => {
    const { client } = makeClient(false);
    deps.createClient.mockReturnValue(client);
    const { ContentManagementPage } = await import('./ContentManagementPage');
    render(<ContentManagementPage />);
    expect(await screen.findByRole('button', { name: /Tax payments, without the confusion/ })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Banner list' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Site Logo' })).toBeInTheDocument();
    expect(screen.getByText(/You can edit and preview content here/)).toBeInTheDocument();
    expect(deps.createClient).toHaveBeenCalledWith(
      'https://cms.test.supabase.co', 'sb_publishable_test',
      expect.objectContaining({ auth: expect.objectContaining({
        persistSession: true, storageKey: 'nbr-office-taxpay-cms-session',
      }) }),
    );
    expect(client.from).toHaveBeenCalledWith('taxpay_site_banners');
    expect(screen.queryByText(/Sign out of Office and use/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sign in securely' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add banner' })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Edit banner' })).toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Edit banner' }));
    await user.click(screen.getByRole('button', { name: 'All sections' }));
    await user.clear(screen.getByLabelText('Desktop heading · English'));
    await user.type(screen.getByLabelText('Desktop heading · English'), 'Preview without publishing');
    expect(screen.getByRole('button', { name: 'Publish to TaxPay' })).toBeEnabled();
    expect(screen.getByText(/unpublished preview/i)).toBeInTheDocument();
    expect(deps.bridge).not.toHaveBeenCalledWith('publish-banner', expect.anything(), expect.anything());
  });

  it('does not request another login or lose the draft when the existing Office session lacks publishing access', async () => {
    const { client, rpc } = makeClient(false);
    deps.createClient.mockReturnValue(client);
    const { ContentManagementPage } = await import('./ContentManagementPage');
    const user = userEvent.setup();
    render(<ContentManagementPage />);
    await user.click(await screen.findByRole('button', { name: 'Edit banner' }));
    await user.click(screen.getByRole('button', { name: 'All sections' }));
    const heading = screen.getByLabelText('Desktop heading · English');
    await user.clear(heading);
    await user.type(heading, 'My cropped edits remain here');
    await user.click(screen.getByRole('button', { name: 'Publish to TaxPay' }));
    expect(await screen.findByText(/no verified TaxPay publishing access/)).toBeInTheDocument();
    expect(heading).toHaveValue('My cropped edits remain here');
    expect(screen.queryByRole('dialog', { name: /publishing/i })).not.toBeInTheDocument();
    expect(deps.bridge).not.toHaveBeenCalledWith('publish-banner', expect.anything(), expect.anything());
  });

  it('does not claim image verification when publishing banner text without uploaded images', async () => {
    const { client, publicClient, rpc } = makeClient(true);
    deps.createClient.mockReturnValueOnce(client).mockReturnValueOnce(publicClient);
    const { ContentManagementPage } = await import('./ContentManagementPage');
    const user = userEvent.setup();
    render(<ContentManagementPage />);
    await user.click(await screen.findByRole('button', { name: 'Edit banner' }));
    await user.click(screen.getByRole('button', { name: 'All sections' }));
    await user.clear(screen.getByLabelText('Desktop heading · English'));
    await user.type(screen.getByLabelText('Desktop heading · English'), 'Single-click verified banner');
    await user.click(screen.getByRole('button', { name: 'Publish to TaxPay' }));
    await waitFor(() => expect(deps.bridge).toHaveBeenCalledWith('publish-banner',
      expect.objectContaining({ banner: expect.stringContaining('Single-click verified banner') }),
      expect.any(Object))); 
    expect(await screen.findByText(/public TaxPay text verified\. Both image slots still use the approved artwork fallback/)).toBeInTheDocument();
    expect(screen.queryByText(/images verified/)).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: /publishing/i })).not.toBeInTheDocument();
  });

  it('uploads both cropped banner image slots and verifies their SQL and public paths', async () => {
    const { client, publicClient, rpc, upload } = makeClient(true);
    deps.createClient.mockReturnValueOnce(client).mockReturnValueOnce(publicClient);
    const { ContentManagementPage } = await import('./ContentManagementPage');
    const user = userEvent.setup();
    const { container } = render(<ContentManagementPage />);
    await user.click(await screen.findByRole('button', { name: 'Edit banner' }));
    await user.click(screen.getByRole('button', { name: 'All sections' }));
    for (const device of ['desktop', 'mobile']) {
      const input = container.querySelector(`.cms-upload--${device} input[type="file"]`) as HTMLInputElement | null;
      expect(input).not.toBeNull();
      await user.upload(input!, new File([new Uint8Array(256)], `${device}.png`, { type: 'image/png' }));
      await user.click(screen.getByRole('button', { name: 'Apply crop' }));
      expect(container.querySelector(`.cms-upload--${device}`)).toHaveTextContent('Cropped image ready');
    }
    await user.click(screen.getByRole('button', { name: 'Publish to TaxPay' }));
    await waitFor(() => expect(deps.bridge).toHaveBeenCalledWith('publish-banner',
      expect.objectContaining({ expectedVersion: 8,position:1 }),
      expect.objectContaining({ desktop:expect.any(File),mobile:expect.any(File) })));
    const paths = [
      'banners/intro/desktop-00000000-0000-4000-8000-000000000001.png',
      'banners/intro/mobile-00000000-0000-4000-8000-000000000001.png',
    ];
    expect(await screen.findByText(/Saved to SQL; public TaxPay text and desktop\/mobile images verified/)).toBeInTheDocument();
    for (const path of paths) {
      expect(vi.mocked(verifyPublicImage)).toHaveBeenCalledWith(publicClient, 'taxpay-banners', path);
    }
  });

  it('reports a missing banner image slot when only one image was uploaded', async () => {
    const { client, publicClient } = makeClient(true);
    deps.createClient.mockReturnValueOnce(client).mockReturnValueOnce(publicClient);
    const { ContentManagementPage } = await import('./ContentManagementPage');
    const user = userEvent.setup();
    const { container } = render(<ContentManagementPage />);
    await user.click(await screen.findByRole('button', { name: 'Edit banner' }));
    await user.click(screen.getByRole('button', { name: 'All sections' }));
    const input = container.querySelector('.cms-upload--desktop input[type=\"file\"]') as HTMLInputElement | null;
    expect(input).not.toBeNull();
    await user.upload(input!, new File([new Uint8Array(256)], 'desktop.png', { type: 'image/png' }));
    await user.click(screen.getByRole('button', { name: 'Apply crop' }));
    await user.click(screen.getByRole('button', { name: 'Publish to TaxPay' }));
    await waitFor(() => expect(deps.bridge).toHaveBeenCalledWith('publish-banner',
      expect.objectContaining({ expectedVersion: 8, position: 1 }),
      expect.objectContaining({ desktop: expect.any(File), mobile: null })));
    expect(await screen.findByText(/public TaxPay text and the uploaded image verified\. The other slot still uses the approved artwork fallback/)).toBeInTheDocument();
    expect(vi.mocked(verifyPublicImage)).toHaveBeenCalledTimes(1);
  });

  it('shows published data but does not expose write controls to a non-admin SQL session', async () => {
    const { client, rpc } = makeClient(false, true);
    deps.createClient.mockReturnValue(client);
    const { ContentManagementPage } = await import('./ContentManagementPage');
    render(<ContentManagementPage />);
    await screen.findByRole('button', { name: /Tax payments, without the confusion/ });
    await waitFor(() => expect(deps.verified).toHaveBeenCalled());
    expect(screen.getByRole('button', { name: 'Edit banner' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add banner' })).toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Edit banner' }));
    await user.click(screen.getByRole('button', { name: 'All sections' }));
    expect(screen.getByRole('button', { name: 'Publish to TaxPay' })).toBeEnabled();
    expect(deps.bridge).not.toHaveBeenCalledWith('publish-banner', expect.anything(), expect.anything());
  });

  it('preserves an unsaved banner draft and Cancel when an auth refresh reloads SQL rows', async () => {
    const { client, setSession } = makeClient(true);
    deps.createClient.mockReturnValue(client);
    const { ContentManagementPage } = await import('./ContentManagementPage');
    const user = userEvent.setup();
    render(<ContentManagementPage />);
    await user.click(await screen.findByRole('button', { name: 'Edit banner' }));
    await user.click(screen.getByRole('button', { name: 'All sections' }));
    const heading = screen.getByLabelText('Desktop heading · English');
    await user.clear(heading);
    await user.type(heading, 'Unsaved draft stays open');
    expect(heading).toHaveValue('Unsaved draft stays open');
    act(() => { setSession(false); });
    await waitFor(() => expect(screen.getByText(/Changes are published only when this Office session has existing publishing access/)).toBeInTheDocument());
    act(() => { setSession(true); });
    await waitFor(() => expect(screen.queryByText(/Changes are published only when this Office session has existing publishing access/)).not.toBeInTheDocument());
    expect(screen.getByLabelText('Desktop heading · English')).toHaveValue('Unsaved draft stays open');
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Publish to TaxPay' })).toBeVisible();
  });

  it('never reads banners on foreground bursts or elapsed time', async () => {
    const { client } = makeClient(true);
    deps.createClient.mockReturnValue(client);
    const { ContentManagementPage } = await import('./ContentManagementPage');
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    const now = vi.spyOn(Date, 'now');
    const start = Date.now();
    now.mockReturnValue(start);
    const view = render(<ContentManagementPage />);
    try {
      await screen.findByRole('button', { name: 'Edit banner' });
      const count = () => deps.bridge.mock.calls.filter(([action]) => action === 'list-banners').length;
      expect(count()).toBe(1);
      now.mockReturnValue(start + 24 * 60 * 60_000);
      await act(async () => {
        for (let i = 0; i < 200; i++) { window.dispatchEvent(new Event('focus')); window.dispatchEvent(new Event('online')); document.dispatchEvent(new Event('visibilitychange')); }
      });
      expect(count()).toBe(1);
      expect(client.channel).not.toHaveBeenCalled();
      view.unmount();
      now.mockReturnValue(start + 120_000);
      await act(async () => { window.dispatchEvent(new Event('focus')); });
      expect(count()).toBe(1);
    } finally { view.unmount(); visibility.mockRestore(); now.mockRestore(); }
  });

  it('locks canonical Intro category, publishing and deletion controls', async () => {
    const { client } = makeClient(true);
    deps.createClient.mockReturnValue(client);
    const { ContentManagementPage } = await import('./ContentManagementPage');
    const user = userEvent.setup();
    render(<ContentManagementPage />);
    await user.click(await screen.findByRole('button', { name: 'Edit banner' }));
    await user.click(screen.getByRole('button', { name: 'All sections' }));
    expect(screen.queryByRole('combobox', { name: 'Banner category' })).not.toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Publish banner' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Remove banner' })).not.toBeInTheDocument();
    expect(screen.getByText('Main banner (fixed)')).toBeInTheDocument();
  });


  it('does not claim successful publishing when SQL rejects a write', async () => {
    const { client, rpc } = makeClient(true, true, { rejectWrite: true });
    deps.createClient.mockReturnValue(client);
    const { ContentManagementPage } = await import('./ContentManagementPage');
    const user = userEvent.setup();
    render(<ContentManagementPage />);
    await user.click(await screen.findByRole('button', { name: 'Edit banner' }));
    await user.click(screen.getByRole('button', { name: 'All sections' }));
    await user.clear(screen.getByLabelText('Desktop heading · English'));
    await user.type(screen.getByLabelText('Desktop heading · English'), 'Rejected edit');
    await user.click(screen.getByRole('button', { name: 'Publish to TaxPay' }));
    await waitFor(() => expect(deps.bridge).toHaveBeenCalledWith('publish-banner',expect.anything(),expect.anything()));
    expect(await screen.findByText(/Save not completed: SQL rejected banner write/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeVisible();
    expect(screen.queryByText(/Saved to SQL\./)).not.toBeInTheDocument();
  });

  it('does not claim successful publishing when the returned SQL row is not persisted', async () => {
    const { client } = makeClient(true, true, { staleReadback: true });
    deps.createClient.mockReturnValue(client);
    const { ContentManagementPage } = await import('./ContentManagementPage');
    const user = userEvent.setup();
    render(<ContentManagementPage />);
    await user.click(await screen.findByRole('button', { name: 'Edit banner' }));
    await user.click(screen.getByRole('button', { name: 'All sections' }));
    await user.clear(screen.getByLabelText('Desktop heading · English'));
    await user.type(screen.getByLabelText('Desktop heading · English'), 'Stale read-back edit');
    await user.click(screen.getByRole('button', { name: 'Publish to TaxPay' }));
    expect(await screen.findByText(/SQL read-back did not match the published banner/)).toBeInTheDocument();
    expect(screen.queryByText(/Saved to SQL\./)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeVisible();
  });

  it('verifies an actual anonymous read-back rather than trusting the Office admin session', async () => {
    const { client, publicClient } = makeClient(true);
    deps.createClient.mockReturnValueOnce(client).mockReturnValueOnce(publicClient);
    const { ContentManagementPage } = await import('./ContentManagementPage');
    const user = userEvent.setup();
    render(<ContentManagementPage />);
    await user.click(await screen.findByRole('button', { name: 'Edit banner' }));
    await user.click(screen.getByRole('button', { name: 'All sections' }));
    await user.clear(screen.getByLabelText('Desktop heading · English'));
    await user.type(screen.getByLabelText('Desktop heading · English'), 'Publicly verified headline');
    await user.click(screen.getByRole('button', { name: 'Publish to TaxPay' }));
    expect(await screen.findByText(/public TaxPay text verified\. Both image slots still use the approved artwork fallback/)).toBeInTheDocument();
    expect(publicClient.from).toHaveBeenCalledWith('taxpay_site_banners');
    expect(deps.createClient).toHaveBeenCalledWith('https://cms.test.supabase.co', 'sb_publishable_test',
      expect.objectContaining({ auth: expect.objectContaining({ persistSession: false, autoRefreshToken: false }) }));
  });

  it('reports incomplete verification when Office sees a write but the anonymous TaxPay feed is stale', async () => {
    const { client, publicClient } = makeClient(true, true, { stalePublicReadback: true });
    deps.createClient.mockReturnValueOnce(client).mockReturnValueOnce(publicClient);
    const { ContentManagementPage } = await import('./ContentManagementPage');
    const user = userEvent.setup();
    render(<ContentManagementPage />);
    await user.click(await screen.findByRole('button', { name: 'Edit banner' }));
    await user.click(screen.getByRole('button', { name: 'All sections' }));
    await user.clear(screen.getByLabelText('Desktop heading · English'));
    await user.type(screen.getByLabelText('Desktop heading · English'), 'Unseen on public');
    await user.click(screen.getByRole('button', { name: 'Publish to TaxPay' }));
    expect(await screen.findByText(/Public TaxPay visibility does not match the committed SQL banner/)).toBeInTheDocument();
    expect(screen.queryByText(/public TaxPay text and images verified/)).not.toBeInTheDocument();
  });

  it('explains that public copy and payment actions stay fixed across artwork slides', async () => {
    const { client } = makeClient(true);
    deps.createClient.mockReturnValue(client);
    const { ContentManagementPage } = await import('./ContentManagementPage');
    render(<ContentManagementPage />);
    await screen.findByRole('button', { name: 'Edit banner' });
    expect(screen.getByText(/keeps the main banner’s heading, description and Pay Income Tax label, plus the Other Tax label, fixed/)).toBeInTheDocument();
  });

  it('reads approved v9 preview and commits edits through versioned server bridge', async () => {
    const { client, rpc } = makeClient(true);
    deps.createClient.mockReturnValue(client);
    const { ContentManagementPage } = await import('./ContentManagementPage');
    const user = userEvent.setup();
    render(<ContentManagementPage />);
    await screen.findByRole('button', { name: 'Edit banner' });
    expect(screen.getByAltText('desktop banner preview')).toHaveAttribute(
      'src', expect.stringContaining('taxpay-hero-intro-v9.webp'),
    );
    await user.click(screen.getByRole('button', { name: 'Edit banner' }));
    await user.click(screen.getByRole('button', { name: 'All sections' }));
    const heading = screen.getByLabelText('Desktop heading · English');
    await user.clear(heading);
    await user.type(heading, 'Updated fixed headline');
    await user.click(screen.getByRole('button', { name: 'Publish to TaxPay' }));
    await waitFor(() => expect(deps.bridge).toHaveBeenCalledWith('publish-banner',
      expect.objectContaining({ expectedVersion:8,position:1,banner:expect.stringContaining('Updated fixed headline') }),
      expect.anything()));
    expect(await screen.findByText(/Saved to SQL/)).toBeInTheDocument();
  });

  it('keeps the local edit and crop on a stale version, then deliberately reloads before publishing again', async () => {
    const { client, publicClient } = makeClient(true, true, { versionConflictOnce:true });
    deps.createClient.mockReturnValueOnce(client).mockReturnValueOnce(publicClient);
    const { ContentManagementPage } = await import('./ContentManagementPage');
    const user = userEvent.setup();
    const { container } = render(<ContentManagementPage />);
    await user.click(await screen.findByRole('button', { name:'Edit banner' }));
    await user.click(screen.getByRole('button', { name: 'All sections' }));
    const heading = screen.getByLabelText('Desktop heading · English');
    await user.clear(heading);
    await user.type(heading, 'My local change must remain');
    const input = container.querySelector('.cms-upload--desktop input[type="file"]') as HTMLInputElement;
    await user.upload(input, new File([new Uint8Array(256)], 'conflicted-crop.png', { type:'image/png' }));
    await user.click(screen.getByRole('button', { name:'Apply crop' }));

    await user.click(screen.getByRole('button', { name:'Publish to TaxPay' }));
    expect(await screen.findByText(/latest saved version is v9/i)).toBeInTheDocument();
    expect(heading).toHaveValue('My local change must remain');
    expect(container.querySelector('.cms-upload--desktop')).toHaveTextContent('Cropped image ready');
    expect(screen.getByRole('button', { name:'Refresh before publishing' })).toBeDisabled();
    expect(deps.bridge.mock.calls.filter(([action]) => action === 'publish-banner')).toHaveLength(1);

    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    await user.click(screen.getByRole('button', { name:'Refresh' }));
    await waitFor(() => expect(screen.getByRole('button', { name:'Edit banner' })).toBeEnabled());
    expect(container.querySelector('.cms-upload--desktop')).not.toHaveTextContent('Cropped image ready');
    await user.click(screen.getByRole('button', { name:'Edit banner' }));
    await user.click(screen.getByRole('button', { name: 'All sections' }));
    const reloadedHeading = screen.getByLabelText('Desktop heading · English');
    expect(reloadedHeading).toHaveValue('Latest saved headline');
    await user.clear(reloadedHeading);
    await user.type(reloadedHeading, 'Resubmitted after refresh');
    await user.click(screen.getByRole('button', { name:'Publish to TaxPay' }));
    expect(await screen.findByText(/Saved to SQL/)).toBeInTheDocument();
    const publishCalls = deps.bridge.mock.calls.filter(([action]) => action === 'publish-banner');
    expect(publishCalls).toHaveLength(2);
    expect(publishCalls[1][1]).toEqual(
      expect.objectContaining({ expectedVersion:9, banner:expect.stringContaining('Resubmitted after refresh') }),
    );
    confirm.mockRestore();
  });

  it('allows only one banner save when Publish is clicked repeatedly during authorization', async () => {
    const { client, publicClient } = makeClient(true);
    deps.createClient.mockReturnValueOnce(client).mockReturnValueOnce(publicClient);
    const { ContentManagementPage } = await import('./ContentManagementPage');
    const user = userEvent.setup();
    render(<ContentManagementPage />);
    await user.click(await screen.findByRole('button', { name:'Edit banner' }));
    await user.click(screen.getByRole('button', { name: 'All sections' }));
    await user.clear(screen.getByLabelText('Desktop heading · English'));
    await user.type(screen.getByLabelText('Desktop heading · English'), 'One guarded submission');
    let resolveAuthorization!: (allowed:boolean)=>void;
    const authorization = new Promise<boolean>(resolve => { resolveAuthorization = resolve; });
    deps.verified.mockReturnValue(authorization);

    await user.dblClick(screen.getByRole('button', { name:'Publish to TaxPay' }));
    expect(screen.getByRole('button', { name:'Publishing…' })).toBeDisabled();
    expect(deps.bridge.mock.calls.filter(([action]) => action === 'publish-banner')).toHaveLength(0);
    await act(async () => { resolveAuthorization(true); await authorization; });
    expect(await screen.findByText(/Saved to SQL/)).toBeInTheDocument();
    expect(deps.bridge.mock.calls.filter(([action]) => action === 'publish-banner')).toHaveLength(1);
  });

  it('does not delete a banner on a stale delete and requires refresh before further action', async () => {
    const { client } = makeClient(true, true, { extraBanner:true, deleteConflictOnce:true });
    deps.createClient.mockReturnValue(client);
    const { ContentManagementPage } = await import('./ContentManagementPage');
    const user = userEvent.setup();
    render(<ContentManagementPage />);
    await user.click(await screen.findByRole('button', { name:/Withholding tax banner/ }));
    await user.click(screen.getByRole('button', { name:'Edit banner' }));
    await user.click(screen.getByRole('button', { name: 'All sections' }));
    await user.click(screen.getByRole('button', { name:'Remove banner' }));
    await user.click(screen.getByRole('button', { name:'Delete banner' }));
    expect(await screen.findByText(/latest saved version is v5/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name:/Latest saved service headline/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name:'Remove banner' })).toBeDisabled();
    expect(deps.bridge.mock.calls.filter(([action]) => action === 'delete-banner')).toHaveLength(1);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    await user.click(screen.getByRole('button', { name:'Refresh' }));
    await waitFor(() => expect(screen.getByRole('button', { name:'Edit banner' })).toBeEnabled());
    await user.click(await screen.findByRole('button', { name:'Edit banner' }));
    await user.click(screen.getByRole('button', { name: 'All sections' }));
    expect(screen.getByLabelText('Desktop heading · English')).toHaveValue('Latest saved service headline');
    expect(deps.bridge.mock.calls.filter(([action]) => action === 'delete-banner')).toHaveLength(1);
    confirm.mockRestore();
  });

  it('keeps edits and cropped files when refreshing fails', async () => {
    const { client } = makeClient(true);
    deps.createClient.mockReturnValue(client);
    const { ContentManagementPage } = await import('./ContentManagementPage');
    const user = userEvent.setup();
    const { container } = render(<ContentManagementPage />);
    await user.click(await screen.findByRole('button', { name:'Edit banner' }));
    await user.click(screen.getByRole('button', { name: 'All sections' }));
    const heading = screen.getByLabelText('Desktop heading · English');
    await user.clear(heading);
    await user.type(heading, 'Keep this while refresh fails');
    const input = container.querySelector('.cms-upload--desktop input[type="file"]') as HTMLInputElement;
    await user.upload(input, new File([new Uint8Array(256)], 'preserve-crop.png', { type:'image/png' }));
    await user.click(screen.getByRole('button', { name:'Apply crop' }));

    const bridge = deps.bridge.getMockImplementation();
    if (!bridge) throw new Error('Expected banner bridge mock');
    let failNextList = true;
    deps.bridge.mockImplementation(async (action:string, fields:Record<string,unknown> = {}, files:Record<string,File|null> = {}) => {
      if (failNextList && action === 'list-banners') {
        failNextList = false;
        throw new Error('Banner read-back unavailable');
      }
      return bridge(action, fields, files);
    });
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    await user.click(screen.getByRole('button', { name:'Refresh' }));
    expect(await screen.findByText(/Refresh not completed.*Banner read-back unavailable/)).toBeInTheDocument();
    expect(heading).toHaveValue('Keep this while refresh fails');
    expect(container.querySelector('.cms-upload--desktop')).toHaveTextContent('Cropped image ready');
    expect(screen.getByRole('button', { name:'Publish to TaxPay' })).toBeEnabled();
    confirm.mockRestore();
  });

  it('previews the cropped artwork with generated colors before a single Office publish', async () => {
    const { client, publicClient } = makeClient(true);
    deps.createClient.mockReturnValueOnce(client).mockReturnValueOnce(publicClient);
    const { ContentManagementPage } = await import('./ContentManagementPage');
    const user = userEvent.setup();
    const { container } = render(<ContentManagementPage />);
    await user.click(await screen.findByRole('button', { name: 'Edit banner' }));
    await user.click(screen.getByRole('button', { name: 'All sections' }));
    const input = container.querySelector('.cms-upload--desktop input[type="file"]') as HTMLInputElement;
    await user.upload(input, new File([new Uint8Array(256)], 'new-banner.png', { type: 'image/png' }));
    await user.click(screen.getByRole('button', { name: 'Apply crop' }));
    expect(screen.queryByRole('dialog', { name: /Full banner preview/ })).not.toBeInTheDocument();
    const inlinePreview = document.querySelector('.cms-integrated-preview .cms-theme-preview')!;
    expect(inlinePreview).toHaveAccessibleName(
      'Unpublished desktop banner preview. Pay and Manage Your Taxes Digitally. Choose a tax payment. Actions shown: Pay Income Tax; Other Tax.',
    );

    await user.click(screen.getByRole('button', { name: 'Full banner preview' }));
    const dialog = await screen.findByRole('dialog', { name: /Full banner preview/ });
    const preview = dialog.querySelector('.cms-theme-preview')!;
    expect(preview).toHaveAccessibleName(
      'Unpublished desktop banner preview. Pay and Manage Your Taxes Digitally. Choose a tax payment. Actions shown: Pay Income Tax; Other Tax.',
    );
    expect(preview.querySelector('.cms-theme-preview__actions')).toHaveAttribute('aria-hidden', 'true');
    expect(preview.querySelector('.cms-theme-preview__media')).toHaveAttribute('aria-hidden', 'true');
    expect(preview.querySelector('button, a, input, select, textarea, [tabindex]')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'বাংলা' }));
    expect(preview).toHaveAccessibleName(
      'Unpublished desktop banner preview. ডিজিটালভাবে কর পরিশোধ ও পরিচালনা করুন। কর পরিশোধ করুন। Actions shown: আয়কর পরিশোধ করুন; অন্যান্য কর.',
    );
    await user.click(screen.getByRole('button', { name: 'Mobile' }));
    expect(dialog.querySelector('.cms-theme-preview__copy h3')).toHaveTextContent('কর দিন');
    expect(preview).toHaveAccessibleName(
      'Unpublished mobile banner preview. কর দিন। কর পরিশোধ করুন। Actions shown: আয়কর পরিশোধ করুন; অন্যান্য কর.',
    );
    await user.click(screen.getByRole('button', { name: 'English' }));
    expect(preview).toHaveAccessibleName(
      'Unpublished mobile banner preview. Pay tax. Choose and pay. Actions shown: Pay Income Tax; Other Tax.',
    );
    await user.click(screen.getByRole('button', { name: 'Return to editor' }));
    await user.click(screen.getByRole('button', { name: 'Advanced colors' }));
    expect(screen.getByLabelText('Light background color')).toHaveValue('#eaf2ff');
    expect(screen.getByLabelText('Dark heading color')).toHaveValue('#1e4484');
    expect(deps.bridge).not.toHaveBeenCalledWith('publish-banner',expect.anything(),expect.anything());
    await user.click(screen.getByRole('button', { name: 'Publish to TaxPay' }));
    await waitFor(() => expect(deps.bridge).toHaveBeenCalledWith('publish-banner',
      expect.objectContaining({ banner: expect.stringContaining('"background_color":"#EAF2FF"') }),
      expect.objectContaining({ desktop:expect.any(File) })));
    expect(await screen.findByText(/Published colors verified in SQL/)).toBeInTheDocument();
  });


  it('applies saved fixed-left preview content to all five banner assets in both languages and device layouts', () => {
    const palettes = [
      { background_color:'#EAF2FF', heading_color:'#172033', body_color:'#5F6B7A', outline_color:'#2C5EAD' },
      { background_color:'#F1F6FA', heading_color:'#234868', body_color:'#375977', outline_color:'#265D79' },
      { background_color:'#FFF6EC', heading_color:'#80420D', body_color:'#765334', outline_color:'#A65B19' },
      { background_color:'#F6F1FC', heading_color:'#4E327B', body_color:'#5A4673', outline_color:'#6D4BA8' },
      { background_color:'#ECF8FC', heading_color:'#07516B', body_color:'#316078', outline_color:'#0C6D8D' },
    ];
    const slides = [
      { ...row(), id:'intro', service_code:null },
      { ...row(), id:'return', service_code:'TAX_WITH_RETURN' },
      { ...row(), id:'advance', service_code:'ADVANCE_TAX' },
      { ...row(), id:'source', service_code:'SOURCE_TAX_DEPOSIT' },
      { ...row(), id:'travel', service_code:'TRAVEL_TAX', action_en:'Pay Travel Tax', action_bn:'ভ্রমণ কর পরিশোধ' },
    ].map((banner, index) => ({ ...banner, ...palettes[index] }));

    for (const banner of slides) {
      for (const device of ['desktop', 'mobile'] as const) {
        for (const language of ['en', 'bn'] as const) {
          const mobile = device === 'mobile';
          const bn = language === 'bn';
          const title = mobile ? (bn ? 'কর দিন' : 'Pay tax') : (bn ? 'ডিজিটালভাবে কর পরিশোধ ও পরিচালনা করুন' : 'Pay and Manage Your Taxes Digitally');
          const body = mobile
            ? (bn ? banner.mobile_description_bn : banner.mobile_description_en)
            : (bn ? banner.description_bn : banner.description_en);
          const ending = bn
            ? (/[.!?।]$/u.test(title) ? '' : '।')
            : (/[.!?]$/.test(title) ? '' : '.');
          const fixedCopy = row();
          const action = bn ? 'আয়কর পরিশোধ করুন' : 'Pay Income Tax';
          const otherAction = bn ? 'অন্যান্য কর' : 'Other Tax';
          const imageSrc = '/published/' + banner.id + '-' + device + '.webp';
          const { container, unmount } = render(<BannerFullPreview banner={banner}
            imageSrc={imageSrc} device={device} language={language}
            fixedCopy={fixedCopy} />);
          const preview = screen.getByRole('img');
          expect(preview).toHaveAttribute('data-fixed-left', 'true');
          expect(preview).toHaveAttribute('data-preview-palette', 'image');
          if (banner.service_code) expect(preview).toHaveAttribute('data-payment-service', banner.service_code);
          else expect(preview).not.toHaveAttribute('data-payment-service');
          expect(preview).toHaveAccessibleName(
            'Unpublished ' + device + ' banner preview. ' + title + ending + ' ' + body +
              ' Actions shown: ' + action + '; ' + otherAction + '.',
          );
          expect(preview.getAttribute('style')).toContain('--preview-bg: ' + banner.background_color);
          expect(preview.getAttribute('style')).toContain('--preview-heading: ' + banner.heading_color);
          expect(preview.getAttribute('style')).toContain('--preview-body: ' + banner.body_color);
          expect(preview.getAttribute('style')).toContain('--preview-outline: ' + banner.outline_color);
          expect(container.querySelector('.cms-theme-preview__media img')).toHaveAttribute('src', imageSrc);
          expect(container.querySelector('.cms-theme-preview__actions')).toHaveAttribute('aria-hidden', 'true');
          expect(container.querySelector('.cms-theme-preview__media')).toHaveAttribute('aria-hidden', 'true');
          expect(container.querySelector('button, a, input, select, textarea, [tabindex]')).toBeNull();
          unmount();
        }
      }
    }
  });

  it('keeps the published intro copy and two tax actions on a service artwork preview', async () => {
    const { client, publicClient } = makeClient(false, false, { extraBanner:true });
    deps.createClient.mockReturnValueOnce(client).mockReturnValueOnce(publicClient);
    const { ContentManagementPage } = await import('./ContentManagementPage');
    const user = userEvent.setup();
    render(<ContentManagementPage />);
    await user.click(await screen.findByRole('button', { name:/Withholding tax banner/ }));
    await user.click(screen.getByRole('button', { name:'Full banner preview' }));
    const dialog=await screen.findByRole('dialog', { name:/Full banner preview/ });
    const preview=dialog.querySelector('.cms-theme-preview')!;
    expect(preview).toHaveAttribute('data-payment-service','SOURCE_TAX');
    expect(preview).toHaveAttribute('data-fixed-left','true');
    expect(dialog.querySelector('.cms-theme-preview__copy h3')).toHaveTextContent('Pay and Manage Your Taxes Digitally');
    expect(dialog.querySelector('.cms-theme-preview__copy h3')).not.toHaveTextContent('Withholding tax banner');
    expect(dialog.querySelectorAll('.cms-theme-preview__actions span')).toHaveLength(2);
    expect(dialog.querySelector('.cms-theme-preview__primary')).toHaveTextContent('Pay Income Tax');
    expect(dialog.querySelector('.cms-theme-preview__outline')).toHaveTextContent('Other Tax');
    expect(preview.querySelector('.cms-theme-preview__gift')).toBeNull();
    expect(preview.querySelector('.cms-theme-preview__slogan')).toBeNull();
  });

  it('keeps a non-publisher preview as a local draft and does not call the publish bridge', async () => {
    const { client } = makeClient(false);
    deps.createClient.mockReturnValue(client);
    const { ContentManagementPage } = await import('./ContentManagementPage');
    const user = userEvent.setup();
    render(<ContentManagementPage />);
    await user.click(await screen.findByRole('button', { name:'Edit banner' }));
    await user.click(screen.getByRole('button', { name: 'All sections' }));
    const headline = screen.getByLabelText('Desktop heading · English');
    await user.clear(headline);
    await user.type(headline, 'Local preview only');
    await user.click(screen.getByRole('button', { name:'Full banner preview' }));
    const preview=await screen.findByRole('dialog', { name:/Full banner preview/ });
    expect(preview.querySelector('.cms-theme-preview__copy h3')).toHaveTextContent('Local preview only');
    await user.click(screen.getByRole('button', { name:'Return to editor' }));
    await user.click(screen.getByRole('button', { name:'Publish to TaxPay' }));
    expect(await screen.findByText(/Not published: this Office session has no verified TaxPay publishing access/)).toBeInTheDocument();
    expect(headline).toHaveValue('Local preview only');
    expect(deps.bridge.mock.calls.filter(([action])=>action==='publish-banner')).toHaveLength(0);
  });

  it('cancels the unpublished full preview and restores the saved fixed-left content without a write', async () => {
    const { client } = makeClient(true);
    deps.createClient.mockReturnValue(client);
    const { ContentManagementPage } = await import('./ContentManagementPage');
    const user = userEvent.setup();
    render(<ContentManagementPage />);
    await user.click(await screen.findByRole('button', { name:'Edit banner' }));
    await user.click(screen.getByRole('button', { name: 'All sections' }));
    const heading=screen.getByLabelText('Desktop heading · English');
    await user.clear(heading);
    await user.type(heading,'Temporary headline not for publishing');
    await user.click(screen.getByRole('button',{name:'Full banner preview'}));
    const unpublished=await screen.findByRole('dialog',{name:/Full banner preview/});
    expect(unpublished.querySelector('.cms-theme-preview__copy h3'))
      .toHaveTextContent('Temporary headline not for publishing');
    await user.click(screen.getByRole('button',{name:'Return to editor'}));
    await user.click(screen.getByRole('button',{name:'Cancel'}));
    await user.click(screen.getByRole('button',{name:'Full banner preview'}));
    const restored=await screen.findByRole('dialog',{name:/Full banner preview/});
    expect(restored.querySelector('.cms-theme-preview__copy h3'))
      .toHaveTextContent('Pay and Manage Your Taxes Digitally');
    expect(restored.querySelector('.cms-theme-preview__copy h3'))
      .not.toHaveTextContent('Temporary headline not for publishing');
    expect(restored.querySelectorAll('.cms-theme-preview__actions span')).toHaveLength(2);
    expect(deps.bridge.mock.calls.filter(([action])=>action==='publish-banner')).toHaveLength(0);
  });

  it('supports ARIA tabpanel semantics and arrow-key tab switching between Banner and Site Logo', async () => {
    const { client } = makeClient(true);
    const baseFrom = client.from;
    client.from = vi.fn((table: string) => {
      if (table === 'taxpay_site_logo') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              single: vi.fn(async () => ({
                data: { id: 'primary', image_path: null, image_width: null, image_height: null, version: 9, updated_at: '2026-10-29T00:00:00Z' },
                error: null,
              })),
            })),
          })),
        } as unknown as ReturnType<typeof baseFrom>;
      }
      return baseFrom();
    }) as typeof client.from;
    deps.createClient.mockReturnValue(client);
    const { ContentManagementPage } = await import('./ContentManagementPage');
    const user = userEvent.setup();
    render(<ContentManagementPage />);
    const bannerTab = await screen.findByRole('tab', { name: 'Banner' });
    const logoTab = screen.getByRole('tab', { name: 'Site Logo' });
    expect(bannerTab).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', bannerTab.id);

    bannerTab.focus();
    await user.keyboard('{ArrowRight}');
    expect(logoTab).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', logoTab.id);
    expect(await screen.findByRole('heading', { name: 'Public footer' })).toBeInTheDocument();

    await user.keyboard('{ArrowLeft}');
    expect(bannerTab).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('region', { name: 'Banner list' })).toBeInTheDocument();
  });

  it('shows retry UI when initial banner load fails and empty state when zero banners exist', async () => {
    const { client } = makeClient(true);
    let phase: 'fail' | 'empty' = 'fail';
    client.from = vi.fn(() => ({
      select: vi.fn(() => {
        const q: Record<string, unknown> = {};
        q.order = vi.fn(() => q);
        q.eq = vi.fn(() => q);
        q.then = (onFulfilled: (v: unknown) => unknown) => Promise.resolve(
          phase === 'fail' ? { data: null, error: new Error('Network unavailable') } : { data: [], error: null },
        ).then(onFulfilled);
        return q;
      }),
    }));
    deps.createClient.mockReturnValue(client);
    const baseBridge = deps.bridge.getMockImplementation()!;
    deps.bridge.mockImplementation(async (action: string, fields?: Record<string, unknown>, files?: Record<string, File | null>) => {
      if (action === 'list-banners') {
        if (phase === 'fail') throw new Error('Network unavailable');
        return { banners: [] };
      }
      return baseBridge(action, fields, files);
    });
    const { ContentManagementPage } = await import('./ContentManagementPage');
    const user = userEvent.setup();
    render(<ContentManagementPage />);
    expect(await screen.findByText('Could not load TaxPay banners.')).toBeInTheDocument();
    phase = 'empty';
    await user.click(screen.getAllByRole('button', { name: 'Retry' })[0]);
    expect(await screen.findByText('No banners available yet.')).toBeInTheDocument();
    expect(screen.getByText('Select a banner or add a new banner to begin.')).toBeInTheDocument();
  });

  it('groups fields, tags Bangla inputs, shows inline required validation, dirty state, manual hex inputs, and safe blue action', async () => {
    const { client } = makeClient(true);
    deps.createClient.mockReturnValue(client);
    const { ContentManagementPage } = await import('./ContentManagementPage');
    const user = userEvent.setup();
    render(<ContentManagementPage />);
    await screen.findByRole('button', { name: 'Edit banner' });
    await user.click(screen.getByRole('button', { name: 'All sections' }));
    expect(screen.getByRole('heading', { name: 'Desktop content' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Mobile content' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Button label' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Edit banner' }));
    await user.click(screen.getByRole('button', { name: 'All sections' }));
    expect(screen.queryByText('Unsaved changes')).not.toBeInTheDocument();

    const headingEn = screen.getByLabelText('Desktop heading · English');
    const headingBn = screen.getByLabelText('Desktop heading · বাংলা');
    expect(headingEn).toHaveAttribute('lang', 'en');
    expect(headingBn).toHaveAttribute('lang', 'bn');

    await user.clear(headingEn);
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Publish to TaxPay' }));
    expect(await screen.findByText('This field is required.')).toBeInTheDocument();
    expect(headingEn).toHaveAttribute('aria-invalid', 'true');

    await user.click(screen.getByRole('button', { name: 'Use safe blue colors' }));
    await user.click(screen.getByRole('button', { name: 'Advanced colors' }));
    const hexInput = screen.getByLabelText('Light background hex');
    expect(hexInput).toHaveValue('#EAF2FF');
    await user.clear(hexInput);
    await user.type(hexInput, '#f0f7ff');
    expect(hexInput).toHaveValue('#F0F7FF');

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByText('Unsaved changes')).not.toBeInTheDocument();
  });

  it('exposes Match colors to current image when only mobile artwork is saved', async () => {
    const { client } = makeClient(false);
    const baseFrom = client.from;
    client.from = vi.fn(() => ({
      select: vi.fn(() => {
        const q: Record<string, unknown> = {};
        q.order = vi.fn(() => q);
        q.then = (onFulfilled: (v: unknown) => unknown) => Promise.resolve({
          data: [{ ...row(), desktop_image_path: null, mobile_image_path: 'banners/intro/mobile.png' }],
          error: null,
        }).then(onFulfilled);
        return q;
      }),
    }));
    expect(baseFrom).toBeDefined();
    deps.createClient.mockReturnValue(client);
    const { ContentManagementPage } = await import('./ContentManagementPage');
    const user = userEvent.setup();
    render(<ContentManagementPage />);
    await user.click(await screen.findByRole('button', { name: 'Edit banner' }));
    await user.click(screen.getByRole('button', { name: 'All sections' }));
    expect(screen.getByRole('button', { name: 'Match colors to current image' })).toBeEnabled();
  });

  it('supports adding a new draft banner with Cancel and deleting an eligible service banner after confirmation', async () => {
    const { client, publicClient } = makeClient(true, true, { extraBanner: true });
    publicClient.from = vi.fn(() => ({
      select: vi.fn(() => {
        const q: Record<string, unknown> = {};
        q.eq = vi.fn(() => q);
        q.order = vi.fn(() => q);
        q.maybeSingle = vi.fn(async () => ({ data: null, error: null }));
        return q;
      }),
    }));
    deps.createClient.mockReturnValueOnce(client).mockReturnValueOnce(publicClient);
    const { ContentManagementPage } = await import('./ContentManagementPage');
    const user = userEvent.setup();
    render(<ContentManagementPage />);

    await user.click(await screen.findByRole('button', { name: 'Add banner' }));
    expect(screen.getByRole('heading', { name: 'New Banner' })).toBeInTheDocument();
    expect(screen.getByText('Draft')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('heading', { name: 'New Banner' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Withholding tax banner/ }));
    await user.click(screen.getByRole('button', { name: 'Edit banner' }));
    await user.click(screen.getByRole('button', { name: 'All sections' }));
    await user.selectOptions(screen.getByLabelText('Banner category'), 'TRAVEL_TAX');
    expect(screen.getByLabelText('Banner category')).toHaveValue('TRAVEL_TAX');
    await user.selectOptions(screen.getByLabelText('Display order'), '1');
    expect(screen.getByLabelText('Display order')).toHaveValue('1');
    const publishSwitch = screen.getByRole('switch', { name: 'Publish banner' });
    expect(publishSwitch).toBeEnabled();
    await user.click(publishSwitch);
    expect(publishSwitch).toHaveAttribute('aria-checked', 'true');
    await user.click(publishSwitch);
    expect(publishSwitch).toHaveAttribute('aria-checked', 'false');

    await user.click(screen.getByRole('button', { name: 'Remove banner' }));
    await user.click(screen.getByRole('button', { name: 'Delete banner' }));
    expect(await screen.findByText('Banner deletion verified in Office SQL and public TaxPay.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Withholding tax banner/ })).not.toBeInTheDocument();
  });

  it('preserves unsaved edits and cropped images across tab switches and crop dialog cancellation', async () => {
    const { client } = makeClient(true);
    const baseFrom = client.from;
    client.from = vi.fn((table: string) => {
      if (table === 'taxpay_site_logo') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              single: vi.fn(async () => ({
                data: { id: 'primary', image_path: null, image_width: null, image_height: null, version: 9, updated_at: '2026-10-29T00:00:00Z' },
                error: null,
              })),
            })),
          })),
        } as unknown as ReturnType<typeof baseFrom>;
      }
      return baseFrom();
    }) as typeof client.from;
    deps.createClient.mockReturnValue(client);
    const { ContentManagementPage } = await import('./ContentManagementPage');
    const user = userEvent.setup();
    const { container } = render(<ContentManagementPage />);
    await user.click(await screen.findByRole('button', { name: 'Edit banner' }));
    await user.click(screen.getByRole('button', { name: 'All sections' }));

    const heading = screen.getByLabelText('Desktop heading · English');
    await user.clear(heading);
    await user.type(heading, 'Kept across tab switches');

    const input = container.querySelector('.cms-upload--desktop input[type="file"]') as HTMLInputElement;
    await user.upload(input, new File([new Uint8Array(256)], 'kept.png', { type: 'image/png' }));
    await user.click(screen.getByRole('button', { name: 'Apply crop' }));
    expect(container.querySelector('.cms-upload--desktop')).toHaveTextContent('Cropped image ready');

    await user.upload(input, new File([new Uint8Array(256)], 'cancelled-replacement.png', { type: 'image/png' }));
    await user.click(screen.getByRole('button', { name: 'Cancel crop' }));
    expect(container.querySelector('.cms-upload--desktop')).toHaveTextContent('Cropped image ready');
    expect(screen.getByLabelText('Desktop heading · English')).toHaveValue('Kept across tab switches');

    await user.click(screen.getByRole('tab', { name: 'Site Logo' }));
    expect(await screen.findByRole('heading', { name: 'Public footer' })).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Banner' }));

    expect(screen.getByLabelText('Desktop heading · English')).toHaveValue('Kept across tab switches');
    expect(container.querySelector('.cms-upload--desktop')).toHaveTextContent('Cropped image ready');
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument();
  });

  it('focuses first invalid input, renders Bengali Unicode code-point counts, triggers no network calls in preview, and classifies warning vs error vs success tones accurately', async () => {
    const { client, publicClient } = makeClient(true, true, { stalePublicReadback: true });
    deps.createClient.mockReturnValueOnce(client).mockReturnValueOnce(publicClient);
    const { ContentManagementPage } = await import('./ContentManagementPage');
    const user = userEvent.setup();
    render(<ContentManagementPage />);

    await user.click(await screen.findByRole('button', { name: 'Edit banner' }));
    await user.click(screen.getByRole('button', { name: 'All sections' }));
    const headingEn = screen.getByLabelText('Desktop heading · English');
    await user.clear(headingEn);
    await user.click(screen.getByRole('button', { name: 'Publish to TaxPay' }));
    expect(headingEn).toHaveFocus();
    const validationMsg = await screen.findByText('Complete English and Bangla fields within the mobile character limits.');
    expect(validationMsg).toHaveClass('cms-message--error');
    expect(validationMsg).toHaveAttribute('role', 'alert');

    await user.type(headingEn, 'Restored valid English heading');
    const mobileHeadingBn = screen.getByLabelText('Mobile heading · বাংলা');
    await user.clear(mobileHeadingBn);
    await user.type(mobileHeadingBn, 'বাংলায় কর পরিশোধ');
    expect(screen.getByText(`${Array.from('বাংলায় কর পরিশোধ').length}/24 characters`)).toBeInTheDocument();
    expect(screen.getByText('16/24 characters')).toBeInTheDocument();

    const bridgeCallsBeforePreview = deps.bridge.mock.calls.length;
    await user.click(screen.getByRole('button', { name: 'Full banner preview' }));
    await user.click(screen.getByRole('button', { name: 'Mobile' }));
    await user.click(screen.getByRole('button', { name: 'বাংলা' }));
    await user.click(screen.getByRole('button', { name: 'Return to editor' }));
    expect(deps.bridge.mock.calls.length).toBe(bridgeCallsBeforePreview);
    expect(publicClient.from).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Publish to TaxPay' }));
    const partialWarning = await screen.findByText(/Saved in SQL, public verification incomplete:/);
    expect(partialWarning).toHaveClass('cms-message--warning');
    expect(partialWarning).toHaveAttribute('role', 'status');
    expect(partialWarning).not.toHaveClass('cms-message--success');
  });

  it('marks selected banner with aria-current, focuses invalid palette hex input on submit, and triggers zero extra CMS calls while editing or adjusting palette', async () => {
    const { client } = makeClient(true, true, { extraBanner: true });
    deps.createClient.mockReturnValue(client);
    const { ContentManagementPage } = await import('./ContentManagementPage');
    const user = userEvent.setup();
    render(<ContentManagementPage />);

    const introBtn = await screen.findByRole('button', { name: /Tax payments, without the confusion/ });
    const serviceBtn = screen.getByRole('button', { name: /Withholding tax banner/ });
    expect(introBtn).toHaveAttribute('aria-current', 'true');
    expect(serviceBtn).not.toHaveAttribute('aria-current');

    await user.click(serviceBtn);
    expect(serviceBtn).toHaveAttribute('aria-current', 'true');
    expect(introBtn).not.toHaveAttribute('aria-current');

    const bridgeCallsBeforeEdit = deps.bridge.mock.calls.length;
    await user.click(screen.getByRole('button', { name: 'Edit banner' }));
    await user.click(screen.getByRole('button', { name: 'All sections' }));
    await user.click(screen.getByRole('button', { name: 'Use safe blue colors' }));
    await user.click(screen.getByRole('button', { name: 'Advanced colors' }));
    const hexInput = screen.getByLabelText('Light background hex');
    await user.clear(hexInput);
    await user.type(hexInput, '#123');
    expect(deps.bridge.mock.calls.length).toBe(bridgeCallsBeforeEdit);

    // Collapse Advanced colors to verify save validation automatically re-opens and focuses invalid hex
    await user.click(screen.getByRole('button', { name: 'Hide advanced colors' }));
    expect(hexInput).not.toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Save as unpublished' }));
    expect(hexInput).toBeVisible();
    expect(hexInput).toHaveFocus();
    expect(await screen.findByText(/^Not published: All four banner colors must be valid six-digit hex values/)).toHaveClass('cms-message--error');
    expect(deps.bridge.mock.calls.length).toBe(bridgeCallsBeforeEdit);
  });

  it('preserves an unpublished banner draft and cropped image when auth drops and omits unpublished rows from public reads', async () => {
    const { client, setSession } = makeClient(true, true, { extraBanner: true });
    client.from = vi.fn(() => {
      const q: Record<string, unknown> = {};
      q.order = vi.fn(() => q);
      q.eq = vi.fn(() => q);
      // Public signed-out query returns ONLY published rows (omits service-1)
      q.then = (onFulfilled: (v: unknown) => unknown) => Promise.resolve({
        data: [row()],
        error: null,
      }).then(onFulfilled);
      return { select: vi.fn(() => q) };
    });
    deps.createClient.mockReturnValue(client);
    const { ContentManagementPage } = await import('./ContentManagementPage');
    const user = userEvent.setup();
    const { container } = render(<ContentManagementPage />);

    await user.click(await screen.findByRole('button', { name: /Withholding tax banner/ }));
    await user.click(screen.getByRole('button', { name: 'Edit banner' }));
    await user.click(screen.getByRole('button', { name: 'All sections' }));
    await user.click(screen.getByRole('button', { name: 'Service-specific stored text' }));
    const heading = screen.getByLabelText('Desktop heading · English');
    await user.clear(heading);
    await user.type(heading, 'Unpublished draft survives sign-out');

    const input = container.querySelector('.cms-upload--desktop input[type="file"]') as HTMLInputElement;
    await user.upload(input, new File([new Uint8Array(128)], 'unpublished-crop.png', { type: 'image/png' }));
    await user.click(screen.getByRole('button', { name: 'Apply crop' }));
    expect(container.querySelector('.cms-upload--desktop')).toHaveTextContent('Cropped image ready');

    // Drop auth session: public list omits service-1, yet editor MUST retain selection & draft
    act(() => { setSession(false); });
    await waitFor(() => expect(screen.getByText(/Changes are published only when this Office session has existing publishing access/)).toBeInTheDocument());
    expect(screen.getByLabelText('Desktop heading · English')).toHaveValue('Unpublished draft survives sign-out');
    expect(container.querySelector('.cms-upload--desktop')).toHaveTextContent('Cropped image ready');

    act(() => { setSession(true); });
    await waitFor(() => expect(screen.queryByText(/Changes are published only when this Office session has existing publishing access/)).not.toBeInTheDocument());
    expect(screen.getByLabelText('Desktop heading · English')).toHaveValue('Unpublished draft survives sign-out');
  });

  it('opens a focused artwork workspace and reveals the invalid section when publishing', async () => {
    const { client } = makeClient(true);
    deps.createClient.mockReturnValue(client);
    const { ContentManagementPage } = await import('./ContentManagementPage');
    const user = userEvent.setup();
    render(<ContentManagementPage />);
    await screen.findByRole('button', { name: 'Edit banner' });
    expect(screen.getByRole('button', { name: 'Artwork' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('heading', { name: 'Banner preview' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Edit banner' }));
    await user.click(screen.getByRole('button', { name: 'Content' }));
    const heading = screen.getByLabelText('Desktop heading · English');
    await user.clear(heading);
    await user.click(screen.getByRole('button', { name: 'Artwork' }));
    await user.click(screen.getByRole('button', { name: 'Publish to TaxPay' }));
    expect(screen.getByRole('button', { name: 'Content' })).toHaveAttribute('aria-pressed', 'true');
    expect(heading).toHaveFocus();
    expect(heading).toHaveAttribute('aria-invalid', 'true');
  });

  it('supports integrated desktop/tablet/mobile and carousel previews, section switching draft preservation, and Desktop fallback labeling', async () => {
    const { client } = makeClient(true, true, { extraBanner: true });
    deps.createClient.mockReturnValue(client);
    const { ContentManagementPage } = await import('./ContentManagementPage');
    const user = userEvent.setup();
    const { container } = render(<ContentManagementPage />);

    await screen.findByRole('button', { name: 'Edit banner' });
    // Toggle Tablet in integrated inline preview
    await user.click(screen.getByRole('button', { name: 'Tablet' }));
    expect(document.querySelector('.cms-integrated-preview .cms-theme-preview--tablet')).toBeInTheDocument();

    // Published carousel excludes unpublished extraBanner, showing only the 1 published banner
    expect(screen.getByRole('button', { name: /Published carousel \(1\)/ })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Published carousel \(1\)/ }));
    expect(screen.queryByRole('button', { name: 'Next banner slide' })).not.toBeInTheDocument();

    // Editing an unpublished banner and toggling visibility shows both slides in Pending carousel
    await user.click(screen.getByRole('button', { name: /Withholding tax banner/ }));
    await user.click(screen.getByRole('button', { name: 'Edit banner' }));
    await user.click(screen.getByRole('switch', { name: 'Publish banner' }));
    await user.click(screen.getByRole('button', { name: /Pending carousel \(2\)/ }));
    expect(screen.getByRole('button', { name: 'Next banner slide' })).toBeInTheDocument();
    await user.click(screen.getByRole('switch', { name: 'Publish banner' }));
    await user.click(screen.getByRole('button', { name: 'Selected' }));
    await user.click(screen.getByRole('button', { name: /Tax payments, without the confusion/ }));
    await user.click(screen.getByRole('button', { name: 'Edit banner' }));
    await user.click(screen.getByRole('button', { name: 'All sections' }));
    const heading = screen.getByLabelText('Desktop heading · English');
    await user.clear(heading);
    await user.type(heading, 'Preserved across section switch');

    const input = container.querySelector('.cms-upload--desktop input[type="file"]') as HTMLInputElement;
    await user.upload(input, new File([new Uint8Array(128)], 'desk-only.png', { type: 'image/png' }));
    await user.click(screen.getByRole('button', { name: 'Apply crop' }));
    // Desktop ready to publish & Mobile has no dedicated image -> Mobile shows Using desktop artwork
    expect(container.querySelector('.cms-upload--desktop')).toHaveTextContent('Ready to publish');
    expect(container.querySelector('.cms-upload--mobile')).toHaveTextContent('Using desktop artwork');

    await user.click(screen.getByRole('button', { name: 'Colors' }));
    expect(container.querySelector('[aria-label="Artwork management"]')).toHaveAttribute('hidden');
    await user.click(screen.getByRole('button', { name: 'Content' }));
    expect(screen.getByLabelText('Desktop heading · English')).toHaveValue('Preserved across section switch');
    await user.click(screen.getByRole('button', { name: 'All sections' }));
    expect(container.querySelector('.cms-upload--desktop')).toHaveTextContent('Cropped image ready');
  });

  it('protects manual palette adjustments during subsequent crop and preserves valid colors when removing an artwork slot', async () => {
    const { client } = makeClient(true);
    deps.createClient.mockReturnValue(client);
    const { ContentManagementPage } = await import('./ContentManagementPage');
    const user = userEvent.setup();
    const { container } = render(<ContentManagementPage />);

    await user.click(await screen.findByRole('button', { name: 'Edit banner' }));
    await user.click(screen.getByRole('button', { name: 'All sections' }));
    await user.click(screen.getByRole('button', { name: 'Use safe blue colors' }));
    await user.click(screen.getByRole('button', { name: 'Advanced colors' }));
    const bgHex = screen.getByLabelText('Light background hex');
    await user.clear(bgHex);
    await user.type(bgHex, '#F0F7FF');
    expect(screen.getByText('Manually adjusted')).toBeInTheDocument();

    const input = container.querySelector('.cms-upload--desktop input[type="file"]') as HTMLInputElement;
    await user.upload(input, new File([new Uint8Array(128)], 'reframe.png', { type: 'image/png' }));
    await user.click(screen.getByRole('button', { name: 'Apply crop' }));
    // Manual override must NOT be clobbered on crop apply
    expect(screen.getByLabelText('Light background hex')).toHaveValue('#F0F7FF');
    expect(screen.getByText(/Your manual colors were kept/)).toBeInTheDocument();

    // Removing artwork preserves the banner's valid colors
    await user.click(screen.getByRole('button', { name: 'Remove image' }));
    expect(screen.getByLabelText('Light background hex')).toHaveValue('#F0F7FF');
  });

  it('keeps active banner edits intact on reselection and protects dirty drafts before switching or adding without SQL writes', async () => {
    const { client } = makeClient(true, true, { extraBanner: true });
    deps.createClient.mockReturnValue(client);
    const { ContentManagementPage } = await import('./ContentManagementPage');
    const user = userEvent.setup();
    const { container } = render(<ContentManagementPage />);

    const introBtn = await screen.findByRole('button', { name: /Tax payments, without the confusion/ });
    const serviceBtn = screen.getByRole('button', { name: /Withholding tax banner/ });
    const mutationsBefore = () => deps.bridge.mock.calls.filter(([action]) => action !== 'list-banners').length;
    expect(mutationsBefore()).toBe(0);

    // Clean switch while in edit mode (isDirty === false) requires NO discard confirmation
    await user.click(screen.getByRole('button', { name: 'Edit banner' }));
    await user.click(screen.getByRole('button', { name: 'All sections' }));
    await user.click(serviceBtn);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(serviceBtn).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('button', { name: 'Edit banner' })).toBeInTheDocument();
    expect(mutationsBefore()).toBe(0);

    // Clean Add banner while in clean edit mode also opens immediately without confirmation
    await user.click(introBtn);
    await user.click(screen.getByRole('button', { name: 'Edit banner' }));
    await user.click(screen.getByRole('button', { name: 'All sections' }));
    await user.click(screen.getByRole('button', { name: 'Add banner' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'New Banner' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(introBtn).toHaveAttribute('aria-current', 'true');

    // Edit intro banner with pending text, manual palette, and cropped artwork
    await user.click(screen.getByRole('button', { name: 'Edit banner' }));
    await user.click(screen.getByRole('button', { name: 'All sections' }));
    const heading = screen.getByLabelText('Desktop heading · English');
    await user.clear(heading);
    await user.type(heading, 'Reselect must keep this draft');
    await user.click(screen.getByRole('button', { name: 'Use safe blue colors' }));
    await user.click(screen.getByRole('button', { name: 'Advanced colors' }));
    const bgHex = screen.getByLabelText('Light background hex');
    await user.clear(bgHex);
    await user.type(bgHex, '#F2F6FC');
    const input = container.querySelector('.cms-upload--desktop input[type="file"]') as HTMLInputElement;
    await user.upload(input, new File([new Uint8Array(128)], 'reselect-crop.png', { type: 'image/png' }));
    await user.click(screen.getByRole('button', { name: 'Apply crop' }));
    expect(container.querySelector('.cms-upload--desktop')).toHaveTextContent('Cropped image ready');

    // Clicking currently selected banner MUST be a strict no-op (retains editing, text, palette, crop)
    await user.click(introBtn);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(introBtn).toHaveAttribute('aria-current', 'true');
    expect(screen.getByLabelText('Desktop heading · English')).toHaveValue('Reselect must keep this draft');
    expect(screen.getByLabelText('Light background hex')).toHaveValue('#F2F6FC');
    expect(container.querySelector('.cms-upload--desktop')).toHaveTextContent('Cropped image ready');
    expect(mutationsBefore()).toBe(0);

    // Dirty Add banner -> confirm modal -> Cancel retains complete draft and active selection
    await user.click(screen.getByRole('button', { name: 'Add banner' }));
    expect(await screen.findByRole('heading', { name: 'Discard unsaved changes?' })).toBeInTheDocument();
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^cancel$/i }));
    expect(screen.queryByRole('heading', { name: 'Discard unsaved changes?' })).not.toBeInTheDocument();
    expect(introBtn).toHaveAttribute('aria-current', 'true');
    expect(screen.getByLabelText('Desktop heading · English')).toHaveValue('Reselect must keep this draft');
    expect(screen.getByLabelText('Light background hex')).toHaveValue('#F2F6FC');
    expect(container.querySelector('.cms-upload--desktop')).toHaveTextContent('Cropped image ready');

    // Dirty banner switch -> Cancel retains draft -> Confirm discards local draft only (zero SQL writes)
    await user.click(serviceBtn);
    expect(await screen.findByRole('heading', { name: 'Discard unsaved changes?' })).toBeInTheDocument();
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^cancel$/i }));
    expect(introBtn).toHaveAttribute('aria-current', 'true');
    expect(screen.getByLabelText('Desktop heading · English')).toHaveValue('Reselect must keep this draft');

    await user.click(serviceBtn);
    expect(await screen.findByRole('heading', { name: 'Discard unsaved changes?' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Discard changes' }));
    expect(serviceBtn).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('heading', { name: 'Withholding tax banner' })).toBeInTheDocument();
    expect(mutationsBefore()).toBe(0);
  });

  it('provides compact thumbnail catalog items, Saved/Unsaved preview labels, Save as unpublished CTA, Main vs Service copy clarity, and compact palette swatches', async () => {
    const { client, publicClient } = makeClient(true, true, { extraBanner: true });
    deps.createClient.mockReturnValueOnce(client).mockReturnValueOnce(publicClient);
    const { ContentManagementPage } = await import('./ContentManagementPage');
    const user = userEvent.setup();
    const { container } = render(<ContentManagementPage />);

    expect(await screen.findByText('Manage TaxPay banners and published content.')).toBeInTheDocument();
    const serviceBtn = screen.getByRole('button', { name: /Withholding tax banner/ });
    expect(serviceBtn).toHaveTextContent('Unpublished · Position 2');
    expect(serviceBtn).not.toHaveTextContent('Desktop artwork (mobile uses fallback)');
    expect(serviceBtn.querySelector('.cms-banner-item__thumb img')).toBeInTheDocument();

    expect(screen.getByText('Saved banner preview')).toBeInTheDocument();
    await user.click(serviceBtn);
    expect(screen.getByRole('heading', { name: 'Withholding tax banner' })).toBeInTheDocument();
    expect(screen.getByText('Service banner · Position 2')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Edit banner' }));
    expect(screen.queryByRole('button', { name: 'Edit banner' })).not.toBeInTheDocument();
    expect(screen.getByText('Editing')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save as unpublished' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Publish to TaxPay' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Content' }));
    const serviceTextToggle = screen.getByRole('button', { name: 'Service-specific stored text' });
    expect(serviceTextToggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByLabelText('Desktop heading · English')).not.toBeVisible();
    await user.click(serviceTextToggle);
    expect(serviceTextToggle).toHaveAttribute('aria-expanded', 'true');
    const headingInput = screen.getByLabelText('Desktop heading · English');
    expect(headingInput).toBeVisible();
    await user.clear(headingInput);
    await user.type(headingInput, 'Saved draft headline');
    expect(screen.getByText('Unsaved banner preview')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Colors' }));
    await user.click(screen.getByRole('button', { name: 'Use safe blue colors' }));
    expect(screen.getByRole('group', { name: 'Active banner color summary' })).toBeVisible();
    expect(screen.getByLabelText('Light background hex')).not.toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Save as unpublished' }));
    await waitFor(() => expect(deps.bridge).toHaveBeenCalledWith(
      'publish-banner',
      expect.objectContaining({ banner: expect.stringContaining('"published":false') }),
      expect.anything(),
    ));
    expect(await screen.findByText(/Saved to SQL; banner remains unpublished\./)).toBeInTheDocument();
    expect(container.querySelector('.cms-actions__danger')).not.toBeInTheDocument();
  });

  it('implements Settings placement, mobile catalog switcher, honest image statuses, and pending reorder + hidden service validation reveal (REV02)', async () => {
    const baseRow = {
      ...row(),
      desktop_image_path: 'banners/intro/saved-desktop.png',
    };
    const secondPublished = {
      ...row(),
      id: 'tax-return',
      service_code: 'TAX_WITH_RETURN',
      sort_order: 1,
      published: true,
      heading_en: 'File return quickly',
      version: 5,
    };
    const bannersList: Record<string, unknown>[] = [baseRow, secondPublished, {
      ...row(),
      id: 'service-unpub',
      service_code: 'SOURCE_TAX_DEPOSIT',
      sort_order: 2,
      published: false,
      heading_en: 'Hidden withholding draft',
      version: 3,
    }];
    const query: Record<string, unknown> = {};
    query.order = vi.fn(() => query);
    query.eq = vi.fn(() => query);
    query.then = (onFulfilled: (value: unknown) => unknown) => Promise.resolve({ data: bannersList, error: null }).then(onFulfilled);
    const client = {
      auth: {
        getSession: vi.fn(async () => ({ data: { session: { user: { id: 'verified-user' } } }, error: null })),
        onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      },
      from: vi.fn(() => ({ select: vi.fn(() => query) })),
      storage: {
        from: vi.fn(() => ({
          getPublicUrl: (path: string) => ({ data: { publicUrl: 'https://storage.test/' + path } }),
        })),
      },
    };
    deps.createClient.mockReturnValue(client);
    deps.officeClient.mockReturnValue(client);
    deps.verified.mockResolvedValue(true);
    deps.bridge.mockImplementation(async (action: string, payload: Record<string, unknown> = {}, files: Record<string, File | null> = {}) => {
      if (action === 'list-banners') return { banners: bannersList.map(b => ({ ...b })) };
      if (action === 'publish-banner') {
        const changes = JSON.parse(String(payload.banner)) as Record<string, unknown>;
        if (files.desktop) changes.desktop_image_path = 'banners/intro/newly-uploaded-desktop.png';
        const idx = Math.max(0, bannersList.findIndex(b => b.id === changes.id));
        const saved = { ...bannersList[idx], ...changes, version: Number(bannersList[idx].version) + 1 };
        bannersList[idx] = saved;
        return { banner: saved };
      }
      return {};
    });

    const { ContentManagementPage } = await import('./ContentManagementPage');
    const user = userEvent.setup();
    const { container } = render(<ContentManagementPage />);

    // UX01: Default section is Artwork; Banner category & Display order live inside Settings only (never before Artwork, no duplicates)
    await screen.findByRole('button', { name: 'Edit banner' });
    expect(screen.getByRole('button', { name: 'Artwork' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Settings' })).toBeInTheDocument();
    expect(screen.getByText('Banner settings').closest('section')).toHaveAttribute('hidden');
    expect(screen.getAllByText('Banner category')).toHaveLength(1);
    expect(screen.getAllByText('Display order')).toHaveLength(1);

    // UX06: Loaded SQL image uses honest "Saved image" badge before any verification (never premature "Image verified")
    expect(container.querySelector('.cms-upload--desktop')).toHaveTextContent('Saved image');
    expect(container.querySelector('.cms-upload--desktop')).not.toHaveTextContent('Public image verified');
    expect(container.querySelector('.cms-upload--desktop')).not.toHaveTextContent('Image verified');

    // Image load error marks slot as "Image unavailable" honestly
    const desktopImg = container.querySelector('.cms-upload--desktop img') as HTMLImageElement;
    act(() => {
      desktopImg.dispatchEvent(new Event('error'));
    });
    expect(container.querySelector('.cms-upload--desktop')).toHaveTextContent('Image unavailable');
    await user.click(screen.getByRole('button', { name: 'Retry preview' }));
    expect(container.querySelector('.cms-upload--desktop')).toHaveTextContent('Saved image');

    // UX04: Narrow/mobile switcher controls aria-expanded & auto-collapses when selecting a banner
    const mobileToggle = screen.getByRole('button', { name: 'Switch banner' });
    expect(mobileToggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(mobileToggle);
    expect(mobileToggle).toHaveAttribute('aria-expanded', 'true');
    expect(container.querySelector('#cms-banner-catalog-items')).toHaveClass('is-open');

    await user.click(screen.getByRole('button', { name: /Hidden withholding draft/ }));
    expect(screen.getByRole('button', { name: 'Switch banner' })).toHaveAttribute('aria-expanded', 'false');
    expect(container.querySelector('#cms-banner-catalog-items')).not.toHaveClass('is-open');

    // UX07: Published carousel excludes unpublished & shows 2 published slides
    expect(screen.getByRole('button', { name: /Published carousel \(2\)/ })).toBeInTheDocument();

    // UX05: Service banner stored text stays collapsed until needed; validation reveals and focuses hidden service field
    await user.click(screen.getByRole('button', { name: 'Edit banner' }));
    await user.click(screen.getByRole('button', { name: 'Content' }));
    const serviceToggle = screen.getByRole('button', { name: 'Service-specific stored text' });
    expect(serviceToggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(serviceToggle);
    const serviceHeading = screen.getByLabelText('Desktop heading · English');
    await user.clear(serviceHeading);
    await user.click(serviceToggle); // Collapse it again and switch to Settings
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    await user.click(screen.getByRole('button', { name: 'Save as unpublished' }));
    expect(screen.getByRole('button', { name: 'Content' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Hide service-specific stored text' })).toHaveAttribute('aria-expanded', 'true');
    expect(serviceHeading).toHaveFocus();
    await user.type(serviceHeading, 'Fixed service draft');

    // UX09: Reordering existing slide in Settings updates Pending carousel immediately without mutating Published carousel
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    await user.selectOptions(screen.getByLabelText('Display order'), '1');
    await user.click(screen.getByRole('switch', { name: 'Publish banner' }));
    await user.click(screen.getByRole('button', { name: /Pending carousel \(3\)/ }));
    // In Pending carousel order [#1 Hidden withholding draft -> #2 Main intro -> #3 File return quickly],
    // Published carousel still has (2) slides and keeps "Tax payments, without the confusion" untouched
    expect(screen.getByRole('button', { name: /Published carousel \(2\)/ })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    // Upload + verify public image on intro marks slot as "Public image verified"
    await user.click(screen.getByRole('button', { name: /Tax payments, without the confusion/ }));
    await user.click(screen.getByRole('button', { name: 'Edit banner' }));
    const uploadInput = container.querySelector('.cms-upload--desktop input[type="file"]') as HTMLInputElement;
    await user.upload(uploadInput, new File([new Uint8Array(128)], 'verified-new.png', { type: 'image/png' }));
    await user.click(screen.getByRole('button', { name: 'Apply crop' }));
    expect(container.querySelector('.cms-upload--desktop')).toHaveTextContent('Local crop ready');
    await user.click(screen.getByRole('button', { name: 'Publish to TaxPay' }));
    await waitFor(() => expect(container.querySelector('.cms-upload--desktop')).toHaveTextContent('Public image verified'));
  });

  it('preserves active carousel slide by stable banner ID across viewport switches and synchronizes inline and full preview (CMS-39)', async () => {
    const publishedRows: Record<string, unknown>[] = [
      row(),
      {
        ...row(),
        id: 'tax-return',
        service_code: 'TAX_WITH_RETURN',
        sort_order: 1,
        published: true,
        heading_en: 'File return quickly',
        version: 5,
      },
    ];
    const query: Record<string, unknown> = {};
    query.order = vi.fn(() => query);
    query.eq = vi.fn(() => query);
    query.then = (onFulfilled: (v: unknown) => unknown) => Promise.resolve({ data: publishedRows, error: null }).then(onFulfilled);
    const client = {
      auth: {
        getSession: vi.fn(async () => ({ data: { session: { user: { id: 'verified-user' } } }, error: null })),
        onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      },
      from: vi.fn(() => ({ select: vi.fn(() => query) })),
      storage: { from: vi.fn(() => ({ getPublicUrl: (path: string) => ({ data: { publicUrl: 'https://storage.test/' + path } }) })) },
    };
    deps.createClient.mockReturnValue(client);
    deps.officeClient.mockReturnValue(client);
    deps.verified.mockResolvedValue(true);
    deps.bridge.mockImplementation(async (action: string) => (
      action === 'list-banners' ? { banners: publishedRows.map(b => ({ ...b })) } : {}
    ));

    const { ContentManagementPage } = await import('./ContentManagementPage');
    const user = userEvent.setup();
    render(<ContentManagementPage />);

    await screen.findByRole('button', { name: 'Edit banner' });
    await user.click(screen.getByRole('button', { name: /Published carousel \(2\)/ }));
    await user.click(screen.getByRole('button', { name: 'Next banner slide' }));
    expect(document.querySelector('.cms-integrated-preview .cms-theme-preview')).toHaveAttribute('data-payment-service', 'TAX_WITH_RETURN');

    // Switching device viewport must keep slide #2 active instead of snapping back to slide #1
    await user.click(screen.getByRole('button', { name: 'Tablet' }));
    expect(document.querySelector('.cms-integrated-preview .cms-theme-preview')).toHaveAttribute('data-payment-service', 'TAX_WITH_RETURN');

    // Full banner preview modal opens on the exact same slide and carousel mode
    await user.click(screen.getByRole('button', { name: 'Full banner preview' }));
    const dialog = await screen.findByRole('dialog', { name: /Full banner preview — Current published carousel/ });
    expect(dialog.querySelector('.cms-theme-preview')).toHaveAttribute('data-payment-service', 'TAX_WITH_RETURN');
    await user.click(screen.getByRole('button', { name: 'Return to editor' }));
  });

  it('clears already-committed upload files and shows honest Uploaded status when public image verification fails (CMS-40)', async () => {
    const { client, publicClient } = makeClient(true);
    deps.createClient.mockReturnValueOnce(client).mockReturnValueOnce(publicClient);
    vi.mocked(verifyPublicImage).mockRejectedValueOnce(new Error('Public storage edge timed out'));
    const { ContentManagementPage } = await import('./ContentManagementPage');
    const user = userEvent.setup();
    const { container } = render(<ContentManagementPage />);

    await user.click(await screen.findByRole('button', { name: 'Edit banner' }));
    const input = container.querySelector('.cms-upload--desktop input[type="file"]') as HTMLInputElement;
    await user.upload(input, new File([new Uint8Array(128)], 'committed-but-unverified.png', { type: 'image/png' }));
    await user.click(screen.getByRole('button', { name: 'Apply crop' }));
    expect(container.querySelector('.cms-upload--desktop')).toHaveTextContent('Local crop ready');

    await user.click(screen.getByRole('button', { name: 'Publish to TaxPay' }));
    const warning = await screen.findByText(/Saved in SQL, public verification incomplete: Public storage edge timed out/);
    expect(warning).toHaveClass('cms-message--warning');
    expect(container.querySelector('.cms-upload--desktop')).toHaveTextContent('Uploaded');
    expect(container.querySelector('.cms-upload--desktop')).not.toHaveTextContent('Local crop ready');
    expect(container.querySelector('.cms-upload--desktop')).not.toHaveTextContent('Public image verified');
  });

  it('avoids nested main landmarks, keeps .cms-page vertically scrollable inside the workspace shell, and resets scroll on banner switch', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const css = fs.readFileSync(path.resolve(process.cwd(), 'src/styles/content-management.css'), 'utf8');
    expect(css).toMatch(/\.cms-page\s*\{[^}]*overflow-y:\s*auto;/s);
    expect(css).toMatch(/\.cms-layout\s+\.cms-list\s+\.cms-list__items\s*\{[^}]*overflow-y:\s*auto;/s);

    const { client } = makeClient(true);
    deps.createClient.mockReturnValue(client);
    const { ContentManagementPage } = await import('./ContentManagementPage');
    const user = userEvent.setup();
    const { container } = render(<ContentManagementPage />);

    await screen.findByRole('button', { name: 'Edit banner' });
    // MainContentArea already owns <main>; ContentManagementPage must not render a nested <main>
    expect(container.querySelector('main')).toBeNull();
    const cmsPage = container.querySelector('.cms-page') as HTMLDivElement;
    expect(cmsPage).not.toBeNull();

    const scrollToSpy = vi.fn();
    cmsPage.scrollTo = scrollToSpy;
    await user.click(screen.getByRole('button', { name: 'Add banner' }));
    expect(scrollToSpy).toHaveBeenCalledWith({ top: 0 });
  });

  it('cleanly exits editing mode when cancelling a new banner draft on an empty catalog', async () => {
    const emptyClient = {
      auth: {
        getSession: vi.fn(async () => ({ data: { session: { user: { id: 'verified-user' } } }, error: null })),
        onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      },
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          order: vi.fn(() => ({
            order: vi.fn(async () => ({ data: [], error: null })),
          })),
        })),
      })),
      storage: { from: vi.fn(() => ({ getPublicUrl: (p: string) => ({ data: { publicUrl: 'https://storage.test/' + p } }) })) },
    };
    deps.createClient.mockReturnValue(emptyClient);
    deps.officeClient.mockReturnValue(emptyClient);
    deps.verified.mockResolvedValue(true);
    deps.bridge.mockImplementation(async (action: string) => (action === 'list-banners' ? { banners: [] } : {}));

    const { ContentManagementPage } = await import('./ContentManagementPage');
    const user = userEvent.setup();
    render(<ContentManagementPage />);

    const addButtons = await screen.findAllByRole('button', { name: 'Add banner' });
    await user.click(addButtons[0]);
    expect(await screen.findByRole('heading', { name: 'New Banner' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save as unpublished' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('heading', { name: 'New Banner' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save as unpublished' })).not.toBeInTheDocument();
    expect(screen.getByText('Select a banner or add a new banner to begin.')).toBeInTheDocument();
  });
});


