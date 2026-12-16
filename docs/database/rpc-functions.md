# RPC Functions

All data access in QPlanner goes through Supabase RPC functions. These are PostgreSQL functions called from the client via `supabase.rpc()`.

## User & Auth

| Function                                   | Purpose                                   |
| ------------------------------------------ | ----------------------------------------- |
| `link_current_user`                        | Links auth user to `allowed_users` on login |
| `is_admin`                                 | Returns true if current user is admin     |
| `is_super_admin`                           | Returns true if current user is super admin |
| `user_current_role`                        | Returns the current user's role           |
| `get_users`                                | Fetch all users with practice info        |
| `update_user`                              | Update user details                       |
| `bulk_upsert_allowed_users_with_practices` | Bulk import users with practice assignments |

## Practices

| Function                      | Purpose                           |
| ----------------------------- | --------------------------------- |
| `assign_user_to_practice`     | Add user to a practice            |
| `unassign_user_from_practice` | Remove user from a practice       |
| `copy_practice_campaigns_v2`  | Clone campaign selections between practices. Catalog rows with a chosen creative go to `inProgress` (with notification); bespoke rows always go to `inProgress`; catalog rows without a chosen creative go to `onPlan`. |
| `copy_practice_campaigns`     | Legacy v1 — clones at `onPlan`. Retained for backward compatibility. |

## Campaigns & Selections

| Function                    | Purpose                                         |
| --------------------------- | ----------------------------------------------- |
| `get_campaigns_v2`          | Practice catalog: one row per booking (a campaign can be booked once per year) plus `is_primary` (the row Browse shows) and `catalog_assets`. Used by the client. |
| `get_campaigns`             | v1: one row per campaign with a single booking. Retained for back-compat. |
| `get_guided_campaigns_v2`   | Guided recommendations for a planning year (`p_year`): excludes only campaigns booked that year and skips windows that have passed. |
| `get_guided_campaigns`      | v1: excludes campaigns booked in any year. Retained for back-compat. |
| `campaign_window_for_year`  | Moves a catalog `availability` window into a given year (windows recur yearly). |
| `get_plans`                 | Fetch selections with filters (main admin query), a page at a time, last updated first. A paid social campaign is listed straight after the campaign it goes with when both are in the list (`supabase_get_plans_paid_social_under_campaign.sql`, 13 Dec 2026); nothing else about the order, the rows or the counts changed. |
| `add_campaign_with_assets`  | Add a single catalog campaign at `inProgress` with chosen creative + configured assets. Used by the practice's drawer "Continue → Submit" flow. Rejects a second booking of the same campaign in the same year. |
| `create_bespoke_selection_v2` | Create a bespoke campaign + selection at `inProgress`. Auto-applies default brand creative when `p_chosen_creative` is null. |
| `create_bespoke_event_v2`   | Create a bespoke event + selection at `inProgress`. Auto-applies default brand creative when `p_chosen_creative` is null. |
| `submit_draft_selection`    | Transitions an existing selection from `draft` → `inProgress`. Practice supplies chosen creative + configured assets via `SubmitChoicesModal`. Creates the standard `inProgress` admin notification. |
| `add_campaigns_bulk_v2`     | Quick Populate / Guided: books each campaign as a draft for its window in `p_year`; skips campaigns already booked that year or whose window has passed. Returns the inserted rows. |
| `add_campaigns_bulk`        | v1 bulk insert (skips campaigns booked in any year). Retained for back-compat. |
| `delete_selection`          | Remove a selection                               |
| `create_bespoke_selection`  | Legacy v1 — creates at `onPlan`. Retained for backward compatibility. |
| `create_bespoke_event`      | Legacy v1 — creates at `onPlan`. Retained for backward compatibility. |

## Asset Workflow

| Function              | Purpose                                     |
| --------------------- | ------------------------------------------- |
| `get_assets`          | Fetch asset definitions                     |
| `confirm_assets`      | Practice confirms/approves artwork          |
| `request_revision`    | Practice requests changes (sends feedback)  |
| `request_assets`      | Legacy admin gate — fires for pre-cutover selections still in `onPlan` |
| `request_assets_bulk` | Legacy admin gate (bulk variant) — same caveat as above |
| `submit_assets`       | Legacy — practice submits choices for a `requested` selection. New selections collect choices at add-time so this rarely fires. |

## Notifications

| Function                          | Purpose                          |
| --------------------------------- | -------------------------------- |
| `list_notifications`              | Fetch notifications with filters |
| `mark_notification_read`          | Mark single notification as read |
| `queue_practice_onboarding_email` | Queue a welcome email            |

## Helper Functions

| Function                    | Purpose                                           |
| --------------------------- | ------------------------------------------------- |
| `is_member_of(practice_id)` | Check if current user is a member of a practice   |
| `assets_requested_subset`   | Extract only the requested assets from a full asset object |

## Paid social

Defined in `supabase/supabase_paid_social.sql` (see [Paid Social](../workflow/paid-social)). All are `SECURITY DEFINER`, `search_path public`, and return `jsonb`: `{ "success": true, … }`, or `{ "success": false, "error": "<a sentence shown to the user>" }`. A failure undoes every write the function made. Client-callable functions refuse a missing session ("Please sign in again.").

- **Member** = a member of the practice (`is_member_of`) or any admin (`is_admin()`).
- **Switch** = the practice must be covered by `paid_social_settings.enabled_for` (`all`, or `pilot` and the practice is in `pilot_practice_ids`); otherwise "Paid social is switched off at the moment."
- **Effective practice**: a brief linked to a selection belongs to that selection's current practice (God Mode can move selections), so every read and check uses it.
- EXECUTE is revoked from `PUBLIC` and `anon`; granted to `authenticated` unless marked **service_role only**.

### Practice-facing

| Function | Arguments | Who | Returns |
| --- | --- | --- | --- |
| `paid_social_state` | `p_practice uuid` | Member | `{ success, enabled, is_admin, today, practice, settings, setup, briefs, excluded_campaign_ids }`. `settings` = lead days, contact name / email, Meta Business ID, the ad spend limits `budget_min` / `budget_max` / `budget_step`, `access_sla_working_days`. `setup` adds `confirm_by`, `waiting_working_days`, `overdue`. `briefs` = the practice's not-now, draft and sent rows (with `orphaned`, `updated_by_name`, `results`); the planner treats a not-now row as no row. When the switch does not cover the practice: `enabled: false`, `briefs: []`, `setup: null`. |
| `paid_social_links` | — | Any signed-in user; all practices for admins, otherwise the caller's practices; only practices the switch covers | `{ success, links: [{ brief_id, practice_id, route, state, selection_id, parent_selection_id, parent_name, access_status, has_results }] }`. Orphaned drafts excluded. Used by the Campaign Status Dashboard, which ignores not-now rows. |
| `paid_social_finish_setup` | `p_practice uuid, p_access_answer text, p_partner_added boolean, p_help_contact text` | Member + switch | `{ success, setup, notify_checker }`. Answer is `yes` / `no` / `not_sure`; `no` needs the partner tick; `not_sure` needs a contact (≤ 300 characters); `yes` needs nothing more. (Until 15 Dec 2026 it also took a Facebook Page link and an Instagram handle.) Puts the practice in the queue as `waiting` (and returns `notify_checker: true`) only from `not_started` or `problem`; otherwise only updates the answers. |
| `paid_social_save_brief` | `p_practice uuid, p_route text, p_parent_selection_id uuid, p_state text, p_answers jsonb, p_expected_updated_at timestamptz DEFAULT NULL` | Member + switch | `{ success, brief_id, updated_at }`. Saves `draft`, or `not_now` (accompany only; still accepted, but the planner no longer sends it since the "Not now" button was removed on 12 Dec 2026). The campaign rules apply but not the notice period. `not_now` never overwrites a draft; saving a draft over an old `not_now` row turns it into the draft. With `p_expected_updated_at`, refuses a draft a colleague changed or removed. `photo_consent` is stripped; answers under 100 kB. |
| `paid_social_discard_brief` | `p_brief_id uuid` | Member of the row's effective practice + switch | `{ success, brief_id }`. Deletes a not-now or draft row (orphans included). Sent briefs cannot be discarded. |
| `paid_social_submit` | `p_practice uuid, p_route text, p_parent_selection_id uuid, p_submission_id uuid, p_name text, p_description text, p_from_date date, p_to_date date, p_brief jsonb, p_answers jsonb, p_brief_id uuid DEFAULT NULL` | Member + switch; practice users must have finished setup and respect the notice period, admins need neither | `{ success, selection_id, bespoke_campaign_id, notification_id, brief_id, already_submitted }`. Creates the campaign through `create_bespoke_selection_v3`, sets `source = 'paid_social'` on the selection and bespoke row, renames the notification, writes the brief row. Replaying the same `p_submission_id` returns the first result with `already_submitted: true`. Also checks `p_brief.flow.data`: `total_budget_gbp` a number from `budget_min` to `budget_max` (admins too: "The ad spend must be between £150 and £1,000."); `links`, when present, up to 5 full `https://` addresses of up to 500 characters ("One of the links is not a full web address starting with https://"), passed to v3 as `p_reference_links`; with any file or link, `photo_consent` must be `true` ("Please confirm that everyone shown has agreed to appear in adverts."). |

### Admin-facing

| Function | Arguments | Who | Returns |
| --- | --- | --- | --- |
| `paid_social_admin_meta` | — | Any admin | `{ success, enabled_for, is_super_admin }` |
| `paid_social_access_queue` | — | Any admin | `{ success, rows, settings }`. One row per practice with a setup row: answers, `access_status`, timestamps, `waiting_working_days`, `overdue`, email stamps, `first_brief_name`, `briefs_submitted`. `settings` = every settings column plus `access_sla_working_days`. |
| `paid_social_set_access` | `p_practice uuid, p_action text, p_note text` | Any admin | `{ success, setup, notify_practice }`. `confirm` → confirmed for good; `problem` → needs a note (≤ 2,000 characters), `notify_practice: true`; `contacted` → stamps only (not when confirmed). Refuses a practice with no setup row. Logs an access event. |
| `paid_social_admin_campaigns` | — | Any admin | `{ success, rows }`. Every sent paid social campaign, newest first: effective practice, name, description and brief from the bespoke row, dates, planner status, route, parent name, access status, answers, results. |
| `paid_social_save_results` | `p_brief_id uuid, p_results jsonb` | Any admin | `{ success, brief_id, results, results_updated_at }`. Sent briefs only. Keys `reach`, `frequency`, `engagements`, `page_visits` (null or ≥ 0) and `note` (≤ 2,000 characters); all empty clears the results. |
| `paid_social_update_settings` | `p_patch jsonb` | **Super admins only** | `{ success, settings }`. Only known keys, each validated (switch value, pilot ids exist, lead days 0–365, emails, `budget_min` / `budget_max` / `budget_step` as whole pounds with the minimum and maximum from 1 to 100,000, the maximum not below the minimum and the step not above maximum − minimum unless they are equal, remind days 0–30). Refuses `enabled_for = 'all'` while the Meta Business ID is empty. Logs a `settings_changed` event naming the changed keys. |
| `paid_social_excluded_campaigns` | — | Any admin | `{ success, campaign_ids }` — catalogue campaigns tagged "not for paid social". |
| `paid_social_set_campaign_excluded` | `p_campaign_id uuid, p_excluded boolean` | Any admin | `{ success, campaign_id, excluded }`. Tags or untags; idempotent. |

### Server only (service_role only)

Called by the Express server with the service-role key. They do not check `auth.uid()` (the server authenticates its caller first) and refuse any other role ("not allowed").

| Function | Arguments | Returns |
| --- | --- | --- |
| `paid_social_claim_access_email` | `p_practice uuid, p_kind text` (`new_check` / `problem`) | `{ success, claimed, setup, settings, practice: { id, name }, recipients: [{ email, name, user_id }] }`. Atomically stamps `new_check_emailed_at` (while waiting and not yet emailed for this request) or `problem_emailed_at` (while problem and not yet emailed for this problem). Recipients: the checker, or the backup when "send new checks to backup" is on; for a problem, the practice's `user` members plus the person who last finished setup (if a member and not a global admin). `claimed: false` when nothing matched or the switch does not cover the practice. |
| `paid_social_release_access_email` | `p_practice uuid, p_kind text` | `{ success, released }`. Clears the stamp after a failed send. |
| `paid_social_claim_reminders` | — | `{ success, rows, settings }`. Stamps `reminder_sent_at` on every waiting practice the switch covers whose last request, reminder or contact is more than `remind_after_working_days` working days ago. Each row carries `previous_reminder_sent_at`. `rows: []` when reminders are off (0) or the switch is off. |
| `paid_social_release_reminders` | `p_practice_ids uuid[], p_previous timestamptz[]` | `{ success, released }`. Puts each `reminder_sent_at` back after the digest failed. |

### Helpers

| Function | Purpose |
| --- | --- |
| `paid_social_working_days_between(p_from timestamptz, p_to timestamptz)` | Monday–Friday days (UK time) after `p_from`'s date up to and including `p_to`'s date. Bank holidays count as working days. Returns `integer`. |
| `paid_social_add_working_days(p_from timestamptz, p_days integer)` | The date `p_days` working days after `p_from`. Returns `date`. |
| `paid_social_parent_check(p_practice uuid, p_parent uuid, p_is_admin boolean, p_lead_days integer)` | `NULL` when the selection may be accompanied, otherwise the reason as a sentence (not this practice, a draft, already paid social, a bespoke event, tagged not for paid social, ended, or inside the notice period for non-admins). `SECURITY INVOKER`: used inside the save and submit functions. |
