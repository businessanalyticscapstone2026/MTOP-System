-- ===========================================================================
-- MTOP System — Walk-in franchise applications
--
-- A walk-in applicant files at the franchising office without a mobile
-- account. The application is recorded by staff, holds the operator identity
-- on the application itself, and is marked `is_walk_in`. `applicant_id` and
-- the resulting franchise record's `operator_id` are therefore nullable: the
-- person exists only in the register until (if ever) they create an account.
--
-- Everything else in the pipeline is unchanged. The staff RPC below records
-- the documentary requirements as paper copies received at the counter, so a
-- walk-in application can be verified, approved and released like any other.
-- ===========================================================================

-- --- account-less applications and records ----------------------------------
alter table public.franchise_applications
  alter column applicant_id drop not null;

alter table public.franchise_records
  alter column operator_id drop not null;

alter table public.franchise_applications
  add column if not exists is_walk_in boolean not null default false;

comment on column public.franchise_applications.applicant_id is
  'Account that filed the application. NULL for a walk-in applicant recorded by staff.';
comment on column public.franchise_applications.is_walk_in is
  'True when staff recorded the application at the counter for an applicant without an account.';
comment on column public.franchise_records.operator_id is
  'Account that owns the franchise. NULL when the application was a walk-in.';

create index if not exists franchise_applications_walk_in_idx
  on public.franchise_applications (is_walk_in, submitted_at desc);

-- --- notifications must tolerate an account-less applicant -----------------
-- Every application/document/stage/appointment trigger funnels through
-- fn_notify. A walk-in has no inbox, so the notification is intentionally
-- skipped rather than violating notifications.user_id.
create or replace function public.fn_notify(
  p_user_id       uuid,
  p_title         text,
  p_message       text,
  p_type          public.notification_type,
  p_target_type   public.log_target_type default null,
  p_target_id     uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
  v_prefs record;
begin
  if p_user_id is null then
    return null;
  end if;

  -- Drivers may switch off non-critical notifications; critical status changes
  -- (approval / rejection) and account notices are always delivered.
  if p_type in ('renewal_reminder') then
    select renewal_reminders, email_notifications into v_prefs
      from public.profiles where id = p_user_id;
    if not found or coalesce(v_prefs.renewal_reminders, true) = false then
      return null;
    end if;
  end if;

  insert into public.notifications (user_id, title, message, notification_type, target_type, target_id)
  values (p_user_id, p_title, p_message, p_type, p_target_type, p_target_id)
  returning id into v_id;

  return v_id;
end;
$$;

-- ===========================================================================
-- STAFF: record a walk-in application
--
-- The payload carries the applicant identity, vehicle details and the list of
-- documentary requirements physically received at the counter. All four
-- required documents are recorded as verified paper copies so the existing
-- verification/approval/release RPCs work without special-casing walk-ins.
-- ===========================================================================
create or replace function public.rpc_staff_create_walk_in_application(p_payload jsonb)
returns public.franchise_applications
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor        uuid := public.current_profile_id();
  v_type         public.application_type;
  v_toda_id      uuid;
  v_record       public.franchise_records;
  v_renewal_of   uuid;
  v_app          public.franchise_applications;
  v_year         integer := extract(year from now())::int;
  v_seq          integer;
  v_app_number   text;
  v_vehicle_year integer;
  v_capacity     integer;
  v_ownership    text;
  v_owner        text;
  v_barangay     text;
  v_plate        text;
  v_engine       text;
  v_chassis      text;
  v_make         text;
  v_model        text;
  v_color        text;
  v_received     text[];
  v_expected     text[];
  v_doc          text;
  v_renewal_no   text;
begin
  if not public.is_staff() then
    raise exception 'Staff access required' using errcode = '42501';
  end if;

  if (p_payload ->> 'application_type') not in ('new', 'renewal') then
    raise exception 'application_type must be either "new" or "renewal"' using errcode = 'P0001';
  end if;
  v_type := (p_payload ->> 'application_type')::public.application_type;

  begin
    v_toda_id := nullif(btrim(coalesce(p_payload ->> 'toda_id', '')), '')::uuid;
  exception when others then
    raise exception 'The selected TODA is invalid' using errcode = 'P0001';
  end;

  if v_toda_id is null then
    raise exception 'A TODA must be selected' using errcode = 'P0001';
  end if;

  if not exists (select 1 from public.todas t where t.id = v_toda_id and t.is_active) then
    raise exception 'The selected TODA is not accredited or is inactive' using errcode = 'P0001';
  end if;

  v_barangay := public.fn_optional_text(p_payload, 'operator_barangay_code', 20);
  if v_barangay is not null and not exists (select 1 from public.barangays b where b.code = v_barangay) then
    raise exception 'Unknown barangay code' using errcode = 'P0001';
  end if;

  begin
    v_vehicle_year := (p_payload ->> 'vehicle_year')::integer;
    v_capacity := coalesce((p_payload ->> 'seating_capacity')::integer, 5);
  exception when others then
    raise exception 'Vehicle year and seating capacity must be numeric' using errcode = 'P0001';
  end;

  if v_vehicle_year < 1950 or v_vehicle_year > v_year + 1 then
    raise exception 'Vehicle year must be between 1950 and %', v_year + 1 using errcode = 'P0001';
  end if;

  if v_capacity < 1 or v_capacity > 12 then
    raise exception 'Seating capacity must be between 1 and 12' using errcode = 'P0001';
  end if;

  v_ownership := lower(coalesce(
    nullif(btrim(coalesce(p_payload ->> 'ownership_type', '')), ''),
    'not_applicable'
  ));

  if v_ownership not in ('single_proprietorship', 'cooperative', 'corporation', 'not_applicable') then
    raise exception 'Unknown type of ownership' using errcode = 'P0001';
  end if;

  v_owner := public.fn_optional_text(p_payload, 'registered_owner', 160);
  if v_ownership in ('cooperative', 'corporation') and v_owner is null then
    raise exception 'Registered owner is required for a cooperative or corporation'
      using errcode = 'P0001';
  end if;

  v_plate := upper(public.fn_required_text(p_payload, 'plate_number', 3, 20));
  v_engine := upper(public.fn_required_text(p_payload, 'engine_number', 3, 40));
  v_chassis := upper(public.fn_required_text(p_payload, 'chassis_number', 3, 40));
  v_make := public.fn_required_text(p_payload, 'vehicle_make', 1, 60);
  v_model := public.fn_required_text(p_payload, 'vehicle_model', 1, 60);
  v_color := public.fn_required_text(p_payload, 'vehicle_color', 2, 40);

  -- ---- new vs renewal: resolve the predecessor and guard the vehicle -------
  if v_type = 'renewal' then
    v_renewal_no := public.fn_required_text(p_payload, 'renewal_franchise_number', 3, 60);

    select * into v_record
      from public.franchise_records
     where upper(btrim(franchise_number)) = upper(btrim(v_renewal_no))
     for update;

    if not found then
      raise exception 'No franchise record found with number %', v_renewal_no
        using errcode = 'P0001';
    end if;

    if v_record.archived then
      raise exception 'This franchise record is archived and can no longer be renewed'
        using errcode = 'P0001';
    end if;

    if exists (
      select 1 from public.franchise_applications a
       where a.renewal_of_record_id = v_record.id and a.status = 'pending'
    ) then
      raise exception 'A renewal application for this franchise is already pending'
        using errcode = 'P0001';
    end if;

    if not exists (
      select 1 from public.franchise_applications a
       where a.id = v_record.application_id
         and upper(btrim(a.plate_number)) = v_plate
    ) then
      raise exception 'The plate number does not match the franchise being renewed'
        using errcode = 'P0001';
    end if;

    if exists (
      select 1
        from public.franchise_records r
        join public.franchise_applications a on a.id = r.application_id
       where r.archived = false
         and r.id <> v_record.id
         and (
           upper(btrim(a.plate_number)) = v_plate
           or upper(btrim(a.engine_number)) = v_engine
           or upper(btrim(a.chassis_number)) = v_chassis
         )
    ) then
      raise exception 'Another active franchise already covers this vehicle'
        using errcode = 'P0001';
    end if;

    v_renewal_of := v_record.id;
  else
    if exists (
      select 1
        from public.franchise_records r
        join public.franchise_applications a on a.id = r.application_id
       where r.archived = false
         and (
           upper(btrim(a.plate_number)) = v_plate
           or upper(btrim(a.engine_number)) = v_engine
           or upper(btrim(a.chassis_number)) = v_chassis
         )
    ) then
      raise exception 'This vehicle is already covered by an active franchise record'
        using errcode = 'P0001';
    end if;

    if exists (
      select 1
        from public.franchise_applications a
       where a.status = 'pending'
         and (
           upper(btrim(a.plate_number)) = v_plate
           or upper(btrim(a.engine_number)) = v_engine
           or upper(btrim(a.chassis_number)) = v_chassis
         )
    ) then
      raise exception 'Another pending application already uses this vehicle'
        using errcode = 'P0001';
    end if;

    v_renewal_of := null;
  end if;

  -- ---- documentary requirements physically received ------------------------
  v_expected := array(
    select dt::text from unnest(enum_range(null::public.document_type)) dt
  );

  select array_agg(value) into v_received
    from jsonb_array_elements_text(coalesce(p_payload -> 'documents_received', '[]'::jsonb)) value;

  foreach v_doc in array v_expected loop
    if not (v_doc = any(coalesce(v_received, '{}'::text[]))) then
      raise exception 'Confirm that the % was received', replace(v_doc, '_', ' ')
        using errcode = 'P0001';
    end if;
  end loop;

  -- ---- create the application ---------------------------------------------
  v_seq := public.fn_next_sequence('application', v_year);
  v_app_number := 'APP-' || v_year || '-' || lpad(v_seq::text, 6, '0');

  insert into public.franchise_applications (
    application_number, applicant_id, is_walk_in, application_type, status, stage, toda_id,
    operator_first_name, operator_middle_name, operator_last_name,
    operator_contact_number, operator_address_line, operator_barangay_code, operator_email,
    operator_citizenship, applied_route, registered_owner, ownership_type,
    ctc_number, ctc_issued_at, ctc_issued_on,
    applicant_signature_typed_name,
    vehicle_make, vehicle_model, vehicle_year, vehicle_color,
    plate_number, engine_number, chassis_number, seating_capacity,
    mtop_number, body_number, renewal_of_record_id, remarks, submitted_at
  )
  values (
    v_app_number, null, true, v_type, 'pending', 'submitted', v_toda_id,
    public.fn_required_text(p_payload, 'operator_first_name', 1, 80),
    public.fn_optional_text(p_payload, 'operator_middle_name', 80),
    public.fn_required_text(p_payload, 'operator_last_name', 1, 80),
    public.fn_required_text(p_payload, 'operator_contact_number', 7, 20),
    public.fn_required_text(p_payload, 'operator_address_line', 5, 200),
    v_barangay,
    public.fn_optional_text(p_payload, 'operator_email', 160),
    coalesce(public.fn_optional_text(p_payload, 'operator_citizenship', 40), 'Filipino'),
    public.fn_optional_text(p_payload, 'applied_route', 120),
    v_owner,
    v_ownership,
    public.fn_optional_text(p_payload, 'ctc_number', 40),
    public.fn_optional_text(p_payload, 'ctc_issued_at', 120),
    nullif(btrim(coalesce(p_payload ->> 'ctc_issued_on', '')), '')::date,
    public.fn_optional_text(p_payload, 'signature_typed_name', 120),
    v_make,
    v_model,
    v_vehicle_year,
    v_color,
    v_plate,
    v_engine,
    v_chassis,
    v_capacity,
    public.fn_optional_text(p_payload, 'mtop_number', 60),
    public.fn_optional_text(p_payload, 'body_number', 60),
    v_renewal_of,
    public.fn_optional_text(p_payload, 'remarks', 1000),
    now()
  )
  returning * into v_app;

  -- Paper copies are on file at the office. Record them as verified so the
  -- application can move through the normal pipeline; no storage object exists.
  foreach v_doc in array v_expected loop
    insert into public.franchise_documents (
      application_id, document_type, storage_path, file_name,
      verification_status, verified_by, verified_at
    )
    values (
      v_app.id,
      v_doc::public.document_type,
      'paper/' || v_app.id::text || '/' || v_doc,
      'Physical copy on file',
      'verified',
      v_actor,
      now()
    );
  end loop;

  return v_app;
end;
$$;

comment on function public.rpc_staff_create_walk_in_application(jsonb) is
  'Staff records an application for a walk-in applicant without an account. The applicant identity lives on the application; the four required documents are recorded as verified paper copies received at the counter.';

revoke all on function public.rpc_staff_create_walk_in_application(jsonb)
  from public, anon, authenticated;
grant execute on function public.rpc_staff_create_walk_in_application(jsonb)
  to authenticated;
