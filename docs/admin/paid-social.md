# Paid Social (admin)

The admin side of [Paid Social](../workflow/paid-social): checking each practice's Meta access, tracking the paid social campaigns and typing in their results, and (super admins) the switch and settings.

Page: **`/admin/paid-social`** — "Paid Social" in the admin sidebar's Main Menu, after Notifications.

::: warning Who sees the link
Super admins always see the sidebar link. Other admins see it only once the switch is on **Everyone**. (During the pilot the route itself still works for any admin who opens the URL; the Settings tab never shows for them.)
:::

The header shows the switch state (**Switched off**, **Pilot · N practices** or **On for everyone**) and the promise "Check each practice in Meta Business Suite, then confirm. Aim: within N working days." Three tabs: **Access checks**, **Campaigns & results**, and **Settings** (super admins only).

## Access checks

Every practice that has a paid social setup row is listed. Counter tiles: Waiting, Overdue, Problems, Confirmed. A segmented control switches between **Waiting (n)**, **Problems (n)** and **Confirmed (n)**. Practices whose setup row exists but who have not finished setup (possible when an admin sent a brief for them) count under Waiting and show "Not set up by the practice yet".

| Column | What it shows |
| --- | --- |
| Practice | The practice's name |
| Their answer | "Listed already" (Yes), "Says it's done" (No, with the partner tick), or "Asked for help" plus the phone or email they gave (Not sure); "Contacted &lt;date&gt;" once marked |
| First brief | The name of the practice's earliest paid social brief (a draft or a sent one) and how many have been sent; "No brief sent yet" when there is none |
| Waiting / Problem / Confirmed | Working days waiting, with a red **Overdue** badge once past the promise; or the problem note; or when access was confirmed |
| Emails | "Checker emailed &lt;time&gt;" / "Practice emailed &lt;time&gt;" (or *Not emailed*), the last reminder, and **Send again** for a waiting or problem practice |
| Actions | **Confirm** · **Problem** · **Mark contacted** |

### Actions

- **Confirm** — marks the practice's Meta access as confirmed **for good**. Its approved paid social campaigns can then read **Live** from their start date, and the setup banner disappears. Without it an approved campaign never reads Live: it reads Approved with "Can't go live until access is confirmed." (or Access needs fixing when a problem was reported), and Ended once its dates are over. Hidden once confirmed.
- **Problem** (reads **Edit problem** on a problem row, **Report problem** on a confirmed one) — opens a modal: "What is missing?", written for the practice, with quick picks (Hakim Group not listed as a partner; Facebook Page not shared; Instagram account not shared; ad account not shared or missing ad permissions). Up to 2,000 characters. Saving sets the practice to **problem** and then emails the practice's users (see [Emails](#emails)). The toast says what happened: "Emailed N people at &lt;practice&gt;", "No one at this practice could be emailed", or "The email failed — the practice has not been told". The practice sees "Access needs fixing" on the dashboard and on its paid social campaigns, and setup opens at step 2 with the note. When the practice finishes setup again, it goes back to **Waiting** and the checker is emailed again.
- **Mark contacted** — only stamps who got in touch and when (for "Asked for help" practices). Allowed while waiting, problem or not set up. It also restarts the reminder clock for that practice.
- **Send again** — always offered in the Emails column for a **waiting** practice (re-sends the checker email) or a **problem** practice (re-sends the problem email to the practice). When the email is already recorded as sent, the page asks the server to send it once more (`force`, admins only), so it also covers an email that was lost or went to the wrong inbox. The toast says how many people were emailed, that nobody could be emailed, or that it failed.

Every Confirm, Problem and Mark contacted is recorded in `paid_social_access_events` with who did it.

The checker's email links to `/admin/paid-social?psPractice=<id>`, which opens this tab with that practice first in its list and marked "From the email link". (It deliberately does not use `?practice=`, which would switch the admin's active practice.)

### Side cards

- **Cover when &lt;contact&gt; is away** — shows who new checks are emailed to. Super admins can set the **Backup checker email**, turn on **Send new checks to backup** (needs a backup email), and set **Remind after (working days)** (0 turns reminders off). Other admins see the values read-only ("Only super admins can change these").
- **What to check in Meta** — Hakim Group is a partner · Facebook Page shared · Instagram account shared · Ad account shared, with ad permissions.

## Campaigns & results

Every **sent** paid social campaign, newest first.

Counter tiles: Campaigns · **Approved, starting within 7 days** · Live · Waiting on access (campaigns in progress, or approved and not yet over, whose practice's Meta access is not confirmed; problems included) · Ended, no results. Filters: All · Starting within 7 days · Needs results.

Columns: Practice · Campaign (name, and "Alongside &lt;campaign&gt;" or "Stand-alone") · Dates · **Paid social status** (what the practice sees, from the [status table](../workflow/paid-social#statuses-the-practice-sees): the ordinary In Progress while in progress, then Awaiting approval, Approved, Live, Finished or Ended, or Access needs fixing) · Access · **Ad spend** (the total, e.g. "£150", with "31 days · about £4.84 a day" under it; sorts by the amount) · **Audience** (ages and distance, e.g. "35–55 · within 5 miles", " + towns" when towns are named as well, or "named towns or areas" when no distance was given; the interests under it) · Results ("Ended, no results yet" when a finished campaign has none).

Ad spend and Audience are read from what the practice sent (`brief.flow.data`), falling back to the stored answers. The days and the amount per day follow the campaign's dates as they are now, so they agree with the Dates column after an admin has moved the dates. A brief sent before the ad spend slider (the older staging fixtures) shows a dash under Ad spend and, under Audience, only its distance and whether it named towns. The two columns sit after Access so that Paid social status stays on screen on a laptop, as before.

Actions:
- **Add results / Edit results** — four numbers (People reached; How often they saw it, e.g. 2.4; Likes, comments, shares; Visits to your page) and an optional "Note for the practice" (up to 2,000 characters). Numbers must be 0 or more or left empty; clearing everything removes the results. The practice sees them in the campaign drawer.
- **View brief** — a drawer with the description and the full brief (the paid social sections, photos and links). Briefs sent before 12 Dec 2026 show the sections they were sent with (for example a budget tier instead of an ad spend).

::: tip Launching the ads
Nothing in the planner tells the checker to launch approved ads on their start date, because n8n closes the cards at approval. Use the **Approved, starting within 7 days** tile and filter. Launch only rows whose **Access** reads "Access confirmed": an Approved row with "Can't go live until access is confirmed." under it is still waiting for the practice's setup or for the access check, and it is counted by this tile too.
:::

## In the Plans table

On **Admin › Plans** a campaign and the paid social campaign that goes with it are shown as a pair (13 Dec 2026):

- The campaign keeps its own row. Its name is in bold with a violet **Paid social** badge beside it.
- The paid social campaign is a **child row** straight under it: its name is set in, with a violet arrow that comes down from the campaign above.
- Both rows stand out from every other row as one block: a violet tint, a violet rail down the left edge, a violet line above and below, and no line between the two (`plansTable.module.scss`).
- The pair stays together, campaign first, whichever column header is clicked.
- A paid social campaign whose campaign is not in the list (a stand-alone one, or the campaign is filtered out, for example by Source or Status) is an ordinary row.

The table is fetched a page at a time, last updated first. `get_plans` lists a paid social campaign straight after its campaign (`supabase/supabase_get_plans_paid_social_under_campaign.sql`), so the two are on the same page whatever their own last-updated times are. Where a page happens to end between the two, the paid social campaign starts the next page as an ordinary row. Counts, filters, bulk actions and the exports are unchanged.

## Settings (super admins only)

| Setting | What it does |
| --- | --- |
| **Who sees paid social** — Off / Pilot / Everyone | The switch. **Off**: no practice sees paid social and every practice-facing function refuses ("Paid social is switched off at the moment."); admin pages keep working. **Pilot**: only the practices in the **Pilot practices** list. **Everyone**: every practice. Open sessions follow within 10 minutes; the database refuses at once. |
| Pilot practices | Searchable list. A warning names any practice other than the test practices: "Practices other than Digital Test Practice have real staff who will receive emails." |
| Notice period (days) | `lead_days`, 0–365 (30 by default). Practices can't start a paid social campaign sooner than this. |
| Contact name and Contact email | Shown to practices ("email &lt;name&gt; at &lt;email&gt;", "&lt;name&gt; couldn't confirm your Meta access"); the problem email's reply-to. The contact email also receives the email about every new paid social brief (see [Emails](#emails)), so it must be one plain address ("Enter one plain email address, such as name@hakimgroup.co.uk"): a name with the address, or two addresses, is refused here and would be left out by the server. A line under the three boxes says that this address gets every new brief by email. |
| Hakim Group Meta Business ID | Shown in setup step 2 with a copy button. **Required before Everyone** (the database refuses otherwise: "Add the Hakim Group Meta Business ID before switching paid social on for everyone."). |
| Ad spend: Minimum (£), Maximum (£), Slider step (£) | `budget_min`, `budget_max`, `budget_step` (150, 1,000 and 25 by default). "Practices choose a total ad spend between these amounts. The minimum is also the amount we recommend." Whole pounds: the minimum and maximum from £1 to £100,000, the maximum not below the minimum, and the step at least £1 and not more than the gap between them (unless they are equal). The page and the database apply the same rules. The practice's slider and the guide's "from £…" follow these values; sends outside them are refused. |
| Checker email | Who is emailed when a practice finishes setup. **Seeded as the test inbox for the pilot**; set it to the real checker at launch. |

When **Everyone** is chosen the page shows a red warning ("Every practice will see paid social at once … and the old "Paid Social Media" line disappears from every picker") and a **launch checklist**: Meta Business ID set · checker email is not the test inbox · reminder job scheduled. The **Switch on for everyone** button stays disabled until the checklist is complete and "I understand every practice will see paid social at once" is ticked. Only the Meta Business ID rule is enforced by the database; the rest is a check on this page. The ad spend has no checklist line: it always has working values.

Switching back from Everyone warns that practices not in the pilot list stop seeing paid social within 10 minutes; campaigns already sent carry on through the planner as normal.

Every settings change is recorded in `paid_social_access_events` as `settings_changed`, naming the keys that changed.

## The "Paid social" switch on the catalogue

The catalogue table (`/admin/campaigns`) has a **Paid social** switch column, next to **Visible**:

- **On** (default) — practices can add paid social to this campaign.
- **Off** — the campaign is tagged **"not for paid social"** (a row in `paid_social_excluded_campaigns`). Adding it to a plan never shows the "Add paid social to this campaign" tick box, it never offers "+ Add paid social", and the database refuses to accompany it.

Bespoke campaigns cannot be tagged; they are always eligible (bespoke events never are). The column follows the same rule as the sidebar link: super admins always see it, other admins only once the switch is **Everyone**. It is also hidden if the tag list cannot be loaded (for example before the SQL is applied).

## The old "Paid Social Media" line

Some catalogue campaigns carry an old "Paid Social Media" asset line (about £5 a day). While paid social is on for a practice, that line is removed from the asset pickers it sees (catalogue add, draft submit, card), including in existing drafts. Past orders that included it stay readable. Removing the line from the catalogue data is a separate, optional clean-up after launch.

## Who can do what

| Action | Practice member | Admin | Super admin |
| --- | --- | --- | --- |
| Setup, briefs, drafts, send (when the switch covers the practice) | Own practice | Any practice | Any practice |
| Skip the practice's setup and the notice period when sending | — | Yes | Yes |
| See the sidebar link | — | Only when Everyone | Always |
| Access checks: Confirm, Problem, Mark contacted, Send again | — | Yes | Yes |
| Campaigns & results: view, add or edit results | — | Yes | Yes |
| Catalogue "Paid social" switch | — | Only when Everyone | Yes |
| Cover settings (backup, send to backup, remind after) | — | Read only | Yes |
| Settings tab: the switch, pilot list, notice, contact, Meta ID, ad spend, checker | — | — | Yes |

## Emails

All three are sent by the Express server from `HG Planner <noreply@planner.hakimgroup.io>`. `TEST_EMAIL_OVERRIDE` redirects them like every other email. Each recipient gets a row in `notification_emails_log`, so they show on the Email Health page (`/admin/email-health`). Details of the templates and routes: [Email Templates](../notifications/email-templates#paid-social-emails).

| Email | `email_type` | Sent to | When |
| --- | --- | --- | --- |
| **New access check** (`PaidSocialAccessCheckEmail`) | `paid_social_access_check` | The checker email, or the backup when "Send new checks to backup" is on and a backup is set | A practice finishes setup for the first time, or again after a problem. Reply-to: the practice's help contact when it is an email address. |
| **Access needs fixing** (`PaidSocialAccessProblemEmail`) | `paid_social_access_problem` | The practice's members with role `user`, plus the person who last finished setup if they are a member and not a global admin (de-duplicated) | An admin saves a Problem. Reply-to: the contact email. Button **Fix access** → `/dashboard?practice=<id>&paidSocialSetup=2`. |
| **Reminder digest** (`PaidSocialAccessCheckEmail`, reminder version) | `paid_social_access_reminder` | The checker email and the backup email (when set) | Weekday cron: one email listing every practice still waiting longer than "Remind after" working days since it was requested, last reminded or last contacted. |

Each email is claimed in the database before it is sent, so a double click or two colleagues finishing setup at once send one email. A failed send hands the claim back so **Send again** (or the next cron run) can retry. Nothing is sent for a practice the switch does not cover.

The admin's `inProgress` email for a new paid social campaign is the normal `AssetsSubmittedEmail` (it shows the paid social sections first). It goes to the admins who have email notifications on **and to the contact email in Settings**, so the person who runs the ads hears about every brief even with their own notifications off. The contact is added once (not twice if they already receive it), never for a God Mode resend, and `TEST_EMAIL_OVERRIDE` redirects it like every other email. Everyone is in the same "To" line, as the admins already were. If the email service refuses the send with the contact in it (a fault in the request, such as an address it will not take; not a network fault), it is sent once more to the admins alone and the contact's row in the email log reads "failed" with the reason. Practices get no email when they send a brief.

## Launch checklist

From the rollout plan. Do these in order.

1. Apply `supabase/supabase_paid_social.sql` to **staging**, run the SQL checks, click through locally against staging.
2. With the go-ahead, apply it to **production** (not around the 8am UK cron jobs). Check `select public.paid_social_admin_meta()` as a super admin inside a rolled-back transaction.
3. Then one push of client and server to `main`; afterwards fast-forward `staging` to `main`.
4. Create the reminder job on cron-job.org — see [Cron Jobs](../automation/cron-jobs#paid-social-access-reminders).

While **Pilot**, real practices see nothing, plain admins do not see the sidebar link, and access-check emails go to the test inbox. Test on production with **Digital Test Practice** only; name test briefs "TEST – …"; at most three real end-to-end sends (each creates a real Trello card, Airtable row and bell notifications, and, once the server with the contact email change is live, an email to the contact email in Settings, which is Jad's real address; so tell David, Jad and the design team first and agree who archives the cards). Clean up each test campaign: God Mode delete, then the orphaned `bespoke_campaigns` row and the `paid-social/<practiceId>/` storage objects.

**Before switching to Everyone:**

- [ ] Meta Business ID set (enforced by the database)
- [ ] Checker email set to the real checker (not the test inbox)
- [ ] David has approved the six-step brief's fields and the guide wording
- [ ] The reminder job is scheduled and a manual call returns `reminders_sent: 0`
- [ ] The first pilot brief produced a correct Trello card and Airtable row (David confirms)
- [ ] The SQL, logic, build, email and UI checks are done

Launch = a super admin sets the switch to **Everyone**. At that moment the old "Paid Social Media" line also disappears from every picker.

**Switching off / rollback:** (1) Settings → **Off** (or `UPDATE paid_social_settings SET enabled_for = 'off'`): open sessions follow within 10 minutes and every practice-facing SQL function refuses at once. (2) If the code itself misbehaves, revert the paid social commit on `main` (with the go-ahead). (3) Leave the SQL objects in place: never drop tables that hold sent briefs.
