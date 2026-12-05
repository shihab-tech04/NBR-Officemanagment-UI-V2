-- R10 original-source report lane only. Preserve ordinary correction and V2 roles, transport and history.
BEGIN;
CREATE OR REPLACE FUNCTION payment_sync.is_existing_correction_super_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO '' AS $admin$
 SELECT EXISTS (
   SELECT 1 FROM auth.users u
   WHERE u.id=auth.uid() AND u.id='a05f8fc6-a134-4a43-9b94-54881d858783'::uuid
     AND lower(u.email)=lower('shihabshajib01@gmail.com')
     AND u.email_confirmed_at IS NOT NULL AND u.deleted_at IS NULL
     AND NOT coalesce(u.is_anonymous,false)
     AND (u.banned_until IS NULL OR u.banned_until<=now())
 );
$admin$;
REVOKE ALL ON FUNCTION payment_sync.is_existing_correction_super_admin() FROM PUBLIC,anon,authenticated,service_role;
ALTER TABLE payment_sync.correction_mirrors DROP CONSTRAINT correction_mirrors_review_state_check;
ALTER TABLE payment_sync.correction_mirrors ADD CONSTRAINT correction_mirrors_review_state_check CHECK(review_state IN ('PENDING_OFFICER','MAKER_ACKNOWLEDGED','REVIEWER_VERIFIED','APPROVER_CLOSED','APPROVED','REJECTED'));
ALTER TABLE payment_sync.officer_decisions DROP CONSTRAINT officer_decisions_action_code_check;
ALTER TABLE payment_sync.officer_decisions ADD CONSTRAINT officer_decisions_action_code_check CHECK(action_code IN ('MAKER_ACKNOWLEDGE','REVIEWER_VERIFY','APPROVER_CLOSE','APPROVE','REJECT'));
ALTER TABLE payment_sync.officer_decisions DROP CONSTRAINT officer_decisions_officer_role_check;
ALTER TABLE payment_sync.officer_decisions ADD CONSTRAINT officer_decisions_officer_role_check CHECK(officer_role IN ('MAKER','REVIEWER','APPROVER','SUPER_ADMIN'));
CREATE OR REPLACE FUNCTION public.payment_v1_correction_queue(p_limit integer DEFAULT 200)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE v_actor uuid := auth.uid(); v_role text; v_items jsonb;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authenticated Office officer required'; END IF;
  SELECT r.role INTO v_role FROM payment_sync.officer_roles r
    WHERE r.user_uid=v_actor AND r.active AND r.role IN ('MAKER','REVIEWER','APPROVER');
  IF v_role IS NULL THEN RAISE EXCEPTION 'Active payment officer role required'; END IF;
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'Invalid page size'; END IF;
  SELECT coalesce(pg_catalog.jsonb_agg(x.item ORDER BY x.received_at DESC),'[]'::jsonb)
    INTO v_items FROM (
      SELECT m.received_at,pg_catalog.jsonb_build_object(
        'requestId',m.inquiry_id,
        'sourceEventId',m.source_event_id,
        'sourceEventType','CORRECTION_SUBMITTED',
        'originalReference',m.inquiry_payload->>'originalReference',
        'caseKind',coalesce(m.inquiry_payload->>'caseKind','CORRECTION_REVIEW'),
        'sourcePaymentId',m.source_payment_id,
        'sourcePaymentKind',m.source_payment_kind,
        'targetAllocationId',m.target_allocation_id,
        'reason',m.inquiry_payload->>'reason',
        'evidenceNote',m.inquiry_payload->>'evidenceNote',
        'requestedOutcome',m.inquiry_payload->>'requestedOutcome',
        'evidenceState',m.inquiry_payload->>'evidenceState',
        'changeKind',m.inquiry_payload->>'changeKind',
        'oldValue',m.inquiry_payload->>'oldValue',
        'newValue',m.inquiry_payload->>'newValue',
        'createdAt',m.inquiry_payload->>'createdAt',
        'reviewState',m.review_state,'reviewRevision',m.review_revision,
        'reviewUpdatedAt',m.review_updated_at,
        'decisionHistory',coalesce((
          SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
            'messageId',d.message_id,
            'action',d.action_code,
            'role',d.officer_role,
            'officerUid',d.officer_uid,
            'reason',d.reason,
            'occurredAt',nullif(o_decision.payload->>'occurredAt',''),
            'deliveryState',o_decision.delivery_state
          ) ORDER BY nullif(o_decision.payload->>'occurredAt','')::timestamptz NULLS LAST,d.message_id)
          FROM payment_sync.officer_decisions d
          JOIN payment_sync.control_outbox o_decision ON o_decision.message_id=d.message_id
          WHERE d.request_id=m.inquiry_id AND o_decision.delivery_state='ACKNOWLEDGED'
        ),'[]'::jsonb),
        'pendingDelivery',(o.delivery_state IS NOT NULL AND o.delivery_state<>'ACKNOWLEDGED'),
        'deliveryState',o.delivery_state,'lastDeliveryError',o.last_error,
        'availableActions',CASE
          WHEN o.delivery_state IS NOT NULL AND o.delivery_state<>'ACKNOWLEDGED' THEN '[]'::jsonb
          WHEN m.review_state IN ('APPROVER_CLOSED','REJECTED') THEN '[]'::jsonb
          WHEN v_role='MAKER' AND m.review_state='PENDING_OFFICER'
            THEN '["MAKER_ACKNOWLEDGE"]'::jsonb
          WHEN v_role='REVIEWER' AND m.review_state='MAKER_ACKNOWLEDGED'
            THEN '["REVIEWER_VERIFY","REJECT"]'::jsonb
          WHEN v_role='APPROVER' AND m.review_state='REVIEWER_VERIFIED'
            THEN '["APPROVER_CLOSE","REJECT"]'::jsonb
          WHEN v_role IN ('REVIEWER','APPROVER')
            THEN '["REJECT"]'::jsonb
          ELSE '[]'::jsonb END
      ) AS item
      FROM payment_sync.correction_mirrors m
      LEFT JOIN payment_sync.control_outbox o ON o.message_id=m.pending_message_id
      WHERE NOT EXISTS (SELECT 1 FROM payment_sync.demo_correction_sources s WHERE s.inquiry_id=m.inquiry_id AND s.source_project='original')
      ORDER BY m.received_at DESC LIMIT p_limit
    ) x;
  RETURN pg_catalog.jsonb_build_object('role',v_role,'items',v_items);
END;
$function$;
CREATE OR REPLACE FUNCTION public.payment_v1_correction_queue_page(
  p_limit integer DEFAULT 100,
  p_after_received_at timestamptz DEFAULT NULL,
  p_after_request_id uuid DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_role text;
  v_items jsonb;
  v_has_more boolean;
  v_last_received_at timestamptz;
  v_last_request_id uuid;
  v_next_cursor jsonb;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authenticated Office officer required'; END IF;
  SELECT r.role INTO v_role
  FROM payment_sync.officer_roles r
  WHERE r.user_uid=v_actor AND r.active AND r.role IN ('MAKER','REVIEWER','APPROVER');
  IF v_role IS NULL THEN RAISE EXCEPTION 'Active payment officer role required'; END IF;
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'Invalid page size'; END IF;
  IF (p_after_received_at IS NULL) <> (p_after_request_id IS NULL) THEN
    RAISE EXCEPTION 'Invalid correction queue cursor';
  END IF;

  SELECT count(*)>p_limit INTO v_has_more
  FROM (
    SELECT 1
    FROM payment_sync.correction_mirrors m
    WHERE NOT EXISTS (SELECT 1 FROM payment_sync.demo_correction_sources s WHERE s.inquiry_id=m.inquiry_id AND s.source_project='original')
       AND (p_after_received_at IS NULL OR (m.received_at,m.inquiry_id)<(p_after_received_at,p_after_request_id))
    ORDER BY m.received_at DESC,m.inquiry_id DESC
    LIMIT p_limit+1
  ) candidates;

  WITH page_rows AS (
    SELECT m.inquiry_id,m.received_at,m.inquiry_payload,m.source_event_id,m.source_payment_id,
      m.source_payment_kind,m.target_allocation_id,m.review_state,m.review_revision,m.review_updated_at,
      m.pending_message_id,o.delivery_state,o.last_error
    FROM payment_sync.correction_mirrors m
    LEFT JOIN payment_sync.control_outbox o ON o.message_id=m.pending_message_id
    WHERE NOT EXISTS (SELECT 1 FROM payment_sync.demo_correction_sources s WHERE s.inquiry_id=m.inquiry_id AND s.source_project='original')
       AND (p_after_received_at IS NULL OR (m.received_at,m.inquiry_id)<(p_after_received_at,p_after_request_id))
    ORDER BY m.received_at DESC,m.inquiry_id DESC
    LIMIT p_limit
  ),
  page_items AS (
    SELECT r.received_at,r.inquiry_id,pg_catalog.jsonb_build_object(
      'requestId',r.inquiry_id,
      'sourceEventId',r.source_event_id,
      'sourceEventType','CORRECTION_SUBMITTED',
      'originalReference',r.inquiry_payload->>'originalReference',
      'caseKind',coalesce(r.inquiry_payload->>'caseKind','CORRECTION_REVIEW'),
      'sourcePaymentId',r.source_payment_id,
      'sourcePaymentKind',r.source_payment_kind,
      'targetAllocationId',r.target_allocation_id,
      'reason',r.inquiry_payload->>'reason',
        'evidenceNote',r.inquiry_payload->>'evidenceNote',
      'requestedOutcome',r.inquiry_payload->>'requestedOutcome',
      'evidenceState',r.inquiry_payload->>'evidenceState',
      'changeKind',r.inquiry_payload->>'changeKind',
      'oldValue',r.inquiry_payload->>'oldValue',
      'newValue',r.inquiry_payload->>'newValue',
      'createdAt',r.inquiry_payload->>'createdAt',
      'reviewState',r.review_state,
      'reviewRevision',r.review_revision,
      'reviewUpdatedAt',r.review_updated_at,
      'decisionHistory',coalesce((
        SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
          'messageId',d.message_id,
          'action',d.action_code,
          'role',d.officer_role,
          'officerUid',d.officer_uid,
          'reason',d.reason,
          'occurredAt',nullif(o_decision.payload->>'occurredAt',''),
          'deliveryState',o_decision.delivery_state
        ) ORDER BY nullif(o_decision.payload->>'occurredAt','')::timestamptz NULLS LAST,d.message_id)
        FROM payment_sync.officer_decisions d
        JOIN payment_sync.control_outbox o_decision ON o_decision.message_id=d.message_id
        WHERE d.request_id=r.inquiry_id AND o_decision.delivery_state='ACKNOWLEDGED'
      ),'[]'::jsonb),
      'pendingDelivery',(r.delivery_state IS NOT NULL AND r.delivery_state<>'ACKNOWLEDGED'),
      'deliveryState',r.delivery_state,
      'lastDeliveryError',r.last_error,
      'availableActions',CASE
        WHEN r.delivery_state IS NOT NULL AND r.delivery_state<>'ACKNOWLEDGED' THEN '[]'::jsonb
        WHEN r.review_state IN ('APPROVER_CLOSED','REJECTED') THEN '[]'::jsonb
        WHEN v_role='MAKER' AND r.review_state='PENDING_OFFICER'
          THEN '["MAKER_ACKNOWLEDGE"]'::jsonb
        WHEN v_role='REVIEWER' AND r.review_state='MAKER_ACKNOWLEDGED'
          THEN '["REVIEWER_VERIFY","REJECT"]'::jsonb
        WHEN v_role='APPROVER' AND r.review_state='REVIEWER_VERIFIED'
          THEN '["APPROVER_CLOSE","REJECT"]'::jsonb
        WHEN v_role IN ('REVIEWER','APPROVER')
          THEN '["REJECT"]'::jsonb
        ELSE '[]'::jsonb END
    ) AS item
    FROM page_rows r
  )
  SELECT coalesce(pg_catalog.jsonb_agg(x.item ORDER BY x.received_at DESC,x.inquiry_id DESC),'[]'::jsonb),
    (array_agg(x.received_at ORDER BY x.received_at DESC,x.inquiry_id DESC))[p_limit],
    (array_agg(x.inquiry_id ORDER BY x.received_at DESC,x.inquiry_id DESC))[p_limit]
  INTO v_items,v_last_received_at,v_last_request_id
  FROM page_items x;

  IF v_has_more THEN
    v_next_cursor:=pg_catalog.jsonb_build_object(
      'receivedAt',v_last_received_at,'requestId',v_last_request_id);
  ELSE
    v_next_cursor:='null'::jsonb;
  END IF;
  RETURN pg_catalog.jsonb_build_object('role',v_role,'items',v_items,'nextCursor',v_next_cursor);
END;
$function$;
CREATE OR REPLACE FUNCTION public.payment_v1_correction_officer_action(
  p_request_id uuid,p_action text,p_reason text,p_idempotency_key uuid
) RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE
  v_actor uuid := auth.uid(); v_origin text; v_role text; v_reason text;
  v_mirror payment_sync.correction_mirrors%ROWTYPE;
  v_prior record;
  v_message uuid := gen_random_uuid(); v_expected text;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authenticated Office officer required'; END IF;
  IF p_request_id IS NULL OR p_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'Correction and idempotency identifiers required';
  END IF;
  SELECT origin INTO v_origin FROM payment_sync.settings WHERE singleton;
  IF v_origin IS DISTINCT FROM 'OFFICE_SQL' THEN RAISE EXCEPTION 'Office-only correction review'; END IF;
  IF p_action IS NULL OR p_action NOT IN
    ('MAKER_ACKNOWLEDGE','REVIEWER_VERIFY','APPROVER_CLOSE','REJECT') THEN
    RAISE EXCEPTION 'Unsupported correction review action';
  END IF;
  SELECT r.role INTO v_role FROM payment_sync.officer_roles r
    WHERE r.user_uid=v_actor AND r.active AND (
      (p_action='MAKER_ACKNOWLEDGE' AND r.role='MAKER') OR
      (p_action='REVIEWER_VERIFY' AND r.role='REVIEWER') OR
      (p_action='APPROVER_CLOSE' AND r.role='APPROVER') OR
      (p_action='REJECT' AND r.role IN ('REVIEWER','APPROVER')));
  IF v_role IS NULL THEN RAISE EXCEPTION 'Officer role cannot perform this action'; END IF;
  v_reason := nullif(pg_catalog.btrim(p_reason),'');
  IF v_reason IS NULL OR length(v_reason) NOT BETWEEN 5 AND 1000 THEN
    RAISE EXCEPTION 'A review reason between 5 and 1000 characters is required';
  END IF;

  SELECT * INTO v_mirror FROM payment_sync.correction_mirrors
    WHERE inquiry_id=p_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Synchronized correction inquiry not found'; END IF;
  IF EXISTS(SELECT 1 FROM payment_sync.demo_correction_sources s WHERE s.inquiry_id=p_request_id AND s.source_project='original') THEN
    RAISE EXCEPTION 'Original reports require verified Super Admin review' USING ERRCODE='42501';
  END IF;
  SELECT * INTO v_prior FROM payment_sync.officer_decisions d
    WHERE d.request_id=p_request_id AND d.officer_uid=v_actor
      AND d.idempotency_key=p_idempotency_key;
  IF FOUND THEN
    IF v_prior.action_code<>p_action OR v_prior.reason IS DISTINCT FROM v_reason THEN
      RAISE EXCEPTION 'Idempotency key used for a different correction action';
    END IF;
    RETURN pg_catalog.jsonb_build_object('messageId',v_prior.message_id,
      'requestId',p_request_id,'queued',true,'replayed',true);
  END IF;
  IF v_mirror.pending_message_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM payment_sync.control_outbox o
    WHERE o.message_id=v_mirror.pending_message_id AND o.delivery_state<>'ACKNOWLEDGED') THEN
    RAISE EXCEPTION 'A correction decision is still awaiting TaxPay confirmation';
  END IF;
  IF v_mirror.review_state IN ('APPROVER_CLOSED','REJECTED') THEN
    RAISE EXCEPTION 'Correction review is already closed';
  END IF;
  v_expected := CASE p_action
    WHEN 'MAKER_ACKNOWLEDGE' THEN 'PENDING_OFFICER'
    WHEN 'REVIEWER_VERIFY' THEN 'MAKER_ACKNOWLEDGED'
    WHEN 'APPROVER_CLOSE' THEN 'REVIEWER_VERIFIED'
    ELSE v_mirror.review_state END;
  IF v_mirror.review_state IS DISTINCT FROM v_expected THEN
    RAISE EXCEPTION 'Correction review sequence mismatch';
  END IF;
  IF p_action='REVIEWER_VERIFY' AND EXISTS (
      SELECT 1 FROM payment_sync.officer_decisions d
      WHERE d.request_id=p_request_id AND d.action_code='MAKER_ACKNOWLEDGE'
        AND d.officer_uid=v_actor) OR
     p_action='APPROVER_CLOSE' AND EXISTS (
      SELECT 1 FROM payment_sync.officer_decisions d
      WHERE d.request_id=p_request_id AND d.action_code IN ('MAKER_ACKNOWLEDGE','REVIEWER_VERIFY')
        AND d.officer_uid=v_actor) OR
     p_action='REJECT' AND EXISTS (
      SELECT 1 FROM payment_sync.officer_decisions d
      WHERE d.request_id=p_request_id AND d.officer_uid=v_actor) THEN
    RAISE EXCEPTION 'Correction review stages require separate officers';
  END IF;

  INSERT INTO payment_sync.control_outbox(message_id,request_id,target_origin,payload)
  VALUES(v_message,p_request_id,'TAXPAY_SQL',pg_catalog.jsonb_build_object(
    'schemaVersion','1.0.0','commandType','CORRECTION_REVIEW',
    'messageId',v_message,'requestId',p_request_id,'origin','OFFICE_SQL',
    'action',p_action,'officerUid',v_actor,'officerRole',v_role,'reason',v_reason,
    'idempotencyKey',p_idempotency_key,'expectedReviewState',v_expected,'occurredAt',now()));
  INSERT INTO payment_sync.officer_decisions(request_id,officer_uid,officer_role,
    action_code,reason,idempotency_key,message_id)
  VALUES(p_request_id,v_actor,v_role,p_action,v_reason,p_idempotency_key,v_message);
  UPDATE payment_sync.correction_mirrors SET pending_message_id=v_message
    WHERE inquiry_id=p_request_id;
  RETURN pg_catalog.jsonb_build_object('messageId',v_message,
    'requestId',p_request_id,'queued',true,'replayed',false);
END;
$function$;
CREATE OR REPLACE FUNCTION public.payment_v1_internal_ack_correction_command(
  p_message_id uuid,p_claim_token uuid,p_success boolean,p_review_state text,p_error text DEFAULT NULL
) RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE v_payload jsonb; v_request uuid; v_action text; v_expected text; v_updated uuid;
BEGIN
  IF p_success IS NULL THEN RAISE EXCEPTION 'Delivery result required'; END IF;
  UPDATE payment_sync.control_outbox SET
    delivery_state=CASE WHEN p_success THEN 'ACKNOWLEDGED' ELSE 'FAILED' END,
    acknowledged_at=CASE WHEN p_success THEN now() ELSE NULL END,
    last_error=CASE WHEN p_success THEN NULL ELSE left(coalesce(p_error,'Delivery failed'),500) END,
    next_attempt_at=CASE WHEN p_success THEN next_attempt_at
      ELSE now()+pg_catalog.make_interval(secs=>least(3600,5*(2^least(attempts,9))::integer)) END,
    claim_token=NULL
  WHERE message_id=p_message_id AND claim_token=p_claim_token AND delivery_state='IN_FLIGHT'
  RETURNING payload,request_id INTO v_payload,v_request;
  IF v_request IS NULL THEN RAISE EXCEPTION 'Unknown or stale correction command claim'; END IF;
  IF coalesce(v_payload->>'commandType','')<>'CORRECTION_REVIEW' OR
     v_payload->>'requestId' IS DISTINCT FROM v_request::text THEN
    RAISE EXCEPTION 'Command is not a correction review';
  END IF;
  IF p_success THEN
    v_action := v_payload->>'action';
    v_expected := CASE v_action
      WHEN 'MAKER_ACKNOWLEDGE' THEN 'MAKER_ACKNOWLEDGED'
      WHEN 'REVIEWER_VERIFY' THEN 'REVIEWER_VERIFIED'
      WHEN 'APPROVER_CLOSE' THEN 'APPROVER_CLOSED'
      WHEN 'APPROVE' THEN CASE WHEN v_payload->>'officerRole'='SUPER_ADMIN' AND EXISTS(SELECT 1 FROM payment_sync.demo_correction_sources s WHERE s.inquiry_id=v_request AND s.source_project='original') THEN 'APPROVED' ELSE NULL END
      WHEN 'REJECT' THEN 'REJECTED' ELSE NULL END;
    IF v_expected IS NULL OR p_review_state IS DISTINCT FROM v_expected THEN
      RAISE EXCEPTION 'TaxPay returned an unexpected correction state';
    END IF;
    UPDATE payment_sync.correction_mirrors SET review_state=p_review_state,
      review_revision=review_revision+1,review_updated_at=now(),pending_message_id=NULL
    WHERE inquiry_id=v_request AND pending_message_id=p_message_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Correction mirror no longer matches pending command'; END IF;
  END IF;
  RETURN true;
END;
$function$;
CREATE OR REPLACE FUNCTION public.payment_v1_original_report_queue_page(
  p_limit integer DEFAULT 100,
  p_after_received_at timestamptz DEFAULT NULL,
  p_after_request_id uuid DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_role text;
  v_items jsonb;
  v_has_more boolean;
  v_last_received_at timestamptz;
  v_last_request_id uuid;
  v_next_cursor jsonb;
BEGIN
  IF NOT payment_sync.is_existing_correction_super_admin() THEN RAISE EXCEPTION 'Verified Super Admin required' USING ERRCODE='42501'; END IF;
  v_role:='SUPER_ADMIN';
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'Invalid page size'; END IF;
  IF (p_after_received_at IS NULL) <> (p_after_request_id IS NULL) THEN
    RAISE EXCEPTION 'Invalid correction queue cursor';
  END IF;

  SELECT count(*)>p_limit INTO v_has_more
  FROM (
    SELECT 1
    FROM payment_sync.correction_mirrors m
    WHERE EXISTS (SELECT 1 FROM payment_sync.demo_correction_sources s WHERE s.inquiry_id=m.inquiry_id AND s.source_project='original') AND m.inquiry_payload->>'caseKind'='UNSOLICITED_PAYMENT_REPORT'
       AND (p_after_received_at IS NULL OR (m.received_at,m.inquiry_id)<(p_after_received_at,p_after_request_id))
    ORDER BY m.received_at DESC,m.inquiry_id DESC
    LIMIT p_limit+1
  ) candidates;

  WITH page_rows AS (
    SELECT m.inquiry_id,m.received_at,m.inquiry_payload,m.source_event_id,m.source_payment_id,
      m.source_payment_kind,m.target_allocation_id,m.review_state,m.review_revision,m.review_updated_at,
      m.pending_message_id,o.delivery_state,o.last_error
    FROM payment_sync.correction_mirrors m
    LEFT JOIN payment_sync.control_outbox o ON o.message_id=m.pending_message_id
    WHERE EXISTS (SELECT 1 FROM payment_sync.demo_correction_sources s WHERE s.inquiry_id=m.inquiry_id AND s.source_project='original') AND m.inquiry_payload->>'caseKind'='UNSOLICITED_PAYMENT_REPORT'
       AND (p_after_received_at IS NULL OR (m.received_at,m.inquiry_id)<(p_after_received_at,p_after_request_id))
    ORDER BY m.received_at DESC,m.inquiry_id DESC
    LIMIT p_limit
  ),
  page_items AS (
    SELECT r.received_at,r.inquiry_id,pg_catalog.jsonb_build_object(
      'requestId',r.inquiry_id,
      'sourceEventId',r.source_event_id,
      'sourceEventType','CORRECTION_SUBMITTED',
      'originalReference',r.inquiry_payload->>'originalReference',
      'caseKind',coalesce(r.inquiry_payload->>'caseKind','CORRECTION_REVIEW'),
      'sourcePaymentId',r.source_payment_id,
      'sourcePaymentKind',r.source_payment_kind,
      'targetAllocationId',r.target_allocation_id,
      'reason',r.inquiry_payload->>'reason',
        'evidenceNote',r.inquiry_payload->>'evidenceNote',
      'requestedOutcome',r.inquiry_payload->>'requestedOutcome',
      'evidenceState',r.inquiry_payload->>'evidenceState',
      'changeKind',r.inquiry_payload->>'changeKind',
      'oldValue',r.inquiry_payload->>'oldValue',
      'newValue',r.inquiry_payload->>'newValue',
      'createdAt',r.inquiry_payload->>'createdAt',
      'reviewState',r.review_state,
      'reviewRevision',r.review_revision,
      'reviewUpdatedAt',r.review_updated_at,
      'decisionHistory',coalesce((
        SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
          'messageId',d.message_id,
          'action',d.action_code,
          'role',d.officer_role,
          'officerUid',d.officer_uid,
          'reason',d.reason,
          'occurredAt',nullif(o_decision.payload->>'occurredAt',''),
          'deliveryState',o_decision.delivery_state
        ) ORDER BY nullif(o_decision.payload->>'occurredAt','')::timestamptz NULLS LAST,d.message_id)
        FROM payment_sync.officer_decisions d
        JOIN payment_sync.control_outbox o_decision ON o_decision.message_id=d.message_id
        WHERE d.request_id=r.inquiry_id AND o_decision.delivery_state='ACKNOWLEDGED'
      ),'[]'::jsonb),
      'pendingDelivery',(r.delivery_state IS NOT NULL AND r.delivery_state<>'ACKNOWLEDGED'),
      'deliveryState',r.delivery_state,
      'lastDeliveryError',r.last_error,
      'availableActions',CASE
        WHEN r.delivery_state IS NOT NULL AND r.delivery_state<>'ACKNOWLEDGED' THEN '[]'::jsonb
        WHEN r.review_state IN ('APPROVER_CLOSED','APPROVED','REJECTED') THEN '[]'::jsonb
        WHEN r.review_state IN ('PENDING_OFFICER','MAKER_ACKNOWLEDGED','REVIEWER_VERIFIED') THEN '["APPROVE","REJECT"]'::jsonb
        ELSE '[]'::jsonb END
    ) AS item
    FROM page_rows r
  )
  SELECT coalesce(pg_catalog.jsonb_agg(x.item ORDER BY x.received_at DESC,x.inquiry_id DESC),'[]'::jsonb),
    (array_agg(x.received_at ORDER BY x.received_at DESC,x.inquiry_id DESC))[p_limit],
    (array_agg(x.inquiry_id ORDER BY x.received_at DESC,x.inquiry_id DESC))[p_limit]
  INTO v_items,v_last_received_at,v_last_request_id
  FROM page_items x;

  IF v_has_more THEN
    v_next_cursor:=pg_catalog.jsonb_build_object(
      'receivedAt',v_last_received_at,'requestId',v_last_request_id);
  ELSE
    v_next_cursor:='null'::jsonb;
  END IF;
  RETURN pg_catalog.jsonb_build_object('role',v_role,'items',v_items,'nextCursor',v_next_cursor);
END;
$function$;
CREATE FUNCTION public.payment_v1_original_report_action(p_request_id uuid,p_action text,p_reason text,p_idempotency_key uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $direct$
DECLARE v_actor uuid:=auth.uid(); v_mirror payment_sync.correction_mirrors%rowtype; v_prior record;
 v_reason text:=nullif(btrim(p_reason),''); v_message uuid:=gen_random_uuid();
BEGIN
 IF NOT payment_sync.is_existing_correction_super_admin() THEN RAISE EXCEPTION 'Verified Super Admin required' USING ERRCODE='42501'; END IF;
 IF (SELECT origin FROM payment_sync.settings WHERE singleton) IS DISTINCT FROM 'OFFICE_SQL' THEN RAISE EXCEPTION 'Office only'; END IF;
 IF p_request_id IS NULL OR p_idempotency_key IS NULL OR NOT coalesce(p_action IN ('APPROVE','REJECT'),false) OR v_reason IS NULL OR length(v_reason) NOT BETWEEN 5 AND 1000 THEN RAISE EXCEPTION 'Invalid report decision'; END IF;
 SELECT m.* INTO v_mirror FROM payment_sync.correction_mirrors m JOIN payment_sync.demo_correction_sources s ON s.inquiry_id=m.inquiry_id
 WHERE m.inquiry_id=p_request_id AND s.source_project='original' AND m.inquiry_payload->>'caseKind'='UNSOLICITED_PAYMENT_REPORT' FOR UPDATE OF m;
 IF NOT FOUND THEN RAISE EXCEPTION 'Original report not found'; END IF;
 SELECT * INTO v_prior FROM payment_sync.officer_decisions d WHERE d.request_id=p_request_id AND d.officer_uid=v_actor AND d.idempotency_key=p_idempotency_key;
 IF FOUND THEN
   IF v_prior.action_code IS DISTINCT FROM p_action OR v_prior.reason IS DISTINCT FROM v_reason OR v_prior.officer_role IS DISTINCT FROM 'SUPER_ADMIN' THEN RAISE EXCEPTION 'Decision key conflict'; END IF;
   RETURN jsonb_build_object('messageId',v_prior.message_id,'requestId',p_request_id,'queued',true,'replayed',true);
 END IF;
 IF v_mirror.pending_message_id IS NOT NULL THEN RAISE EXCEPTION 'A report decision is still awaiting TaxPay confirmation'; END IF;
 IF v_mirror.review_state NOT IN ('PENDING_OFFICER','MAKER_ACKNOWLEDGED','REVIEWER_VERIFIED') THEN RAISE EXCEPTION 'Report review already closed'; END IF;
 INSERT INTO payment_sync.control_outbox(message_id,request_id,target_origin,payload)
 VALUES(v_message,p_request_id,'TAXPAY_SQL',jsonb_build_object('schemaVersion','1.0.0','commandType','CORRECTION_REVIEW','messageId',v_message,'requestId',p_request_id,'origin','OFFICE_SQL','action',p_action,'officerUid',v_actor,'officerRole','SUPER_ADMIN','reason',v_reason,'idempotencyKey',p_idempotency_key,'expectedReviewState',v_mirror.review_state,'occurredAt',now()));
 INSERT INTO payment_sync.officer_decisions(request_id,officer_uid,officer_role,action_code,reason,idempotency_key,message_id) VALUES(p_request_id,v_actor,'SUPER_ADMIN',p_action,v_reason,p_idempotency_key,v_message);
 UPDATE payment_sync.correction_mirrors SET pending_message_id=v_message WHERE inquiry_id=p_request_id;
 RETURN jsonb_build_object('messageId',v_message,'requestId',p_request_id,'queued',true,'replayed',false);
END;
$direct$;
REVOKE ALL ON FUNCTION public.payment_v1_original_report_queue_page(integer,timestamptz,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.payment_v1_original_report_queue_page(integer,timestamptz,uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.payment_v1_original_report_action(uuid,text,text,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.payment_v1_original_report_action(uuid,text,text,uuid) TO authenticated;
COMMIT;
