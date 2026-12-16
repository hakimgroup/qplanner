-- Fix: the practice-side "Remove" button (RPC delete_selection) has failed since the
-- July 2026 feedback-reminder release.
--
-- delete_selection archives a row with
--     INSERT INTO public.archived_selections SELECT s.* FROM public.selections s WHERE s.id = …
-- which matches columns BY POSITION. That release added three columns to `selections`
-- (markup_opened_at, feedback_reminder_sent_at, feedback_admin_escalated_at) but not to
-- `archived_selections`, so the INSERT fails with
--     ERROR: INSERT has more expressions than target columns
-- and every removal errors. (God Mode delete / archive use their own functions and were
-- not affected.)
--
-- This adds the three columns to the archive table, in the same order as on `selections`.
-- Adding nullable columns with no default changes no data and is a metadata-only change.
--
-- RULE FOR THE FUTURE: any column added to `selections` must be added to
-- `archived_selections` in the same position, in the same change.
--
-- Apply to STAGING first, verify, then PROD. Idempotent.

BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.archived_selections
  ADD COLUMN IF NOT EXISTS markup_opened_at            timestamptz,
  ADD COLUMN IF NOT EXISTS feedback_reminder_sent_at   timestamptz,
  ADD COLUMN IF NOT EXISTS feedback_admin_escalated_at timestamptz;

-- Guard. If either check raises, the whole transaction (the ALTER included) is undone.
DO $$
DECLARE
  v_mismatch int;
BEGIN
  -- 1. Same column names in the same order (row_number, so a dropped column on either
  --    table cannot throw the comparison off).
  WITH s AS (
    SELECT row_number() OVER (ORDER BY ordinal_position) AS pos, column_name
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'selections'
  ),
  a AS (
    SELECT row_number() OVER (ORDER BY ordinal_position) AS pos, column_name
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'archived_selections'
  )
  SELECT count(*)
    INTO v_mismatch
  FROM s FULL JOIN a USING (pos)
  WHERE s.column_name IS NULL
     OR a.column_name IS NULL
     OR s.column_name <> a.column_name;

  IF v_mismatch > 0 THEN
    RAISE EXCEPTION 'archived_selections does not line up with selections (% column(s) differ by name or position)', v_mismatch;
  END IF;

  -- 2. The exact statement delete_selection runs can be planned (nothing is inserted).
  EXECUTE 'EXPLAIN INSERT INTO public.archived_selections SELECT s.* FROM public.selections s WHERE false';
END
$$;

COMMIT;
