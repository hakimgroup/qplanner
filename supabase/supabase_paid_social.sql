-- =====================================================================
-- Paid social: Facebook / Instagram ads briefed through the planner.
--
-- What this file holds:
--   * five new tables: the switch and placeholders (paid_social_settings),
--     the one-off setup per practice (paid_social_setup), the briefs
--     (paid_social_briefs), the access-check audit trail
--     (paid_social_access_events) and the "not for paid social" tag
--     (paid_social_excluded_campaigns);
--   * eighteen paid_social_* functions plus three helpers;
--   * ONE change to an existing object: the email_type CHECK on
--     notification_emails_log gains three values (at the very end, in its
--     own short transactions).
--
-- A paid social campaign is created by CALLING the live
-- create_bespoke_selection_v3, so n8n receives exactly the row a bespoke
-- campaign produces. No existing function, trigger, table or column is
-- edited.
--
-- The client never touches these tables directly: RLS is on with no
-- policies and anon / authenticated hold no table grants. Practices and
-- admins go through the SECURITY DEFINER functions below; the Express
-- server uses the four service_role-only functions.
--
-- Apply to STAGING first, then PROD (needs the user's go-ahead). Safe to re-apply.
--   * Tables are created only when missing. A later column goes in its
--     CREATE TABLE block (new databases) AND in section 1b as
--     ALTER TABLE ... ADD COLUMN IF NOT EXISTS (databases that already
--     have the table); a retired column is removed there with
--     DROP COLUMN IF EXISTS. New columns go last, so both kinds of
--     database list the columns in the same order.
--   * CHECK constraints are dropped and re-added on every run.
--   * Every public function whose name starts with paid_social_ is dropped
--     (all overloads) and recreated, so a changed signature never leaves an
--     overload behind (PostgREST PGRST203).
--   * The settings row is seeded once and never overwritten.
--   * Never drop these tables: they hold submitted briefs.
-- =====================================================================

-- This file is UTF-8 (the "£" in messages), whatever the caller's locale.
SET client_encoding = 'UTF8';

BEGIN;
-- Never stall live planner writes: give up rather than queue behind them.
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- ---------------------------------------------------------------------
-- 1. Tables
-- Actor columns are plain uuid (= auth.uid()), no foreign key: names are
-- resolved at read time with a LEFT JOIN on allowed_users.id.
-- ---------------------------------------------------------------------

-- 1.1 The switch and the placeholders (one row).
CREATE TABLE IF NOT EXISTS public.paid_social_settings (
  id                        boolean PRIMARY KEY DEFAULT true,
  enabled_for               text NOT NULL DEFAULT 'pilot',
  pilot_practice_ids        uuid[] NOT NULL DEFAULT '{}',
  lead_days                 integer NOT NULL DEFAULT 30,
  contact_name              text NOT NULL DEFAULT 'Jad',
  contact_email             text NOT NULL DEFAULT 'jad.biard@hakimgroup.co.uk',
  meta_business_id          text,
  -- Seeded as the test inbox for the pilot; set to the real checker at launch.
  checker_email             text NOT NULL DEFAULT 'test.planner@hakimgroup.co.uk',
  backup_email              text,
  send_new_checks_to_backup boolean NOT NULL DEFAULT false,
  -- 0 = no reminders. Also the "confirms within N working days" promise (2 when 0).
  remind_after_working_days integer NOT NULL DEFAULT 2,
  updated_at                timestamptz DEFAULT now(),
  updated_by                uuid,
  -- The ad spend slider, in whole pounds: practices choose one lifetime
  -- budget from budget_min to budget_max; the minimum is also the amount
  -- we recommend.
  budget_min                integer NOT NULL DEFAULT 150,
  budget_max                integer NOT NULL DEFAULT 1000,
  budget_step               integer NOT NULL DEFAULT 25
);

-- 1.2 The one-off setup per practice.
CREATE TABLE IF NOT EXISTS public.paid_social_setup (
  practice_id          uuid PRIMARY KEY REFERENCES public.practices(id) ON DELETE CASCADE,
  expectations_ack_at  timestamptz,
  expectations_ack_by  uuid,
  access_answer        text,
  partner_added        boolean NOT NULL DEFAULT false,
  help_contact         text,
  setup_completed_at   timestamptz,
  setup_completed_by   uuid,
  access_status        text NOT NULL DEFAULT 'not_started',
  -- When the check (re-)entered the queue.
  access_requested_at  timestamptz,
  new_check_emailed_at timestamptz,
  contacted_at         timestamptz,
  contacted_by         uuid,
  problem_note         text,
  problem_at           timestamptz,
  problem_by           uuid,
  problem_emailed_at   timestamptz,
  confirmed_at         timestamptz,
  confirmed_by         uuid,
  reminder_sent_at     timestamptz,
  updated_at           timestamptz NOT NULL DEFAULT now()
);

-- 1.3 One row per brief: declined ("not now"), draft or submitted.
-- Deleting the paid social campaign's selection deletes its row (the parent
-- can be accompanied again). Deleting the parent only clears
-- parent_selection_id: a submitted paid social campaign stays.
-- God Mode can move selections between practices, so a row linked to a
-- selection belongs to that selection's practice ("effective practice":
-- COALESCE(child.practice_id, parent.practice_id, b.practice_id)).
CREATE TABLE IF NOT EXISTS public.paid_social_briefs (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  practice_id         uuid NOT NULL REFERENCES public.practices(id) ON DELETE CASCADE,
  route               text NOT NULL,
  state               text NOT NULL,
  parent_selection_id uuid REFERENCES public.selections(id) ON DELETE SET NULL,
  -- {selection_id, campaign_id, bespoke_campaign_id, name, from_date, to_date, is_bespoke}
  parent_snapshot     jsonb,
  answers             jsonb NOT NULL DEFAULT '{}'::jsonb,
  selection_id        uuid UNIQUE REFERENCES public.selections(id) ON DELETE CASCADE,
  -- Filled on submit; no FK (the selection FK already covers their life).
  bespoke_campaign_id uuid,
  notification_id     uuid,
  submission_id       uuid UNIQUE,
  -- {reach, frequency, engagements, page_visits, note}
  results             jsonb,
  results_updated_at  timestamptz,
  results_updated_by  uuid,
  created_by          uuid,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_by          uuid,
  updated_at          timestamptz NOT NULL DEFAULT now(),
  submitted_at        timestamptz
);

-- 1.4 Audit trail of access checks and settings changes.
-- practice_id is NULL only for 'settings_changed' (belongs to no practice).
CREATE TABLE IF NOT EXISTS public.paid_social_access_events (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  practice_id uuid REFERENCES public.practices(id) ON DELETE CASCADE,
  event       text NOT NULL,
  note        text,
  actor       uuid,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- 1.5 The "not for paid social" tag on catalogue campaigns.
CREATE TABLE IF NOT EXISTS public.paid_social_excluded_campaigns (
  campaign_id uuid PRIMARY KEY REFERENCES public.campaigns_catalog(id) ON DELETE CASCADE,
  created_by  uuid,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- 1b. Later column changes, for databases that already have the tables
-- (the CREATE TABLE blocks above already hold them).
-- 12 Dec 2026: the ad spend slider replaces the budget tiers.
ALTER TABLE public.paid_social_settings
  ADD COLUMN IF NOT EXISTS budget_min  integer NOT NULL DEFAULT 150,
  ADD COLUMN IF NOT EXISTS budget_max  integer NOT NULL DEFAULT 1000,
  ADD COLUMN IF NOT EXISTS budget_step integer NOT NULL DEFAULT 25,
  DROP COLUMN IF EXISTS budget_tiers;
-- 15 Dec 2026: setup no longer asks for the Facebook Page link or the
-- Instagram handle (no longer needed), so nothing stores, returns or
-- sends them on any more.
ALTER TABLE public.paid_social_setup
  DROP COLUMN IF EXISTS facebook_page_url,
  DROP COLUMN IF EXISTS instagram_handle;

-- 1c. CHECK constraints: dropped and re-added so an edited rule takes effect
-- on re-apply. These tables are new and small, so the re-check is instant.
ALTER TABLE public.paid_social_settings
  DROP CONSTRAINT IF EXISTS paid_social_settings_singleton,
  ADD CONSTRAINT paid_social_settings_singleton CHECK (id),
  DROP CONSTRAINT IF EXISTS paid_social_settings_enabled_for_check,
  ADD CONSTRAINT paid_social_settings_enabled_for_check
    CHECK (enabled_for IN ('off', 'pilot', 'all')),
  DROP CONSTRAINT IF EXISTS paid_social_settings_lead_days_check,
  ADD CONSTRAINT paid_social_settings_lead_days_check
    CHECK (lead_days BETWEEN 0 AND 365),
  DROP CONSTRAINT IF EXISTS paid_social_settings_remind_check,
  ADD CONSTRAINT paid_social_settings_remind_check
    CHECK (remind_after_working_days BETWEEN 0 AND 30),
  DROP CONSTRAINT IF EXISTS paid_social_settings_budget_min_check,
  ADD CONSTRAINT paid_social_settings_budget_min_check
    CHECK (budget_min BETWEEN 1 AND 100000),
  DROP CONSTRAINT IF EXISTS paid_social_settings_budget_max_check,
  ADD CONSTRAINT paid_social_settings_budget_max_check
    CHECK (budget_max BETWEEN budget_min AND 100000),
  DROP CONSTRAINT IF EXISTS paid_social_settings_budget_step_check,
  ADD CONSTRAINT paid_social_settings_budget_step_check
    CHECK (budget_step >= 1);

ALTER TABLE public.paid_social_setup
  DROP CONSTRAINT IF EXISTS paid_social_setup_access_answer_check,
  ADD CONSTRAINT paid_social_setup_access_answer_check
    CHECK (access_answer IN ('yes', 'no', 'not_sure')),
  DROP CONSTRAINT IF EXISTS paid_social_setup_access_status_check,
  ADD CONSTRAINT paid_social_setup_access_status_check
    CHECK (access_status IN ('not_started', 'waiting', 'problem', 'confirmed'));

ALTER TABLE public.paid_social_briefs
  DROP CONSTRAINT IF EXISTS paid_social_briefs_route_check,
  ADD CONSTRAINT paid_social_briefs_route_check
    CHECK (route IN ('accompany', 'standalone')),
  DROP CONSTRAINT IF EXISTS paid_social_briefs_state_check,
  ADD CONSTRAINT paid_social_briefs_state_check
    CHECK (state IN ('not_now', 'draft', 'submitted')),
  -- Two-way: a submitted row always has its campaign, and only submitted rows do.
  DROP CONSTRAINT IF EXISTS paid_social_briefs_submitted_check,
  ADD CONSTRAINT paid_social_briefs_submitted_check
    CHECK ((state = 'submitted') = (selection_id IS NOT NULL));

ALTER TABLE public.paid_social_access_events
  DROP CONSTRAINT IF EXISTS paid_social_access_events_event_check,
  ADD CONSTRAINT paid_social_access_events_event_check
    CHECK (event IN ('setup_finished', 'contacted', 'problem', 'confirmed', 'settings_changed'));

-- ---------------------------------------------------------------------
-- 2. Indexes
-- ---------------------------------------------------------------------
-- One paid social campaign per campaign.
CREATE UNIQUE INDEX IF NOT EXISTS paid_social_briefs_parent_unique
  ON public.paid_social_briefs (parent_selection_id)
  WHERE parent_selection_id IS NOT NULL;

-- One saved stand-alone draft per practice.
CREATE UNIQUE INDEX IF NOT EXISTS paid_social_briefs_standalone_draft_unique
  ON public.paid_social_briefs (practice_id)
  WHERE route = 'standalone' AND state = 'draft';

CREATE INDEX IF NOT EXISTS paid_social_briefs_practice_idx
  ON public.paid_social_briefs (practice_id);

-- The problem email looks up the latest 'setup_finished' event per practice.
CREATE INDEX IF NOT EXISTS paid_social_access_events_practice_idx
  ON public.paid_social_access_events (practice_id, created_at DESC);

-- ---------------------------------------------------------------------
-- 3. RLS on, no policies, no grants for anon / authenticated.
-- ---------------------------------------------------------------------
ALTER TABLE public.paid_social_settings           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.paid_social_setup              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.paid_social_briefs             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.paid_social_access_events      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.paid_social_excluded_campaigns ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  public.paid_social_settings,
  public.paid_social_setup,
  public.paid_social_briefs,
  public.paid_social_access_events,
  public.paid_social_excluded_campaigns
FROM PUBLIC, anon, authenticated;

-- The server's service-role client keeps full access (Supabase grants this
-- by default; stated here so it does not depend on project defaults).
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.paid_social_settings,
  public.paid_social_setup,
  public.paid_social_briefs,
  public.paid_social_access_events,
  public.paid_social_excluded_campaigns
TO service_role;

-- ---------------------------------------------------------------------
-- 4. Drop EVERY existing paid_social_* function (all overloads), so the
--    CREATE FUNCTION statements below always start clean.
-- ---------------------------------------------------------------------
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_catalog.pg_proc p
    JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname LIKE 'paid\_social\_%'
  LOOP
    EXECUTE format('DROP FUNCTION %s', r.sig);
  END LOOP;
END
$$;

-- ---------------------------------------------------------------------
-- 5. Functions
-- ---------------------------------------------------------------------

-- =============================================================
-- Helper: paid_social_working_days_between
-- Who: internal helper (EXECUTE for authenticated; no data access).
-- Returns: the number of Monday-to-Friday days, in Europe/London, strictly
-- after p_from's date up to and including p_to's date. 0 on the same day
-- or when p_to is earlier; NULL when either is NULL. Bank holidays count
-- as working days.
-- =============================================================
CREATE FUNCTION public.paid_social_working_days_between(p_from timestamptz, p_to timestamptz)
RETURNS integer
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $$
  SELECT CASE
    WHEN p_from IS NULL OR p_to IS NULL THEN NULL
    ELSE (
      SELECT COUNT(*)::integer
      FROM generate_series(
             1,
             GREATEST(
               (p_to AT TIME ZONE 'Europe/London')::date
                 - (p_from AT TIME ZONE 'Europe/London')::date,
               0
             )
           ) AS g(i)
      WHERE EXTRACT(ISODOW FROM ((p_from AT TIME ZONE 'Europe/London')::date + g.i)) < 6
    )
  END;
$$;

-- =============================================================
-- Helper: paid_social_add_working_days
-- Who: internal helper (EXECUTE for authenticated; no data access).
-- Returns: the date (Europe/London) that is p_days working days after
-- p_from's date, so working_days_between(p_from, result) = p_days.
-- p_days <= 0 gives p_from's own date; NULL p_from gives NULL.
-- =============================================================
CREATE FUNCTION public.paid_social_add_working_days(p_from timestamptz, p_days integer)
RETURNS date
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $$
  SELECT CASE
    WHEN p_from IS NULL THEN NULL
    WHEN COALESCE(p_days, 0) <= 0 THEN (p_from AT TIME ZONE 'Europe/London')::date
    ELSE (
      SELECT x.d
      FROM (
        SELECT (p_from AT TIME ZONE 'Europe/London')::date + g.i AS d
        -- Seven days hold five working days, so 2n + 7 days always hold n.
        FROM generate_series(1, GREATEST(p_days, 0) * 2 + 7) AS g(i)
      ) x
      WHERE EXTRACT(ISODOW FROM x.d) < 6
      ORDER BY x.d
      OFFSET GREATEST(p_days - 1, 0)
      LIMIT 1
    )
  END;
$$;

-- =============================================================
-- Helper: paid_social_parent_check
-- Who: called by paid_social_save_brief and paid_social_submit (EXECUTE for
-- authenticated, but SECURITY INVOKER: a direct client call cannot read
-- the paid social tables, so it cannot be used to probe selections).
-- Returns: NULL when selection p_parent may be accompanied by a paid
-- social campaign for practice p_practice, otherwise the reason as a
-- sentence. Admins only need the campaign not to have ended; everyone
-- else needs it to end at least p_lead_days from today.
-- =============================================================
CREATE FUNCTION public.paid_social_parent_check(
  p_practice  uuid,
  p_parent    uuid,
  p_is_admin  boolean,
  p_lead_days integer
)
RETURNS text
LANGUAGE plpgsql
STABLE
SET search_path TO 'public'
AS $$
DECLARE
  v_today   date    := (now() AT TIME ZONE 'Europe/London')::date;
  v_lead    integer := GREATEST(COALESCE(p_lead_days, 0), 0);
  v_sel     record;
  v_contact text;
BEGIN
  IF p_parent IS NULL THEN
    RETURN 'Choose the campaign this paid social campaign should run alongside.';
  END IF;

  SELECT s.id,
         s.practice_id,
         s.campaign_id,
         s.bespoke_campaign_id,
         s.status,
         s.source,
         s.to_date,
         bc.category AS bespoke_category,
         bc.source   AS bespoke_source
    INTO v_sel
  FROM public.selections s
  LEFT JOIN public.bespoke_campaigns bc ON bc.id = s.bespoke_campaign_id
  WHERE s.id = p_parent;

  IF NOT FOUND THEN
    RETURN 'This campaign could not be found. It may have been removed from the plan.';
  END IF;

  IF v_sel.practice_id IS DISTINCT FROM p_practice THEN
    RETURN 'This campaign belongs to a different practice.';
  END IF;

  IF v_sel.status = 'draft' THEN
    RETURN 'Send this campaign to the design team before adding paid social to it.';
  END IF;

  -- Never let a paid social campaign be "boosted" by another one.
  IF EXISTS (SELECT 1 FROM public.paid_social_briefs b WHERE b.selection_id = v_sel.id)
     OR v_sel.source IS NOT DISTINCT FROM 'paid_social'
     OR (v_sel.bespoke_campaign_id IS NOT NULL
         AND v_sel.bespoke_source IS NOT DISTINCT FROM 'paid_social') THEN
    RETURN 'Paid social cannot be added to a paid social campaign.';
  END IF;

  IF v_sel.bespoke_campaign_id IS NOT NULL
     AND v_sel.bespoke_category IS NOT DISTINCT FROM 'Event' THEN
    RETURN 'Paid social cannot be added to a bespoke event.';
  END IF;

  IF v_sel.campaign_id IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.paid_social_excluded_campaigns x
                 WHERE x.campaign_id = v_sel.campaign_id) THEN
    RETURN 'This campaign is not available for paid social.';
  END IF;

  IF v_sel.to_date < v_today THEN
    RETURN 'This campaign has already ended, so paid social can no longer be added to it.';
  END IF;

  IF NOT COALESCE(p_is_admin, false) AND v_sel.to_date < v_today + v_lead THEN
    SELECT st.contact_email INTO v_contact
    FROM public.paid_social_settings st
    WHERE st.id = true;
    RETURN format(
      'Paid social needs %s days'' notice. Email %s if you need it sooner.',
      v_lead,
      COALESCE(v_contact, 'jad.biard@hakimgroup.co.uk')
    );
  END IF;

  RETURN NULL;
END;
$$;

-- =============================================================
-- 1. paid_social_state(p_practice)
-- Who: a member of the practice, or any admin.
-- Returns: { success, enabled, is_admin, today, practice, settings, setup,
--            briefs, excluded_campaign_ids }. When the switch does not
-- cover the practice: enabled false, briefs [], setup null.
-- =============================================================
CREATE FUNCTION public.paid_social_state(p_practice uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid      uuid := auth.uid();
  v_is_admin boolean;
  v_today    date := (now() AT TIME ZONE 'Europe/London')::date;
  v_set      public.paid_social_settings%ROWTYPE;
  v_enabled  boolean;
  v_sla      integer;
  v_practice jsonb;
  v_settings jsonb;
  v_setup    jsonb;
  v_briefs   jsonb := '[]'::jsonb;
  v_excluded jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Please sign in again.';
  END IF;

  v_is_admin := public.is_admin();
  IF NOT (v_is_admin OR public.is_member_of(p_practice)) THEN
    RAISE EXCEPTION 'You do not have access to this practice.';
  END IF;

  SELECT jsonb_build_object(
           'id',        p.id,
           'name',      p.name,
           'address',   p.address,
           'post_code', p.post_code,
           'website',   p.website,
           'phone',     p.phone
         )
    INTO v_practice
  FROM public.practices p
  WHERE p.id = p_practice;

  IF v_practice IS NULL THEN
    RAISE EXCEPTION 'This practice could not be found.';
  END IF;

  SELECT * INTO v_set FROM public.paid_social_settings WHERE id = true;
  v_enabled := COALESCE(
    v_set.enabled_for = 'all'
    OR (v_set.enabled_for = 'pilot' AND p_practice = ANY (v_set.pilot_practice_ids)),
    false
  );
  v_sla := CASE WHEN COALESCE(v_set.remind_after_working_days, 0) > 0
                THEN v_set.remind_after_working_days ELSE 2 END;

  v_settings := jsonb_build_object(
    'lead_days',               v_set.lead_days,
    'contact_name',            v_set.contact_name,
    'contact_email',           v_set.contact_email,
    'meta_business_id',        NULLIF(btrim(v_set.meta_business_id), ''),
    'budget_min',              v_set.budget_min,
    'budget_max',              v_set.budget_max,
    'budget_step',             v_set.budget_step,
    'access_sla_working_days', v_sla
  );

  SELECT COALESCE(jsonb_agg(x.campaign_id ORDER BY x.campaign_id), '[]'::jsonb)
    INTO v_excluded
  FROM public.paid_social_excluded_campaigns x;

  IF v_enabled THEN
    -- Practice-facing setup: no *_by actor ids, no email bookkeeping.
    SELECT (to_jsonb(s) - ARRAY['expectations_ack_by', 'setup_completed_by', 'contacted_by',
                                'problem_by', 'confirmed_by', 'new_check_emailed_at',
                                'problem_emailed_at']::text[])
           || jsonb_build_object(
                'confirm_by',
                  public.paid_social_add_working_days(s.access_requested_at, v_sla),
                'waiting_working_days',
                  CASE WHEN s.access_status = 'waiting'
                       THEN public.paid_social_working_days_between(s.access_requested_at, now())
                  END,
                'overdue',
                  COALESCE(s.access_status = 'waiting'
                           AND v_today > public.paid_social_add_working_days(s.access_requested_at, v_sla),
                           false)
              )
      INTO v_setup
    FROM public.paid_social_setup s
    WHERE s.practice_id = p_practice;

    -- Every row whose EFFECTIVE practice is this one (God Mode can move selections).
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
             'id',                  b.id,
             'route',               b.route,
             'state',               b.state,
             'orphaned',            (b.route = 'accompany' AND b.state <> 'submitted'
                                     AND b.parent_selection_id IS NULL),
             'parent_selection_id', b.parent_selection_id,
             'parent_snapshot',     b.parent_snapshot,
             'selection_id',        b.selection_id,
             'answers',             b.answers,
             'results',             b.results,
             'results_updated_at',  b.results_updated_at,
             'updated_at',          b.updated_at,
             'updated_by_name',     ub.full_name,
             'submitted_at',        b.submitted_at
           ) ORDER BY b.created_at, b.id), '[]'::jsonb)
      INTO v_briefs
    FROM public.paid_social_briefs b
    LEFT JOIN public.selections cs ON cs.id = b.selection_id
    LEFT JOIN public.selections ps ON ps.id = b.parent_selection_id
    LEFT JOIN LATERAL (
      SELECT COALESCE(
               NULLIF(btrim(COALESCE(au.first_name, '') || ' ' || COALESCE(au.last_name, '')), ''),
               au.email
             ) AS full_name
      FROM public.allowed_users au
      WHERE au.id = b.updated_by
      LIMIT 1
    ) ub ON true
    WHERE COALESCE(cs.practice_id, ps.practice_id, b.practice_id) = p_practice;
  END IF;

  RETURN jsonb_build_object(
    'success',               true,
    'enabled',               v_enabled,
    'is_admin',              v_is_admin,
    'today',                 v_today,
    'practice',              v_practice,
    'settings',              v_settings,
    'setup',                 v_setup,
    'briefs',                v_briefs,
    'excluded_campaign_ids', v_excluded
  );

EXCEPTION WHEN OTHERS THEN
  RETURN jsonb_build_object('success', false, 'error', SQLERRM);
END;
$$;

-- =============================================================
-- 2. paid_social_links()
-- Who: any signed-in user. Sees every practice when an admin, otherwise
-- the practices they are a member of; only practices the switch covers.
-- Returns: { success, links: [ { brief_id, practice_id (effective), route,
--            state, selection_id, parent_selection_id, parent_name,
--            access_status, has_results } ] }. Orphaned drafts excluded.
-- =============================================================
CREATE FUNCTION public.paid_social_links()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid      uuid := auth.uid();
  v_is_admin boolean;
  v_set      public.paid_social_settings%ROWTYPE;
  v_links    jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Please sign in again.';
  END IF;

  v_is_admin := public.is_admin();

  SELECT * INTO v_set FROM public.paid_social_settings WHERE id = true;
  IF NOT FOUND OR v_set.enabled_for NOT IN ('pilot', 'all') THEN
    RETURN jsonb_build_object('success', true, 'links', '[]'::jsonb);
  END IF;

  WITH eff AS (
    SELECT b.id,
           b.route,
           b.state,
           b.selection_id,
           b.parent_selection_id,
           b.results,
           b.created_at,
           COALESCE(cs.practice_id, ps.practice_id, b.practice_id) AS eff_practice_id,
           COALESCE(pbc.name, pcc.name, b.parent_snapshot ->> 'name') AS parent_name
    FROM public.paid_social_briefs b
    LEFT JOIN public.selections cs         ON cs.id  = b.selection_id
    LEFT JOIN public.selections ps         ON ps.id  = b.parent_selection_id
    LEFT JOIN public.bespoke_campaigns pbc ON pbc.id = ps.bespoke_campaign_id
    LEFT JOIN public.campaigns_catalog pcc  ON pcc.id = ps.campaign_id
    WHERE NOT (b.route = 'accompany' AND b.state <> 'submitted' AND b.parent_selection_id IS NULL)
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'brief_id',            e.id,
           'practice_id',         e.eff_practice_id,
           'route',               e.route,
           'state',               e.state,
           'selection_id',        e.selection_id,
           'parent_selection_id', e.parent_selection_id,
           'parent_name',         e.parent_name,
           'access_status',       su.access_status,
           'has_results',         CASE WHEN jsonb_typeof(e.results) = 'object'
                                       THEN EXISTS (SELECT 1 FROM jsonb_each(e.results) r
                                                    WHERE jsonb_typeof(r.value) <> 'null')
                                       ELSE false
                                  END
         ) ORDER BY e.created_at, e.id), '[]'::jsonb)
    INTO v_links
  FROM eff e
  LEFT JOIN public.paid_social_setup su ON su.practice_id = e.eff_practice_id
  WHERE (v_set.enabled_for = 'all' OR e.eff_practice_id = ANY (v_set.pilot_practice_ids))
    AND (v_is_admin OR public.is_member_of(e.eff_practice_id));

  RETURN jsonb_build_object('success', true, 'links', v_links);

EXCEPTION WHEN OTHERS THEN
  RETURN jsonb_build_object('success', false, 'error', SQLERRM);
END;
$$;

-- =============================================================
-- 3. paid_social_finish_setup(...)
-- Who: a member of the practice, or any admin; the switch must cover it.
-- Stores the step 2 answers and stamps the one-off acknowledgements. Puts
-- the practice (back) in the access-check queue only from 'not_started' or
-- 'problem', so finishing again while waiting never resets the checker's
-- progress or re-emails them.
-- Returns: { success, setup, notify_checker }.
-- =============================================================
CREATE FUNCTION public.paid_social_finish_setup(
  p_practice      uuid,
  p_access_answer text,
  p_partner_added boolean,
  p_help_contact  text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid      uuid := auth.uid();
  v_is_admin boolean;
  v_today    date := (now() AT TIME ZONE 'Europe/London')::date;
  v_set      public.paid_social_settings%ROWTYPE;
  v_sla      integer;
  v_help     text := NULLIF(btrim(p_help_contact), '');
  v_status   text;
  v_notify   boolean;
  v_setup    jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Please sign in again.';
  END IF;

  v_is_admin := public.is_admin();
  IF NOT (v_is_admin OR public.is_member_of(p_practice)) THEN
    RAISE EXCEPTION 'You do not have access to this practice.';
  END IF;

  SELECT * INTO v_set FROM public.paid_social_settings WHERE id = true;
  IF NOT COALESCE(
       v_set.enabled_for = 'all'
       OR (v_set.enabled_for = 'pilot' AND p_practice = ANY (v_set.pilot_practice_ids)),
       false) THEN
    RAISE EXCEPTION 'Paid social is switched off at the moment.';
  END IF;
  v_sla := CASE WHEN COALESCE(v_set.remind_after_working_days, 0) > 0
                THEN v_set.remind_after_working_days ELSE 2 END;

  IF NOT EXISTS (SELECT 1 FROM public.practices p WHERE p.id = p_practice) THEN
    RAISE EXCEPTION 'This practice could not be found.';
  END IF;

  IF p_access_answer IS NULL OR p_access_answer NOT IN ('yes', 'no', 'not_sure') THEN
    RAISE EXCEPTION 'Choose whether you can see Hakim Group in your Meta Business Suite partners.';
  END IF;

  IF p_access_answer = 'no' AND NOT COALESCE(p_partner_added, false) THEN
    RAISE EXCEPTION 'Tick the box to confirm you have added Hakim Group as a partner.';
  END IF;

  IF p_access_answer = 'not_sure' AND v_help IS NULL THEN
    RAISE EXCEPTION 'Add a phone number or email so % can get in touch.',
      COALESCE(v_set.contact_name, 'we');
  END IF;

  IF length(v_help) > 300 THEN
    RAISE EXCEPTION 'The phone number or email must be 300 characters or fewer.';
  END IF;

  -- Create the row if needed, then lock it so two colleagues cannot race.
  INSERT INTO public.paid_social_setup (practice_id)
  VALUES (p_practice)
  ON CONFLICT (practice_id) DO NOTHING;

  SELECT s.access_status INTO v_status
  FROM public.paid_social_setup s
  WHERE s.practice_id = p_practice
  FOR UPDATE;

  v_notify := COALESCE(v_status IN ('not_started', 'problem'), false);

  -- Right-hand sides read the row as it was before this UPDATE.
  UPDATE public.paid_social_setup
     SET expectations_ack_by  = CASE WHEN expectations_ack_at IS NULL THEN v_uid ELSE expectations_ack_by END,
         expectations_ack_at  = COALESCE(expectations_ack_at, now()),
         setup_completed_by   = CASE WHEN setup_completed_at IS NULL THEN v_uid ELSE setup_completed_by END,
         setup_completed_at   = COALESCE(setup_completed_at, now()),
         access_answer        = p_access_answer,
         partner_added        = COALESCE(p_partner_added, false),
         help_contact         = v_help,
         access_status        = CASE WHEN v_notify THEN 'waiting' ELSE access_status END,
         access_requested_at  = CASE WHEN v_notify THEN now() ELSE access_requested_at END,
         problem_note         = CASE WHEN v_notify THEN NULL ELSE problem_note END,
         problem_at           = CASE WHEN v_notify THEN NULL ELSE problem_at END,
         problem_by           = CASE WHEN v_notify THEN NULL ELSE problem_by END,
         problem_emailed_at   = CASE WHEN v_notify THEN NULL ELSE problem_emailed_at END,
         contacted_at         = CASE WHEN v_notify THEN NULL ELSE contacted_at END,
         contacted_by         = CASE WHEN v_notify THEN NULL ELSE contacted_by END,
         reminder_sent_at     = CASE WHEN v_notify THEN NULL ELSE reminder_sent_at END,
         new_check_emailed_at = CASE WHEN v_notify THEN NULL ELSE new_check_emailed_at END,
         updated_at           = now()
   WHERE practice_id = p_practice;

  IF v_notify THEN
    INSERT INTO public.paid_social_access_events (practice_id, event, note, actor)
    VALUES (p_practice, 'setup_finished', 'Access answer: ' || p_access_answer, v_uid);
  END IF;

  SELECT (to_jsonb(s) - ARRAY['expectations_ack_by', 'setup_completed_by', 'contacted_by',
                              'problem_by', 'confirmed_by', 'new_check_emailed_at',
                              'problem_emailed_at']::text[])
         || jsonb_build_object(
              'confirm_by',
                public.paid_social_add_working_days(s.access_requested_at, v_sla),
              'waiting_working_days',
                CASE WHEN s.access_status = 'waiting'
                     THEN public.paid_social_working_days_between(s.access_requested_at, now())
                END,
              'overdue',
                COALESCE(s.access_status = 'waiting'
                         AND v_today > public.paid_social_add_working_days(s.access_requested_at, v_sla),
                         false)
            )
    INTO v_setup
  FROM public.paid_social_setup s
  WHERE s.practice_id = p_practice;

  RETURN jsonb_build_object(
    'success',        true,
    'setup',          v_setup,
    'notify_checker', v_notify
  );

EXCEPTION
  WHEN unique_violation THEN
    RETURN jsonb_build_object('success', false, 'error',
      'A colleague finished the setup at the same moment. Close it and open it again.');
  WHEN OTHERS THEN
    RETURN jsonb_build_object('success', false, 'error', SQLERRM);
END;
$$;

-- =============================================================
-- 4. paid_social_save_brief(...)
-- Who: a member of the practice, or any admin; the switch must cover it.
-- Saves "Not now" (accompany only) or a draft. The notice period does not
-- apply to saving. 'not_now' never overwrites a draft. When
-- p_expected_updated_at is given, a draft a colleague changed (or removed)
-- in the meantime is refused instead of overwritten.
-- Returns: { success, brief_id, updated_at }.
-- =============================================================
CREATE FUNCTION public.paid_social_save_brief(
  p_practice            uuid,
  p_route               text,
  p_parent_selection_id uuid,
  p_state               text,
  p_answers             jsonb,
  p_expected_updated_at timestamptz DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid        uuid := auth.uid();
  v_is_admin   boolean;
  v_set        public.paid_social_settings%ROWTYPE;
  v_answers    jsonb;
  v_reason     text;
  v_parent     record;
  v_snapshot   jsonb;
  v_row        record;
  v_found      boolean := false;
  v_id         uuid;
  v_updated_at timestamptz;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Please sign in again.';
  END IF;

  v_is_admin := public.is_admin();
  IF NOT (v_is_admin OR public.is_member_of(p_practice)) THEN
    RAISE EXCEPTION 'You do not have access to this practice.';
  END IF;

  SELECT * INTO v_set FROM public.paid_social_settings WHERE id = true;
  IF NOT COALESCE(
       v_set.enabled_for = 'all'
       OR (v_set.enabled_for = 'pilot' AND p_practice = ANY (v_set.pilot_practice_ids)),
       false) THEN
    RAISE EXCEPTION 'Paid social is switched off at the moment.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.practices p WHERE p.id = p_practice) THEN
    RAISE EXCEPTION 'This practice could not be found.';
  END IF;

  -- Same lock as paid_social_submit: a save never interleaves with a send.
  PERFORM pg_advisory_xact_lock(hashtextextended('paid_social:' || p_practice::text, 0));

  IF p_route IS NULL OR p_route NOT IN ('accompany', 'standalone') THEN
    RAISE EXCEPTION 'Choose whether this paid social campaign runs alongside a campaign or on its own.';
  END IF;

  IF p_state IS NULL OR p_state NOT IN ('not_now', 'draft') THEN
    RAISE EXCEPTION 'A paid social brief can only be saved as a draft or as "Not now".';
  END IF;

  IF p_state = 'not_now' AND p_route <> 'accompany' THEN
    RAISE EXCEPTION '"Not now" only applies to paid social for a campaign in your plan.';
  END IF;

  IF p_answers IS NULL THEN
    v_answers := '{}'::jsonb;
  ELSIF jsonb_typeof(p_answers) <> 'object' THEN
    RAISE EXCEPTION 'The answers could not be saved because they are not in the expected format.';
  ELSIF octet_length(p_answers::text) >= 102400 THEN
    RAISE EXCEPTION 'The answers are too long to save. Shorten the longer answers and try again.';
  ELSE
    -- Consent is given at send time only, never kept in a draft.
    v_answers := p_answers - 'photo_consent';
  END IF;

  IF p_route = 'accompany' THEN
    v_reason := public.paid_social_parent_check(p_practice, p_parent_selection_id, v_is_admin, 0);
    IF v_reason IS NOT NULL THEN
      RAISE EXCEPTION '%', v_reason;
    END IF;

    SELECT s.id,
           s.campaign_id,
           s.bespoke_campaign_id,
           s.from_date,
           s.to_date,
           COALESCE(bc.name, c.name) AS name
      INTO v_parent
    FROM public.selections s
    LEFT JOIN public.bespoke_campaigns bc ON bc.id = s.bespoke_campaign_id
    LEFT JOIN public.campaigns_catalog c  ON c.id  = s.campaign_id
    WHERE s.id = p_parent_selection_id;

    v_snapshot := jsonb_build_object(
      'selection_id',        v_parent.id,
      'campaign_id',         v_parent.campaign_id,
      'bespoke_campaign_id', v_parent.bespoke_campaign_id,
      'name',                COALESCE(NULLIF(btrim(v_parent.name), ''), 'Campaign'),
      'from_date',           v_parent.from_date,
      'to_date',             v_parent.to_date,
      'is_bespoke',          v_parent.bespoke_campaign_id IS NOT NULL
    );

    SELECT b.id,
           b.state,
           b.updated_at,
           COALESCE(cs.practice_id, ps.practice_id, b.practice_id) AS eff_practice_id
      INTO v_row
    FROM public.paid_social_briefs b
    LEFT JOIN public.selections cs ON cs.id = b.selection_id
    LEFT JOIN public.selections ps ON ps.id = b.parent_selection_id
    WHERE b.parent_selection_id = p_parent_selection_id
    FOR UPDATE OF b;
    v_found := FOUND;

    IF v_found THEN
      IF v_row.state = 'submitted' THEN
        RAISE EXCEPTION 'This campaign already has a paid social campaign.';
      END IF;
      IF v_row.eff_practice_id IS DISTINCT FROM p_practice THEN
        -- A leftover from another practice (the campaign was moved): drop it.
        DELETE FROM public.paid_social_briefs WHERE id = v_row.id;
        v_found := false;
      END IF;
    END IF;
  ELSE
    -- Stand-alone drafts are linked to no selection, so b.practice_id is
    -- their effective practice.
    SELECT b.id, b.state, b.updated_at
      INTO v_row
    FROM public.paid_social_briefs b
    WHERE b.practice_id = p_practice
      AND b.route = 'standalone'
      AND b.state = 'draft'
    FOR UPDATE;
    v_found := FOUND;
  END IF;

  IF v_found THEN
    IF p_state = 'not_now' AND v_row.state = 'draft' THEN
      RETURN jsonb_build_object('success', true, 'brief_id', v_row.id, 'updated_at', v_row.updated_at);
    END IF;

    -- Milliseconds only: the browser cannot keep Postgres' microseconds.
    IF p_expected_updated_at IS NOT NULL
       AND date_trunc('milliseconds', v_row.updated_at) <> date_trunc('milliseconds', p_expected_updated_at) THEN
      RAISE EXCEPTION 'A colleague changed this draft. Close it and open it again to see their changes.';
    END IF;

    UPDATE public.paid_social_briefs
       SET state           = p_state,
           -- An accompany row follows its campaign: if God Mode moved the
           -- campaign, the row moves too, so it stays with the practice that
           -- edits it even after the campaign is later deleted.
           practice_id     = p_practice,
           answers         = v_answers,
           parent_snapshot = CASE WHEN p_route = 'accompany' THEN v_snapshot ELSE parent_snapshot END,
           updated_by      = v_uid,
           updated_at      = now()
     WHERE id = v_row.id
       AND state <> 'submitted'
    RETURNING id, updated_at INTO v_id, v_updated_at;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'A colleague has already sent this brief.';
    END IF;
  ELSE
    -- The draft this person was editing is gone (sent or discarded by a colleague).
    IF p_expected_updated_at IS NOT NULL THEN
      RAISE EXCEPTION 'A colleague changed this draft. Close it and open it again to see their changes.';
    END IF;

    INSERT INTO public.paid_social_briefs (
      practice_id, route, state, parent_selection_id, parent_snapshot,
      answers, created_by, updated_by
    )
    VALUES (
      p_practice,
      p_route,
      p_state,
      CASE WHEN p_route = 'accompany' THEN p_parent_selection_id END,
      CASE WHEN p_route = 'accompany' THEN v_snapshot END,
      v_answers,
      v_uid,
      v_uid
    )
    RETURNING id, updated_at INTO v_id, v_updated_at;
  END IF;

  RETURN jsonb_build_object(
    'success',    true,
    'brief_id',   v_id,
    'updated_at', v_updated_at
  );

EXCEPTION
  WHEN unique_violation THEN
    RETURN jsonb_build_object('success', false, 'error',
      'A colleague saved a paid social brief for this at the same moment. Close it and open it again to see their changes.');
  WHEN OTHERS THEN
    RETURN jsonb_build_object('success', false, 'error', SQLERRM);
END;
$$;

-- =============================================================
-- 5. paid_social_discard_brief(p_brief_id)
-- Who: a member of the row's EFFECTIVE practice, or any admin; the switch
-- must cover that practice.
-- Deletes a "Not now" row or a draft (orphans included). Sent briefs stay.
-- Returns: { success, brief_id }.
-- =============================================================
CREATE FUNCTION public.paid_social_discard_brief(p_brief_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_set public.paid_social_settings%ROWTYPE;
  v_row record;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Please sign in again.';
  END IF;

  SELECT b.id,
         b.state,
         COALESCE(cs.practice_id, ps.practice_id, b.practice_id) AS eff_practice_id
    INTO v_row
  FROM public.paid_social_briefs b
  LEFT JOIN public.selections cs ON cs.id = b.selection_id
  LEFT JOIN public.selections ps ON ps.id = b.parent_selection_id
  WHERE b.id = p_brief_id
  FOR UPDATE OF b;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'This draft could not be found. It may already have been removed.';
  END IF;

  IF NOT (public.is_admin() OR public.is_member_of(v_row.eff_practice_id)) THEN
    RAISE EXCEPTION 'You do not have access to this practice.';
  END IF;

  SELECT * INTO v_set FROM public.paid_social_settings WHERE id = true;
  IF NOT COALESCE(
       v_set.enabled_for = 'all'
       OR (v_set.enabled_for = 'pilot' AND v_row.eff_practice_id = ANY (v_set.pilot_practice_ids)),
       false) THEN
    RAISE EXCEPTION 'Paid social is switched off at the moment.';
  END IF;

  IF v_row.state = 'submitted' THEN
    RAISE EXCEPTION 'This paid social brief has already been sent, so it cannot be discarded.';
  END IF;

  DELETE FROM public.paid_social_briefs WHERE id = v_row.id;

  RETURN jsonb_build_object('success', true, 'brief_id', v_row.id);

EXCEPTION
  WHEN unique_violation THEN
    RETURN jsonb_build_object('success', false, 'error',
      'Someone else changed this at the same moment. Refresh the page and try again.');
  WHEN OTHERS THEN
    RETURN jsonb_build_object('success', false, 'error', SQLERRM);
END;
$$;

-- =============================================================
-- 6. paid_social_submit(...)
-- Who: a member of the practice, or any admin; the switch must cover it.
-- Sends the brief: creates the campaign through the live
-- create_bespoke_selection_v3 (so n8n gets a normal bespoke row), marks it
-- as paid social for the planner, and records the brief row. The ad spend
-- must be within the Settings limits (admins included), and the brief's
-- links become the campaign's reference links. Replaying the same
-- p_submission_id returns the first result without creating anything.
-- Any failure undoes every write.
-- Returns: { success, selection_id, bespoke_campaign_id, notification_id,
--            brief_id, already_submitted }.
-- =============================================================
CREATE FUNCTION public.paid_social_submit(
  p_practice            uuid,
  p_route               text,
  p_parent_selection_id uuid,
  p_submission_id       uuid,
  p_name                text,
  p_description         text,
  p_from_date           date,
  p_to_date             date,
  p_brief               jsonb,
  p_answers             jsonb,
  p_brief_id            uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid             uuid := auth.uid();
  v_is_admin        boolean;
  v_today           date := (now() AT TIME ZONE 'Europe/London')::date;
  v_set             public.paid_social_settings%ROWTYPE;
  v_lead            integer;
  v_existing        record;
  v_name            text;
  v_description     text;
  v_answers         jsonb;
  v_files           jsonb;
  v_file            jsonb;
  v_url_pattern     text;
  v_spend           jsonb;
  v_spend_gbp       numeric;
  v_links           jsonb;
  v_link            jsonb;
  v_reason          text;
  v_parent          record;
  v_parent_name     text;
  v_row             record;
  v_brief_row_id    uuid;
  v_snapshot        jsonb;
  v_creative        text;
  v_objectives      jsonb := '[]'::jsonb;
  v_topics          jsonb := '[]'::jsonb;
  v_assets          jsonb;
  v_brief           jsonb;
  v_res             jsonb;
  v_selection_id    uuid;
  v_bespoke_id      uuid;
  v_notification_id uuid;
  v_brief_id        uuid;
BEGIN
  -- 1. Who, and is the switch on for this practice.
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Please sign in again.';
  END IF;

  v_is_admin := public.is_admin();
  IF NOT (v_is_admin OR public.is_member_of(p_practice)) THEN
    RAISE EXCEPTION 'You do not have access to this practice.';
  END IF;

  SELECT * INTO v_set FROM public.paid_social_settings WHERE id = true;
  IF NOT COALESCE(
       v_set.enabled_for = 'all'
       OR (v_set.enabled_for = 'pilot' AND p_practice = ANY (v_set.pilot_practice_ids)),
       false) THEN
    RAISE EXCEPTION 'Paid social is switched off at the moment.';
  END IF;
  v_lead := COALESCE(v_set.lead_days, 30);

  -- 2. One send at a time per practice (also serialises with save_brief).
  PERFORM pg_advisory_xact_lock(hashtextextended('paid_social:' || p_practice::text, 0));

  -- 3. Idempotency first: a retry of a send that already worked returns
  --    its result even if the dates or notice rules would now refuse it.
  IF p_submission_id IS NULL THEN
    RAISE EXCEPTION 'This brief is missing its reference. Close the form and send it again.';
  END IF;

  SELECT b.id, b.selection_id, b.bespoke_campaign_id, b.notification_id
    INTO v_existing
  FROM public.paid_social_briefs b
  LEFT JOIN public.selections cs ON cs.id = b.selection_id
  LEFT JOIN public.selections ps ON ps.id = b.parent_selection_id
  WHERE b.submission_id = p_submission_id
    AND b.state = 'submitted'
    AND COALESCE(cs.practice_id, ps.practice_id, b.practice_id) = p_practice;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'success',             true,
      'selection_id',        v_existing.selection_id,
      'bespoke_campaign_id', v_existing.bespoke_campaign_id,
      'notification_id',     v_existing.notification_id,
      'brief_id',            v_existing.id,
      'already_submitted',   true
    );
  END IF;

  -- 4. Validation.
  IF NOT EXISTS (SELECT 1 FROM public.practices p WHERE p.id = p_practice) THEN
    RAISE EXCEPTION 'This practice could not be found.';
  END IF;

  IF p_route IS NULL OR p_route NOT IN ('accompany', 'standalone') THEN
    RAISE EXCEPTION 'Choose whether this paid social campaign runs alongside a campaign or on its own.';
  END IF;

  v_name := btrim(COALESCE(p_name, ''));
  IF length(v_name) = 0 THEN
    RAISE EXCEPTION 'Give the paid social campaign a name.';
  END IF;
  IF length(v_name) > 200 THEN
    RAISE EXCEPTION 'The name must be 200 characters or fewer.';
  END IF;

  v_description := btrim(COALESCE(p_description, ''));
  IF length(v_description) = 0 THEN
    RAISE EXCEPTION 'The brief is missing its summary. Close the form and send it again.';
  END IF;
  IF length(v_description) > 8000 THEN
    RAISE EXCEPTION 'The brief is too long. Shorten the longer answers and send it again.';
  END IF;

  IF p_from_date IS NULL OR p_to_date IS NULL THEN
    RAISE EXCEPTION 'Choose a start date and an end date.';
  END IF;
  IF p_to_date < p_from_date THEN
    RAISE EXCEPTION 'The end date must be on or after the start date.';
  END IF;
  IF p_to_date > (v_today + interval '3 years')::date THEN
    RAISE EXCEPTION 'The end date must be within three years from today.';
  END IF;
  IF NOT v_is_admin AND p_from_date < v_today + v_lead THEN
    RAISE EXCEPTION 'Paid social needs % days'' notice. Email % if you need it sooner.',
      v_lead, v_set.contact_email;
  END IF;

  IF p_answers IS NULL OR jsonb_typeof(p_answers) <> 'object' THEN
    RAISE EXCEPTION 'The answers are not in the expected format. Close the form and try again.';
  END IF;
  IF octet_length(p_answers::text) >= 102400 THEN
    RAISE EXCEPTION 'The answers are too long. Shorten the longer answers and send it again.';
  END IF;
  -- Consent is recorded in the brief (flow.data), not in the stored answers.
  v_answers := p_answers - 'photo_consent';

  IF p_brief IS NULL OR jsonb_typeof(p_brief) <> 'object' THEN
    RAISE EXCEPTION 'The brief is not in the expected format. Close the form and try again.';
  END IF;
  IF octet_length(p_brief::text) >= 204800 THEN
    RAISE EXCEPTION 'The brief is too long. Shorten the longer answers and send it again.';
  END IF;
  IF jsonb_typeof(p_brief -> 'flow') IS DISTINCT FROM 'object'
     OR (p_brief -> 'flow' ->> 'type') IS DISTINCT FROM 'paid_social' THEN
    RAISE EXCEPTION 'The brief is not a paid social brief. Close the form and try again.';
  END IF;

  -- The ad spend: one lifetime budget within the Settings limits. Unlike
  -- the notice period, this applies to admins too.
  v_spend := p_brief #> '{flow,data,total_budget_gbp}';
  IF jsonb_typeof(v_spend) = 'number' THEN
    v_spend_gbp := (v_spend #>> '{}')::numeric;
  END IF;
  IF v_spend_gbp IS NULL OR v_spend_gbp < v_set.budget_min OR v_spend_gbp > v_set.budget_max THEN
    RAISE EXCEPTION 'The ad spend must be between £% and £%.',
      to_char(v_set.budget_min, 'FM999,999,990'), to_char(v_set.budget_max, 'FM999,999,990');
  END IF;

  IF p_brief ? 'has_imagery' AND jsonb_typeof(p_brief -> 'has_imagery') <> 'boolean' THEN
    RAISE EXCEPTION 'The photo details are not in the expected format. Close the form and try again.';
  END IF;

  IF p_brief ? 'imagery_files' THEN
    v_files := p_brief -> 'imagery_files';
    IF jsonb_typeof(v_files) <> 'array' THEN
      RAISE EXCEPTION 'The photo details are not in the expected format. Close the form and try again.';
    END IF;
    IF jsonb_array_length(v_files) > 12 THEN
      RAISE EXCEPTION 'You can attach up to 12 photos.';
    END IF;

    -- Photos must sit in this practice's folder of the bespoke brief bucket
    -- (the host is any single host name; nothing else may come before the path).
    -- The file name is one path segment of the characters the uploader writes
    -- (uploadPaidSocialPhotos), so no '/', '\', '%2e', tab or newline can be
    -- used by a browser to climb out of the folder.
    v_url_pattern := '^https://[^/?#@]+/storage/v1/object/public/bespoke-brief-files/paid-social/'
                     || p_practice::text || '/[a-z0-9._-]+$';

    FOR v_file IN SELECT f.value FROM jsonb_array_elements(v_files) AS f(value) LOOP
      IF jsonb_typeof(v_file) <> 'object'
         OR jsonb_typeof(v_file -> 'name') IS DISTINCT FROM 'string'
         OR jsonb_typeof(v_file -> 'url') IS DISTINCT FROM 'string' THEN
        RAISE EXCEPTION 'One of the photos is not in the expected format. Remove it and add it again.';
      END IF;
      IF length(v_file ->> 'name') > 300 OR length(v_file ->> 'url') > 2000 THEN
        RAISE EXCEPTION 'One of the photos has a name that is too long. Rename it and add it again.';
      END IF;
      IF (v_file ->> 'url') !~* v_url_pattern THEN
        RAISE EXCEPTION 'One of the photos was not uploaded for this practice. Remove it and add it again.';
      END IF;
      -- A '.' or '..' segment (plain or %-encoded) would be resolved by the
      -- browser or Trello into another folder.
      IF (v_file ->> 'url') ~* '/(\.|%2e){1,2}(/|$)' THEN
        RAISE EXCEPTION 'One of the photos was not uploaded for this practice. Remove it and add it again.';
      END IF;
    END LOOP;
  END IF;

  -- Links to videos or other material (optional): at most five full
  -- https:// addresses of up to 500 characters, the same rule as the form's.
  v_links := p_brief #> '{flow,data,links}';
  IF v_links IS NULL THEN
    v_links := '[]'::jsonb;
  ELSIF jsonb_typeof(v_links) <> 'array' THEN
    RAISE EXCEPTION 'The links are not in the expected format. Close the form and try again.';
  ELSIF jsonb_array_length(v_links) > 5 THEN
    RAISE EXCEPTION 'You can add up to 5 links.';
  END IF;
  FOR v_link IN SELECT l.value FROM jsonb_array_elements(v_links) AS l(value) LOOP
    IF jsonb_typeof(v_link) <> 'string'
       OR length(v_link #>> '{}') > 500
       OR (v_link #>> '{}') !~* '^https://[^[:space:]/]+\.[^[:space:]]+$' THEN
      RAISE EXCEPTION 'One of the links is not a full web address starting with https://';
    END IF;
  END LOOP;

  -- Anyone shown in the files or links must have agreed to appear in adverts.
  IF (COALESCE(jsonb_array_length(v_files), 0) > 0 OR jsonb_array_length(v_links) > 0)
     AND (p_brief #> '{flow,data,photo_consent}') IS DISTINCT FROM 'true'::jsonb THEN
    RAISE EXCEPTION 'Please confirm that everyone shown has agreed to appear in adverts.';
  END IF;

  -- The practice does its one-off setup itself; an admin sending on its
  -- behalf may skip it (the practice is still asked to do it).
  IF NOT v_is_admin THEN
    IF NOT EXISTS (SELECT 1 FROM public.paid_social_setup su
                   WHERE su.practice_id = p_practice
                     AND su.setup_completed_at IS NOT NULL) THEN
      RAISE EXCEPTION 'Finish the paid social setup first.';
    END IF;
  ELSE
    INSERT INTO public.paid_social_setup (practice_id)
    VALUES (p_practice)
    ON CONFLICT (practice_id) DO NOTHING;
  END IF;

  -- 5. The campaign it accompanies, or the stand-alone draft it came from.
  IF p_route = 'accompany' THEN
    v_reason := public.paid_social_parent_check(p_practice, p_parent_selection_id, v_is_admin, v_lead);
    IF v_reason IS NOT NULL THEN
      RAISE EXCEPTION '%', v_reason;
    END IF;

    SELECT s.id, s.campaign_id, s.bespoke_campaign_id, s.from_date, s.to_date, s.assets
      INTO v_parent
    FROM public.selections s
    WHERE s.id = p_parent_selection_id
      AND s.practice_id = p_practice
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'This campaign could not be found. It may have been removed from the plan.';
    END IF;

    IF v_parent.bespoke_campaign_id IS NOT NULL THEN
      SELECT bc.name, bc.objectives, bc.topics
        INTO v_parent_name, v_objectives, v_topics
      FROM public.bespoke_campaigns bc
      WHERE bc.id = v_parent.bespoke_campaign_id;
    ELSE
      SELECT c.name, c.objectives, c.topics
        INTO v_parent_name, v_objectives, v_topics
      FROM public.campaigns_catalog c
      WHERE c.id = v_parent.campaign_id;
    END IF;
    v_parent_name := COALESCE(NULLIF(btrim(v_parent_name), ''), 'Campaign');
    IF jsonb_typeof(v_objectives) IS DISTINCT FROM 'array' THEN
      v_objectives := '[]'::jsonb;
    END IF;
    IF jsonb_typeof(v_topics) IS DISTINCT FROM 'array' THEN
      v_topics := '[]'::jsonb;
    END IF;

    IF p_from_date > v_parent.to_date THEN
      RAISE EXCEPTION 'The paid social campaign has to start before "%" ends.', v_parent_name;
    END IF;

    SELECT b.id, b.state
      INTO v_row
    FROM public.paid_social_briefs b
    WHERE b.parent_selection_id = p_parent_selection_id
    FOR UPDATE;

    IF FOUND THEN
      -- The parent is this practice's, so an unsent row for it is this practice's too.
      IF v_row.state = 'submitted' THEN
        RAISE EXCEPTION 'This campaign already has a paid social campaign.';
      END IF;
      v_brief_row_id := v_row.id;
    END IF;

    -- 6. Server-side values for 'accompany'.
    v_snapshot := jsonb_build_object(
      'selection_id',        v_parent.id,
      'campaign_id',         v_parent.campaign_id,
      'bespoke_campaign_id', v_parent.bespoke_campaign_id,
      'name',                v_parent_name,
      'from_date',           v_parent.from_date,
      'to_date',             v_parent.to_date,
      'is_bespoke',          v_parent.bespoke_campaign_id IS NOT NULL
    );
    -- The campaign's own artwork; NULL lets v3 apply its default.
    v_creative := NULLIF(btrim(v_parent.assets ->> 'creative'), '');
  ELSE
    IF p_brief_id IS NOT NULL THEN
      SELECT b.id, b.route, b.state, b.practice_id
        INTO v_row
      FROM public.paid_social_briefs b
      WHERE b.id = p_brief_id
      FOR UPDATE;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'A colleague has already sent this brief.';
      END IF;
      IF v_row.route <> 'standalone' OR v_row.state <> 'draft' OR v_row.practice_id <> p_practice THEN
        RAISE EXCEPTION 'A colleague has already sent this brief.';
      END IF;
      v_brief_row_id := v_row.id;
    END IF;

    -- 6. Server-side values for 'standalone'.
    v_snapshot := NULL;
    v_creative := NULL;
    v_objectives := '[]'::jsonb;
    v_topics := '[]'::jsonb;
  END IF;

  -- 6. One generic, unpriced deliverable line so the designers' card is not
  --    empty. The budget is never an asset line (it would join cost totals).
  v_assets := '{"printedAssets":[],"digitalAssets":[{"name":"Paid social ads (Facebook & Instagram)","group":"Paid Social","price":null,"quantity":1,"suffix":null,"type":"default","userSelected":true,"optionLabel":null}],"externalPlacements":[]}'::jsonb;

  -- The link fields in the brief always come from the server, never the client.
  v_brief := p_brief;
  v_brief := jsonb_set(v_brief, '{flow,route}', to_jsonb(p_route));
  v_brief := jsonb_set(v_brief, '{flow,submission_id}', to_jsonb(p_submission_id));
  v_brief := jsonb_set(v_brief, '{flow,parent_selection_id}',
               CASE WHEN p_route = 'accompany' THEN to_jsonb(p_parent_selection_id) ELSE 'null'::jsonb END);
  v_brief := jsonb_set(v_brief, '{flow,parent}', COALESCE(v_snapshot, 'null'::jsonb));

  -- 7. Create the campaign exactly as a bespoke campaign is created.
  v_res := public.create_bespoke_selection_v3(
    p_practice        => p_practice,
    p_name            => v_name,
    p_description     => v_description,
    p_from_date       => p_from_date,
    p_to_date         => p_to_date,
    p_notes           => NULL::text,
    p_objectives      => v_objectives,
    p_topics          => v_topics,
    p_assets          => v_assets,
    -- The checked links, so they show wherever a bespoke campaign's do.
    p_reference_links => v_links,
    p_chosen_creative => v_creative,
    p_selected_assets => v_assets,
    p_brief           => v_brief
  );

  -- v3 swallows its own errors and returns success:false; raising here
  -- undoes everything this function wrote.
  IF NOT COALESCE((v_res ->> 'success')::boolean, false) THEN
    RAISE EXCEPTION '%', COALESCE(v_res ->> 'error', 'Could not create the campaign.');
  END IF;

  v_selection_id    := (v_res ->> 'selection_id')::uuid;
  v_bespoke_id      := (v_res ->> 'bespoke_campaign_id')::uuid;
  v_notification_id := (v_res ->> 'notification_id')::uuid;

  -- 8. Mark the rows for the planner. n8n already received v3's inserted
  --    notification row; these updates never reach it.
  UPDATE public.selections
     SET source = 'paid_social'
   WHERE id = v_selection_id;

  UPDATE public.bespoke_campaigns
     SET source = 'paid_social'
   WHERE id = v_bespoke_id;

  UPDATE public.notifications
     SET title   = 'Paid social campaign added',
         message = 'Practice sent a paid social brief.'
   WHERE id = v_notification_id;

  -- 9. The brief row: UPDATE the existing unsent row, else INSERT. Never an
  --    upsert, which could overwrite a submitted row.
  IF v_brief_row_id IS NOT NULL THEN
    UPDATE public.paid_social_briefs
       SET state               = 'submitted',
           practice_id         = p_practice,
           parent_snapshot     = v_snapshot,
           answers             = v_answers,
           selection_id        = v_selection_id,
           bespoke_campaign_id = v_bespoke_id,
           notification_id     = v_notification_id,
           submission_id       = p_submission_id,
           submitted_at        = now(),
           updated_by          = v_uid,
           updated_at          = now()
     WHERE id = v_brief_row_id
       AND state <> 'submitted'
    RETURNING id INTO v_brief_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'A colleague has already sent this brief.';
    END IF;
  ELSE
    INSERT INTO public.paid_social_briefs (
      practice_id, route, state, parent_selection_id, parent_snapshot, answers,
      selection_id, bespoke_campaign_id, notification_id, submission_id,
      created_by, updated_by, submitted_at
    )
    VALUES (
      p_practice,
      p_route,
      'submitted',
      CASE WHEN p_route = 'accompany' THEN p_parent_selection_id END,
      v_snapshot,
      v_answers,
      v_selection_id,
      v_bespoke_id,
      v_notification_id,
      p_submission_id,
      v_uid,
      v_uid,
      now()
    )
    RETURNING id INTO v_brief_id;
  END IF;

  -- 10.
  RETURN jsonb_build_object(
    'success',             true,
    'selection_id',        v_selection_id,
    'bespoke_campaign_id', v_bespoke_id,
    'notification_id',     v_notification_id,
    'brief_id',            v_brief_id,
    'already_submitted',   false
  );

EXCEPTION
  WHEN unique_violation THEN
    RETURN jsonb_build_object('success', false, 'error',
      'This paid social brief has already been sent, or a colleague sent one for this campaign at the same moment. Refresh the page to see it.');
  WHEN OTHERS THEN
    RETURN jsonb_build_object('success', false, 'error', SQLERRM);
END;
$$;

-- =============================================================
-- 7. paid_social_admin_meta()
-- Who: any admin (role admin or super_admin).
-- Returns: { success, enabled_for, is_super_admin }.
-- =============================================================
CREATE FUNCTION public.paid_social_admin_meta()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid         uuid := auth.uid();
  v_enabled_for text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Please sign in again.';
  END IF;
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only admins can do this.';
  END IF;

  SELECT st.enabled_for INTO v_enabled_for
  FROM public.paid_social_settings st
  WHERE st.id = true;

  RETURN jsonb_build_object(
    'success',        true,
    'enabled_for',    COALESCE(v_enabled_for, 'off'),
    'is_super_admin', public.is_super_admin()
  );

EXCEPTION WHEN OTHERS THEN
  RETURN jsonb_build_object('success', false, 'error', SQLERRM);
END;
$$;

-- =============================================================
-- 8. paid_social_access_queue()
-- Who: any admin.
-- Returns: { success, rows: [ one per practice with a setup row ],
--            settings: { every settings column + access_sla_working_days } }.
-- =============================================================
CREATE FUNCTION public.paid_social_access_queue()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid   uuid := auth.uid();
  v_today date := (now() AT TIME ZONE 'Europe/London')::date;
  v_set   public.paid_social_settings%ROWTYPE;
  v_sla   integer;
  v_rows  jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Please sign in again.';
  END IF;
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only admins can do this.';
  END IF;

  SELECT * INTO v_set FROM public.paid_social_settings WHERE id = true;
  v_sla := CASE WHEN COALESCE(v_set.remind_after_working_days, 0) > 0
                THEN v_set.remind_after_working_days ELSE 2 END;

  WITH eff AS (
    SELECT b.id,
           b.state,
           b.created_at,
           COALESCE(cs.practice_id, ps.practice_id, b.practice_id) AS eff_practice_id,
           CASE WHEN b.route = 'accompany'
                THEN COALESCE(pbc.name, pcc.name, b.parent_snapshot ->> 'name', cbc.name)
                ELSE COALESCE(cbc.name, NULLIF(btrim(b.answers ->> 'name'), ''), 'Stand-alone paid social')
           END AS brief_name,
           (b.route = 'accompany' AND b.state <> 'submitted' AND b.parent_selection_id IS NULL) AS orphaned
    FROM public.paid_social_briefs b
    LEFT JOIN public.selections cs         ON cs.id  = b.selection_id
    LEFT JOIN public.bespoke_campaigns cbc ON cbc.id = cs.bespoke_campaign_id
    LEFT JOIN public.selections ps         ON ps.id  = b.parent_selection_id
    LEFT JOIN public.bespoke_campaigns pbc ON pbc.id = ps.bespoke_campaign_id
    LEFT JOIN public.campaigns_catalog pcc  ON pcc.id = ps.campaign_id
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'practice_id',          s.practice_id,
           'practice_name',        p.name,
           'access_answer',        s.access_answer,
           'partner_added',        s.partner_added,
           'help_contact',         s.help_contact,
           'access_status',        s.access_status,
           'setup_completed_at',   s.setup_completed_at,
           'access_requested_at',  s.access_requested_at,
           'waiting_working_days', CASE WHEN s.access_status = 'waiting'
                                        THEN public.paid_social_working_days_between(s.access_requested_at, now())
                                   END,
           'overdue',              COALESCE(s.access_status = 'waiting'
                                            AND v_today > public.paid_social_add_working_days(s.access_requested_at, v_sla),
                                            false),
           'contacted_at',         s.contacted_at,
           'problem_note',         s.problem_note,
           'problem_at',           s.problem_at,
           'problem_emailed_at',   s.problem_emailed_at,
           'new_check_emailed_at', s.new_check_emailed_at,
           'confirmed_at',         s.confirmed_at,
           'reminder_sent_at',     s.reminder_sent_at,
           'first_brief_name',     fb.brief_name,
           'briefs_submitted',     COALESCE(bs.n, 0)
         ) ORDER BY CASE s.access_status
                      WHEN 'waiting'     THEN 0
                      WHEN 'problem'     THEN 1
                      WHEN 'not_started' THEN 2
                      ELSE 3
                    END,
                    s.access_requested_at NULLS LAST,
                    p.name), '[]'::jsonb)
    INTO v_rows
  FROM public.paid_social_setup s
  LEFT JOIN public.practices p ON p.id = s.practice_id
  LEFT JOIN LATERAL (
    SELECT e.brief_name
    FROM eff e
    WHERE e.eff_practice_id = s.practice_id
      AND e.state <> 'not_now'
      AND NOT e.orphaned
    ORDER BY e.created_at, e.id
    LIMIT 1
  ) fb ON true
  LEFT JOIN LATERAL (
    SELECT COUNT(*)::integer AS n
    FROM eff e
    WHERE e.eff_practice_id = s.practice_id
      AND e.state = 'submitted'
  ) bs ON true;

  RETURN jsonb_build_object(
    'success',  true,
    'rows',     v_rows,
    'settings', (to_jsonb(v_set) - 'id') || jsonb_build_object('access_sla_working_days', v_sla)
  );

EXCEPTION WHEN OTHERS THEN
  RETURN jsonb_build_object('success', false, 'error', SQLERRM);
END;
$$;

-- =============================================================
-- 9. paid_social_set_access(p_practice, p_action, p_note)
-- Who: any admin.
-- 'confirm' marks the practice's Meta access as confirmed for good;
-- 'problem' (note required) asks the practice to fix it; 'contacted' only
-- stamps who got in touch and when. Every action is logged.
-- Returns: { success, setup, notify_practice } (notify_practice is true
-- for 'problem', so the caller sends the problem email).
-- =============================================================
CREATE FUNCTION public.paid_social_set_access(p_practice uuid, p_action text, p_note text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid    uuid := auth.uid();
  v_today  date := (now() AT TIME ZONE 'Europe/London')::date;
  v_set    public.paid_social_settings%ROWTYPE;
  v_sla    integer;
  v_status text;
  v_note   text := NULLIF(btrim(p_note), '');
  v_setup  jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Please sign in again.';
  END IF;
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only admins can do this.';
  END IF;

  IF p_action IS NULL OR p_action NOT IN ('confirm', 'problem', 'contacted') THEN
    RAISE EXCEPTION 'Choose Confirm, Problem or Mark contacted.';
  END IF;

  IF length(v_note) > 2000 THEN
    RAISE EXCEPTION 'The note must be 2,000 characters or fewer.';
  END IF;

  SELECT s.access_status INTO v_status
  FROM public.paid_social_setup s
  WHERE s.practice_id = p_practice
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'This practice has not started paid social setup.';
  END IF;

  IF p_action = 'confirm' THEN
    UPDATE public.paid_social_setup
       SET access_status = 'confirmed',
           confirmed_at  = now(),
           confirmed_by  = v_uid,
           updated_at    = now()
     WHERE practice_id = p_practice;

  ELSIF p_action = 'problem' THEN
    IF v_note IS NULL THEN
      RAISE EXCEPTION 'Say what is missing so the practice knows what to fix.';
    END IF;
    UPDATE public.paid_social_setup
       SET access_status      = 'problem',
           problem_note       = v_note,
           problem_at         = now(),
           problem_by         = v_uid,
           problem_emailed_at = NULL,
           updated_at         = now()
     WHERE practice_id = p_practice;

  ELSE
    IF v_status NOT IN ('waiting', 'problem', 'not_started') THEN
      RAISE EXCEPTION 'This practice''s Meta access is already confirmed.';
    END IF;
    UPDATE public.paid_social_setup
       SET contacted_at = now(),
           contacted_by = v_uid,
           updated_at   = now()
     WHERE practice_id = p_practice;
  END IF;

  INSERT INTO public.paid_social_access_events (practice_id, event, note, actor)
  VALUES (
    p_practice,
    CASE p_action WHEN 'confirm' THEN 'confirmed' WHEN 'problem' THEN 'problem' ELSE 'contacted' END,
    v_note,
    v_uid
  );

  SELECT * INTO v_set FROM public.paid_social_settings WHERE id = true;
  v_sla := CASE WHEN COALESCE(v_set.remind_after_working_days, 0) > 0
                THEN v_set.remind_after_working_days ELSE 2 END;

  SELECT to_jsonb(s)
         || jsonb_build_object(
              'confirm_by',
                public.paid_social_add_working_days(s.access_requested_at, v_sla),
              'waiting_working_days',
                CASE WHEN s.access_status = 'waiting'
                     THEN public.paid_social_working_days_between(s.access_requested_at, now())
                END,
              'overdue',
                COALESCE(s.access_status = 'waiting'
                         AND v_today > public.paid_social_add_working_days(s.access_requested_at, v_sla),
                         false)
            )
    INTO v_setup
  FROM public.paid_social_setup s
  WHERE s.practice_id = p_practice;

  RETURN jsonb_build_object(
    'success',         true,
    'setup',           v_setup,
    'notify_practice', p_action = 'problem'
  );

EXCEPTION
  WHEN unique_violation THEN
    RETURN jsonb_build_object('success', false, 'error',
      'Someone else changed this at the same moment. Refresh the page and try again.');
  WHEN OTHERS THEN
    RETURN jsonb_build_object('success', false, 'error', SQLERRM);
END;
$$;

-- =============================================================
-- 10. paid_social_admin_campaigns()
-- Who: any admin.
-- Returns: { success, rows: [ every submitted paid social campaign, with
--            its EFFECTIVE practice, and name / description / brief from
--            its bespoke row ] }, newest first.
-- =============================================================
CREATE FUNCTION public.paid_social_admin_campaigns()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid  uuid := auth.uid();
  v_rows jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Please sign in again.';
  END IF;
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only admins can do this.';
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'brief_id',           b.id,
           'practice_id',        COALESCE(cs.practice_id, ps.practice_id, b.practice_id),
           'practice_name',      p.name,
           'selection_id',       b.selection_id,
           'name',               cbc.name,
           'description',        cbc.description,
           'brief',              cbc.brief,
           'from_date',          cs.from_date,
           'to_date',            cs.to_date,
           'selection_status',   cs.status,
           'route',              b.route,
           'parent_name',        COALESCE(pbc.name, pcc.name, b.parent_snapshot ->> 'name'),
           'access_status',      su.access_status,
           'answers',            b.answers,
           'results',            b.results,
           'results_updated_at', b.results_updated_at,
           'submitted_at',       b.submitted_at
         ) ORDER BY b.submitted_at DESC NULLS LAST, b.id), '[]'::jsonb)
    INTO v_rows
  FROM public.paid_social_briefs b
  JOIN public.selections cs              ON cs.id  = b.selection_id
  LEFT JOIN public.bespoke_campaigns cbc ON cbc.id = cs.bespoke_campaign_id
  LEFT JOIN public.selections ps         ON ps.id  = b.parent_selection_id
  LEFT JOIN public.bespoke_campaigns pbc ON pbc.id = ps.bespoke_campaign_id
  LEFT JOIN public.campaigns_catalog pcc  ON pcc.id = ps.campaign_id
  LEFT JOIN public.practices p
         ON p.id = COALESCE(cs.practice_id, ps.practice_id, b.practice_id)
  LEFT JOIN public.paid_social_setup su
         ON su.practice_id = COALESCE(cs.practice_id, ps.practice_id, b.practice_id)
  WHERE b.state = 'submitted';

  RETURN jsonb_build_object('success', true, 'rows', v_rows);

EXCEPTION WHEN OTHERS THEN
  RETURN jsonb_build_object('success', false, 'error', SQLERRM);
END;
$$;

-- =============================================================
-- 11. paid_social_save_results(p_brief_id, p_results)
-- Who: any admin.
-- Stores the typed-in results of a SENT paid social campaign. Only the
-- keys reach, frequency, engagements, page_visits (null or a number of 0
-- or more) and note (null or text up to 2,000 characters). All empty
-- clears the results.
-- Returns: { success, brief_id, results, results_updated_at }.
-- =============================================================
CREATE FUNCTION public.paid_social_save_results(p_brief_id uuid, p_results jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid     uuid := auth.uid();
  v_state   text;
  v_key     text;
  v_label   text;
  v_val     jsonb;
  v_note    text;
  v_results jsonb;
  v_at      timestamptz;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Please sign in again.';
  END IF;
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only admins can do this.';
  END IF;

  SELECT b.state INTO v_state
  FROM public.paid_social_briefs b
  WHERE b.id = p_brief_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'This paid social campaign could not be found.';
  END IF;
  IF v_state <> 'submitted' THEN
    RAISE EXCEPTION 'Results can only be added to a paid social campaign that has been sent.';
  END IF;

  IF p_results IS NULL OR jsonb_typeof(p_results) <> 'object' THEN
    RAISE EXCEPTION 'The results are not in the expected format.';
  END IF;

  FOR v_key IN SELECT k FROM jsonb_object_keys(p_results) AS k LOOP
    IF v_key NOT IN ('reach', 'frequency', 'engagements', 'page_visits', 'note') THEN
      RAISE EXCEPTION 'Results can only include reach, frequency, engagements, page visits and a note.';
    END IF;
  END LOOP;

  FOREACH v_key IN ARRAY ARRAY['reach', 'frequency', 'engagements', 'page_visits'] LOOP
    v_val := p_results -> v_key;
    v_label := CASE v_key
                 WHEN 'reach'       THEN 'People reached'
                 WHEN 'frequency'   THEN 'How often they saw it'
                 WHEN 'engagements' THEN 'Likes, comments and shares'
                 ELSE 'Visits to the page'
               END;
    IF v_val IS NOT NULL AND jsonb_typeof(v_val) NOT IN ('null', 'number') THEN
      RAISE EXCEPTION '% must be a number of 0 or more, or left empty.', v_label;
    END IF;
    IF jsonb_typeof(v_val) = 'number' THEN
      IF (v_val #>> '{}')::numeric < 0 THEN
        RAISE EXCEPTION '% must be a number of 0 or more, or left empty.', v_label;
      END IF;
    END IF;
  END LOOP;

  v_val := p_results -> 'note';
  IF v_val IS NOT NULL AND jsonb_typeof(v_val) NOT IN ('null', 'string') THEN
    RAISE EXCEPTION 'The note must be text.';
  END IF;
  IF jsonb_typeof(v_val) = 'string' THEN
    v_note := NULLIF(btrim(v_val #>> '{}'), '');
  END IF;
  IF length(v_note) > 2000 THEN
    RAISE EXCEPTION 'The note must be 2,000 characters or fewer.';
  END IF;

  v_results := jsonb_build_object(
    'reach',       CASE WHEN jsonb_typeof(p_results -> 'reach') = 'number'
                        THEN p_results -> 'reach' ELSE 'null'::jsonb END,
    'frequency',   CASE WHEN jsonb_typeof(p_results -> 'frequency') = 'number'
                        THEN p_results -> 'frequency' ELSE 'null'::jsonb END,
    'engagements', CASE WHEN jsonb_typeof(p_results -> 'engagements') = 'number'
                        THEN p_results -> 'engagements' ELSE 'null'::jsonb END,
    'page_visits', CASE WHEN jsonb_typeof(p_results -> 'page_visits') = 'number'
                        THEN p_results -> 'page_visits' ELSE 'null'::jsonb END,
    'note',        COALESCE(to_jsonb(v_note), 'null'::jsonb)
  );

  -- Nothing filled in = no results (the practice sees "Results will appear here").
  IF NOT EXISTS (SELECT 1 FROM jsonb_each(v_results) r WHERE jsonb_typeof(r.value) <> 'null') THEN
    v_results := NULL;
  END IF;

  UPDATE public.paid_social_briefs
     SET results            = v_results,
         results_updated_at = now(),
         results_updated_by = v_uid
   WHERE id = p_brief_id
  RETURNING results_updated_at INTO v_at;

  RETURN jsonb_build_object(
    'success',            true,
    'brief_id',           p_brief_id,
    'results',            v_results,
    'results_updated_at', v_at
  );

EXCEPTION
  WHEN unique_violation THEN
    RETURN jsonb_build_object('success', false, 'error',
      'Someone else changed this at the same moment. Refresh the page and try again.');
  WHEN OTHERS THEN
    RETURN jsonb_build_object('success', false, 'error', SQLERRM);
END;
$$;

-- =============================================================
-- 12. paid_social_update_settings(p_patch)
-- Who: super admins only (the switch and the checker's inbox are launch
-- controls).
-- Applies the known keys in p_patch, each validated; any other key is
-- refused. Refuses 'Everyone' while the Meta Business ID is missing.
-- When the patch touches the ad spend, the three limits are also checked
-- together: the maximum not below the minimum, and the step not above the
-- gap between them (unless they are equal).
-- Logs a 'settings_changed' event naming the keys that changed.
-- Returns: { success, settings: { every settings column } }.
-- =============================================================
CREATE FUNCTION public.paid_social_update_settings(p_patch jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid        uuid := auth.uid();
  v_old        public.paid_social_settings%ROWTYPE;
  v_new        public.paid_social_settings%ROWTYPE;
  v_key        text;
  v_val        jsonb;
  v_elem       jsonb;
  v_text       text;
  v_num        numeric;
  v_ids        uuid[];
  v_changed    text[];
  v_note       text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Please sign in again.';
  END IF;
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Only super admins can change paid social settings.';
  END IF;

  IF p_patch IS NULL OR jsonb_typeof(p_patch) <> 'object' THEN
    RAISE EXCEPTION 'The settings change is not in the expected format.';
  END IF;

  INSERT INTO public.paid_social_settings (id) VALUES (true) ON CONFLICT (id) DO NOTHING;
  SELECT * INTO v_old FROM public.paid_social_settings WHERE id = true FOR UPDATE;
  v_new := v_old;

  FOR v_key IN SELECT k FROM jsonb_object_keys(p_patch) AS k LOOP
    v_val := p_patch -> v_key;

    CASE v_key
      WHEN 'enabled_for' THEN
        IF jsonb_typeof(v_val) IS DISTINCT FROM 'string'
           OR (v_val #>> '{}') NOT IN ('off', 'pilot', 'all') THEN
          RAISE EXCEPTION 'Choose Off, Pilot or Everyone for who can use paid social.';
        END IF;
        v_new.enabled_for := v_val #>> '{}';

      WHEN 'pilot_practice_ids' THEN
        IF jsonb_typeof(v_val) IS DISTINCT FROM 'array' THEN
          RAISE EXCEPTION 'The pilot practices must be a list.';
        END IF;
        v_ids := '{}'::uuid[];
        FOR v_elem IN SELECT e.value FROM jsonb_array_elements(v_val) AS e(value) LOOP
          IF jsonb_typeof(v_elem) <> 'string'
             OR (v_elem #>> '{}') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
            RAISE EXCEPTION 'One of the pilot practices is not a valid practice.';
          END IF;
          IF NOT ((v_elem #>> '{}')::uuid = ANY (v_ids)) THEN
            v_ids := v_ids || (v_elem #>> '{}')::uuid;
          END IF;
        END LOOP;
        IF EXISTS (SELECT 1 FROM unnest(v_ids) AS u(id)
                   WHERE NOT EXISTS (SELECT 1 FROM public.practices p WHERE p.id = u.id)) THEN
          RAISE EXCEPTION 'One of the pilot practices could not be found.';
        END IF;
        v_new.pilot_practice_ids := v_ids;

      WHEN 'lead_days' THEN
        IF jsonb_typeof(v_val) IS DISTINCT FROM 'number' THEN
          RAISE EXCEPTION 'The notice period must be a whole number of days from 0 to 365.';
        END IF;
        v_num := (v_val #>> '{}')::numeric;
        IF v_num <> trunc(v_num) OR v_num < 0 OR v_num > 365 THEN
          RAISE EXCEPTION 'The notice period must be a whole number of days from 0 to 365.';
        END IF;
        v_new.lead_days := v_num::integer;

      WHEN 'contact_name' THEN
        IF jsonb_typeof(v_val) IS DISTINCT FROM 'string' THEN
          RAISE EXCEPTION 'Enter a contact name of up to 100 characters.';
        END IF;
        v_text := btrim(v_val #>> '{}');
        IF length(v_text) = 0 OR length(v_text) > 100 THEN
          RAISE EXCEPTION 'Enter a contact name of up to 100 characters.';
        END IF;
        v_new.contact_name := v_text;

      WHEN 'contact_email' THEN
        IF jsonb_typeof(v_val) IS DISTINCT FROM 'string' THEN
          RAISE EXCEPTION 'Enter a valid contact email address.';
        END IF;
        v_text := btrim(v_val #>> '{}');
        IF position('@' IN v_text) = 0 OR length(v_text) > 320 THEN
          RAISE EXCEPTION 'Enter a valid contact email address.';
        END IF;
        v_new.contact_email := v_text;

      WHEN 'meta_business_id' THEN
        IF jsonb_typeof(v_val) = 'null' THEN
          v_new.meta_business_id := NULL;
        ELSIF jsonb_typeof(v_val) = 'string' THEN
          v_text := NULLIF(btrim(v_val #>> '{}'), '');
          IF length(v_text) > 100 THEN
            RAISE EXCEPTION 'The Meta Business ID must be 100 characters or fewer.';
          END IF;
          v_new.meta_business_id := v_text;
        ELSE
          RAISE EXCEPTION 'The Meta Business ID must be text.';
        END IF;

      WHEN 'budget_min' THEN
        IF jsonb_typeof(v_val) IS DISTINCT FROM 'number' THEN
          RAISE EXCEPTION 'The minimum ad spend must be a whole number of pounds from £1 to £100,000.';
        END IF;
        v_num := (v_val #>> '{}')::numeric;
        IF v_num <> trunc(v_num) OR v_num < 1 OR v_num > 100000 THEN
          RAISE EXCEPTION 'The minimum ad spend must be a whole number of pounds from £1 to £100,000.';
        END IF;
        v_new.budget_min := v_num::integer;

      WHEN 'budget_max' THEN
        IF jsonb_typeof(v_val) IS DISTINCT FROM 'number' THEN
          RAISE EXCEPTION 'The maximum ad spend must be a whole number of pounds from £1 to £100,000.';
        END IF;
        v_num := (v_val #>> '{}')::numeric;
        IF v_num <> trunc(v_num) OR v_num < 1 OR v_num > 100000 THEN
          RAISE EXCEPTION 'The maximum ad spend must be a whole number of pounds from £1 to £100,000.';
        END IF;
        v_new.budget_max := v_num::integer;

      WHEN 'budget_step' THEN
        IF jsonb_typeof(v_val) IS DISTINCT FROM 'number' THEN
          RAISE EXCEPTION 'The slider step must be a whole number of pounds from £1 to £100,000.';
        END IF;
        v_num := (v_val #>> '{}')::numeric;
        IF v_num <> trunc(v_num) OR v_num < 1 OR v_num > 100000 THEN
          RAISE EXCEPTION 'The slider step must be a whole number of pounds from £1 to £100,000.';
        END IF;
        v_new.budget_step := v_num::integer;

      WHEN 'checker_email' THEN
        IF jsonb_typeof(v_val) IS DISTINCT FROM 'string' THEN
          RAISE EXCEPTION 'Enter a valid email address for access checks.';
        END IF;
        v_text := btrim(v_val #>> '{}');
        IF position('@' IN v_text) = 0 OR length(v_text) > 320 THEN
          RAISE EXCEPTION 'Enter a valid email address for access checks.';
        END IF;
        v_new.checker_email := v_text;

      WHEN 'backup_email' THEN
        IF jsonb_typeof(v_val) = 'null' THEN
          v_new.backup_email := NULL;
        ELSIF jsonb_typeof(v_val) = 'string' THEN
          v_text := NULLIF(btrim(v_val #>> '{}'), '');
          IF v_text IS NOT NULL AND (position('@' IN v_text) = 0 OR length(v_text) > 320) THEN
            RAISE EXCEPTION 'Enter a valid backup email address, or leave it empty.';
          END IF;
          v_new.backup_email := v_text;
        ELSE
          RAISE EXCEPTION 'Enter a valid backup email address, or leave it empty.';
        END IF;

      WHEN 'send_new_checks_to_backup' THEN
        IF jsonb_typeof(v_val) IS DISTINCT FROM 'boolean' THEN
          RAISE EXCEPTION '"Send new checks to backup" must be on or off.';
        END IF;
        v_new.send_new_checks_to_backup := (v_val #>> '{}')::boolean;

      WHEN 'remind_after_working_days' THEN
        IF jsonb_typeof(v_val) IS DISTINCT FROM 'number' THEN
          RAISE EXCEPTION 'The reminder must be a whole number of working days from 0 to 30.';
        END IF;
        v_num := (v_val #>> '{}')::numeric;
        IF v_num <> trunc(v_num) OR v_num < 0 OR v_num > 30 THEN
          RAISE EXCEPTION 'The reminder must be a whole number of working days from 0 to 30.';
        END IF;
        v_new.remind_after_working_days := v_num::integer;

      ELSE
        RAISE EXCEPTION 'Unknown setting "%".', v_key;
    END CASE;
  END LOOP;

  IF v_new.enabled_for = 'all' AND NULLIF(btrim(COALESCE(v_new.meta_business_id, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Add the Hakim Group Meta Business ID before switching paid social on for everyone.';
  END IF;

  -- The ad spend limits only make sense together, whichever of them changed.
  IF p_patch ?| ARRAY['budget_min', 'budget_max', 'budget_step'] THEN
    IF v_new.budget_max < v_new.budget_min THEN
      RAISE EXCEPTION 'The maximum ad spend cannot be less than the minimum.';
    END IF;
    IF v_new.budget_max > v_new.budget_min
       AND v_new.budget_step > v_new.budget_max - v_new.budget_min THEN
      RAISE EXCEPTION 'The slider step cannot be more than the difference between the minimum and the maximum ad spend.';
    END IF;
  END IF;

  SELECT COALESCE(array_agg(k ORDER BY k), '{}'::text[])
    INTO v_changed
  FROM jsonb_object_keys(p_patch) AS k
  WHERE (to_jsonb(v_old) -> k) IS DISTINCT FROM (to_jsonb(v_new) -> k);

  IF cardinality(v_changed) > 0 THEN
    UPDATE public.paid_social_settings
       SET enabled_for               = v_new.enabled_for,
           pilot_practice_ids        = v_new.pilot_practice_ids,
           lead_days                 = v_new.lead_days,
           contact_name              = v_new.contact_name,
           contact_email             = v_new.contact_email,
           meta_business_id          = v_new.meta_business_id,
           budget_min                = v_new.budget_min,
           budget_max                = v_new.budget_max,
           budget_step               = v_new.budget_step,
           checker_email             = v_new.checker_email,
           backup_email              = v_new.backup_email,
           send_new_checks_to_backup = v_new.send_new_checks_to_backup,
           remind_after_working_days = v_new.remind_after_working_days,
           updated_at                = now(),
           updated_by                = v_uid
     WHERE id = true
    RETURNING * INTO v_new;

    -- The switch is the one change worth reading at a glance in the log.
    v_note := 'Changed: ' || array_to_string(ARRAY(
                SELECT CASE WHEN c = 'enabled_for'
                            THEN format('enabled_for (%s to %s)', v_old.enabled_for, v_new.enabled_for)
                            ELSE c
                       END
                FROM unnest(v_changed) AS c
              ), ', ');

    INSERT INTO public.paid_social_access_events (practice_id, event, note, actor)
    VALUES (NULL, 'settings_changed', v_note, v_uid);
  END IF;

  RETURN jsonb_build_object('success', true, 'settings', to_jsonb(v_new) - 'id');

EXCEPTION
  WHEN unique_violation THEN
    RETURN jsonb_build_object('success', false, 'error',
      'Someone else changed the settings at the same moment. Refresh the page and try again.');
  WHEN OTHERS THEN
    RETURN jsonb_build_object('success', false, 'error', SQLERRM);
END;
$$;

-- =============================================================
-- 13. paid_social_excluded_campaigns()
-- Who: any admin.
-- Returns: { success, campaign_ids: [uuid] } (catalogue campaigns tagged
-- "not for paid social").
-- =============================================================
CREATE FUNCTION public.paid_social_excluded_campaigns()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_ids jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Please sign in again.';
  END IF;
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only admins can do this.';
  END IF;

  SELECT COALESCE(jsonb_agg(x.campaign_id ORDER BY x.campaign_id), '[]'::jsonb)
    INTO v_ids
  FROM public.paid_social_excluded_campaigns x;

  RETURN jsonb_build_object('success', true, 'campaign_ids', v_ids);

EXCEPTION WHEN OTHERS THEN
  RETURN jsonb_build_object('success', false, 'error', SQLERRM);
END;
$$;

-- =============================================================
-- 14. paid_social_set_campaign_excluded(p_campaign_id, p_excluded)
-- Who: any admin.
-- Tags (true) or untags (false) a catalogue campaign as "not for paid
-- social". Idempotent.
-- Returns: { success, campaign_id, excluded }.
-- =============================================================
CREATE FUNCTION public.paid_social_set_campaign_excluded(p_campaign_id uuid, p_excluded boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Please sign in again.';
  END IF;
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only admins can do this.';
  END IF;

  IF p_excluded IS NULL THEN
    RAISE EXCEPTION 'Choose whether this campaign can have paid social.';
  END IF;

  IF p_excluded THEN
    IF NOT EXISTS (SELECT 1 FROM public.campaigns_catalog c WHERE c.id = p_campaign_id) THEN
      RAISE EXCEPTION 'This campaign could not be found.';
    END IF;
    INSERT INTO public.paid_social_excluded_campaigns (campaign_id, created_by)
    VALUES (p_campaign_id, v_uid)
    ON CONFLICT (campaign_id) DO NOTHING;
  ELSE
    DELETE FROM public.paid_social_excluded_campaigns WHERE campaign_id = p_campaign_id;
  END IF;

  RETURN jsonb_build_object('success', true, 'campaign_id', p_campaign_id, 'excluded', p_excluded);

EXCEPTION
  WHEN unique_violation THEN
    RETURN jsonb_build_object('success', false, 'error',
      'Someone else changed this at the same moment. Refresh the page and try again.');
  WHEN OTHERS THEN
    RETURN jsonb_build_object('success', false, 'error', SQLERRM);
END;
$$;

-- =============================================================
-- 15. paid_social_claim_access_email(p_practice, p_kind)  -- service_role only
-- Who: the Express server (service-role key). No auth.uid() check: the
-- server authenticates its own caller before calling this.
-- Atomically claims the right to send one access email, so two clicks or
-- two server instances never both send it:
--   'new_check' -> stamps new_check_emailed_at while 'waiting' and not yet
--                  emailed for this request; recipient = the backup when
--                  "send new checks to backup" is on and set, else the checker.
--   'problem'   -> stamps problem_emailed_at while 'problem' and not yet
--                  emailed for this problem; recipients = the practice's
--                  'user' members plus the person who last finished setup
--                  (when a member and not a global admin), de-duplicated.
-- claimed is false when nothing matched or the switch does not cover the practice.
-- Returns: { success, claimed, setup, settings, practice: {id, name},
--            recipients: [ {email, name, user_id} ] }.
-- =============================================================
CREATE FUNCTION public.paid_social_claim_access_email(p_practice uuid, p_kind text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_today      date := (now() AT TIME ZONE 'Europe/London')::date;
  v_set        public.paid_social_settings%ROWTYPE;
  v_setup      public.paid_social_setup%ROWTYPE;
  v_sla        integer;
  v_covered    boolean;
  v_claimed    boolean := false;
  v_practice   jsonb;
  v_finisher   uuid;
  v_recipients jsonb := '[]'::jsonb;
  v_setup_json jsonb;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'not allowed';
  END IF;

  IF p_kind IS NULL OR p_kind NOT IN ('new_check', 'problem') THEN
    RAISE EXCEPTION 'Unknown paid social email kind.';
  END IF;

  SELECT * INTO v_set FROM public.paid_social_settings WHERE id = true;
  v_covered := COALESCE(
    v_set.enabled_for = 'all'
    OR (v_set.enabled_for = 'pilot' AND p_practice = ANY (v_set.pilot_practice_ids)),
    false
  );
  v_sla := CASE WHEN COALESCE(v_set.remind_after_working_days, 0) > 0
                THEN v_set.remind_after_working_days ELSE 2 END;

  SELECT jsonb_build_object('id', p.id, 'name', p.name)
    INTO v_practice
  FROM public.practices p
  WHERE p.id = p_practice;

  IF v_covered THEN
    IF p_kind = 'new_check' THEN
      UPDATE public.paid_social_setup
         SET new_check_emailed_at = now()
       WHERE practice_id = p_practice
         AND access_status = 'waiting'
         AND (new_check_emailed_at IS NULL OR new_check_emailed_at < access_requested_at)
      RETURNING * INTO v_setup;
      v_claimed := FOUND;
    ELSE
      UPDATE public.paid_social_setup
         SET problem_emailed_at = now()
       WHERE practice_id = p_practice
         AND access_status = 'problem'
         AND (problem_emailed_at IS NULL OR problem_emailed_at < problem_at)
      RETURNING * INTO v_setup;
      v_claimed := FOUND;
    END IF;
  END IF;

  IF NOT v_claimed THEN
    SELECT * INTO v_setup FROM public.paid_social_setup WHERE practice_id = p_practice;
  END IF;

  IF v_claimed AND p_kind = 'new_check' THEN
    v_recipients := jsonb_build_array(jsonb_build_object(
      'email',   CASE WHEN v_set.send_new_checks_to_backup
                           AND NULLIF(btrim(v_set.backup_email), '') IS NOT NULL
                      THEN btrim(v_set.backup_email)
                      ELSE v_set.checker_email
                 END,
      'name',    NULL::text,
      'user_id', NULL::uuid
    ));
  ELSIF v_claimed AND p_kind = 'problem' THEN
    SELECT e.actor INTO v_finisher
    FROM public.paid_social_access_events e
    WHERE e.practice_id = p_practice
      AND e.event = 'setup_finished'
    ORDER BY e.created_at DESC
    LIMIT 1;

    WITH candidates AS (
      SELECT au.email,
             NULLIF(btrim(COALESCE(au.first_name, '') || ' ' || COALESCE(au.last_name, '')), '') AS name,
             au.id AS user_id,
             1 AS priority
      FROM public.practice_members pm
      JOIN public.allowed_users au ON au.id = pm.user_id
      WHERE pm.practice_id = p_practice
        AND LOWER(COALESCE(pm.role, '')) = 'user'
      UNION ALL
      SELECT au.email,
             NULLIF(btrim(COALESCE(au.first_name, '') || ' ' || COALESCE(au.last_name, '')), '') AS name,
             au.id AS user_id,
             2 AS priority
      FROM public.allowed_users au
      WHERE v_finisher IS NOT NULL
        AND au.id = v_finisher
        AND LOWER(COALESCE(au.role, '')) NOT IN ('admin', 'super_admin')
        AND EXISTS (
          SELECT 1
          FROM public.practice_members pm
          WHERE pm.practice_id = p_practice
            AND (pm.user_id = au.id OR lower(pm.email) = lower(au.email))
        )
    ),
    deduped AS (
      SELECT DISTINCT ON (lower(btrim(c.email)))
             btrim(c.email) AS email, c.name, c.user_id
      FROM candidates c
      WHERE NULLIF(btrim(c.email), '') IS NOT NULL
      ORDER BY lower(btrim(c.email)), c.priority
    )
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
             'email',   d.email,
             'name',    d.name,
             'user_id', d.user_id
           ) ORDER BY lower(d.email)), '[]'::jsonb)
      INTO v_recipients
    FROM deduped d;
  END IF;

  IF v_setup.practice_id IS NOT NULL THEN
    v_setup_json := to_jsonb(v_setup)
      || jsonb_build_object(
           'confirm_by',
             public.paid_social_add_working_days(v_setup.access_requested_at, v_sla),
           'waiting_working_days',
             CASE WHEN v_setup.access_status = 'waiting'
                  THEN public.paid_social_working_days_between(v_setup.access_requested_at, now())
             END,
           'overdue',
             COALESCE(v_setup.access_status = 'waiting'
                      AND v_today > public.paid_social_add_working_days(v_setup.access_requested_at, v_sla),
                      false)
         );
  END IF;

  RETURN jsonb_build_object(
    'success',    true,
    'claimed',    v_claimed,
    'setup',      v_setup_json,
    'settings',   (to_jsonb(v_set) - 'id') || jsonb_build_object('access_sla_working_days', v_sla),
    'practice',   v_practice,
    'recipients', v_recipients
  );

EXCEPTION
  WHEN unique_violation THEN
    RETURN jsonb_build_object('success', false, 'error',
      'Someone else changed this at the same moment. Try again.');
  WHEN OTHERS THEN
    RETURN jsonb_build_object('success', false, 'error', SQLERRM);
END;
$$;

-- =============================================================
-- 16. paid_social_release_access_email(p_practice, p_kind)  -- service_role only
-- Who: the Express server, after a send failed.
-- Clears the stamp set by paid_social_claim_access_email so the email can
-- be sent again.
-- Returns: { success, released }.
-- =============================================================
CREATE FUNCTION public.paid_social_release_access_email(p_practice uuid, p_kind text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_count integer;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'not allowed';
  END IF;

  IF p_kind IS NULL OR p_kind NOT IN ('new_check', 'problem') THEN
    RAISE EXCEPTION 'Unknown paid social email kind.';
  END IF;

  IF p_kind = 'new_check' THEN
    UPDATE public.paid_social_setup
       SET new_check_emailed_at = NULL
     WHERE practice_id = p_practice
       AND new_check_emailed_at IS NOT NULL;
  ELSE
    UPDATE public.paid_social_setup
       SET problem_emailed_at = NULL
     WHERE practice_id = p_practice
       AND problem_emailed_at IS NOT NULL;
  END IF;
  GET DIAGNOSTICS v_count = ROW_COUNT;

  RETURN jsonb_build_object('success', true, 'released', v_count > 0);

EXCEPTION
  WHEN unique_violation THEN
    RETURN jsonb_build_object('success', false, 'error',
      'Someone else changed this at the same moment. Try again.');
  WHEN OTHERS THEN
    RETURN jsonb_build_object('success', false, 'error', SQLERRM);
END;
$$;

-- =============================================================
-- 17. paid_social_claim_reminders()  -- service_role only
-- Who: the reminder cron route on the Express server.
-- Atomically stamps reminder_sent_at on every 'waiting' setup the switch
-- covers whose last activity (request, reminder or contact) is more than
-- remind_after_working_days working days ago, and returns them for ONE
-- digest email. Each row carries previous_reminder_sent_at so a failed
-- send can be put back with paid_social_release_reminders.
-- Returns: { success, rows: [ {practice_id, practice_name, access_answer,
--            help_contact, access_requested_at, waiting_working_days,
--            first_brief_name, previous_reminder_sent_at} ], settings }.
-- rows is [] when reminders are off (0 days) or the switch is off.
-- =============================================================
CREATE FUNCTION public.paid_social_claim_reminders()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_set      public.paid_social_settings%ROWTYPE;
  v_n        integer;
  v_settings jsonb;
  v_rows     jsonb;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'not allowed';
  END IF;

  SELECT * INTO v_set FROM public.paid_social_settings WHERE id = true;
  v_n := COALESCE(v_set.remind_after_working_days, 0);
  v_settings := (to_jsonb(v_set) - 'id')
                || jsonb_build_object('access_sla_working_days', CASE WHEN v_n > 0 THEN v_n ELSE 2 END);

  IF v_n = 0 OR v_set.enabled_for IS NULL OR v_set.enabled_for NOT IN ('pilot', 'all') THEN
    RETURN jsonb_build_object('success', true, 'rows', '[]'::jsonb, 'settings', v_settings);
  END IF;

  WITH eff AS (
    SELECT b.id,
           b.state,
           b.created_at,
           COALESCE(cs.practice_id, ps.practice_id, b.practice_id) AS eff_practice_id,
           CASE WHEN b.route = 'accompany'
                THEN COALESCE(pbc.name, pcc.name, b.parent_snapshot ->> 'name', cbc.name)
                ELSE COALESCE(cbc.name, NULLIF(btrim(b.answers ->> 'name'), ''), 'Stand-alone paid social')
           END AS brief_name,
           (b.route = 'accompany' AND b.state <> 'submitted' AND b.parent_selection_id IS NULL) AS orphaned
    FROM public.paid_social_briefs b
    LEFT JOIN public.selections cs         ON cs.id  = b.selection_id
    LEFT JOIN public.bespoke_campaigns cbc ON cbc.id = cs.bespoke_campaign_id
    LEFT JOIN public.selections ps         ON ps.id  = b.parent_selection_id
    LEFT JOIN public.bespoke_campaigns pbc ON pbc.id = ps.bespoke_campaign_id
    LEFT JOIN public.campaigns_catalog pcc  ON pcc.id = ps.campaign_id
  ),
  upd AS (
    -- prev is the same row as read at the start, so RETURNING can hand
    -- back the stamp being replaced.
    UPDATE public.paid_social_setup s
       SET reminder_sent_at = now()
      FROM public.paid_social_setup prev
     WHERE prev.practice_id = s.practice_id
       AND s.access_status = 'waiting'
       AND s.access_requested_at IS NOT NULL
       AND (v_set.enabled_for = 'all' OR s.practice_id = ANY (v_set.pilot_practice_ids))
       AND public.paid_social_working_days_between(
             GREATEST(s.access_requested_at,
                      COALESCE(s.reminder_sent_at, s.access_requested_at),
                      COALESCE(s.contacted_at, s.access_requested_at)),
             now()
           ) > v_n
    RETURNING s.practice_id,
              s.access_answer,
              s.help_contact,
              s.access_requested_at,
              prev.reminder_sent_at AS previous_reminder_sent_at
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'practice_id',               u.practice_id,
           'practice_name',             p.name,
           'access_answer',             u.access_answer,
           'help_contact',              u.help_contact,
           'access_requested_at',       u.access_requested_at,
           'waiting_working_days',      public.paid_social_working_days_between(u.access_requested_at, now()),
           'first_brief_name',          fb.brief_name,
           'previous_reminder_sent_at', u.previous_reminder_sent_at
         ) ORDER BY u.access_requested_at, p.name), '[]'::jsonb)
    INTO v_rows
  FROM upd u
  LEFT JOIN public.practices p ON p.id = u.practice_id
  LEFT JOIN LATERAL (
    SELECT e.brief_name
    FROM eff e
    WHERE e.eff_practice_id = u.practice_id
      AND e.state <> 'not_now'
      AND NOT e.orphaned
    ORDER BY e.created_at, e.id
    LIMIT 1
  ) fb ON true;

  RETURN jsonb_build_object('success', true, 'rows', v_rows, 'settings', v_settings);

EXCEPTION
  WHEN unique_violation THEN
    RETURN jsonb_build_object('success', false, 'error',
      'Someone else changed this at the same moment. Try again.');
  WHEN OTHERS THEN
    RETURN jsonb_build_object('success', false, 'error', SQLERRM);
END;
$$;

-- =============================================================
-- 18. paid_social_release_reminders(p_practice_ids, p_previous)  -- service_role only
-- Who: the reminder cron route, after the digest failed to send.
-- Puts each practice's reminder_sent_at back to the value
-- paid_social_claim_reminders returned as previous_reminder_sent_at
-- (same order as p_practice_ids; NULL clears it).
-- Returns: { success, released } (number of rows restored).
-- =============================================================
CREATE FUNCTION public.paid_social_release_reminders(p_practice_ids uuid[], p_previous timestamptz[])
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_count integer;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'not allowed';
  END IF;

  UPDATE public.paid_social_setup s
     SET reminder_sent_at = x.previous
    FROM unnest(p_practice_ids, p_previous) AS x(practice_id, previous)
   WHERE s.practice_id = x.practice_id;
  GET DIAGNOSTICS v_count = ROW_COUNT;

  RETURN jsonb_build_object('success', true, 'released', v_count);

EXCEPTION
  WHEN unique_violation THEN
    RETURN jsonb_build_object('success', false, 'error',
      'Someone else changed this at the same moment. Try again.');
  WHEN OTHERS THEN
    RETURN jsonb_build_object('success', false, 'error', SQLERRM);
END;
$$;

-- ---------------------------------------------------------------------
-- 6. Function grants. New functions are executable by PUBLIC (and, on
--    Supabase, explicitly by anon) by default: take that away first.
-- ---------------------------------------------------------------------

-- Helpers and client-callable functions: signed-in users only.
REVOKE ALL ON FUNCTION public.paid_social_working_days_between(timestamptz, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.paid_social_working_days_between(timestamptz, timestamptz) TO authenticated;

REVOKE ALL ON FUNCTION public.paid_social_add_working_days(timestamptz, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.paid_social_add_working_days(timestamptz, integer) TO authenticated;

REVOKE ALL ON FUNCTION public.paid_social_parent_check(uuid, uuid, boolean, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.paid_social_parent_check(uuid, uuid, boolean, integer) TO authenticated;

REVOKE ALL ON FUNCTION public.paid_social_state(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.paid_social_state(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.paid_social_links() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.paid_social_links() TO authenticated;

REVOKE ALL ON FUNCTION public.paid_social_finish_setup(uuid, text, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.paid_social_finish_setup(uuid, text, boolean, text) TO authenticated;

REVOKE ALL ON FUNCTION public.paid_social_save_brief(uuid, text, uuid, text, jsonb, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.paid_social_save_brief(uuid, text, uuid, text, jsonb, timestamptz) TO authenticated;

REVOKE ALL ON FUNCTION public.paid_social_discard_brief(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.paid_social_discard_brief(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.paid_social_submit(uuid, text, uuid, uuid, text, text, date, date, jsonb, jsonb, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.paid_social_submit(uuid, text, uuid, uuid, text, text, date, date, jsonb, jsonb, uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.paid_social_admin_meta() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.paid_social_admin_meta() TO authenticated;

REVOKE ALL ON FUNCTION public.paid_social_access_queue() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.paid_social_access_queue() TO authenticated;

REVOKE ALL ON FUNCTION public.paid_social_set_access(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.paid_social_set_access(uuid, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.paid_social_admin_campaigns() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.paid_social_admin_campaigns() TO authenticated;

REVOKE ALL ON FUNCTION public.paid_social_save_results(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.paid_social_save_results(uuid, jsonb) TO authenticated;

REVOKE ALL ON FUNCTION public.paid_social_update_settings(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.paid_social_update_settings(jsonb) TO authenticated;

REVOKE ALL ON FUNCTION public.paid_social_excluded_campaigns() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.paid_social_excluded_campaigns() TO authenticated;

REVOKE ALL ON FUNCTION public.paid_social_set_campaign_excluded(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.paid_social_set_campaign_excluded(uuid, boolean) TO authenticated;

-- Server-only functions: the service-role key, nobody else.
REVOKE ALL ON FUNCTION public.paid_social_claim_access_email(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.paid_social_claim_access_email(uuid, text) TO service_role;

REVOKE ALL ON FUNCTION public.paid_social_release_access_email(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.paid_social_release_access_email(uuid, text) TO service_role;

REVOKE ALL ON FUNCTION public.paid_social_claim_reminders() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.paid_social_claim_reminders() TO service_role;

REVOKE ALL ON FUNCTION public.paid_social_release_reminders(uuid[], timestamptz[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.paid_social_release_reminders(uuid[], timestamptz[]) TO service_role;

-- ---------------------------------------------------------------------
-- 7. Seed the settings row (once; never overwritten). The pilot list is
--    the test practices that exist in this database (prod has "Digital
--    Test Practice", staging "Staging Test Practice"); none found is fine.
-- ---------------------------------------------------------------------
DO $$
DECLARE
  v_ids   uuid[];
  v_names text;
  v_rows  integer;
BEGIN
  SELECT COALESCE(array_agg(p.id ORDER BY p.name), '{}'::uuid[]),
         COALESCE(string_agg(p.name, ', ' ORDER BY p.name), 'none')
    INTO v_ids, v_names
  FROM public.practices p
  WHERE p.name IN ('Digital Test Practice', 'Staging Test Practice');

  INSERT INTO public.paid_social_settings (id, pilot_practice_ids)
  VALUES (true, v_ids)
  ON CONFLICT (id) DO NOTHING;
  GET DIAGNOSTICS v_rows = ROW_COUNT;

  IF v_rows = 1 THEN
    RAISE NOTICE 'paid_social_settings created (switch: pilot). Pilot practices found: % (%).',
      cardinality(v_ids), v_names;
  ELSE
    RAISE NOTICE 'paid_social_settings already existed and was left unchanged. Test practices found in this database: % (%).',
      cardinality(v_ids), v_names;
  END IF;
END
$$;

-- Ask PostgREST to pick up the new functions straight away.
NOTIFY pgrst, 'reload schema';

COMMIT;

-- ---------------------------------------------------------------------
-- 8. The one change to an existing object: three more allowed email_type
--    values. Own short transaction, last, so the ACCESS EXCLUSIVE lock on
--    notification_emails_log is held only for an instant. NOT VALID skips
--    the scan; VALIDATE then runs in its own transaction under a lock that
--    does not block inserts.
-- ---------------------------------------------------------------------
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.notification_emails_log
  DROP CONSTRAINT IF EXISTS notification_emails_log_email_type_check,
  ADD CONSTRAINT notification_emails_log_email_type_check
  CHECK (email_type = ANY (ARRAY[
    'assets_requested',
    'assets_requested_bulk',
    'assets_submitted',
    'assets_confirmed',
    'feedback_requested',
    'awaiting_approval',
    'campaign_added',
    'campaign_added_bulk',
    'campaign_updated',
    'campaign_deleted',
    'bespoke_added',
    'bespoke_event_added',
    'campaigns_copied',
    'planner_overview',
    'comment_added',
    'feedback_reminder',
    'feedback_escalation',
    'paid_social_access_check',
    'paid_social_access_problem',
    'paid_social_access_reminder'
  ])) NOT VALID;

COMMIT;

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

ALTER TABLE public.notification_emails_log
  VALIDATE CONSTRAINT notification_emails_log_email_type_check;

COMMIT;
