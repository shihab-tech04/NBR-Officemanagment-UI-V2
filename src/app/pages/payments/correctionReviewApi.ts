import { getAuditSqlClient, isSharedAuditMode } from "../audit/auditSharedSql";
import {getOfficeCmsAuthClient,isVerifiedOfficeCmsPublisher} from "../../services/officeCmsBridge";

export type CorrectionReviewAction =
  | "APPROVE"
  | "MAKER_ACKNOWLEDGE"
  | "REVIEWER_VERIFY"
  | "APPROVER_CLOSE"
  | "REJECT";

export type OfficeCorrectionDecisionEvent = {
  messageId: string;
  action: CorrectionReviewAction;
  role: "MAKER" | "REVIEWER" | "APPROVER" | "SUPER_ADMIN";
  occurredAt: string;
  deliveryState: "ACKNOWLEDGED";
  /** Present for newer authorized Office SQL audit projections; older rows remain readable. */
  officerUid?: string | null;
  reason?: string | null;
};

export type OfficeCorrectionInquiry = {
  requestId: string;
  sourceEventId: string;
  sourceEventType: "CORRECTION_SUBMITTED";
  sourcePaymentId: string | null;
  sourcePaymentKind: "TAXPAY_STORY_PAYMENT" | null;
  /** Immutable, verified Taxpayer source allocation ID; null on legacy cases. */
  targetAllocationId?: string | null;
  originalReference: string;
  /** Approved case category, including unsolicited-payment allegations. */
  caseKind?: "CORRECTION_REVIEW" | "UNSOLICITED_PAYMENT_REPORT";
  reason: string;
  requestedOutcome: string;
  /** Unverified taxpayer-supplied evidence, preserved from source SQL. */
  evidenceNote?: string | null;
  evidenceState: "PENDING_EVIDENCE";
  changeKind: string | null;
  oldValue: string | null;
  newValue: string | null;
  appliedValue?: string | null;
  createdAt: string;
  reviewState: string;
  reviewRevision: number;
  reviewUpdatedAt: string;
  decisionHistory: OfficeCorrectionDecisionEvent[];
  pendingDelivery: boolean;
  deliveryState: string | null;
  lastDeliveryError: string | null;
  availableActions: CorrectionReviewAction[];
};

export type OfficeCorrectionQueue = {
  enabled: boolean;
  role: "MAKER" | "REVIEWER" | "APPROVER" | "SUPER_ADMIN" | null;
  items: OfficeCorrectionInquiry[];
  /** Verified ordinary lane read; a report-only Super Admin session is insufficient. */
  ordinaryCorrectionsRead?: true;
};

const validActions = new Set<CorrectionReviewAction>([
  "MAKER_ACKNOWLEDGE", "REVIEWER_VERIFY", "APPROVER_CLOSE", "REJECT", "APPROVE",
]);

type CorrectionQueueCursor = { receivedAt: string; requestId: string };
type CorrectionQueuePage = {
  role: NonNullable<OfficeCorrectionQueue["role"]>;
  items: OfficeCorrectionInquiry[];
  nextCursor: CorrectionQueueCursor | null;
};

function asCorrectionQueuePage(value: unknown): CorrectionQueuePage {
  if (!value || typeof value !== "object") throw new Error("Invalid correction review response");
  const response = value as Record<string, unknown>;
  if (!Array.isArray(response.items) ||
      !["MAKER", "REVIEWER", "APPROVER", "SUPER_ADMIN"].includes(String(response.role)) ||
      !Object.prototype.hasOwnProperty.call(response, "nextCursor")) {
    throw new Error("Invalid correction review queue page");
  }
  let nextCursor: CorrectionQueueCursor | null = null;
  if (response.nextCursor !== null) {
    if (!response.nextCursor || typeof response.nextCursor !== "object" || Array.isArray(response.nextCursor)) {
      throw new Error("Invalid correction queue cursor");
    }
    const cursor = response.nextCursor as Record<string, unknown>;
    if (typeof cursor.receivedAt !== "string" || !Number.isFinite(Date.parse(cursor.receivedAt)) ||
        typeof cursor.requestId !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cursor.requestId)) {
      throw new Error("Invalid correction queue cursor");
    }
    nextCursor = { receivedAt: cursor.receivedAt, requestId: cursor.requestId };
  }
  const items = response.items.map((item): OfficeCorrectionInquiry => {
    if (!item || typeof item !== "object") throw new Error("Invalid correction review item");
    const row = item as Record<string, unknown>;
    const stringFields = ["requestId", "sourceEventId", "sourceEventType", "originalReference", "reason",
      "requestedOutcome", "createdAt", "reviewState", "reviewUpdatedAt"];
    if (stringFields.some((key) => typeof row[key] !== "string") ||
        row.evidenceState !== "PENDING_EVIDENCE" ||
        typeof row.reviewRevision !== "number" ||
        typeof row.pendingDelivery !== "boolean" ||
        !Array.isArray(row.availableActions)) {
      throw new Error("Incomplete correction review item");
    }
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(row.sourceEventId)) ||
        row.sourceEventType !== "CORRECTION_SUBMITTED") {
      throw new Error("Invalid correction source event identity");
    }
    const rawAllocationId = row.targetAllocationId;
    const targetAllocationId = rawAllocationId === undefined || rawAllocationId === null
      ? null : rawAllocationId;
    if (targetAllocationId !== null &&
        (typeof targetAllocationId !== "string" || !targetAllocationId.trim() ||
         targetAllocationId.trim() !== targetAllocationId ||
         targetAllocationId.length > 128 || row.sourcePaymentId === undefined ||
         row.sourcePaymentId === null)) {
      throw new Error("Invalid correction target allocation");
    }
    const rawParentId = row.sourcePaymentId;
    const rawParentKind = row.sourcePaymentKind;
    const parentIdMissing = rawParentId === undefined || rawParentId === null;
    const parentKindMissing = rawParentKind === undefined || rawParentKind === null;
    if (parentIdMissing !== parentKindMissing ||
        (!parentIdMissing && (typeof rawParentId !== "string" ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawParentId) ||
          rawParentKind !== "TAXPAY_STORY_PAYMENT"))) {
      throw new Error("Invalid correction source payment parent");
    }
    const caseKind = row.caseKind === undefined || row.caseKind === null
      ? "CORRECTION_REVIEW" : row.caseKind;
    if (caseKind !== "CORRECTION_REVIEW" && caseKind !== "UNSOLICITED_PAYMENT_REPORT") {
      throw new Error("Invalid correction case category");
    }
    const evidenceNote = row.evidenceNote;
    if (evidenceNote !== undefined && evidenceNote !== null &&
        (typeof evidenceNote !== 'string' || evidenceNote.length > 2000)) {
      throw new Error('Invalid correction supporting evidence');
    }
    const sourcePaymentId = parentIdMissing ? null : rawParentId as string;
    const sourcePaymentKind = parentKindMissing ? null : "TAXPAY_STORY_PAYMENT" as const;
    const rawHistory = row.decisionHistory;
    if (rawHistory !== undefined && !Array.isArray(rawHistory)) {
      throw new Error("Invalid correction decision history");
    }
    const decisionHistory = (Array.isArray(rawHistory) ? rawHistory : []).map((event) => {
      if (!event || typeof event !== "object") throw new Error("Invalid correction decision event");
      const decision = event as Record<string, unknown>;
      if (typeof decision.messageId !== "string" ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(decision.messageId) ||
          typeof decision.action !== "string" || !validActions.has(decision.action as CorrectionReviewAction) ||
          !["MAKER", "REVIEWER", "APPROVER", "SUPER_ADMIN"].includes(String(decision.role)) ||
          typeof decision.occurredAt !== "string" || !Number.isFinite(Date.parse(decision.occurredAt)) ||
          decision.deliveryState !== "ACKNOWLEDGED") {
        throw new Error("Invalid or unacknowledged correction decision event");
      }
      const actor = decision.officerUid;
      const reason = decision.reason;
      const validUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      if ((actor !== undefined && actor !== null &&
           (typeof actor !== "string" || !validUuid.test(actor))) ||
          (reason !== undefined && reason !== null &&
           (typeof reason !== "string" || !reason.trim() || reason.length > 1000))) {
        throw new Error("Invalid correction decision audit provenance");
      }
      return {
        messageId: decision.messageId,
        action: decision.action as CorrectionReviewAction,
        role: decision.role as OfficeCorrectionDecisionEvent["role"],
        occurredAt: decision.occurredAt,
        deliveryState: "ACKNOWLEDGED" as const,
        officerUid: typeof actor === "string" ? actor : null,
        reason: typeof reason === "string" ? reason : null,
      };
    });
    const actions = row.availableActions.filter((action): action is CorrectionReviewAction =>
      typeof action === "string" && validActions.has(action as CorrectionReviewAction));
    if (actions.length !== row.availableActions.length ||
        (response.role === "SUPER_ADMIN" && actions.some(action => action !== "APPROVE" && action !== "REJECT"))) {
      throw new Error("Unsupported correction review action");
    }
    return {
      requestId: row.requestId as string,
      sourceEventId: row.sourceEventId as string,
      sourceEventType: "CORRECTION_SUBMITTED",
      sourcePaymentId,
      sourcePaymentKind,
      targetAllocationId,
      originalReference: row.originalReference as string,
      caseKind,
      reason: row.reason as string,
      requestedOutcome: row.requestedOutcome as string,
      evidenceNote: typeof evidenceNote === 'string' ? evidenceNote : null,
      evidenceState: "PENDING_EVIDENCE",
      changeKind: typeof row.changeKind === "string" ? row.changeKind : null,
      oldValue: typeof row.oldValue === "string" ? row.oldValue : null,
      newValue: typeof row.newValue === "string" ? row.newValue : null,
      ...(typeof row.appliedValue === "string" ? { appliedValue: row.appliedValue } : {}),
      createdAt: row.createdAt as string,
      reviewState: row.reviewState as string,
      reviewRevision: row.reviewRevision as number,
      reviewUpdatedAt: row.reviewUpdatedAt as string,
      decisionHistory,
      pendingDelivery: row.pendingDelivery as boolean,
      deliveryState: typeof row.deliveryState === "string" ? row.deliveryState : null,
      lastDeliveryError: typeof row.lastDeliveryError === "string" ? row.lastDeliveryError : null,
      availableActions: actions,
    };
  });
  return { role: response.role as CorrectionQueuePage["role"], items, nextCursor };
}

async function authenticatedClient() {
  if (!isSharedAuditMode()) {
    if (!(await isVerifiedOfficeCmsPublisher())) throw new Error("Verified Office Super Admin sign-in is required");
    return getOfficeCmsAuthClient();
  }
  const db = getAuditSqlClient();
  const { data, error } = await db.auth.getUser();
  if (error || !data.user || data.user.is_anonymous) {
    throw new Error("Verified Office officer sign-in is required");
  }
  return db;
}

export async function listOfficeCorrectionInquiries(): Promise<OfficeCorrectionQueue> {
  const direct=!isSharedAuditMode();
  if(direct && !await isVerifiedOfficeCmsPublisher()) return { enabled: false, role: null, items: [] };
  const db = direct?getOfficeCmsAuthClient():await authenticatedClient();
  const pageSize = 200;
  const maxPages = 2000;
  const seenCursors = new Set<string>();
  const seenCases = new Set<string>();
  const items: OfficeCorrectionInquiry[] = [];
  let cursor: CorrectionQueueCursor | null = null;
  let role: OfficeCorrectionQueue["role"] = null;
  const lanes = direct
    ? ["payment_v1_original_report_queue_page", "payment_v1_correction_queue_page"]
    : ["payment_v1_correction_queue_page"];
  let ordinaryCorrectionsRead = false;
  for (const lane of lanes) {
    cursor = null;
    seenCursors.clear();
    let complete = false;
    const ordinary = lane === "payment_v1_correction_queue_page";
    for (let pageNumber = 0; pageNumber < maxPages; pageNumber++) {
      const { data, error } = await db.rpc(lane, {
        p_limit: pageSize,
        p_after_received_at: cursor?.receivedAt ?? null,
        p_after_request_id: cursor?.requestId ?? null,
      });
      if (error) {
        // Keep the independently authorized report lane readable before the
        // paired SQL deployment. Only an explicit role/contract denial on the
        // first ordinary page can represent a report-only session.
        if (direct && ordinary && pageNumber === 0 &&
            ["42501", "42883", "PGRST202"].includes(String(error.code ?? ""))) {
          complete = true;
          break;
        }
        throw new Error(`Office correction queue failed: ${error.message}`);
      }
      const page = asCorrectionQueuePage(data);
      if (direct && (page.role !== "SUPER_ADMIN" ||
          page.items.some(item => item.caseKind !== (ordinary ? "CORRECTION_REVIEW" : "UNSOLICITED_PAYMENT_REPORT") ||
            item.availableActions.some(action => action !== "APPROVE" && action !== "REJECT")))) {
        throw new Error("Unexpected direct correction authority");
      }
      if (!direct && page.role === "SUPER_ADMIN" &&
          page.items.some(item => item.caseKind !== "CORRECTION_REVIEW")) {
        throw new Error("Unexpected shared correction role");
      }
      if (role !== null && role !== page.role) throw new Error("Office correction role changed during history pagination; retry");
      role = page.role;
      for (const item of page.items) {
        if (seenCases.has(item.requestId)) throw new Error("Duplicate correction case across history pages; retry");
        seenCases.add(item.requestId);
        items.push(item);
      }
      if (page.nextCursor === null) {
        complete = true;
        if (ordinary && page.role === "SUPER_ADMIN") ordinaryCorrectionsRead = true;
        break;
      }
      const cursorKey = page.nextCursor.receivedAt + "|" + page.nextCursor.requestId;
      if (seenCursors.has(cursorKey) || page.items.length === 0) throw new Error("Correction history page did not advance; retry");
      seenCursors.add(cursorKey);
      cursor = page.nextCursor;
    }
    if (!complete) throw new Error("Correction history exceeds the safe retrieval limit");
  }
  return { enabled: true, role, items, ...(ordinaryCorrectionsRead ? { ordinaryCorrectionsRead: true as const } : {}) };
}

export async function submitOfficeCorrectionDecision(
  requestId: string,
  action: CorrectionReviewAction,
  reason: string,
  idempotencyKey: string,
  caseKind?: OfficeCorrectionInquiry["caseKind"],
): Promise<{ messageId: string; queued: boolean; replayed: boolean }> {
  const direct=!isSharedAuditMode();
  if(direct && (!await isVerifiedOfficeCmsPublisher() || !["APPROVE","REJECT"].includes(action))) throw Error("Verified Super Admin report decision required");
  if(!direct && action==="APPROVE" && caseKind!=="CORRECTION_REVIEW") throw Error("Direct report decision requires verified Super Admin session");
  const db=direct?getOfficeCmsAuthClient():await authenticatedClient();
  const { data, error } = await db.rpc(direct&&caseKind!=="CORRECTION_REVIEW"?"payment_v1_original_report_action":"payment_v1_correction_officer_action", {
    p_request_id: requestId,
    p_action: action,
    p_reason: reason,
    p_idempotency_key: idempotencyKey,
  });
  if (error) throw new Error(`Office correction decision failed: ${error.message}`);
  if (!data || typeof data !== "object" || typeof data.messageId !== "string" || data.queued !== true) {
    throw new Error("Office did not confirm the correction decision");
  }
  return {
    messageId: data.messageId,
    queued: true,
    replayed: data.replayed === true,
  };
}


/** P6: office initiation remains evidence-pending until the original source
 * validates the payment and its verified account owner claims the case. */
export type OfficeInitiationProposal = Readonly<{
  allocationId:string|null; allocationIndex:number|null;
  currentAY:string; currentCircle:string; currentHeadCode:string;
  proposedAY:string; proposedCircle:string; proposedHeadCode:string;
}>;
export type OfficeInitiationApplied = Readonly<{
  paymentId:string; decisionMessageId:string; sourceProject:'v2';
  allocationId:string|null; allocationIndex:number|null;
  assessmentYear:string; circle:string; headCode:string;
}>;
export type OfficeInitiatedCorrection = Readonly<{
  caseId:string; sourcePaymentId:string; originalReference:string; taxpayerTin:string;
  reason:string; requestedOutcome:string; evidenceNote:string|null; officerRole:string;
  createdAt:string; deliveryState:string; sourceConfirmed:boolean;
  sourceReviewState:string|null;
  typedCorrection?:OfficeInitiationProposal|null;
  sourceAppliedCorrection?:OfficeInitiationApplied|null;
}>;

const uuidPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function submitOfficeInitiatedCorrection(input:Readonly<{
  paymentId:string;taxpayerTin:string;originalReference:string;
  reason:string;requestedOutcome:string;evidenceNote:string;idempotencyKey:string;
}>):Promise<{caseId:string;queued:true;replayed:boolean}> {
  if(!isSharedAuditMode())throw Error('Office correction SQL is unavailable');
  const db=await authenticatedClient();
  if(!uuidPattern.test(input.paymentId)||!uuidPattern.test(input.idempotencyKey)||
      !/^\d{12,13}$/.test(input.taxpayerTin)||
      !/^[A-Za-z0-9][A-Za-z0-9._/-]{5,79}$/.test(input.originalReference)||
      input.reason.trim().length<10||input.reason.trim().length>1000||
      input.requestedOutcome.trim().length<10||input.requestedOutcome.trim().length>600||
      input.evidenceNote.trim().length<10||input.evidenceNote.length>2000)
    throw Error('Complete a verified payment reference, taxpayer, reason, outcome and evidence.');
  const {data,error}=await db.rpc('payment_v1_office_initiate_correction',{
    p_payment_id:input.paymentId,p_taxpayer_tin:input.taxpayerTin,
    p_original_reference:input.originalReference,p_reason:input.reason,
    p_requested_outcome:input.requestedOutcome,p_evidence_note:input.evidenceNote,
    p_idempotency_key:input.idempotencyKey,
  });
  if(error)throw Error(`Office correction initiation failed: ${error.message}`);
  if(!data||!uuidPattern.test(String(data.caseId??''))||data.queued!==true)
    throw Error('Office did not confirm durable correction submission');
  return {caseId:data.caseId,queued:true,replayed:data.replayed===true};
}

// Preserve the source-bound SQL acknowledgement, never reconstruct application from a proposal.
function readOfficeInitiationProjection(item:Record<string,unknown>): {
  typedCorrection:OfficeInitiationProposal|null; sourceAppliedCorrection:OfficeInitiationApplied|null;
} {
  const proposal=item.typedCorrection, applied=item.sourceAppliedCorrection;
  if(proposal==null){
    if(applied!=null)throw Error('Applied correction without a typed proposal');
    return {typedCorrection:null,sourceAppliedCorrection:null};
  }
  if(typeof proposal!=='object'||Array.isArray(proposal))throw Error('Invalid typed correction history');
  const p=proposal as Record<string,unknown>;
  if(!['currentAY','currentCircle','currentHeadCode','proposedAY','proposedCircle','proposedHeadCode'].every(key=>typeof p[key]==='string')||
    !(p.allocationId===null||(typeof p.allocationId==='string'&&p.allocationId.length>0&&p.allocationId.length<=128))||
    !(p.allocationIndex===null||(typeof p.allocationIndex==='number'&&Number.isSafeInteger(p.allocationIndex)&&p.allocationIndex>=0))||
    (p.allocationId!==null&&p.allocationIndex===null))
    throw Error('Invalid typed correction history');
  const typedCorrection:OfficeInitiationProposal={
    allocationId:p.allocationId as string|null, allocationIndex:p.allocationIndex as number|null,
    currentAY:p.currentAY as string,currentCircle:p.currentCircle as string,currentHeadCode:p.currentHeadCode as string,
    proposedAY:p.proposedAY as string,proposedCircle:p.proposedCircle as string,proposedHeadCode:p.proposedHeadCode as string,
  };
  if(applied==null){
    if(item.sourceConfirmed===true||item.sourceReviewState==='APPROVED')throw Error('Missing source applied correction');
    return {typedCorrection,sourceAppliedCorrection:null};
  }
  if(typeof applied!=='object'||Array.isArray(applied))throw Error('Invalid typed correction applied history');
  const a=applied as Record<string,unknown>;
  if(item.sourceConfirmed!==true||item.deliveryState!=='ACKNOWLEDGED'||item.sourceReviewState!=='APPROVED'||
    a.paymentId!==item.sourcePaymentId||a.decisionMessageId!==item.caseId||a.sourceProject!=='v2'||
    a.allocationIndex!==typedCorrection.allocationIndex||a.allocationId!==typedCorrection.allocationId||
    a.assessmentYear!==typedCorrection.proposedAY||a.circle!==typedCorrection.proposedCircle||a.headCode!==typedCorrection.proposedHeadCode)
    throw Error('Invalid typed correction applied history');
  return {typedCorrection,sourceAppliedCorrection:{
    paymentId:item.sourcePaymentId as string,decisionMessageId:item.caseId as string,sourceProject:'v2',
    allocationIndex:typedCorrection.allocationIndex,allocationId:typedCorrection.allocationId,
    assessmentYear:a.assessmentYear as string,circle:a.circle as string,headCode:a.headCode as string,
  }};
}
export async function listOfficeInitiatedCorrections():Promise<OfficeInitiatedCorrection[]> {
  if(!isSharedAuditMode() && !(await isVerifiedOfficeCmsPublisher()))return [];
  const db=await authenticatedClient();
  const {data,error}=await db.rpc('payment_v1_office_initiated_correction_history',{p_limit:100});
  if(error)throw Error(`Office initiation history failed: ${error.message}`);
  if(!data||!Array.isArray(data.items))throw Error('Invalid Office initiation history');
  return data.items.map((item:Record<string,unknown>)=>{
    if(!item||typeof item!=='object'||!uuidPattern.test(String(item.caseId??''))||
       !uuidPattern.test(String(item.sourcePaymentId??''))||
       typeof item.originalReference!=='string'||!/^\d{12,13}$/.test(String(item.taxpayerTin??''))||
       typeof item.reason!=='string'||typeof item.requestedOutcome!=='string'||
       (typeof item.evidenceNote!=='string'&&!(item.evidenceNote===null&&item.typedCorrection&&typeof item.typedCorrection==='object'))||typeof item.createdAt!=='string'||
       typeof item.deliveryState!=='string'||typeof item.sourceConfirmed!=='boolean')
      throw Error('Invalid Office initiated correction history item');
    const projection=readOfficeInitiationProjection(item);
    return {caseId:item.caseId as string,sourcePaymentId:item.sourcePaymentId as string,
      originalReference:item.originalReference, taxpayerTin:item.taxpayerTin,
      reason:item.reason,requestedOutcome:item.requestedOutcome,evidenceNote:item.evidenceNote,
      officerRole:String(item.officerRole??''),createdAt:item.createdAt,
      deliveryState:item.deliveryState,sourceConfirmed:item.sourceConfirmed,
      sourceReviewState:typeof item.sourceReviewState==='string'?item.sourceReviewState:null,
      ...projection,
    } as OfficeInitiatedCorrection;
  });
}

/**
 * Capability gate for reading ordinary correction cases (distinct from Super Admin
 * direct unsolicited-payment report access).
 */
export function canReadOrdinaryCorrections(queue: OfficeCorrectionQueue): boolean {
  return Boolean(queue.enabled && queue.role !== null && (queue.role !== 'SUPER_ADMIN' || queue.ordinaryCorrectionsRead === true));
}

/**
 * Capability gate for initiating an ordinary Office payment correction.
 * The verified direct Super Admin capability is required for the new lane.
 * Preserve the existing legacy shared-mode gate until its compatible cutover;
 * the server remains authoritative and rejects any unauthorized write.
 */
export function canInitiateOrdinaryCorrection(queue: OfficeCorrectionQueue): boolean {
  return Boolean(queue.enabled && ((queue.role === 'SUPER_ADMIN' && queue.ordinaryCorrectionsRead === true) || queue.role === 'MAKER' || queue.role === 'APPROVER'));
}

export type TypedCorrectionSubmitErrorCode =
  | 'SQL_UNAVAILABLE'
  | 'SESSION_EXPIRED'
  | 'ROLE_DENIED'
  | 'CONTRACT_UNAVAILABLE'
  | 'VALIDATION_ERROR'
  | 'TRANSPORT_ERROR'
  | 'UNCONFIRMED';

export class TypedCorrectionSubmitError extends Error {
  readonly code: TypedCorrectionSubmitErrorCode;
  readonly detail?: string;
  constructor(code: TypedCorrectionSubmitErrorCode, message: string, detail?: string) {
    super(message);
    this.name = 'TypedCorrectionSubmitError';
    this.code = code;
    this.detail = detail;
  }
}

export type TypedOfficeCorrectionSubmission = Readonly<{
  paymentId: string;
  sourcePaymentId: string;
  originalReference: string;
  taxpayerTin: string;
  allocationId: string | null;
  allocationIndex: number | null;
  currentAssessmentYear: string | null;
  proposedAssessmentYear: string | null;
  currentCircle: string | null;
  proposedCircle: string | null;
  currentPaymentHeadCode: string | null;
  proposedPaymentHeadCode: string | null;
  changedFields: Readonly<{
    assessmentYear: boolean;
    circle: boolean;
    paymentHead: boolean;
  }>;
  reason: string;
  idempotencyKey: string;
}>;

export type TypedOfficeCorrectionReceipt = Readonly<{
  caseId: string;
  queued: true;
  replayed: boolean;
  deliveryState: string | null;
  submittedAt: string | null;
}>;

function classifyRpcError(error: { code?: string; message?: string; details?: string }): TypedCorrectionSubmitError {
  const code = String(error.code ?? '').toUpperCase();
  const message = String(error.message ?? '').trim();
  const lower = `${code} ${message}`.toLowerCase();

  if (
    code === '42883' ||
    code === 'PGRST202' ||
    lower.includes('could not find the function') ||
    (lower.includes('payment_v1_office_initiate_typed_correction') && lower.includes('does not exist'))
  ) {
    return new TypedCorrectionSubmitError(
      'CONTRACT_UNAVAILABLE',
      'Typed Office correction RPC (payment_v1_office_initiate_typed_correction) is not deployed on the connected SQL database.',
      message,
    );
  }
  if (
    code === 'PGRST301' ||
    code === '401' ||
    lower.includes('jwt') ||
    lower.includes('expired') ||
    lower.includes('sign-in') ||
    lower.includes('session')
  ) {
    return new TypedCorrectionSubmitError(
      'SESSION_EXPIRED',
      'Officer session has expired. Sign in again before retrying.',
      message,
    );
  }
  if (
    code === '42501' ||
    code === '403' ||
    lower.includes('maker') ||
    lower.includes('approver') ||
    lower.includes('permission') ||
    lower.includes('not authorized') ||
    lower.includes('denied') ||
    lower.includes('role')
  ) {
    return new TypedCorrectionSubmitError(
      'ROLE_DENIED',
      'Your current Office review role is not permitted to submit ordinary payment correction requests.',
      message,
    );
  }
  if (
    code === '22023' ||
    code === '23514' ||
    code === 'P0001' ||
    lower.includes('invalid') ||
    lower.includes('must be') ||
    lower.includes('required')
  ) {
    return new TypedCorrectionSubmitError(
      'VALIDATION_ERROR',
      message || 'Correction request failed server-side validation.',
      message,
    );
  }
  return new TypedCorrectionSubmitError(
    'TRANSPORT_ERROR',
    message || 'Unable to reach the Office correction service.',
    message,
  );
}

/**
 * Submit an ordinary typed payment correction request against the canonical typed RPC
 * (`payment_v1_office_initiate_typed_correction`).
 *
 * Honesty contract:
 * - Never fabricates `requested_outcome` or `evidence_note`
 * - Never copies `reason` into an evidence column to satisfy legacy `payment_v1_office_initiate_correction`
 * - Fails closed with `CONTRACT_UNAVAILABLE` if the typed RPC is not yet deployed on SQL
 */
export async function submitTypedOfficeInitiatedCorrection(
  input: TypedOfficeCorrectionSubmission,
): Promise<TypedOfficeCorrectionReceipt> {
  if (!isSharedAuditMode() && !(await isVerifiedOfficeCmsPublisher())) {
    throw new TypedCorrectionSubmitError(
      'ROLE_DENIED',
      'Verified Office Super Admin sign-in is required for ordinary correction.',
    );
  }

  let db: Awaited<ReturnType<typeof authenticatedClient>>;
  try {
    db = await authenticatedClient();
  } catch (error) {
    throw new TypedCorrectionSubmitError(
      'SESSION_EXPIRED',
      error instanceof Error ? error.message : 'Verified Office officer sign-in is required',
    );
  }

  const trimmedReason = input.reason.trim();
  const reasonBytes = typeof TextEncoder !== 'undefined'
    ? new TextEncoder().encode(trimmedReason).length
    : trimmedReason.length;
  const hasAnyChange = Boolean(
    input.changedFields.assessmentYear ||
    input.changedFields.circle ||
    input.changedFields.paymentHead,
  );

  if (
    !uuidPattern.test(input.paymentId) ||
    !uuidPattern.test(input.idempotencyKey) ||
    !/^\d{12,13}$/.test(input.taxpayerTin) ||
    !input.originalReference.trim() ||
    !hasAnyChange ||
    trimmedReason.length < 10 ||
    trimmedReason.length > 1000 ||
    reasonBytes > 4000 ||
    (input.proposedCircle !== null && input.proposedCircle.length > 120)
  ) {
    throw new TypedCorrectionSubmitError(
      'VALIDATION_ERROR',
      'Complete a verified payment, at least one changed value, and a valid correction reason.',
    );
  }

  let rpcResult: { data: unknown; error: { code?: string; message?: string; details?: string } | null };
  try {
    rpcResult = await db.rpc('payment_v1_office_initiate_typed_correction', {
      p_payment_id: input.sourcePaymentId,
      p_taxpayer_tin: input.taxpayerTin,
      p_original_reference: input.originalReference,
      p_allocation_id: input.allocationId,
      p_allocation_index: input.allocationIndex,
      p_current_assessment_year: input.currentAssessmentYear,
      p_proposed_assessment_year: input.proposedAssessmentYear,
      p_current_circle: input.currentCircle,
      p_proposed_circle: input.proposedCircle,
      p_current_payment_head_code: input.currentPaymentHeadCode,
      p_proposed_payment_head_code: input.proposedPaymentHeadCode,
      p_reason: trimmedReason,
      p_idempotency_key: input.idempotencyKey,
    });
  } catch (error) {
    throw new TypedCorrectionSubmitError(
      'TRANSPORT_ERROR',
      error instanceof Error ? error.message : 'Network error while submitting correction request.',
    );
  }

  if (rpcResult.error) {
    throw classifyRpcError(rpcResult.error);
  }

  const data = rpcResult.data as Record<string, unknown> | null;
  if (!data || typeof data !== 'object' || !uuidPattern.test(String(data.caseId ?? '')) || data.queued !== true) {
    throw new TypedCorrectionSubmitError(
      'UNCONFIRMED',
      'Office SQL did not confirm durable receipt of the correction request.',
    );
  }

  return {
    caseId: String(data.caseId),
    queued: true,
    replayed: data.replayed === true,
    deliveryState: typeof data.deliveryState === 'string' ? data.deliveryState : null,
    submittedAt: typeof data.createdAt === 'string' ? data.createdAt : null,
  };
}

