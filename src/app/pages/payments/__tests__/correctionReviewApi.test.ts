import { afterEach, describe, expect, it, vi } from "vitest";
import { getAuditSqlClient, isSharedAuditMode } from "../../audit/auditSharedSql";
import {getOfficeCmsAuthClient,isVerifiedOfficeCmsPublisher} from "../../../services/officeCmsBridge";
vi.mock("../../../services/officeCmsBridge",()=>({getOfficeCmsAuthClient:vi.fn(),isVerifiedOfficeCmsPublisher:vi.fn().mockResolvedValue(false)}));
import { listOfficeCorrectionInquiries, submitOfficeCorrectionDecision, submitOfficeInitiatedCorrection, listOfficeInitiatedCorrections } from "../correctionReviewApi";

vi.mock("../../audit/auditSharedSql", () => ({
  getAuditSqlClient: vi.fn(),
  isSharedAuditMode: vi.fn(),
}));

const user = { id: "office-officer-1", is_anonymous: false };
const correction = {
  requestId: "80000000-0000-4000-8000-000000000001",
  sourceEventId: "80000000-0000-4000-8000-000000000011",
  sourceEventType: "CORRECTION_SUBMITTED",
  originalReference: "SYN-REF-003",
  reason: "A synthetic correction request",
  requestedOutcome: "Review the payment attribution",
  evidenceState: "PENDING_EVIDENCE",
  changeKind: "CIRCLE",
  oldValue: "Circle A",
  newValue: "Circle B",
  createdAt: "2026-10-29T17:00:00.000Z",
  reviewState: "PENDING_OFFICER",
  reviewRevision: 1,
  reviewUpdatedAt: "2026-10-29T17:00:00.000Z",
  pendingDelivery: false,
  deliveryState: null,
  lastDeliveryError: null,
  availableActions: ["MAKER_ACKNOWLEDGE"],
};
type RpcResult = { data?: unknown; error?: { message: string } | null };

function setupClient(rpcResults: RpcResult[] = [{
  data: { role: "MAKER", items: [correction], nextCursor: null }, error: null,
}]) {
  let call = 0;
  const client = {
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user }, error: null }) },
    rpc: vi.fn().mockImplementation(async () => {
      const result = rpcResults[Math.min(call, rpcResults.length - 1)];
      call++;
      return result;
    }),
  };
  vi.mocked(getAuditSqlClient).mockReturnValue(client as never);
  vi.mocked(isSharedAuditMode).mockReturnValue(true);
  return client;
}

afterEach(() => {vi.clearAllMocks();vi.mocked(isVerifiedOfficeCmsPublisher).mockResolvedValue(false);});

describe("Office correction review SQL adapter", () => {
  it("stays disabled outside the existing shared SQL mode and makes no fallback request", async () => {
    vi.mocked(isSharedAuditMode).mockReturnValue(false);
    await expect(listOfficeCorrectionInquiries()).resolves.toEqual({
      enabled: false, role: null, items: [],
    });
    expect(getAuditSqlClient).not.toHaveBeenCalled();
  });

  it("requires the existing verified Office session and returns the server role and complete queue", async () => {
    const client = setupClient();
    await expect(listOfficeCorrectionInquiries()).resolves.toMatchObject({
      enabled: true, role: "MAKER", items: [{ requestId: correction.requestId, decisionHistory: [] }],
    });
    expect(client.auth.getUser).toHaveBeenCalledOnce();
    expect(client.rpc).toHaveBeenCalledWith("payment_v1_correction_queue_page", {
      p_limit: 200, p_after_received_at: null, p_after_request_id: null,
    });
  });

  it("keeps unsolicited-payment allegations distinct without changing Office decisions", async () => {
    setupClient([{ data: { role: "MAKER", items: [{
      ...correction, caseKind: "UNSOLICITED_PAYMENT_REPORT",
    }], nextCursor: null }, error: null }]);
    await expect(listOfficeCorrectionInquiries()).resolves.toMatchObject({
      items: [{ requestId: correction.requestId, caseKind: "UNSOLICITED_PAYMENT_REPORT" }],
    });
    setupClient([{ data: { role: "MAKER", items: [{
      ...correction, caseKind: "FORGED_CASE_KIND",
    }], nextCursor: null }, error: null }]);
    await expect(listOfficeCorrectionInquiries()).rejects.toThrow(
      "Invalid correction case category",
    );
    // The existing case rows remain readable without a newly supplied category.
    setupClient([{ data: { role: "MAKER", items: [correction], nextCursor: null }, error: null }]);
    await expect(listOfficeCorrectionInquiries()).resolves.toMatchObject({
      items: [{ caseKind: "CORRECTION_REVIEW" }],
    });
  });

  it("preserves the verified source allocation and rejects an orphan allocation", async () => {
    const parent = {
      ...correction,
      sourcePaymentId: "80000000-0000-4000-8000-000000000041",
      sourcePaymentKind: "TAXPAY_STORY_PAYMENT",
      targetAllocationId: "ws3-verified-other-recipient",
    };
    setupClient([{ data: { role: "MAKER", items: [parent], nextCursor: null }, error: null }]);
    await expect(listOfficeCorrectionInquiries()).resolves.toMatchObject({
      items: [{ requestId: correction.requestId,
        targetAllocationId: "ws3-verified-other-recipient" }],
    });
    setupClient([{ data: { role: "MAKER", items: [{
      ...correction, targetAllocationId: "ws3-unverified-allocation",
    }], nextCursor: null }, error: null }]);
    await expect(listOfficeCorrectionInquiries()).rejects.toThrow(
      "Invalid correction target allocation",
    );
  });

  it("follows every correction page using the exact timestamp and UUID cursor", async () => {
    const nextCursor = { receivedAt: "2026-10-29T17:00:00.000Z", requestId: correction.requestId };
    const older = { ...correction, requestId: "80000000-0000-4000-8000-000000000002" };
    const client = setupClient([
      { data: { role: "MAKER", items: [correction], nextCursor }, error: null },
      { data: { role: "MAKER", items: [older], nextCursor: null }, error: null },
    ]);
    await expect(listOfficeCorrectionInquiries()).resolves.toMatchObject({
      enabled: true, role: "MAKER",
      items: [{ requestId: correction.requestId }, { requestId: older.requestId }],
    });
    expect(client.rpc).toHaveBeenCalledTimes(2);
    expect(client.rpc).toHaveBeenNthCalledWith(2, "payment_v1_correction_queue_page", {
      p_limit: 200, p_after_received_at: nextCursor.receivedAt,
      p_after_request_id: nextCursor.requestId,
    });
  });

  it("fails closed when a cursor repeats instead of returning a partial history", async () => {
    const nextCursor = { receivedAt: "2026-10-29T17:00:00.000Z", requestId: correction.requestId };
    setupClient([
      { data: { role: "MAKER", items: [correction], nextCursor }, error: null },
      { data: { role: "MAKER", items: [], nextCursor }, error: null },
    ]);
    await expect(listOfficeCorrectionInquiries()).rejects.toThrow(
      "Correction history page did not advance; retry",
    );
  });

  it("preserves only validated, TaxPay-acknowledged decision history", async () => {
    const decisionHistory = [
      { messageId: "90000000-0000-4000-8000-000000000011",
        action: "MAKER_ACKNOWLEDGE", role: "MAKER",
        officerUid: "80000000-0000-4000-8000-000000000011",
        reason: "Synthetic accepted maker event",
        occurredAt: "2026-10-29T17:05:00.000Z", deliveryState: "ACKNOWLEDGED" },
      { messageId: "90000000-0000-4000-8000-000000000012",
        action: "REVIEWER_VERIFY", role: "REVIEWER",
        officerUid: "80000000-0000-4000-8000-000000000012",
        reason: "Synthetic accepted reviewer event",
        occurredAt: "2026-10-29T17:06:00.000Z", deliveryState: "ACKNOWLEDGED" },
    ];
    setupClient([{ data: { role: "MAKER", items: [{ ...correction, decisionHistory }], nextCursor: null }, error: null }]);
    await expect(listOfficeCorrectionInquiries()).resolves.toMatchObject({ items: [{ decisionHistory }] });
  });

  it("rejects fabricated officer identity or malformed audit reasoning", async () => {
    for (const changed of [
      { officerUid: "not-an-officer-uuid", reason: "Valid recorded reason" },
      { officerUid: "80000000-0000-4000-8000-000000000011", reason: 42 },
    ]) {
      setupClient([{ data: { role: "MAKER", items: [{
        ...correction,
        decisionHistory: [{
          messageId: "90000000-0000-4000-8000-000000000011",
          action: "MAKER_ACKNOWLEDGE", role: "MAKER",
          occurredAt: "2026-10-29T17:05:00.000Z", deliveryState: "ACKNOWLEDGED",
          ...changed,
        }],
      }], nextCursor: null }, error: null }]);
      await expect(listOfficeCorrectionInquiries()).rejects.toThrow(
        "Invalid correction decision audit provenance",
      );
    }
  });

  it("preserves the older authorized SQL history without new audit fields", async () => {
    const history = [{
      messageId: "90000000-0000-4000-8000-000000000011",
      action: "MAKER_ACKNOWLEDGE", role: "MAKER",
      occurredAt: "2026-10-29T17:05:00.000Z", deliveryState: "ACKNOWLEDGED",
    }];
    setupClient([{ data: { role: "MAKER", items: [{
      ...correction, decisionHistory: history,
    }], nextCursor: null }, error: null }]);
    await expect(listOfficeCorrectionInquiries()).resolves.toMatchObject({
      items: [{decisionHistory: [{officerUid: null, reason: null}]}],
    });
  });

  it("rejects unacknowledged or malformed correction decision history", async () => {
    setupClient([{ data: { role: "MAKER", items: [{
      ...correction,
      decisionHistory: [{
        messageId: "90000000-0000-4000-8000-000000000013",
        action: "APPROVER_CLOSE", role: "APPROVER",
        occurredAt: "2026-10-29T17:07:00.000Z", deliveryState: "PENDING",
      }],
    }], nextCursor: null }, error: null }]);
    await expect(listOfficeCorrectionInquiries()).rejects.toThrow(
      "Invalid or unacknowledged correction decision event",
    );
  });

  it("does not call queue RPC when the current Office session is absent", async () => {
    const client = setupClient();
    client.auth.getUser.mockResolvedValue({ data: { user: null }, error: null } as never);
    await expect(listOfficeCorrectionInquiries()).rejects.toThrow("Verified Office officer sign-in is required");
    expect(client.rpc).not.toHaveBeenCalled();
  });

  it("submits the Office decision to the existing authenticated SQL RPC", async () => {
    const client = setupClient([{
      data: { messageId: "90000000-0000-4000-8000-000000000001", queued: true, replayed: false },
      error: null,
    }]);
    const result = await submitOfficeCorrectionDecision(
      correction.requestId, "MAKER_ACKNOWLEDGE",
      "The submitted reference is ready for reviewer verification.",
      "90000000-0000-4000-8000-000000000002",
    );
    expect(result).toEqual({
      messageId: "90000000-0000-4000-8000-000000000001", queued: true, replayed: false,
    });
    expect(client.rpc).toHaveBeenCalledWith("payment_v1_correction_officer_action", {
      p_request_id: correction.requestId, p_action: "MAKER_ACKNOWLEDGE",
      p_reason: "The submitted reference is ready for reviewer verification.",
      p_idempotency_key: "90000000-0000-4000-8000-000000000002",
    });
  });

  it("preserves bounded Unicode evidence from Taxpayer SQL without changing officer action", async () => {
    const evidence="বাংলা নথি ও ব্যাখ্যা\\nSupporting details for Office review";
    setupClient([{ data: { role: "MAKER", items: [{
      ...correction, evidenceNote: evidence,
    }], nextCursor: null }, error: null }]);
    await expect(listOfficeCorrectionInquiries()).resolves.toMatchObject({
      items: [{ evidenceNote: evidence, availableActions: ["MAKER_ACKNOWLEDGE"] }],
    });
    setupClient([{ data: { role: "MAKER", items: [{
      ...correction, evidenceNote: "অ".repeat(2001),
    }], nextCursor: null }, error: null }]);
    await expect(listOfficeCorrectionInquiries()).rejects.toThrow(
      "Invalid correction supporting evidence",
    );
    setupClient([{ data: { role: "MAKER", items: [correction], nextCursor: null }, error: null }]);
    await expect(listOfficeCorrectionInquiries()).resolves.toMatchObject({
      items: [{ evidenceNote: null }],
    });
  });

  it("surfaces SQL errors without substituting local correction rows", async () => {
    setupClient([{ data: null, error: { message: "Active payment officer role required" } }]);
    await expect(listOfficeCorrectionInquiries()).rejects.toThrow("Active payment officer role required");
  });
});

describe("P6 Office initiated correction is durable, bounded and identity scoped",()=>{
  const input={
    paymentId:"80000000-0000-4000-8000-000000000041",
    taxpayerTin:"111111111111",originalReference:"SYN-PARENT-0001",
    reason:"The payer selected the wrong assessment year for this original payment",
    requestedOutcome:"Please review the original allocation and its assessment year",
    evidenceNote:"বাংলা বিবরণ: পুরোনো চালান এবং প্রাসঙ্গিক নথির তথ্য।",
    idempotencyKey:"80000000-0000-4000-8000-000000000071",
  };
  it("uses the current authorized Office session, stable idempotency and exact SQL RPC",async()=>{
    const client=setupClient([{
      data:{caseId:"80000000-0000-4000-8000-000000000081",queued:true,replayed:false},
      error:null,
    }]);
    const result=await submitOfficeInitiatedCorrection(input);
    expect(result.queued).toBe(true);
    expect(client.rpc).toHaveBeenCalledWith("payment_v1_office_initiate_correction",{
      p_payment_id:input.paymentId,p_taxpayer_tin:input.taxpayerTin,
      p_original_reference:input.originalReference,p_reason:input.reason,
      p_requested_outcome:input.requestedOutcome,p_evidence_note:input.evidenceNote,
      p_idempotency_key:input.idempotencyKey,
    });
  });
  it("rejects forged or oversized input before any writable RPC",async()=>{
    const client=setupClient();
    await expect(submitOfficeInitiatedCorrection({...input,taxpayerTin:"000"})).rejects.toThrow();
    await expect(submitOfficeInitiatedCorrection({...input,evidenceNote:"x".repeat(2001)})).rejects.toThrow();
    expect(client.rpc).not.toHaveBeenCalled();
  });
  it("reads pending Office origin status without inventing a taxpayer confirmation",async()=>{
    setupClient([{data:{role:"MAKER",items:[{
      caseId:"80000000-0000-4000-8000-000000000081",
      sourcePaymentId:input.paymentId,originalReference:input.originalReference,
      taxpayerTin:input.taxpayerTin,reason:input.reason,
      requestedOutcome:input.requestedOutcome,evidenceNote:input.evidenceNote,
      officerRole:"MAKER",createdAt:"2026-11-16T04:10:00Z",
      deliveryState:"ACKNOWLEDGED",sourceConfirmed:false,sourceReviewState:null,
    }]},error:null}]);
    await expect(listOfficeInitiatedCorrections()).resolves.toMatchObject([
      {sourceConfirmed:false,deliveryState:"ACKNOWLEDGED"},
    ]);
  });
});

describe("R10 original report Super Admin session",()=>{
 it("uses only the verified Office session and direct report actions",async()=>{
  const client=setupClient([{data:{role:"SUPER_ADMIN",items:[{...correction,caseKind:"UNSOLICITED_PAYMENT_REPORT",availableActions:["APPROVE","REJECT"]}],nextCursor:null},error:null},{data:null,error:{code:"42501",message:"Ordinary correction role not available"} as never},{data:{messageId:"decision",queued:true},error:null}]);
  vi.mocked(isSharedAuditMode).mockReturnValue(false);
  vi.mocked(isVerifiedOfficeCmsPublisher).mockResolvedValue(true);
  vi.mocked(getOfficeCmsAuthClient).mockReturnValue(client as never);
  await expect(listOfficeCorrectionInquiries()).resolves.toMatchObject({role:"SUPER_ADMIN",items:[{availableActions:["APPROVE","REJECT"]}]});
  expect(client.rpc).toHaveBeenCalledWith("payment_v1_original_report_queue_page",expect.anything());
  expect(client.rpc).toHaveBeenCalledWith("payment_v1_correction_queue_page",expect.anything());
  await expect(submitOfficeCorrectionDecision(correction.requestId,"APPROVE","Valid report decision","request")).resolves.toMatchObject({queued:true});
  expect(client.rpc).toHaveBeenCalledWith("payment_v1_original_report_action",expect.objectContaining({p_action:"APPROVE"}));
  await expect(submitOfficeCorrectionDecision(correction.requestId,"MAKER_ACKNOWLEDGE","Valid report decision","request")).rejects.toThrow();
 });
});

describe("Typed ordinary Office correction RPC contract & capabilities", async () => {
  const api = await import("../correctionReviewApi");

  const validTypedPayload = {
    paymentId: "80000000-0000-4000-8000-000000000041",
    sourcePaymentId: "80000000-0000-4000-8000-000000000041",
    originalReference: "ACH-2026-0041",
    taxpayerTin: "111111111111",
    allocationId: "alloc-1",
    allocationIndex: 0,
    currentAssessmentYear: "2025-26",
    proposedAssessmentYear: "2024-2025",
    currentCircle: "Circle-04",
    proposedCircle: "Circle-04",
    currentPaymentHeadCode: "1111101",
    proposedPaymentHeadCode: "1111101",
    changedFields: { assessmentYear: true, circle: false, paymentHead: false },
    reason: "Payer selected 2025-26 instead of 2024-2025 on the original challan.",
    idempotencyKey: "80000000-0000-4000-8000-000000000091",
  };

  it("distinguishes ordinary correction read and initiation roles cleanly", () => {
    expect(api.canReadOrdinaryCorrections({ enabled: true, role: "MAKER", items: [] })).toBe(true);
    expect(api.canReadOrdinaryCorrections({ enabled: true, role: "REVIEWER", items: [] })).toBe(true);
    expect(api.canReadOrdinaryCorrections({ enabled: true, role: "APPROVER", items: [] })).toBe(true);
    expect(api.canReadOrdinaryCorrections({ enabled: true, role: "SUPER_ADMIN", items: [] })).toBe(false);
    expect(api.canReadOrdinaryCorrections({ enabled: false, role: null, items: [] })).toBe(false);
    expect(api.canReadOrdinaryCorrections({ enabled: true, role: "SUPER_ADMIN", items: [], ordinaryCorrectionsRead: true })).toBe(true);

    expect(api.canInitiateOrdinaryCorrection({ enabled: true, role: "MAKER", items: [] })).toBe(true);
    expect(api.canInitiateOrdinaryCorrection({ enabled: true, role: "APPROVER", items: [] })).toBe(true);
    expect(api.canInitiateOrdinaryCorrection({ enabled: true, role: "REVIEWER", items: [] })).toBe(false);
    expect(api.canInitiateOrdinaryCorrection({ enabled: true, role: "SUPER_ADMIN", items: [] })).toBe(false);
    expect(api.canInitiateOrdinaryCorrection({ enabled: true, role: "SUPER_ADMIN", items: [], ordinaryCorrectionsRead: true })).toBe(true);
  });

  it("calls payment_v1_office_initiate_typed_correction without fabricating requestedOutcome or evidenceNote", async () => {
    const client = setupClient([
      {
        data: {
          caseId: "80000000-0000-4000-8000-000000000099",
          queued: true,
          replayed: false,
          deliveryState: "QUEUED",
        },
        error: null,
      },
    ]);
    const receipt = await api.submitTypedOfficeInitiatedCorrection(validTypedPayload);
    expect(receipt).toMatchObject({
      caseId: "80000000-0000-4000-8000-000000000099",
      queued: true,
      replayed: false,
    });
    expect(client.rpc).toHaveBeenCalledWith("payment_v1_office_initiate_typed_correction", {
      p_payment_id: validTypedPayload.sourcePaymentId,
      p_taxpayer_tin: validTypedPayload.taxpayerTin,
      p_original_reference: validTypedPayload.originalReference,
      p_allocation_id: "alloc-1",
      p_allocation_index: 0,
      p_current_assessment_year: "2025-26",
      p_proposed_assessment_year: "2024-2025",
      p_current_circle: "Circle-04",
      p_proposed_circle: "Circle-04",
      p_current_payment_head_code: "1111101",
      p_proposed_payment_head_code: "1111101",
      p_reason: validTypedPayload.reason,
      p_idempotency_key: validTypedPayload.idempotencyKey,
    });
    const sentParams = client.rpc.mock.calls[0][1] as Record<string, unknown>;
    expect(sentParams).not.toHaveProperty("p_requested_outcome");
    expect(sentParams).not.toHaveProperty("p_evidence_note");
  });

  it("routes verified ordinary decisions, typed submission and nullable evidence history through the actual Super Admin session", async () => {
    const ordinary = {...correction,caseKind:"CORRECTION_REVIEW",availableActions:["APPROVE","REJECT"]};
    const report = {...correction,requestId:"80000000-0000-4000-8000-000000000002",caseKind:"UNSOLICITED_PAYMENT_REPORT",availableActions:["APPROVE","REJECT"]};
    const caseId="80000000-0000-4000-8000-000000000099";
    const client=setupClient([
      {data:{role:"SUPER_ADMIN",items:[report],nextCursor:null},error:null},
      {data:{role:"SUPER_ADMIN",items:[ordinary],nextCursor:null},error:null},
      {data:{messageId:"ordinary-decision",queued:true},error:null},
      {data:{caseId,queued:true,deliveryState:"QUEUED"},error:null},
      {data:{items:[{caseId,sourcePaymentId:validTypedPayload.sourcePaymentId,originalReference:validTypedPayload.originalReference,
        taxpayerTin:validTypedPayload.taxpayerTin,reason:validTypedPayload.reason,requestedOutcome:"Assessment year: 2024-2025",
        evidenceNote:null,typedCorrection:{allocationId:"alloc-1",allocationIndex:0,currentAY:"2025-26",proposedAY:"2024-2025",
          currentCircle:"Circle-04",proposedCircle:"Circle-04",currentHeadCode:"1111101",proposedHeadCode:"1111101"},
        officerRole:"SUPER_ADMIN",createdAt:"2026-12-09T00:00:00Z",deliveryState:"QUEUED",sourceConfirmed:false,sourceReviewState:null}]},error:null},
    ]);
    vi.mocked(isSharedAuditMode).mockReturnValue(false);
    vi.mocked(isVerifiedOfficeCmsPublisher).mockResolvedValue(true);
    vi.mocked(getOfficeCmsAuthClient).mockReturnValue(client as never);
    const queue=await api.listOfficeCorrectionInquiries();
    expect(queue).toMatchObject({role:"SUPER_ADMIN",ordinaryCorrectionsRead:true,items:[{requestId:report.requestId},{requestId:ordinary.requestId}]});
    expect(api.canInitiateOrdinaryCorrection(queue)).toBe(true);
    await expect(api.submitOfficeCorrectionDecision(ordinary.requestId,"APPROVE","Verified ordinary decision","request","CORRECTION_REVIEW")).resolves.toMatchObject({queued:true});
    expect(client.rpc).toHaveBeenCalledWith("payment_v1_correction_officer_action",expect.objectContaining({p_request_id:ordinary.requestId,p_action:"APPROVE"}));
    await expect(api.submitTypedOfficeInitiatedCorrection(validTypedPayload)).resolves.toMatchObject({caseId,queued:true});
    await expect(api.listOfficeInitiatedCorrections()).resolves.toMatchObject([{caseId,evidenceNote:null,sourceConfirmed:false}]);
    expect(getAuditSqlClient).not.toHaveBeenCalled();
  });

  it("denies unverified direct typed submission without contacting SQL", async () => {
    const client=setupClient();
    vi.mocked(isSharedAuditMode).mockReturnValue(false);
    vi.mocked(isVerifiedOfficeCmsPublisher).mockResolvedValue(false);
    await expect(api.submitTypedOfficeInitiatedCorrection(validTypedPayload)).rejects.toMatchObject({code:"ROLE_DENIED"});
    expect(client.rpc).not.toHaveBeenCalled();
  });

  it("fails closed with CONTRACT_UNAVAILABLE when the typed RPC is not deployed on SQL", async () => {
    setupClient([
      {
        data: null,
        error: {
          code: "PGRST202",
          message: "Could not find the function public.payment_v1_office_initiate_typed_correction",
        } as never,
      },
    ]);
    await expect(api.submitTypedOfficeInitiatedCorrection(validTypedPayload)).rejects.toMatchObject({
      name: "TypedCorrectionSubmitError",
      code: "CONTRACT_UNAVAILABLE",
    });
  });

  it("classifies role denial and expired sessions distinctly without pretending success", async () => {
    setupClient([{ data: null, error: { code: "42501", message: "Active Maker or Approver role required" } as never }]);
    await expect(api.submitTypedOfficeInitiatedCorrection(validTypedPayload)).rejects.toMatchObject({
      code: "ROLE_DENIED",
    });

    const client = setupClient();
    client.auth.getUser.mockResolvedValue({ data: { user: null }, error: null } as never);
    await expect(api.submitTypedOfficeInitiatedCorrection(validTypedPayload)).rejects.toMatchObject({
      code: "SESSION_EXPIRED",
    });
  });
});


describe('Office applied correction readback (existing typed SQL history)',()=>{
 const caseId='80000000-0000-4000-8000-000000000081';
 const paymentId='80000000-0000-4000-8000-000000000082';
 const typedCorrection={allocationId:'alloc-1',allocationIndex:0,currentAY:'2025-26',proposedAY:'2024-2025',
   currentCircle:'Circle-04',proposedCircle:'Circle-04',currentHeadCode:'1111101',proposedHeadCode:'1111101'};
 const sourceAppliedCorrection={paymentId,decisionMessageId:caseId,sourceProject:'v2',allocationId:'alloc-1',allocationIndex:0,
   assessmentYear:'2024-2025',circle:'Circle-04',headCode:'1111101'};
 const row={caseId,sourcePaymentId:paymentId,originalReference:'SYN-REF-003',taxpayerTin:'111111111111',
   reason:'Correct the assessment year',requestedOutcome:'Assessment year: 2024-2025',evidenceNote:null,
   officerRole:'SUPER_ADMIN',createdAt:'2026-12-09T00:00:00Z',deliveryState:'ACKNOWLEDGED',
   sourceConfirmed:true,sourceReviewState:'APPROVED',typedCorrection,sourceAppliedCorrection};
 const load=(value:unknown)=>{setupClient([{data:{role:'SUPER_ADMIN',items:[value]},error:null}]);return listOfficeInitiatedCorrections();};
 it('retains verified applied values, null evidence and exact source identity',async()=>{
   await expect(load(row)).resolves.toMatchObject([{caseId,typedCorrection,sourceAppliedCorrection,evidenceNote:null}]);
 });
 it('does not claim application from a queued proposal',async()=>{
   await expect(load({...row,sourceConfirmed:false,sourceReviewState:null,deliveryState:'QUEUED',sourceAppliedCorrection:null}))
     .resolves.toMatchObject([{typedCorrection,sourceAppliedCorrection:null}]);
 });
 it.each([
   {...row,sourceAppliedCorrection:null},
   {...row,typedCorrection:null,evidenceNote:'Legacy evidence'},
   {...row,sourceConfirmed:false},
   {...row,deliveryState:'QUEUED'},
   {...row,sourceReviewState:'PENDING_OFFICER'},
   {...row,sourceAppliedCorrection:{...sourceAppliedCorrection,paymentId:caseId}},
   {...row,sourceAppliedCorrection:{...sourceAppliedCorrection,decisionMessageId:paymentId}},
   {...row,sourceAppliedCorrection:{...sourceAppliedCorrection,sourceProject:'original'}},
   {...row,sourceAppliedCorrection:{...sourceAppliedCorrection,allocationId:'foreign'}},
   {...row,sourceAppliedCorrection:{...sourceAppliedCorrection,allocationIndex:1}},
   {...row,sourceAppliedCorrection:{...sourceAppliedCorrection,assessmentYear:'2027-28'}},
 ])('rejects unconfirmed, mismatched or incomplete readback',async(value)=>{
   await expect(load(value)).rejects.toThrow();
 });
});
