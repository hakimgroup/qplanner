-- get_plans: a paid social campaign is listed straight after the campaign it
-- goes with (13 Dec 2026).
--
-- The admin Plans table shows the plans a page at a time, in the order this
-- function gives: last updated first. A paid social campaign and the campaign
-- it goes with are two rows with their own last-updated times, so they could
-- sit pages apart. The table now shows the paid social campaign as a child
-- row under its campaign, which needs the two next to each other.
--
-- ONLY the order changes, and only for a paid social campaign whose campaign
-- is in the same list (same filters). Same parameters, same result shape,
-- same rows, same counts: every client that calls it keeps working.
-- Everything above the "ordered" part is the function as it was on staging
-- and production on 13 Dec 2026, word for word. (Rows that tie exactly on
-- last updated, practice and campaign name now come in a fixed order, by id;
-- before, their order was not defined.)
--
-- The page is still cut with LIMIT / OFFSET, so where a page happens to end
-- between the two, the paid social campaign is the first row of the next
-- page (the table then shows it as an ordinary row).
--
-- Needs supabase_paid_social.sql: this function now READS paid_social_briefs.
-- The database does not record that (a plain SQL function body), so before
-- that table is ever dropped, put the previous ending of this function back
-- first. It is at the bottom of this file, commented out.
-- Safe to run again.

CREATE OR REPLACE FUNCTION public.get_plans(p_practice_ids uuid[] DEFAULT NULL::uuid[], p_status text DEFAULT NULL::text, p_category text DEFAULT NULL::text, p_source text DEFAULT NULL::text, p_tier text DEFAULT NULL::text, p_is_bespoke boolean DEFAULT false, p_limit integer DEFAULT NULL::integer, p_offset integer DEFAULT 0, p_search text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
WITH my_practices AS (
  SELECT p.id, p.name
  FROM public.practices p
  WHERE
    (
      EXISTS (
        SELECT 1
        FROM public.allowed_users au
        WHERE au.id = auth.uid()
          AND LOWER(COALESCE(au.role, '')) = 'super_admin'
      )
      OR EXISTS (
        SELECT 1
        FROM public.practice_members pm
        WHERE pm.practice_id = p.id
          AND pm.user_id = auth.uid()
      )
    )
    AND (p_practice_ids IS NULL OR p.id = ANY(p_practice_ids))
),
base_rows AS (
  SELECT
    s.id                                                                AS id,
    s.practice_id                                                       AS "practiceId",
    mp.name                                                             AS practice,
    COALESCE(bc.name, c.name)                                           AS campaign,
    COALESCE(c.category, bc.category, 'Campaign')                       AS category,
    CASE WHEN s.bespoke THEN COALESCE(bc.source, s.source) ELSE s.source END AS source,
    c.tier                                                              AS tier,
    s.status                                                            AS status,
    s.notes                                                             AS notes,
    COALESCE(
      s.reference_links,
      CASE WHEN s.bespoke THEN bc.reference_links ELSE c.reference_links END,
      '[]'::jsonb
    )                                                                   AS reference_links,
    s.from_date                                                         AS "from",
    s.to_date                                                           AS "end",
    s.updated_at                                                        AS updated_at,
    s.bespoke_campaign_id                                               AS bespoke_id,
    CASE WHEN s.bespoke
      THEN COALESCE(bc.brief, '{}'::jsonb)
      ELSE NULL
    END                                                                 AS brief,
    CASE WHEN s.bespoke
      THEN COALESCE(bc.objectives, '[]'::jsonb)
      ELSE COALESCE(c.objectives, '[]'::jsonb)
    END                                                                 AS objectives,
    CASE WHEN s.bespoke
      THEN COALESCE(bc.topics, '[]'::jsonb)
      ELSE COALESCE(c.topics, '[]'::jsonb)
    END                                                                 AS topics,
    CASE
      WHEN s.bespoke IS TRUE
        THEN COALESCE(bc.assets, '{}'::jsonb)
      WHEN s.status IN ('onPlan', 'draft')
        THEN COALESCE(c.assets, '{}'::jsonb)
      ELSE
        COALESCE(s.assets, '{}'::jsonb)
    END                                                                 AS assets,
    CASE WHEN COALESCE(c.category, bc.category, 'Campaign') = 'Event'
         THEN bc.event_type
         ELSE NULL
    END                                                                 AS event_type,
    CASE
      WHEN s.status IN ('onPlan', 'draft')
        THEN COALESCE(c.creatives, bc.creatives, '[]'::jsonb)
      ELSE NULL
    END                                                                 AS creatives,
    s.markup_link                                                       AS markup_link,
    s.assets_link                                                       AS assets_link,
    s.markup_opened_at                                                  AS markup_opened_at
  FROM public.selections s
  JOIN my_practices mp
    ON mp.id = s.practice_id
  LEFT JOIN public.campaigns_catalog c
    ON c.id = s.campaign_id
  LEFT JOIN public.bespoke_campaigns bc
    ON bc.id = s.bespoke_campaign_id
  WHERE
    (p_status IS NULL OR s.status = p_status)
    AND (
      p_source IS NULL
      OR LOWER(p_source) = 'bespoke'
      OR (CASE WHEN s.bespoke THEN COALESCE(bc.source, s.source) ELSE s.source END) = p_source
    )
    AND (p_category IS NULL OR COALESCE(c.category, bc.category, 'Campaign') = p_category)
    AND (p_tier IS NULL OR c.tier = p_tier)
    AND (
      NOT (p_is_bespoke OR LOWER(COALESCE(p_source, '')) = 'bespoke')
      OR s.bespoke = TRUE
    )
    AND (
      p_search IS NULL
      OR LOWER(COALESCE(mp.name, '') || ' ' || COALESCE(bc.name, c.name, ''))
        LIKE '%' || LOWER(p_search) || '%'
    )
    -- Drafts are practice-only: hide them from admins / super_admins.
    AND (
      s.status <> 'draft'
      OR EXISTS (
        SELECT 1 FROM public.allowed_users au
        WHERE au.id = auth.uid()
          AND LOWER(COALESCE(au.role, '')) NOT IN ('admin', 'super_admin')
      )
    )
),
meta AS (
  SELECT
    COALESCE(SUM((status = 'draft')::int), 0)             AS "draft",
    COALESCE(SUM((status = 'onPlan')::int), 0)            AS "onPlan",
    COALESCE(SUM((status = 'requested')::int), 0)         AS "requested",
    COALESCE(SUM((status = 'inProgress')::int), 0)        AS "inProgress",
    COALESCE(SUM((status = 'awaitingApproval')::int), 0)  AS "awaitingApproval",
    COALESCE(SUM((status = 'confirmed')::int), 0)         AS "confirmed",
    COALESCE(SUM((status = 'live')::int), 0)              AS "live",
    COALESCE(SUM((status = 'completed')::int), 0)         AS "completed",
    COUNT(*)::int                                          AS total
  FROM base_rows
),
-- A paid social campaign is listed straight after the campaign it goes with
-- (when that campaign is in the list too): it takes its campaign's place in
-- the order, whatever its own last-updated time is. A row without such a
-- link keeps the place it always had: last updated first.
ordered AS (
  SELECT
    br.*,
    -- The campaign's own values when there is one, even an empty name: never
    -- "the first that is not empty", which could part the two.
    CASE WHEN pr.id IS NOT NULL THEN pr.updated_at ELSE br.updated_at END AS grp_updated_at,
    CASE WHEN pr.id IS NOT NULL THEN pr.practice   ELSE br.practice   END AS grp_practice,
    CASE WHEN pr.id IS NOT NULL THEN pr.campaign   ELSE br.campaign   END AS grp_campaign,
    CASE WHEN pr.id IS NOT NULL THEN pr.id         ELSE br.id         END AS grp_id,
    (pr.id IS NOT NULL)                                                  AS grp_is_child
  FROM base_rows br
  -- One brief per paid social campaign (selection_id is unique), and one
  -- paid social campaign per campaign (parent_selection_id is unique).
  LEFT JOIN public.paid_social_briefs psb
    ON psb.selection_id = br.id
   AND psb.state = 'submitted'
   AND psb.parent_selection_id IS NOT NULL
  LEFT JOIN base_rows pr
    ON pr.id = psb.parent_selection_id
),
data_agg AS (
  SELECT COALESCE(
           jsonb_agg(
             to_jsonb(o) - ARRAY['grp_updated_at', 'grp_practice', 'grp_campaign', 'grp_id', 'grp_is_child']
             ORDER BY o.grp_updated_at DESC, o.grp_practice, o.grp_campaign, o.grp_id,
                      o.grp_is_child, o.updated_at DESC, o.id
           ),
           '[]'::jsonb
         ) AS data
  FROM (
    SELECT *
    FROM ordered
    ORDER BY grp_updated_at DESC, grp_practice, grp_campaign, grp_id,
             grp_is_child, updated_at DESC, id
    LIMIT p_limit
    OFFSET p_offset
  ) o
)
SELECT jsonb_build_object(
  'data', d.data,
  'meta', to_jsonb(m)
)
FROM data_agg d, meta m;
$function$;

-- ---------------------------------------------------------------------------
-- The previous ending of the function (everything after the "meta" part), as
-- it was before 13 Dec 2026. To go back to it, re-create the function with
-- the "ordered" and "data_agg" parts above replaced by this "data_agg":
--
--   data_agg AS (
--     SELECT COALESCE(
--              jsonb_agg(to_jsonb(br) ORDER BY br.updated_at DESC, br.practice, br.campaign),
--              '[]'::jsonb
--            ) AS data
--     FROM (
--       SELECT *
--       FROM base_rows
--       ORDER BY updated_at DESC, practice, campaign
--       LIMIT p_limit
--       OFFSET p_offset
--     ) br
--   )
-- ---------------------------------------------------------------------------
