-- Paired Office half of the recorded allocation jurisdiction contract.
-- Retain mirrored source payloads, permissions, decisions, and audit history.
BEGIN;
CREATE FUNCTION payment_sync.recorded_allocation_jurisdiction(p_details jsonb,p_index integer,p_key text)
RETURNS text LANGUAGE plpgsql IMMUTABLE SECURITY INVOKER SET search_path='' AS $jurisdiction$
DECLARE
 s jsonb; aa jsonb; ss jsonb; ll jsonb; ii jsonb;
 a jsonb; sa jsonb; n integer; aid text; tin text;
 av text; sv text; pv text; dv text; pt text; dt text;
BEGIN
 IF jsonb_typeof(p_details) IS DISTINCT FROM 'object' OR
    p_key NOT IN ('taxZone','taxRange','taxCircle') THEN RETURN ''; END IF;
 s:=coalesce(p_details->'receiptSnapshot','{}'::jsonb);
 IF jsonb_typeof(s) IS DISTINCT FROM 'object' THEN RETURN ''; END IF;
 aa:=coalesce(p_details->'allocations','[]'::jsonb);
 ss:=coalesce(s->'allocationItems','[]'::jsonb);
 ll:=coalesce(p_details->'lines','[]'::jsonb);
 ii:=coalesce(s->'items','[]'::jsonb);
 IF jsonb_typeof(aa)<>'array' OR jsonb_typeof(ss)<>'array'
    OR jsonb_typeof(ll)<>'array' OR jsonb_typeof(ii)<>'array' THEN RETURN ''; END IF;
 n:=greatest(jsonb_array_length(aa),jsonb_array_length(ss),jsonb_array_length(ll),jsonb_array_length(ii));
 IF jsonb_array_length(aa)>0 THEN
  IF p_index IS NULL OR p_index<0 OR p_index>=jsonb_array_length(aa) THEN RETURN ''; END IF;
  a:=aa->p_index;
  IF jsonb_typeof(a) IS DISTINCT FROM 'object' THEN RETURN ''; END IF;
  aid:=nullif(btrim(a->>'allocationId'),'');
  tin:=nullif(btrim(a->>'taxpayerTin'),'');
  IF tin IS NULL OR tin !~ '^[0-9]{12,13}$' THEN RETURN ''; END IF;
  IF aid IS NOT NULL AND (SELECT count(*) FROM jsonb_array_elements(aa) x WHERE x->>'allocationId'=aid)<>1 THEN RETURN ''; END IF;
  IF jsonb_array_length(ss)>0 THEN
   IF jsonb_array_length(ss)<>jsonb_array_length(aa) THEN RETURN ''; END IF;
   sa:=ss->p_index;
   IF jsonb_typeof(sa) IS DISTINCT FROM 'object' OR
      (aid IS NOT NULL AND sa->>'allocationId' IS DISTINCT FROM aid) OR
      (nullif(sa->>'taxpayerTin','') IS NOT NULL AND sa->>'taxpayerTin'<>tin) THEN RETURN ''; END IF;
   IF aid IS NOT NULL AND (SELECT count(*) FROM jsonb_array_elements(ss) x WHERE x->>'allocationId'=aid)<>1 THEN RETURN ''; END IF;
  END IF;
  IF a->>'jurisdictionSource'='UNAVAILABLE' OR sa->>'jurisdictionSource'='UNAVAILABLE' THEN RETURN ''; END IF;
  IF (a ? p_key AND jsonb_typeof(a->p_key) IS DISTINCT FROM 'string') OR (sa ? p_key AND jsonb_typeof(sa->p_key) IS DISTINCT FROM 'string') THEN RETURN ''; END IF;
  av:=nullif(nullif(btrim(a->>p_key),''),'—');
  sv:=nullif(nullif(btrim(sa->>p_key),''),'—');
  IF av IS NOT NULL AND sv IS NOT NULL AND av<>sv THEN RETURN ''; END IF;
  IF av IS NOT NULL THEN RETURN av; END IF;
  -- A snapshot-only value requires explicit matching recipient identity and ID.
  IF sv IS NOT NULL AND aid IS NOT NULL AND sa->>'taxpayerTin'=tin THEN RETURN sv; END IF;
  -- No parent fallback for multiple allocations or explicitly unavailable new snapshots.
  IF n<>1 OR a->>'jurisdictionSource'='UNAVAILABLE' THEN RETURN ''; END IF;
 ELSIF jsonb_array_length(ss)>0 THEN
  -- Older receipt-only allocations: require an explicit recipient TIN.
  IF p_index IS NULL OR p_index<0 OR p_index>=jsonb_array_length(ss) THEN RETURN ''; END IF;
  sa:=ss->p_index;
  tin:=nullif(btrim(sa->>'taxpayerTin'),'');
  IF tin IS NULL OR tin !~ '^[0-9]{12,13}$' THEN RETURN ''; END IF;
  aid:=nullif(btrim(sa->>'allocationId'),'');
  IF aid IS NOT NULL AND (SELECT count(*) FROM jsonb_array_elements(ss) x WHERE x->>'allocationId'=aid)<>1 THEN RETURN ''; END IF;
  IF sa->>'jurisdictionSource'='UNAVAILABLE' OR (sa ? p_key AND jsonb_typeof(sa->p_key) IS DISTINCT FROM 'string') THEN RETURN ''; END IF;
  sv:=nullif(nullif(btrim(sa->>p_key),''),'—');
  IF sv IS NOT NULL AND (n=1 OR aid IS NOT NULL) THEN RETURN sv; END IF;
  IF n<>1 OR sa->>'jurisdictionSource'='UNAVAILABLE' THEN RETURN ''; END IF;
 ELSE
  IF n>1 OR (p_index IS NOT NULL AND p_index<>0) THEN RETURN ''; END IF;
 END IF;
 -- A parent field in an on-behalf payment is not proof of recipient jurisdiction.
 IF p_details->>'payerMode'='OTHER' OR s->>'isRepresentativePayment'='true' THEN RETURN ''; END IF;
 pt:=nullif(btrim(s->>'taxpayerTin'),'');
 dt:=nullif(btrim(p_details->>'taxpayerTin'),'');
 IF pt IS NOT NULL AND dt IS NOT NULL AND pt<>dt THEN RETURN ''; END IF;
 IF coalesce(pt,dt) IS NULL OR coalesce(pt,dt) !~ '^[0-9]{12,13}$' THEN RETURN ''; END IF;
 IF tin IS NOT NULL AND tin<>coalesce(pt,dt) THEN RETURN ''; END IF;
 IF coalesce(nullif(p_details->>'payerTin',''),nullif(s->>'payerTin',''),coalesce(pt,dt))<>coalesce(pt,dt) THEN RETURN ''; END IF;
 pv:=nullif(nullif(btrim(s->>p_key),''),'—');
 dv:=nullif(nullif(btrim(p_details->>p_key),''),'—');
 IF pv IS NOT NULL AND dv IS NOT NULL AND pv<>dv THEN RETURN ''; END IF;
 RETURN coalesce(pv,dv,'');
END;
$jurisdiction$;
REVOKE ALL ON FUNCTION payment_sync.recorded_allocation_jurisdiction(jsonb,integer,text) FROM PUBLIC,anon,authenticated,service_role;

DO $align$
DECLARE r record; oid0 regprocedure; olddef text; newdef text; beforemeta jsonb; aftermeta jsonb;
 anchor text:=$old$v_circle:=coalesce(v_snapshot->>'taxCircle',v_details->>'taxCircle','');$old$;
 replacement text:=$new$v_circle:=payment_sync.recorded_allocation_jurisdiction(v_details,v_index,'taxCircle');$new$;
BEGIN
 FOR r IN SELECT signature FROM (VALUES
 ('public.payment_v1_internal_ack_direct_correction(uuid,uuid,jsonb)'),
 ('public.payment_v1_office_initiate_correction(uuid,text,text,text,text,text,uuid,jsonb)')
 ) v(signature)
 LOOP
  oid0:=r.signature::regprocedure;
  SELECT jsonb_build_object('owner',proowner,'acl',proacl::text,'security',prosecdef,'volatility',provolatile,'config',proconfig)
    INTO beforemeta FROM pg_proc WHERE oid=oid0;
  olddef:=pg_get_functiondef(oid0);
  IF length(olddef)-length(replace(olddef,anchor,''))<>length(anchor) THEN
    RAISE EXCEPTION 'OFFICE_JURISDICTION_BASELINE_MISMATCH: %',r.signature;
  END IF;
  newdef:=replace(olddef,anchor,replacement);
  EXECUTE newdef;
  SELECT jsonb_build_object('owner',proowner,'acl',proacl::text,'security',prosecdef,'volatility',provolatile,'config',proconfig)
    INTO aftermeta FROM pg_proc WHERE oid=oid0;
  IF beforemeta IS DISTINCT FROM aftermeta OR pg_get_functiondef(oid0) IS DISTINCT FROM newdef THEN
    RAISE EXCEPTION 'OFFICE_JURISDICTION_METADATA_DRIFT: %',r.signature;
  END IF;
 END LOOP;
END;
$align$;

DO $verify$
DECLARE d jsonb:='{"taxpayerTin":"111111111111","taxCircle":"Parent","allocations":[{"allocationId":"a","taxpayerTin":"111111111111","taxCircle":"A","taxZone":"Z1","taxRange":"R1"},{"allocationId":"b","taxpayerTin":"222222222222","taxCircle":"B","taxZone":"Z2","taxRange":"R2"}],"receiptSnapshot":{"taxCircle":"Parent","allocationItems":[{"allocationId":"a","taxpayerTin":"111111111111"},{"allocationId":"b","taxpayerTin":"222222222222"}]}}';
BEGIN
 IF payment_sync.recorded_allocation_jurisdiction(d,0,'taxCircle')<>'A'
 OR payment_sync.recorded_allocation_jurisdiction(d,1,'taxCircle')<>'B'
 OR payment_sync.recorded_allocation_jurisdiction(d,1,'taxRange')<>'R2'
 OR payment_sync.recorded_allocation_jurisdiction(d,1,'taxZone')<>'Z2'
 OR payment_sync.recorded_allocation_jurisdiction(d#-'{allocations,1,taxCircle}',1,'taxCircle')<>''
 OR payment_sync.recorded_allocation_jurisdiction(jsonb_set(d,'{receiptSnapshot,allocationItems,1,allocationId}','"a"'),1,'taxCircle')<>''
 OR payment_sync.recorded_allocation_jurisdiction(jsonb_set(d,'{receiptSnapshot,allocationItems,1,taxCircle}','"Conflict"'),1,'taxCircle')<>''
 OR payment_sync.recorded_allocation_jurisdiction(d,2,'taxCircle')<>''
 OR payment_sync.recorded_allocation_jurisdiction('{"payerTin":"111111111111","taxCircle":"P","allocations":[{"allocationId":"a","taxpayerTin":"222222222222"}]}',0,'taxCircle')<>''
 OR payment_sync.recorded_allocation_jurisdiction('{"taxpayerTin":"111111111111","taxCircle":"P","allocations":[{"allocationId":"a","taxpayerTin":"111111111111"}]}',0,'taxCircle')<>'P'
 OR payment_sync.recorded_allocation_jurisdiction('{"taxpayerTin":"111111111111","taxCircle":"P","allocations":[{"allocationId":"a","taxpayerTin":"111111111111","jurisdictionSource":"UNAVAILABLE"}]}',0,'taxCircle')<>''
 OR payment_sync.recorded_allocation_jurisdiction('{"taxpayerTin":"111111111111","payerTin":"222222222222","taxCircle":"Parent","allocations":[{"allocationId":"a","taxpayerTin":"111111111111"}]}',0,'taxCircle')<>''
 OR payment_sync.recorded_allocation_jurisdiction('{"taxpayerTin":"111111111111","payerMode":"OTHER","taxCircle":"Parent","allocations":[{"allocationId":"a","taxpayerTin":"111111111111"}]}',0,'taxCircle')<>''
 OR has_function_privilege('anon','payment_sync.recorded_allocation_jurisdiction(jsonb,integer,text)','EXECUTE')
 OR has_function_privilege('authenticated','payment_sync.recorded_allocation_jurisdiction(jsonb,integer,text)','EXECUTE')
 OR has_function_privilege('service_role','payment_sync.recorded_allocation_jurisdiction(jsonb,integer,text)','EXECUTE')
 THEN RAISE EXCEPTION 'ALLOCATION_JURISDICTION_CONTRACT_FAILED'; END IF;
END;
$verify$;
COMMIT;
