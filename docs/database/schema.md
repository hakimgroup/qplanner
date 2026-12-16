# Database Schema

The database is hosted on **Supabase** (PostgreSQL). Access it via the [Supabase Dashboard](https://supabase.com/dashboard/project/ehcqfyyctzmggfyhsbyc).

## Core Tables

### User & Access

| Table              | Purpose                                   | Key Columns                                                                    |
| ------------------ | ----------------------------------------- | ------------------------------------------------------------------------------ |
| `allowed_users`    | Whitelist of users who can access the app | `email` (PK), `id`, `role` (user/admin/super_admin), `first_name`, `last_name` |
| `practices`        | Optical practices/stores                  | `id`, `name`, `address`, `phone`, `email`, `buddy`                             |
| `practice_members` | Links users to practices                  | `practice_id` + `email` (composite PK), `user_id`, `role`                      |

### Campaigns

| Table                 | Purpose                            | Key Columns                                                                                   |
| --------------------- | ---------------------------------- | --------------------------------------------------------------------------------------------- |
| `campaigns_catalog`   | Master campaign templates          | `id`, `name`, `description`, `objectives`, `topics`, `assets`, `creatives`, `tiers`, `category` |
| `bespoke_campaigns`   | Custom practice-specific campaigns | `id`, `practice_id`, `name`, `event_type`, `requirements`, `creatives`, `reference_links`      |
| `selections`          | Practice's selected campaigns      | `id`, `practice_id`, `campaign_id`, `bespoke_campaign_id`, `from_date`, `to_date`, `status`, `assets`, `bespoke`, `markup_link`, `assets_link` |
| `archived_selections` | Historical/archived selections     | Same structure as `selections`                                                                  |

### Notifications

| Table                      | Purpose                            | Key Columns                                                                                                                 |
| -------------------------- | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `notifications`            | Notification events                | `id`, `type`, `selection_id`, `practice_id`, `actor_user_id`, `audience` ('admins'/'practice'), `payload` (JSONB)           |
| `notification_targets`     | Per-user delivery/read state       | `id`, `notification_id`, `user_id`, `read_at`                                                                                |
| `notification_emails_log`  | Audit log of emails sent           | Various tracking fields                                                                                                     |
| `selection_status_history` | Audit trail for status transitions | `selection_id`, `from_status`, `to_status`, `actor_user_id`, `note`, `message`, `recipient`, `practice`                     |

### System

| Table                        | Purpose                                   |
| ---------------------------- | ----------------------------------------- |
| `assets`                     | Asset type definitions (printed, digital) |
| `practice_onboarding_emails` | Tracks first-time welcome emails          |
| `n8n_job_queue`              | Webhook job queue for n8n automation      |
| `n8n_processing_log`         | Processing audit log                      |

## Important JSONB Structures

### Creatives (`campaigns_catalog.creatives` / `bespoke_campaigns.creatives`)

```json
[
  {
    "url": "https://image-url.jpg",
    "label": "Modern Professional",
    "assets_link": "https://link-to-assets-folder",
    "question": "What colour frame do you prefer?"
  }
]
```

### Assets (`selections.assets`)

```json
{
  "printedAssets": [
    {
      "name": "A4 Poster",
      "price": 25,
      "quantity": 2,
      "suffix": "per unit",
      "type": "default",
      "userSelected": true
    }
  ],
  "digitalAssets": [...],
  "externalPlacements": [...],
  "creative": "https://chosen-creative-url.jpg",
  "note": "Practice's note about their choices"
}
```

### Notification Payload (`notifications.payload`)

```json
{
  "name": "Campaign Name",
  "category": "Campaign",
  "from_date": "2026-03-01",
  "to_date": "2026-06-30",
  "is_bespoke": false,
  "campaign_id": "uuid",
  "assets": { ... },
  "creatives": [ ... ],
  "chosen_creative": "https://...",
  "markup_link": "https://...",
  "assets_link": "https://...",
  "note": "Step-specific note",
  "reference_links": [ ... ],
  "original_notes": "Practice's creation notes",
  "requirements": "Event requirements text"
}
```

## Database Constraints

### `notifications.audience`
- Valid values: `'admins'` or `'practice'`
- **NOT** `'admin'` (singular) — this will fail the CHECK constraint

### `notifications.campaign_id`
- Foreign key to `campaigns_catalog(id)`
- Must be `NULL` for bespoke campaigns (bespoke IDs are in a different table)

### `allowed_users.role`
- Valid values: `'user'`, `'admin'`, `'super_admin'`

## Paid Social

Five tables added by `supabase/supabase_paid_social.sql` (see [Paid Social](../workflow/paid-social)).

::: warning RLS on, no policies
All five tables have row level security **enabled with no policies**, and every privilege is revoked from `PUBLIC`, `anon` and `authenticated`. The client never reads or writes them directly: practices and admins go through the `paid_social_*` [functions](./rpc-functions#paid-social) (`SECURITY DEFINER`), and the Express server uses the service-role key. Actor columns are plain `uuid` (= `auth.uid()`) with no foreign key; names are looked up in `allowed_users` when read. Never drop these tables: they hold sent briefs.
:::

### `paid_social_settings` (one row)

| Column | Type / default | Notes |
| --- | --- | --- |
| `id` | boolean PK, default `true`, CHECK (`id`) | Singleton |
| `enabled_for` | text, default `'pilot'`, CHECK in `off` / `pilot` / `all` | The switch |
| `pilot_practice_ids` | uuid[], default `{}` | Who sees it while `pilot`. Seeded with the test practices found in the database |
| `lead_days` | integer, default 30, CHECK 0–365 | Notice period for practices (calendar days) |
| `contact_name` | text | Shown to practices |
| `contact_email` | text | Shown to practices; reply-to of the problem email |
| `meta_business_id` | text, null | Required before `all` |
| `budget_min` | integer, default 150, CHECK 1–100000 | Lowest total ad spend a practice can choose, in whole pounds; also the recommended amount |
| `budget_max` | integer, default 1000, CHECK from `budget_min` to 100000 | Highest total ad spend |
| `budget_step` | integer, default 25, CHECK at least 1 | The slider's step. `paid_social_update_settings` also refuses a step above `budget_max − budget_min` (unless they are equal) |
| `checker_email` | text | Who gets access-check emails. Seeded as the test inbox for the pilot |
| `backup_email` | text, null | Cover when the checker is away |
| `send_new_checks_to_backup` | boolean, default false | |
| `remind_after_working_days` | integer, default 2, CHECK 0–30 | 0 = no reminders. Also the "confirms within N working days" promise (2 when 0) |
| `updated_at`, `updated_by` | timestamptz, uuid | |

The three ad spend columns came in on 12 Dec 2026 and replace the retired `budget_tiers` jsonb column. The SQL file adds them with `ADD COLUMN IF NOT EXISTS` and drops `budget_tiers` with `DROP COLUMN IF EXISTS`, so it is still safe to re-apply.

### `paid_social_setup` (one row per practice)

| Column | Notes |
| --- | --- |
| `practice_id` | uuid PK → `practices(id)` ON DELETE CASCADE |
| `expectations_ack_at`, `expectations_ack_by` | Setup step 1 tick |
| `access_answer` | CHECK in `yes` / `no` / `not_sure` |
| `partner_added` | boolean, default false |
| `help_contact` | Phone or email (for "not sure") |
| `setup_completed_at`, `setup_completed_by` | First time setup was finished |
| `access_status` | default `not_started`, CHECK in `not_started` / `waiting` / `problem` / `confirmed` |
| `access_requested_at` | When the check (re-)entered the queue |
| `new_check_emailed_at` | Checker email claimed for the current request |
| `contacted_at`, `contacted_by` | "Mark contacted" |
| `problem_note`, `problem_at`, `problem_by`, `problem_emailed_at` | The current problem |
| `confirmed_at`, `confirmed_by` | |
| `reminder_sent_at` | Last reminder digest that listed the practice |
| `updated_at` | timestamptz, default `now()` |

The `facebook_page_url` and `instagram_handle` columns were retired on 15 Dec 2026, when setup stopped asking for them. The SQL file drops them with `DROP COLUMN IF EXISTS`, so it is still safe to re-apply.

### `paid_social_briefs` (one row per brief: draft or sent)

| Column | Notes |
| --- | --- |
| `id` | uuid PK |
| `practice_id` | uuid → `practices(id)` ON DELETE CASCADE. Use the *effective* practice when reading (below) |
| `route` | CHECK in `accompany` / `standalone` |
| `state` | CHECK in `not_now` / `draft` / `submitted`. The planner no longer writes `not_now` (the offer pop-up's "Not now" was removed on 12 Dec 2026) and treats an old `not_now` row as no row |
| `parent_selection_id` | uuid → `selections(id)` ON DELETE SET NULL. The accompanied campaign |
| `parent_snapshot` | jsonb `{ selection_id, campaign_id, bespoke_campaign_id, name, from_date, to_date, is_bespoke }` |
| `answers` | jsonb, default `{}`. The form answers (never `photo_consent`) |
| `selection_id` | uuid UNIQUE → `selections(id)` ON DELETE CASCADE. The paid social campaign once sent |
| `bespoke_campaign_id`, `notification_id` | Filled on send, no foreign key |
| `submission_id` | uuid UNIQUE. Makes a repeated send return the first result |
| `results` | jsonb `{ reach, frequency, engagements, page_visits, note }` |
| `results_updated_at`, `results_updated_by` | |
| `created_by`, `created_at`, `updated_by`, `updated_at`, `submitted_at` | |

Rules:
- CHECK `(state = 'submitted') = (selection_id IS NOT NULL)`.
- Unique index on `parent_selection_id` (where not null): one paid social campaign per campaign.
- Unique index on `practice_id` where `route = 'standalone' AND state = 'draft'`: one saved stand-alone draft per practice.
- **Effective practice** = `COALESCE(child selection's practice, parent selection's practice, practice_id)`, because God Mode can move a selection to another practice.
- Deleting the paid social campaign's selection deletes its row (the parent can be accompanied again). Deleting the parent only clears `parent_selection_id`: a sent paid social campaign stays, and an unsent accompany row becomes an orphan.

### `paid_social_access_events` (audit trail)

| Column | Notes |
| --- | --- |
| `id` | uuid PK |
| `practice_id` | uuid → `practices(id)` ON DELETE CASCADE; NULL only for `settings_changed` |
| `event` | CHECK in `setup_finished` / `contacted` / `problem` / `confirmed` / `settings_changed` |
| `note`, `actor`, `created_at` | `note` holds the problem note, the access answer, or the changed settings keys |

### `paid_social_excluded_campaigns` (the "not for paid social" tag)

| Column | Notes |
| --- | --- |
| `campaign_id` | uuid PK → `campaigns_catalog(id)` ON DELETE CASCADE |
| `created_by`, `created_at` | |

### Changes to existing objects

- `notification_emails_log.email_type` CHECK gains `paid_social_access_check`, `paid_social_access_problem` and `paid_social_access_reminder`. This is the only existing object the SQL file changes.
- No column is added anywhere else. A sent paid social campaign is a normal `bespoke_campaigns` + `selections` pair whose existing `source` column is set to `'paid_social'`, with the paid social answers in `bespoke_campaigns.brief.flow`.
