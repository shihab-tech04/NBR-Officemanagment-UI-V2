/** Private HMAC command channel: Office officer assertions -> TaxPay intent state.
 * Companion to payment-sync-bridge (event stream in the opposite direction).
 * JWT is intentionally disabled for server-to-server calls: a local dispatch
 * token or a verified HMAC signature authenticates every operation.
 * This bridge never confirms settlement, posts tax credit or issues challans.
 */
import { createClient } from 'npm:@supabase/supabase-js@2.57.0';

type Origin = 'TAXPAY_SQL' | 'OFFICE_SQL';
type Config = {
  origin: Origin; selfUrl: string; peerUrl: string;
  dispatchToken: string; signingKey: string; enabled: boolean;
};
type Command = {
  schemaVersion: '1.0.0'; messageId: string; requestId: string;
  origin: Origin; action: string; officerUid: string;
  officerRole: string; reason: string | null; expectedReviewState: string;
  occurredAt: string; commandType?: 'CORRECTION_REVIEW' | 'OFFICE_CORRECTION_INITIATED';
  sourceProject?: 'v2'|'original'; simulationOnly?: boolean;
  caseKind?: 'CORRECTION_REVIEW'|'UNSOLICITED_PAYMENT_REPORT';
  sourcePaymentId?:string; typedCorrection?:Record<string,unknown>;
};
type Claimed = { claimToken: string; command: Command };

const encoder = new TextEncoder();
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
});

function decodeHex(hex: string): Uint8Array {
  if (!/^[0-9a-f]{64}$/.test(hex)) throw new Error('Invalid signing configuration');
  return Uint8Array.from(hex.match(/../g)!, (part) => parseInt(part, 16));
}
async function signingKey(hex: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', decodeHex(hex),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}
function toHex(data: ArrayBuffer): string {
  return Array.from(new Uint8Array(data))
    .map((value) => value.toString(16).padStart(2, '0')).join('');
}
async function sign(key: CryptoKey, data: string): Promise<string> {
  return toHex(await crypto.subtle.sign('HMAC', key, encoder.encode(data)));
}
async function verify(key: CryptoKey, data: string, value: unknown): Promise<boolean> {
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/.test(value)) return false;
  return crypto.subtle.verify('HMAC', key, decodeHex(value), encoder.encode(data));
}

function adminClient() {
  const url = Deno.env.get('SUPABASE_URL');
  const raw = Deno.env.get('SUPABASE_SECRET_KEYS');
  const secret = (raw && (JSON.parse(raw) as Record<string, string>).default) ||
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !secret) throw new Error('Server credentials unavailable');
  return createClient(url, secret, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
type Client = ReturnType<typeof adminClient>;
async function rpc<T>(client: Client, name: string,
  args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await client.rpc(name, args);
  if (error) throw new Error(`${name}: ${error.message}`);
  return data as T;
}

function commandEndpoint(eventEndpoint: string): string {
  if (!eventEndpoint.endsWith('/payment-sync-bridge'))
    throw new Error('Unrecognized bridge endpoint');
  return eventEndpoint.replace(/\/payment-sync-bridge$/, '/payment-command-bridge');
}

async function dispatch(client: Client, config: Config, key: CryptoKey) {
  if (config.origin !== 'OFFICE_SQL') throw new Error('Only Office can dispatch commands');
  const claimed = await rpc<Claimed[]>(client, 'payment_v1_internal_claim_commands',
    { p_limit: 20 });
  let acknowledged = 0;
  let failed = 0;
  for (const item of claimed) {
    let success = false;
    let failure: string | null = null;
    let taxpayReviewState: string | null = null;
    let typedApplied: Record<string,unknown>|null = null;
    let directApplied: Record<string,unknown>|null = null;
    const directApproval=item.command.commandType==='CORRECTION_REVIEW'&&item.command.caseKind==='CORRECTION_REVIEW'&&item.command.officerRole==='SUPER_ADMIN'&&item.command.action==='APPROVE';
    const typedInitiation=item.command.commandType==='OFFICE_CORRECTION_INITIATED'&&item.command.typedCorrection!==undefined;
    try {
      if (item.command.origin !== 'OFFICE_SQL') throw new Error('Unexpected origin');
      const sourceProject=item.command.commandType==='CORRECTION_REVIEW'
        ?await rpc<string|null>(client,'payment_v1_demo_correction_route',{p_id:item.command.requestId}):null;
      if(sourceProject!==null&&sourceProject!=='v2'&&sourceProject!=='original')throw Error('Unexpected correction source');
      const v2Correction=sourceProject==='v2';
      const originalReport=sourceProject==='original';
      if(originalReport&&(!config.enabled||config.selfUrl!=='https://ihbtabrvmyiwikqqbhrf.supabase.co/functions/v1/payment-sync-bridge'||config.peerUrl!=='https://eyqhoavnitkrajvyqvxn.supabase.co/functions/v1/payment-sync-bridge'))throw Error('Original report route unavailable');
      const commandText=JSON.stringify(sourceProject!==null
        ?{...item.command,sourceProject,simulationOnly:true}
        :item.command);
      const correctionSecret=v2Correction?await rpc<string|null>(client,'payment_v1_demo_correction_key'):null;
      if(v2Correction&&!correctionSecret)throw Error('Dedicated correction key unavailable');
      const signature = await sign(v2Correction?await signingKey(correctionSecret!):key, commandText);
      const endpoint=v2Correction
        ?'https://gmuhitmaynfhipcvbvkh.supabase.co/functions/v1/demo-story1-taxpay/corrections/office-decision'
        :originalReport?'https://eyqhoavnitkrajvyqvxn.supabase.co/functions/v1/demo-story1-taxpay/corrections/office-decision'
        :commandEndpoint(config.peerUrl);
      // For an Office-originated case, consult V2's authoritative payment
      // using the dedicated signed channel. Only an authenticated, explicit
      // absence permits the pre-existing legacy destination. Transport errors
      // or owner/reference mismatches stay retryable; never guess the owner.
      let response:Response|undefined;
      if(item.command.commandType==='OFFICE_CORRECTION_INITIATED'){
        const secret=await rpc<string|null>(client,'payment_v1_demo_correction_key');
        if(secret){
          const v2Text=JSON.stringify({...item.command,sourceProject:'v2',simulationOnly:true});
          const v2Signature=await sign(await signingKey(secret),v2Text);
          const probe=await fetch('https://gmuhitmaynfhipcvbvkh.supabase.co/functions/v1/demo-story1-taxpay/corrections/office-decision',{
            method:'POST',headers:{'Content-Type':'application/json'},
            body:JSON.stringify({mode:'ingest',commandText:v2Text,signature:v2Signature}),
            signal:AbortSignal.timeout(12000),
          });
          if(!probe.ok)throw Error('V2 correction initiation HTTP '+probe.status);
          const decision=await probe.clone().json();
          if(decision?.messageId!==item.command.messageId)throw Error('V2 correction acknowledgement mismatch');
          if(decision.stored===true&&decision.ownerLinked===true)response=probe;
          else if(decision.stored!==false||decision.sourceAbsent!==true)throw Error('V2 source did not confirm absence or persistence');
        }
      }
      // A legacy receiver cannot certify typed application. Keep the command retryable
      // until the typed source path is supported; never fall back to a stored-only ACK.
      if(typedInitiation&&!response)throw Error('Typed correction source application not confirmed');
      if(!response)response=await fetch(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'ingest', commandText, signature }),
        signal: AbortSignal.timeout(12000),
      });
      if (!response.ok) throw new Error(`Receiver HTTP ${response.status}`);
      const result = await response.json() as {
        stored?: boolean; messageId?: string; reviewState?: string;ownerLinked?:boolean;appliedCorrection?:Record<string,unknown>;
      };
      if (result?.stored !== true || result.messageId !== item.command.messageId)
        throw new Error('Receiver did not confirm persistence');
      if (item.command.commandType === 'CORRECTION_REVIEW' &&
          typeof result.reviewState !== 'string')
        throw new Error('TaxPay did not return correction review readback');
      if (item.command.commandType === 'CORRECTION_REVIEW')
        taxpayReviewState = result.reviewState!;
      if(directApproval){
        if(result.reviewState!=='APPROVED')throw Error('Direct source approval state mismatch');
        directApplied=result.appliedCorrection??null;
      }
      if(typedInitiation){
        const c=item.command.typedCorrection!,a=result.appliedCorrection;
        if(result.ownerLinked!==true||result.reviewState!=='APPROVED'||!a||a.paymentId!==item.command.sourcePaymentId||a.allocationIndex!==c.allocationIndex||a.allocationId!==c.allocationId||a.assessmentYear!==c.proposedAY||a.circle!==c.proposedCircle||a.headCode!==c.proposedHeadCode||a.sourceProject!=='v2'||a.decisionMessageId!==item.command.messageId)
          throw Error('Typed source applied readback mismatch');
        typedApplied=a;
      }
      success = true;
    } catch (error) {
      failure = error instanceof Error ? error.message : 'Delivery failed';
    }
    if(directApproval&&success){
      try{
        await rpc<boolean>(client,'payment_v1_internal_ack_direct_correction',{
          p_message_id:item.command.messageId,p_claim_token:item.claimToken,p_applied_correction:directApplied,
        });
      }catch(error){
        // The atomic SQL ACK validates the exact source projection before
        // marking delivery final. A rejected projection remains retryable.
        success=false;failure=error instanceof Error?error.message:'Direct approval readback failed';
        await rpc<boolean>(client,'payment_v1_internal_ack_correction_command',{
          p_message_id:item.command.messageId,p_claim_token:item.claimToken,p_success:false,p_review_state:null,p_error:failure,
        });
      }
    }else if (item.command.commandType === 'CORRECTION_REVIEW') {
      await rpc<boolean>(client, 'payment_v1_internal_ack_correction_command', {
        p_message_id: item.command.messageId, p_claim_token: item.claimToken,
        p_success: success, p_review_state: success ? taxpayReviewState : null, p_error: failure,
      });
    } else if(typedInitiation&&success&&typedApplied){
      await rpc<boolean>(client,'payment_v1_internal_ack_typed_office_correction',{
        p_message_id:item.command.messageId,p_claim_token:item.claimToken,p_applied_correction:typedApplied,
      });
    } else {
      await rpc<boolean>(client, 'payment_v1_internal_ack_command', {
        p_message_id: item.command.messageId, p_claim_token: item.claimToken,
        p_success: success, p_error: failure,
      });
    }
    if (success) acknowledged++;
    else failed++;
  }
  return { claimed: claimed.length, acknowledged, failed };
}

Deno.serve(async (request: Request) => {
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  if (Number(request.headers.get('content-length') || 0) > 24000)
    return json({ error: 'Payload too large' }, 413);
  try {
    const raw = await request.text();
    if (raw.length > 24000) return json({ error: 'Payload too large' }, 413);
    const message = JSON.parse(raw);
    if (typeof message !== 'object' || message === null)
      return json({ error: 'Invalid body' }, 400);
    const client = adminClient();
    const config = await rpc<Config | null>(client, 'payment_v1_internal_bridge_config');
    if (!config?.enabled) return json({ error: 'Bridge disabled' }, 503);
    if (message.mode === 'dispatch') {
      if (message.token !== config.dispatchToken) return json({ error: 'Unauthorized' }, 401);
      if (config.origin !== 'OFFICE_SQL') return json({ error: 'Forbidden' }, 403);
      return json(await dispatch(client, config, await signingKey(config.signingKey)));
    }
    if (message.mode === 'ingest') {
      if (config.origin !== 'TAXPAY_SQL' ||
          typeof message.commandText !== 'string' || message.commandText.length > 20000 ||
          !await verify(await signingKey(config.signingKey),
            message.commandText, message.signature)) return json({ error: 'Unauthorized' }, 401);
      const command = JSON.parse(message.commandText);
      if (!command || typeof command !== 'object' || command.origin !== 'OFFICE_SQL')
        return json({ error: 'Wrong command origin' }, 400);
      if (command.commandType !== undefined && !['CORRECTION_REVIEW','OFFICE_CORRECTION_INITIATED'].includes(command.commandType))
        return json({ error: 'Unsupported command type' }, 400);
      const result = command.commandType === 'CORRECTION_REVIEW'
        ? await rpc<{messageId: string; stored: boolean; reviewState: string}>(
          client, 'taxpay_correction_record_office_decision', { p_command: command })
        : command.commandType === 'OFFICE_CORRECTION_INITIATED'
          ? await rpc<{messageId: string; stored: boolean; ownerLinked: boolean}>(
            client, 'taxpay_correction_receive_office_initiation', { p_command: command })
          : await rpc<{messageId: string; stored: boolean}>(
            client, 'payment_v1_internal_ingest_command', { p_command: command });
      return json(result);
    }
    return json({ error: 'Unknown mode' }, 400);
  } catch (error) {
    console.error('payment-command-bridge failed',
      error instanceof Error ? error.message : 'Unknown error');
    return json({ error: 'Bridge operation failed' }, 500);
  }
});
