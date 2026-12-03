-- R10 synthetic disposable verification. No hosted data or users are modified.
BEGIN;
INSERT INTO auth.users(id,email,email_confirmed_at,is_anonymous) VALUES('a05f8fc6-a134-4a43-9b94-54881d858783','shihabshajib01@gmail.com',now(),false);
INSERT INTO payment_sync.correction_mirrors(inquiry_id,source_event_id,payload_fingerprint,source_revision,inquiry_payload) VALUES
('90000000-0000-4000-8000-000000000001','90000000-0000-4000-8000-000000000011',md5('r10-approve'),1,'{"originalReference":"SYN-R10-APPROVE","reason":"Original report test","requestedOutcome":"Review only","caseKind":"UNSOLICITED_PAYMENT_REPORT"}'),
('90000000-0000-4000-8000-000000000002','90000000-0000-4000-8000-000000000012',md5('r10-reject'),1,'{"originalReference":"SYN-R10-REJECT","reason":"Original report test","requestedOutcome":"Review only","caseKind":"UNSOLICITED_PAYMENT_REPORT"}'),
('90000000-0000-4000-8000-000000000003','90000000-0000-4000-8000-000000000013',md5('r10-legacy'),1,'{"originalReference":"SYN-R10-LEGACY","reason":"V2 report test","requestedOutcome":"Review only","caseKind":"UNSOLICITED_PAYMENT_REPORT"}');
INSERT INTO payment_sync.demo_correction_sources(inquiry_id,source_event_id,source_project) VALUES
('90000000-0000-4000-8000-000000000001','90000000-0000-4000-8000-000000000011','original'),
('90000000-0000-4000-8000-000000000002','90000000-0000-4000-8000-000000000012','original'),
('90000000-0000-4000-8000-000000000003','90000000-0000-4000-8000-000000000013','v2');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','80000000-0000-4000-8000-000000000011',true);
DO $denial$
BEGIN
 BEGIN PERFORM public.payment_v1_original_report_queue_page(20,null,null); RAISE EXCEPTION 'Unauthorized direct queue'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.payment_v1_correction_officer_action('90000000-0000-4000-8000-000000000001','MAKER_ACKNOWLEDGE','Valid reason',gen_random_uuid()); RAISE EXCEPTION 'Legacy action accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.payment_v1_correction_officer_action('90000000-0000-4000-8000-000000000003','MAKER_ACKNOWLEDGE','Valid reason',gen_random_uuid()); RAISE EXCEPTION 'V2 legacy report action accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(public.payment_v1_correction_queue_page(200,null,null)->'items') i WHERE i->>'requestId' IN ('90000000-0000-4000-8000-000000000001','90000000-0000-4000-8000-000000000002','90000000-0000-4000-8000-000000000003')) THEN RAISE EXCEPTION 'Payment report visible to legacy role'; END IF;
END;$denial$;
SELECT set_config('request.jwt.claim.sub','a05f8fc6-a134-4a43-9b94-54881d858783',true);
DO $approval$
DECLARE q jsonb; a jsonb; b jsonb; k uuid:=gen_random_uuid();
BEGIN
 q:=public.payment_v1_original_report_queue_page(20,null,null);
 IF q->>'role'<>'SUPER_ADMIN' OR jsonb_array_length(q->'items')<>3 OR EXISTS(SELECT 1 FROM jsonb_array_elements(q->'items') i WHERE i->'availableActions'<>'["APPROVE","REJECT"]'::jsonb) THEN RAISE EXCEPTION 'Invalid direct queue'; END IF;
 a:=public.payment_v1_original_report_action('90000000-0000-4000-8000-000000000001','APPROVE','Approve report',k);
 b:=public.payment_v1_original_report_action('90000000-0000-4000-8000-000000000001','APPROVE','Approve report',k);
 IF a->>'messageId' IS DISTINCT FROM b->>'messageId' OR b->>'replayed'<>'true' THEN RAISE EXCEPTION 'Replay failed'; END IF;
 PERFORM public.payment_v1_original_report_action('90000000-0000-4000-8000-000000000002','REJECT','Reject report',gen_random_uuid());
 PERFORM public.payment_v1_original_report_action('90000000-0000-4000-8000-000000000003','APPROVE','Approve active-source report',gen_random_uuid());
END;$approval$;
RESET ROLE;
DO $ack$
DECLARE m record; c uuid;
BEGIN
 FOR m IN SELECT message_id,payload FROM payment_sync.control_outbox WHERE request_id IN ('90000000-0000-4000-8000-000000000001','90000000-0000-4000-8000-000000000002','90000000-0000-4000-8000-000000000003') LOOP
  c:=gen_random_uuid(); UPDATE payment_sync.control_outbox SET delivery_state='IN_FLIGHT',claim_token=c WHERE message_id=m.message_id;
  PERFORM public.payment_v1_internal_ack_correction_command(m.message_id,c,true,CASE WHEN m.payload->>'action'='APPROVE' THEN 'APPROVED' ELSE 'REJECTED' END,null);
 END LOOP;
 IF (SELECT review_state FROM payment_sync.correction_mirrors WHERE inquiry_id='90000000-0000-4000-8000-000000000001')<>'APPROVED' OR (SELECT review_state FROM payment_sync.correction_mirrors WHERE inquiry_id='90000000-0000-4000-8000-000000000002')<>'REJECTED' OR (SELECT review_state FROM payment_sync.correction_mirrors WHERE inquiry_id='90000000-0000-4000-8000-000000000003')<>'APPROVED' THEN RAISE EXCEPTION 'Direct readback failed'; END IF;
END;$ack$;
ROLLBACK;
