-- Forward-only alignment of the exact typed Office form contract.
BEGIN;
-- Legacy cases still require evidence. Typed cases may have no separate evidence note.
ALTER TABLE payment_sync.office_initiated_corrections ALTER COLUMN evidence_note DROP NOT NULL;
CREATE FUNCTION payment_sync.enqueue_verified_office_correction(
 p_payment_id uuid,p_taxpayer_tin text,p_original_reference text,
 p_reason text,p_requested_outcome text,p_evidence_note text,p_idempotency_key uuid,
 p_typed boolean
) RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path TO ''
AS $office$
DECLARE v_actor uuid := auth.uid();v_origin text;v_role text;
 v_reason text := pg_catalog.btrim(p_reason);
 v_outcome text := pg_catalog.btrim(p_requested_outcome);
 v_case payment_sync.office_initiated_corrections%ROWTYPE;
 v_case_id uuid := gen_random_uuid();
BEGIN
 IF v_actor IS NULL OR p_payment_id IS NULL OR p_idempotency_key IS NULL THEN
  RAISE EXCEPTION 'Authorized Office officer and original payment are required'
    USING ERRCODE='42501';
 END IF;
 SELECT s.origin INTO v_origin FROM payment_sync.settings s WHERE s.singleton;
 IF v_origin IS DISTINCT FROM 'OFFICE_SQL' THEN
   RAISE EXCEPTION 'Office-only correction initiation' USING ERRCODE='42501';
 END IF;
  IF NOT payment_sync.is_existing_correction_super_admin() THEN RAISE EXCEPTION 'Verified Office Super Admin required' USING ERRCODE='42501'; END IF;
  v_role := 'SUPER_ADMIN';
 IF p_original_reference IS NULL OR
    p_original_reference !~ '^[A-Za-z0-9][A-Za-z0-9._/-]{5,79}$' OR
    p_taxpayer_tin IS NULL OR p_taxpayer_tin !~ '^[0-9]{12,13}$' OR
    v_reason IS NULL OR char_length(v_reason) NOT BETWEEN 10 AND 1000 OR
    v_outcome IS NULL OR char_length(v_outcome) NOT BETWEEN 10 AND 600 OR
    p_typed IS NULL OR (p_evidence_note IS NULL AND NOT p_typed) OR
    (p_evidence_note IS NOT NULL AND (char_length(btrim(p_evidence_note)) NOT BETWEEN 10 AND 2000 OR
    octet_length(p_evidence_note)>8000)) OR octet_length(v_reason)>4000 THEN
   RAISE EXCEPTION 'Invalid Office correction inputs';
 END IF;
 IF NOT EXISTS (
   SELECT 1 FROM demo_payment.story_payments p
   WHERE p.id=p_payment_id AND p.data->>'origin'='TAXPAY_UI'
     AND p.status='SIMULATED_SUCCESS'
     AND (
       p.id::text=p_original_reference OR
       p.data#>>'{details,receiptReference}'=p_original_reference OR
       p.data#>>'{details,receiptSnapshot,challanNo}'=p_original_reference
     )
     AND (
       p.data#>>'{details,taxpayerTin}'=p_taxpayer_tin OR
       EXISTS (
         SELECT 1 FROM pg_catalog.jsonb_array_elements(
           CASE WHEN pg_catalog.jsonb_typeof(p.data#>'{details,allocations}')='array'
             THEN p.data#>'{details,allocations}' ELSE '[]'::jsonb END
         ) AS line(value)
         WHERE line.value->>'taxpayerTin'=p_taxpayer_tin
       )
     )
 ) THEN
    RAISE EXCEPTION 'OFFICE_CORRECTION_ORIGINAL_PAYMENT_NOT_VERIFIED';
 END IF;
 INSERT INTO payment_sync.office_initiated_corrections (
    case_id,source_payment_id,original_reference,taxpayer_tin,reason,
    requested_outcome,evidence_note,initiated_by,officer_role,idempotency_key)
 VALUES (v_case_id,p_payment_id,p_original_reference,p_taxpayer_tin,v_reason,
    v_outcome,p_evidence_note,v_actor,v_role,p_idempotency_key)
 ON CONFLICT (initiated_by,idempotency_key) DO NOTHING;
 SELECT * INTO v_case FROM payment_sync.office_initiated_corrections c
  WHERE c.initiated_by=v_actor AND c.idempotency_key=p_idempotency_key;
 IF v_case.case_id IS NULL OR v_case.source_payment_id IS DISTINCT FROM p_payment_id
   OR v_case.taxpayer_tin IS DISTINCT FROM p_taxpayer_tin
   OR v_case.original_reference IS DISTINCT FROM p_original_reference
   OR v_case.reason IS DISTINCT FROM v_reason
   OR v_case.requested_outcome IS DISTINCT FROM v_outcome
   OR v_case.evidence_note IS DISTINCT FROM p_evidence_note THEN
     RAISE EXCEPTION 'Conflicting Office correction idempotency replay';
 END IF;
 INSERT INTO payment_sync.control_outbox(message_id,request_id,target_origin,payload)
 VALUES(v_case.case_id,v_case.case_id,'TAXPAY_SQL',pg_catalog.jsonb_build_object(
   'schemaVersion','1.0.0','commandType','OFFICE_CORRECTION_INITIATED',
   'origin','OFFICE_SQL','messageId',v_case.case_id,'requestId',v_case.case_id,
   'sourcePaymentId',v_case.source_payment_id,
   'originalReference',v_case.original_reference,'taxpayerTin',v_case.taxpayer_tin,
   'reason',v_case.reason,'requestedOutcome',v_case.requested_outcome,
   'evidenceNote',v_case.evidence_note,'officerUid',v_case.initiated_by,
   'officerRole',v_case.officer_role,'occurredAt',v_case.created_at
 ))
 ON CONFLICT(message_id) DO NOTHING;
 RETURN pg_catalog.jsonb_build_object('caseId',v_case.case_id,
   'queued',true,'replayed',v_case.case_id<>v_case_id,
   'status','AWAITING_TAXPAYER_SOURCE_VERIFICATION');
END;
$office$;
REVOKE ALL ON FUNCTION payment_sync.enqueue_verified_office_correction(uuid,text,text,text,text,text,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;

-- Preserve the deployed seven-argument ABI and all legacy evidence validation.
CREATE OR REPLACE FUNCTION public.payment_v1_office_initiate_correction(
 p_payment_id uuid,p_taxpayer_tin text,p_original_reference text,
 p_reason text,p_requested_outcome text,p_evidence_note text,p_idempotency_key uuid
) RETURNS jsonb LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path TO ''
AS $legacy$
 SELECT payment_sync.enqueue_verified_office_correction(p_payment_id,p_taxpayer_tin,p_original_reference,
  p_reason,p_requested_outcome,p_evidence_note,p_idempotency_key,false);
$legacy$;

-- Keep the existing typed overload and its ACL; change only the validated
-- typed enqueue call. Legacy public calls continue requiring evidence.
DO $compat$
DECLARE oid0 regprocedure:='public.payment_v1_office_initiate_correction(uuid,text,text,text,text,text,uuid,jsonb)'::regprocedure;
 olddef text; newdef text; beforemeta jsonb; aftermeta jsonb;
 old_text text:=$old$ v_queued:=public.payment_v1_office_initiate_correction(p_payment_id,p_taxpayer_tin,p_original_reference,
   p_reason,p_requested_outcome,p_evidence_note,p_idempotency_key);$old$;
 new_text text:=$new$ v_queued:=payment_sync.enqueue_verified_office_correction(p_payment_id,p_taxpayer_tin,p_original_reference,
   p_reason,p_requested_outcome,p_evidence_note,p_idempotency_key,true);$new$;
BEGIN
 SELECT jsonb_build_object('owner',proowner,'acl',proacl::text,'security',prosecdef,'volatility',provolatile,'config',proconfig)
  INTO beforemeta FROM pg_proc WHERE oid=oid0;
 olddef:=pg_get_functiondef(oid0);
 IF length(olddef)-length(replace(olddef,old_text,''))<>length(old_text) THEN
  RAISE EXCEPTION 'OFFICE_TYPED_FORM_BASELINE_MISMATCH';
 END IF;
 newdef:=replace(olddef,old_text,new_text);
 EXECUTE newdef;
 SELECT jsonb_build_object('owner',proowner,'acl',proacl::text,'security',prosecdef,'volatility',provolatile,'config',proconfig)
  INTO aftermeta FROM pg_proc WHERE oid=oid0;
 IF beforemeta IS DISTINCT FROM aftermeta OR pg_get_functiondef(oid0) IS DISTINCT FROM newdef THEN
  RAISE EXCEPTION 'OFFICE_TYPED_FORM_METADATA_DRIFT';
 END IF;
END;
$compat$;
-- Exact ABI used by the approved ten-field Office form on current Main.
-- The legacy requested outcome is a deterministic rendering of actual proposed
-- values, not a new user field. No separate evidence is invented.
CREATE FUNCTION public.payment_v1_office_initiate_typed_correction(
 p_payment_id uuid,p_taxpayer_tin text,p_original_reference text,
 p_allocation_id text,p_allocation_index integer,
 p_current_assessment_year text,p_proposed_assessment_year text,
 p_current_circle text,p_proposed_circle text,
 p_current_payment_head_code text,p_proposed_payment_head_code text,
 p_reason text,p_idempotency_key uuid
) RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path TO ''
AS $canonical_typed$
DECLARE
 v_year text:=coalesce(p_current_assessment_year,'');
 v_circle text:=coalesce(p_current_circle,'');
 v_head text:=coalesce(p_current_payment_head_code,'');
 v_new_year text:=coalesce(nullif(btrim(p_proposed_assessment_year),''),v_year);
 v_new_circle text:=coalesce(nullif(btrim(p_proposed_circle),''),v_circle);
 v_new_head text:=coalesce(nullif(btrim(p_proposed_payment_head_code),''),v_head);
 v_outcome text; v_queued jsonb; v_delivery text; v_created timestamptz;
BEGIN
 IF NOT payment_sync.is_existing_correction_super_admin() THEN
   RAISE EXCEPTION 'Verified Office Super Admin required' USING ERRCODE='42501';
 END IF;
 v_outcome:=concat_ws('; ',
   CASE WHEN v_new_year IS DISTINCT FROM v_year THEN 'Assessment year: '||v_new_year END,
   CASE WHEN v_new_circle IS DISTINCT FROM v_circle THEN 'Circle: '||v_new_circle END,
   CASE WHEN v_new_head IS DISTINCT FROM v_head THEN 'Payment head: '||v_new_head END);
 -- The existing typed overload is the authoritative source and no-op validator.
 v_queued:=public.payment_v1_office_initiate_correction(
   p_payment_id,p_taxpayer_tin,p_original_reference,p_reason,v_outcome,NULL::text,p_idempotency_key,
   jsonb_build_object('allocationId',p_allocation_id,'allocationIndex',p_allocation_index,
    'currentAY',v_year,'currentCircle',v_circle,'currentHeadCode',v_head,
    'proposedAY',v_new_year,'proposedCircle',v_new_circle,'proposedHeadCode',v_new_head));
 SELECT o.delivery_state,c.created_at INTO STRICT v_delivery,v_created
 FROM payment_sync.office_initiated_corrections c
 JOIN payment_sync.control_outbox o ON o.message_id=c.case_id
 WHERE c.case_id=(v_queued->>'caseId')::uuid AND c.initiated_by=auth.uid();
 RETURN v_queued||jsonb_build_object('deliveryState',v_delivery,'createdAt',v_created);
END;
$canonical_typed$;
REVOKE ALL ON FUNCTION public.payment_v1_office_initiate_typed_correction(uuid,text,text,text,integer,text,text,text,text,text,text,text,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.payment_v1_office_initiate_typed_correction(uuid,text,text,text,integer,text,text,text,text,text,text,text,uuid) TO authenticated;

COMMIT;
