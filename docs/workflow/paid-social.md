# Paid Social

Paid social lets a practice brief **Facebook and Instagram ads** through the planner. The paid social team (the contact named in the settings, Jad at launch) builds the ads; the practice approves them in the planner like any other artwork.

A paid social brief is saved as **its own campaign**: a bespoke campaign created by the live `create_bespoke_selection_v3`, with the paid social answers carried in its brief and description. From there it follows the normal path to the design team (n8n, Trello, Airtable, artwork, approval). Nothing on that path changes.

::: warning Behind a switch
Everything a practice sees is controlled by the switch on the admin page (**Off**, **Pilot**, **Everyone**). While it is **Pilot**, only the practices on the pilot list see any of this page; every other practice sees the planner exactly as before, and the SQL functions refuse them. See [Paid Social (admin)](../admin/paid-social).
:::

::: tip Fails closed
If any paid social query fails, or the SQL is not in the database, the planner behaves as if paid social did not exist: no tick box, no button, no banner, no error toast. Every paid social component is wrapped in an error boundary, so a fault there never breaks an add or a page. Paid social is also hidden in United View.
:::

## Two ways in

### 1. While adding a campaign (accompany)

The last step of adding a campaign has a tick box, directly above the buttons:

- **Add paid social to this campaign**
- Three sentences under it (`addTickText` in `paidSocial.logic.ts`):
  1. "Facebook and Instagram ads that run alongside this campaign, so more people near you see your practice."
  2. The facts, from Settings: "Ad spend is from £150. The ads need 30 days' notice, so they can start from &lt;earliest start&gt;." An admin reads only the ad spend sentence, because the notice does not apply to admins.
  3. What opens after submitting, which follows the same rule as the flow itself (`paidSocialFirstScreen`): "Tick this and we'll take you straight to the paid social brief once you submit." · for a practice that has not done setup, "Tick this and, once you submit, we'll take you through a quick 2-step setup and then the paid social brief." · for a practice whose access has a problem, "Tick this and, once you submit, we'll first ask you to fix your Meta access, then take you to the paid social brief."

It is unticked every time the screen opens and is never remembered between campaigns or visits. It is greyed out while the add is being sent.

| Add | Tick box? |
| --- | --- |
| A single catalogue add (`useAddCampaignWithAssets`), including one made from the Guided results drawer | Yes, in the add pop-up (`SubmitChoicesModal`), after the "Submitting goes straight to our design team…" note |
| A draft sent to the design team ("Send to Design Team", `useSubmitDraftSelection`, from the drawer or the card) | Yes, in the same pop-up |
| A bespoke campaign (`useCreateBespokeSelectionV3`) | Yes, in the bespoke campaign form, after "Additional Notes" |
| A bespoke event | No |
| Quick Populate, Guided (bulk), Copy Practice | No (they add many at once). A campaign they add as a draft shows the tick box when the draft is sent to the design team. |

It is shown only when all of these hold (`canTickAtAdd` in `paidSocial.logic.ts`, which gives the same answer `canAccompany` gives once the campaign exists):

- paid social is on for the practice and its state has loaded (so never in United View);
- the campaign is not a bespoke event (a catalogue campaign in the "Event" category still qualifies);
- a catalogue campaign is not tagged "not for paid social";
- the campaign's end date is known and has not passed and, for anyone who is not an admin, it is at least the notice period (30 days) from today.

Otherwise there is no tick box and the add screen is exactly as it was before paid social. A box that was ticked and then disappears (for example, the bespoke dates were changed so the campaign now ends inside the notice period) counts as not ticked.

**Ticked:** once the add has gone through and its window has closed, the paid social flow opens for the new campaign, the same way **+ Add paid social** starts it: a practice that has not done the [one-off setup](#the-one-off-setup) goes through it first and then carries on to the brief; a practice whose access has a problem goes back to the access step first; otherwise the brief opens at step 1. An admin goes straight to the brief, with the note that they are sending on the practice's behalf. Usually the window closes with the add's success message, so the flow follows a moment later. When the add's window stays open (busy) until the confirmation emails have gone, as the bespoke form does, the flow opens when that window closes. The add's own message, emails and refreshes happen as before and are never held up. Nothing opens if the practice was switched, United View was turned on or another paid social window opened in the meantime; if another add window was opened in the meantime, the flow waits until that one has closed too. The three add hooks call the provider's `startAfterAdd` only when the box was ticked; the tick box tells the provider while its window is open (`registerAddScreen`).

**Ticked, then closed before the brief is sent:** by then the campaign is on the plan and paid social is not, and many people do not know that it can be added later from the campaign's card. So on this path closing is never silent (13 Dec 2026):

- **The brief** shows its question in the footer whether or not anything was typed: **Paid social isn't added yet**, "&lt;campaign&gt;" is on your plan, but its paid social brief hasn't been sent. Save it to finish later, or leave it for now. Either way, you can come back to it from the campaign's card in Practice Selections. The buttons are **Keep going**, **Leave for now** and **Save and finish later**. With answers typed the text adds "and lose what you've entered"; with photos added it adds that a saved brief does not keep them; for an admin it says "the practice's plan".
- **The one-off setup**, when it comes first, swaps its steps for the same question ("… but paid social needs this quick setup and a short brief first. To come back to it, open the campaign in Practice Selections and press "Add paid social".", plus "What you've entered here won't be kept." when step 2 has answers) with **Leave for now** and **Keep going**. The X, Escape, a click outside and step 1's **Back** all lead to it. **Keep going** brings the steps back exactly as they were.
- After **Leave for now** a reminder stays on screen for 12 seconds: "Paid social isn't added to "&lt;campaign&gt;"" / "To add it later, open the campaign in Practice Selections and press "Add paid social"."
- After **Save and finish later** the message says where the saved brief is (the campaign's card then shows **Continue**, not **Add paid social**): "To finish it, open "&lt;campaign&gt;" in Practice Selections and press "Continue"." It also stays for 12 seconds on this path.

The words come from `leaveAfterAddText` in `paidSocial.logic.ts`. The provider marks the flow (`afterAdd` on the start target, set only by `startAfterAdd`) and carries the mark through the setup to the brief. Opened any other way (**+ Add paid social** on a campaign, the **Paid Social** button, **Continue** on a draft), the brief and the setup close as they always have: at once when nothing was typed, and the brief with "Close without saving?" when something was.

**Not ticked:** nothing happens. There is no follow-up question and nothing is saved. Paid social can still be added later (below).

### 2. The stand-alone button

A **Paid Social** button sits next to the **Bespoke Campaign** and **Bespoke Event** buttons (cards view, table view and calendar). It starts a stand-alone brief that is not tied to any campaign. A practice can keep one saved stand-alone draft at a time; the button resumes it.

### Which campaigns can be accompanied

The client (`canAccompany` in `client/src/paidSocial/paidSocial.logic.ts`) and the database (`paid_social_parent_check`) apply the same rules. A campaign can have paid social added when:

- it belongs to the practice and is **not a draft** (send it to the design team first);
- it is **not a bespoke event**;
- it is **not itself a paid social campaign**;
- for a catalogue campaign, it is **not tagged "not for paid social"** in the catalogue (bespoke campaigns are always eligible);
- it has **not ended**;
- for a practice user (not an admin), it ends **at least the notice period (30 days) from today**;
- it does **not already have a sent paid social campaign**. One paid social campaign per campaign.

## Adding it later, and until when

Every eligible campaign in My Plan shows a paid social line on its card, in its drawer and in the table's **Paid social** column:

| What is there | What the line shows |
| --- | --- |
| Nothing yet | **+ Add paid social** |
| A saved draft | *Paid social: Draft saved* + **Continue** and **Discard** |
| A sent paid social campaign | *Paid social:* and that campaign's own status |
| Only the notice period stands in the way | A muted note: "Paid social needs 30 days' notice — email &lt;contact&gt;" |

The database still allows a brief row in state `not_now`, left from the offer pop-up's **Not now** button, which was removed on 12 Dec 2026 (only test data has one). The planner ignores such a row everywhere: the campaign shows **+ Add paid social**, and saving or sending a brief for it works as for any other campaign.

A saved draft never gets lost. Inside the notice period the line still shows *Draft saved* with **Continue** and **Discard** above the note (a practice user who presses Continue is told why it cannot be sent yet; an admin can send it). A saved **stand-alone** draft has no campaign to sit on, so it shows at the top of the dashboard: "You have a saved paid social brief (last saved by &lt;name&gt; on &lt;date&gt;)" with **Continue** and **Discard**. When a form is resuming a draft its footer also has **Discard draft**. If a colleague saved a draft for the same campaign while your form was open, saving tells you so and offers to open theirs instead of overwriting it.

A paid social campaign that accompanies another must **start on or before that campaign's end date**, and a practice cannot start it sooner than 30 days from today. So for a practice, **+ Add paid social** disappears **30 days before the campaign ends** and is replaced by the note above. An admin can still send it for the practice until the campaign's end date.

## The one-off setup

The first time a practice starts a brief (from either route) it goes through a two-step setup. It is done **once per practice**. Admins sending on a practice's behalf may skip it (the practice is still asked to do it later). If an admin does open the setup for a practice, a note at the top says they are doing it on the practice's behalf, should only finish it when the practice has asked them to, and that the practice will not be shown the steps again.

**Step 1 · What to expect.** What paid social does (gets the practice seen by lots of local people, keeps it front of mind, builds recognition over weeks) and doesn't do (fill next week's diary, guarantee bookings, work as a one-week burst). Required tick: *"I understand paid social builds awareness, not instant bookings"*.

**Step 2 · Give us access.** "Can you see Hakim Group in your Meta Business Suite partners?" — three answers:

| Answer | What the practice must give | What it says |
| --- | --- | --- |
| **Yes** (we are listed) | Nothing more | "Great, you're all set. &lt;Contact&gt; will double-check within N working days." |
| **No** (show me how) | Follow three steps (business.facebook.com → Settings › Partners → Add; paste the Hakim Group Business ID, with a copy button, or "We'll send you the Business ID" when it is not set yet; tick the Page, Instagram and ad account and save), then tick *"I've added Hakim Group as a partner"* | — |
| **Not sure** (help me with it) | A phone number or email so the contact can get in touch | — |

All three show: "You can carry on with your brief now. Your ads can't go live until &lt;contact&gt; has confirmed access."

The step does **not** ask for the practice's Facebook Page link or Instagram handle. It did until 15 Dec 2026; they are no longer needed, so new setups and briefs no longer store them, show them or send them on. A brief sent before then keeps the "Facebook Page" line it was sent with.

**Finish setup** calls `paid_social_finish_setup`. The first time (or after a "Problem"), the practice enters the access-check queue as **waiting** and the checker is emailed (see [admin emails](../admin/paid-social#emails)). Finishing again while already waiting or confirmed only updates the answers; it never resets the check or re-emails.

N working days is the "Remind after" setting (2 by default; 2 when reminders are off). Working days are Monday to Friday in UK time.

After setup the practice carries straight on to the brief. Opening setup later (from the banner or the form's badge) shows a read-only summary while the check is waiting or confirmed.

### The dashboard banner

Above the inspiration banner on the dashboard:

- **Access needs fixing** (red): "&lt;Contact&gt; couldn't confirm your Meta access." plus the checker's note, and **Fix access** (opens setup step 2).
- **Setup not finished but a draft or sent brief exists** (blue): "Finish your paid social setup so &lt;contact&gt; can check your Meta access." and **Start setup**. (Only happens when an admin saved or sent a brief for the practice.)
- **Waiting** (orange): "Paid social setup: we're checking your Meta access. &lt;Contact&gt; will confirm by &lt;date&gt;. Your paid social ads can't go live until then." Once the date has passed: "&lt;Contact&gt; is checking your Meta access. This is taking longer than usual." Button **View setup**.
- Nothing when access is confirmed or there is nothing to say.

The problem email links to `/dashboard?practice=<id>&paidSocialSetup=2`, which opens setup at step 2 for that practice.

## The brief

Both routes use the **same six-step form** in one modal (full screen on a phone). It is titled **"Paid social for &lt;campaign&gt;"** when it was started from a campaign and **"Brief a paid social campaign"** for a stand-alone brief. At the top: **Setup complete** (or a clickable *Setup not finished*), and one of **Access confirmed**, **Access check: &lt;contact&gt; confirms within N working days** or **Access needs fixing**, and the "What is paid social?" link. Admins see a note that they are sending on the practice's behalf and that the notice period does not apply to them (they can start from today).

The steps: **1 Focus · 2 Offer and message · 3 Who and where · 4 Budget and dates · 5 Artwork and photos · 6 Check and send.**

| Step | Fields | Rules and defaults |
| --- | --- | --- |
| 1 · Focus | From a campaign only, a read-only line first: "Runs alongside **&lt;campaign&gt;** · &lt;start&gt; to &lt;end&gt;". Then "Who you are" (recommended, default) · "You, plus an offer" · "Just the offer, brand or service" | Required. The same three choices on both routes. |
| 2 · Offer and message | What's the offer? · Any terms or small print? (optional) · What's the main message? (optional) · What should people do next? (Book an appointment — default · Pop into the practice · Call the practice · Visit a web page) · Web page link | The offer is required when the focus is "You, plus an offer" or "Just the offer, brand or service". The link is required when "Visit a web page" is chosen, and any link must be a full `https://` address. |
| 3 · Who and where | **Ages**: 18–34 · 35–55 (recommended) · 55+ · Everyone over 18. How far around the practice? **Interests to lean into (optional)**: Parents · Fashion and style · Sport · Health and wellbeing · Screen-heavy work. Any towns or areas to include or avoid? (optional) | At least one age group ("Choose at least one age group."); 35–55 is chosen at the start. "Everyone over 18" clears the other three, and choosing an age band clears it. Hint: "35–55 is where we see the most long-term value. Meta finds older audiences on its own." Distance: 3, 5 (default), 10, 15 or 20 miles; can be cleared. No interests at the start. A brief must say where: with no distance and no towns or areas named, "Choose a distance, or name the towns or areas to cover." shows under the distance box. While no distance is chosen the towns box is no longer optional and reads "Which towns or areas should we cover? (and any to avoid)". |
| 4 · Budget and dates | The notice (practice users), start and end date, **Total ad spend**, and a read-out | See [Ad spend](#ad-spend) and [The 30-day notice](#the-30-day-notice). From a campaign the dates are pre-filled: start = the later of the campaign's start and the earliest allowed start; end = the campaign's end; under them, "From the campaign dates (&lt;start&gt; to &lt;end&gt;). The paid social campaign has to start before "&lt;campaign&gt;" ends." Stand-alone, the start is empty. On both: end on or after start, end within three years, and "Running up to an event? End the ads on the event day and we'll spread the budget across the days before it." |
| 5 · Artwork and photos | The artwork choice, the changes and note, the upload, links, the consent tick, "Anything to avoid?" | See [Artwork, photos and links](#artwork-photos-and-links). |
| 6 · Check and send | One card per step with a **Change** link. From a campaign, the name "Paid social – &lt;campaign&gt;" as read-only text; stand-alone, an optional **Campaign name** | The name is up to 200 characters; left empty, it becomes "Paid social – &lt;Month YYYY of the start date&gt;". |

### Moving between steps

- **Next** checks the current step before moving on; **Back** goes back. Clicking an earlier step goes straight to it.
- Clicking a **later** step checks each step from the current one up to the one before it, in order. At the first step with a problem the form stops there and shows its messages (as **Next** would); otherwise it jumps to the chosen step.
- After a **Change** link on step 6, the footer also has **Back to check and send**, which makes the same jump back to step 6. It goes away once step 6 is showing.
- **Send** takes the place of **Next** on step 6. A press on Next or Send within half a second of a step change is ignored, so a double-click or a second Enter on "Next: check and send" cannot send the brief before step 6 has been seen. After every step change, focus moves to the new step in the step bar.

### Ad spend

- "Total ad spend": "Ad spend goes to Meta as one lifetime budget, spread across your dates. It shows on your brief but isn't charged as a planner asset."
- A slider from the **minimum** to the **maximum**, in **steps**, all three set on the admin [Settings](../admin/paid-social#settings-super-admins-only) tab (£150 to £1,000 in £25 steps by default; the planner uses these when the server sends no values). The stored minimum and maximum are always used, because `paid_social_submit` checks the ad spend against them. A stored step that does not fit between them (possible only after a hand edit of the table) is shown as £25, or as the gap when that is smaller. It starts at the minimum. The value shows above it, with " · recommended" while it is the minimum; the ends read "£150 minimum" and "£1,000".
- Hint: "£150 is the minimum and what we recommend. Paid social builds awareness, so spending more rarely means more bookings." (with the current minimum).
- Under the slider, three boxes update as the answers change: **Days** (start to end, counting both), **About per day** (ad spend ÷ days, e.g. "£1.88") and **Ad spend**. Each shows "–" until there is something to show.
- Required, from the minimum to the maximum ("Choose an ad spend of at least £150." / "The most you can choose is £1,000."). `paid_social_submit` checks the range again, for admins too.
- The ad spend is never an asset line and never joins a cost total in the planner. Meta bills it.

### Artwork, photos and links

**Artwork** (option cards):

| Choice | Offered | Description |
| --- | --- | --- |
| Adapt it for social | From a campaign (recommended, default) | "Social ads with your team in them stand out more than window artwork on a phone. We'll make social versions using the campaign and your photos." |
| Use it as it is | From a campaign | "Quicker. We'll just resize it for Facebook and Instagram." |
| New artwork | Both (default stand-alone) | "Built for this campaign from your brief and photos." |
| Use our own artwork | Both | "Upload finished ads. We check the sizes and run them." |

With **Adapt** or **New**, "Anything you'd like changed? Tap any that apply" offers "Add our team photos" and "Add our practice name and town" (both on at the start) and "Change the wording or offer", plus "Anything else? (optional)".

**Upload.** JPEG, PNG or WebP; up to **25 MB** each; up to **12** files. iPhone HEIC photos are refused with a message to convert them first.

- Normally it is "Your photos", optional, with the six tips from the guide: your real team, smiling · natural light, no flash · tidy, uncluttered space · some upright, some wide · ask before showing patients · send a few to choose from.
- With **Use our own artwork** it is "Your artwork": "Upload your finished artwork" and "Feed 1080×1350 and story 1080×1920. JPEG, PNG or WebP, up to 25 MB each, at most 12 files". The tips are hidden and at least one file is required ("Add at least one file of your finished artwork.").
- Files are uploaded only when the brief is sent, to the existing public bucket `bespoke-brief-files` under `paid-social/<practiceId>/<uuid>-<name>`. The database refuses file links outside that practice's folder.

**Links** (directly under the upload): "Links to videos or anything else (optional)", "If you have videos or other material for us, paste a link here, for example a WeTransfer, Google Drive or YouTube link." It starts with one empty box; **Add another link** adds more, up to 5, and each has a remove button. Each filled link must be a full `https://` address of up to 500 characters ("Each link must be a full web address starting with https://"); while that message shows, the boxes it is about are marked. Empty boxes are ignored.

**Consent.** When there is at least one file **or** one link, the tick **"Everyone shown in these photos, files or links has agreed to appear in our adverts"** is required ("Please confirm that everyone shown has agreed to appear in adverts."). It is cleared whenever the files or the links change. The sender's name and the time are recorded in the brief ("&lt;name&gt; confirmed on &lt;date&gt; that everyone shown in the photos, files and links has agreed to appear in adverts").

**Anything to avoid? (optional)** comes last: one line, up to 500 characters, e.g. "we don't use the word 'free'".

## Save and finish later

**Save and finish later** (in the form's footer, and in the "Close without saving?" / "Paid social isn't added yet" prompt) saves the **answers only** as a draft (`paid_social_save_brief`, state `draft`), links included. **Photos and artwork files are never saved in a draft**; the practice adds them again when they come back to send. The consent tick is never saved either.

- The notice period does not apply to saving: a draft can be saved for a campaign that is already inside the 30 days (it cannot be sent by a practice until the dates allow it).
- A saved stand-alone brief shows a notice on the dashboard. A saved brief that goes with a campaign has no dashboard notice: it is continued from that campaign's card in Practice Selections ("Paid social: Draft saved", **Continue**, **Discard**), so its "Paid social brief saved" message says so: "To finish it, open "&lt;campaign&gt;" in Practice Selections and press "Continue"."
- A draft is shared by everyone in the practice. Resuming it shows "Last saved by &lt;name&gt;". If a colleague changed or removed it meanwhile, saving is refused: "A colleague changed this draft. Close it and open it again to see their changes."
- A draft saved by the older form (before 12 Dec 2026) still opens: answers that no longer exist (the budget tier, the free-text "Who would you like to reach?") are dropped, new questions start at their defaults, the retired focus "Your practice, plus &lt;campaign&gt;" becomes "Who you are" and "Just the &lt;campaign&gt; offer" becomes "Just the offer, brand or service", and an artwork choice the route doesn't offer becomes the route's default. Sent briefs are shown from the text stored with them, so older ones still read as they were sent.

## The 30-day notice

The notice period is `lead_days` in the settings (30 by default). It is enforced in the form and again in `paid_social_submit`: unless the sender is an admin, the start date must be at least that many days from today (UK date). The refusal reads "Paid social needs 30 days' notice. Email &lt;contact email&gt; if you need it sooner."

In the form, step 4 shows practice users a notice above the dates: **"Earliest start: &lt;Fri 8 Jan 2027&gt;"** with a "30-day lead time" badge, then "We need 30 days to design, approve and set up your ads, so earlier dates are greyed out." When a contact email is set it adds "Need it sooner? Email &lt;contact&gt; before you send this brief:" with the address as a mail link and a **Copy** button. Admins see their on-behalf note instead.

**Exempt:** admins and super admins. They can send for a practice with any start date from today, and can add paid social to a campaign until its end date. The brief records `sent_by_admin` and `under_lead_time` so the paid social team can see it.

## What is created on send

**Send paid social brief** does, in order: checks the answers; re-reads the paid social state (so a brief a colleague has just sent is not sent twice); uploads the files; builds the submission; calls `paid_social_submit`. The function, in one transaction:

1. Checks the caller, the switch, the notice period, the setup (practice users must have finished it) and, for accompany, the campaign rules and that the paid social starts on or before the campaign ends. It also checks the brief's `flow.data`:
   - `total_budget_gbp` must be a number from the settings' minimum to maximum, for admins too ("The ad spend must be between £150 and £1,000.");
   - `links`, when present, must be a list of up to 5 full `https://` addresses of up to 500 characters each ("One of the links is not a full web address starting with https://");
   - with at least one file or link, `photo_consent` must be `true` ("Please confirm that everyone shown has agreed to appear in adverts.").
2. Calls `create_bespoke_selection_v3` with:
   - the name and description below;
   - dates from the brief;
   - one unpriced deliverable line, **"Paid social ads (Facebook & Instagram)"** (group "Paid Social", quantity 1), so the designers' card is not empty. The ad spend is **never** an asset line and never joins a cost total;
   - the checked links as `p_reference_links`, so they also show wherever a bespoke campaign's reference links show;
   - for accompany: the accompanied campaign's chosen creative (otherwise v3 applies its default brand creative) and its objectives and topics;
   - the brief, with an extra `flow` block (below).
3. Marks the new rows for the planner: `selections.source = 'paid_social'`, `bespoke_campaigns.source = 'paid_social'`, and the in-app notification's title and message become "Paid social campaign added" / "Practice sent a paid social brief."
4. Writes the `paid_social_briefs` row as `submitted`, linked to the new selection.

Any failure undoes everything. Each attempt carries a `submission_id`, so pressing Send again after a network error returns the first result instead of creating a second campaign.

After a successful send (and not a replay) the client sends the normal admin `inProgress` email (`AssetsSubmittedEmail`) and queues the practice's onboarding email if needed. For a paid social brief the server adds one more recipient to that email: the **contact email** from Settings (the person who runs the ads), whatever that person's own notification setting, and only once if they already receive it as an admin. If that send is refused, it is sent again to the admins alone, so the contact's address can never cost them their email. There is **no actor email** and **no `bespokeAdded` notification** (both say "bespoke"). The practice sees the **Paid social brief sent** screen with the four next steps (access check, "We build your ads", "You approve the artwork", "Your ads go live"), and **Track it in My Plan** / **Back to my plan**.

### How it reaches Trello unchanged

The n8n webhook fires `AFTER INSERT` on `notifications`, so n8n receives the `inProgress` notification exactly as `create_bespoke_selection_v3` inserts it: the same title ("Bespoke campaign added"), category, creative label and payload keys as any bespoke campaign. The changes in step 3 happen after that insert and are for the planner only. The paid social content reaches the card through the fields the existing mapping already reads: the **name**, the **description**, the **brief** (with one extra nested key, `flow`) and the single asset line. The brief's links also arrive as the payload's `reference_links` (a list of strings, `[]` when there are none). Today's bespoke campaign and event forms always send `[]` there, so a paid social brief with links is now the only path that fills it: check on the first pilot card where n8n puts reference links (they are also in the description as `Link N:` lines, so they may show twice).

### The brief's `flow` block

```jsonc
"flow": {
  "type": "paid_social", "version": 1, "label": "Paid social",
  "route": "accompany",            // or "standalone"; set by the server
  "submission_id": "<uuid>",       // set by the server
  "parent_selection_id": "<uuid>", // null for stand-alone; set by the server
  "parent": { "selection_id": "…", "campaign_id": "…", "bespoke_campaign_id": null,
              "name": "Black Friday", "from_date": "…", "to_date": "…", "is_bespoke": false },
  "sections": [ { "title": "Campaign", "items": [ { "label": "Dates", "value": "…" } ] } ],
  "data": { "focus": "who_you_are", "budget_type": "lifetime", "total_budget_gbp": 150,
            "days": 80, "daily_budget_gbp": 1.88, "artwork": "adapt", "ages": ["35-55"],
            "interests": [], "links": [], "photo_count": 3, "photo_consent": true,
            "photo_consent_by": "…", "lead_days": 30, "under_lead_time": false,
            "sent_by_admin": false, "…": "…" }
}
```

`data` holds the raw answers for machines: `focus`, `budget_type` (always `"lifetime"`), `total_budget_gbp`, `days`, `daily_budget_gbp` (two decimals), `artwork`, `artwork_changes`, `artwork_note`, `avoid`, `offer`, `offer_terms`, `message`, `cta`, `link`, `ages` and `interests` (the values, e.g. `"35-55"`, `"health_wellbeing"`), `radius_miles`, `area_notes`, `photo_count`, `links` (filled links only), `photo_consent`, `photo_consent_by`, `photo_consent_at`, `lead_days`, `under_lead_time` and `sent_by_admin`. Briefs sent before 12 Dec 2026 have `budget_tier`, `budget_label`, `budget_amount` and `audience` instead of the ad spend, ages, interests, links and avoid keys.

`sections` holds plain strings, in the same groups on both routes; unanswered questions are left out:

| Section | Items |
| --- | --- |
| Campaign | Runs alongside (from a campaign), Dates, Budget, Focus |
| Offer and message | Offer, Offer terms, Main message, Call to action, Link |
| Who and where | Ages, Area, Interests, Towns or areas |
| Artwork | Approach, Changes asked for, Anything else, Avoid |
| Photos and links | Photos (or Artwork files), Link 1 … Link n, Consent |
| Practice | Practice, Postcode, Website |

A brief sent before 15 Dec 2026 may also have a "Facebook Page" item under Practice and a `Facebook Page: <url>` line in its description: the planner shows a stored brief as it was sent.

The budget reads the same everywhere: "£150 over 80 days (about £1.88 a day), lifetime budget billed by Meta" ("1 day" for one day).

The brief also carries the usual file keys (`imagery_files` holds the photos or artwork files) and fills `purpose`, plus `audience_notes` ("Ages: …. Area: within N miles of the practice. Interests: …. Towns or areas: ….") and `offers_cta` on both routes (a part gets a closing full stop only when the practice's own words do not already end the sentence, so nothing is doubled), `look_and_feel` (the artwork line, changes and note) and `what_to_avoid` when they have something in them, so the card is not empty.

The artwork choice is sent as an instruction for the designers, not as the practice's button label (`artworkInstruction`): `Adapt the "<campaign>" artwork for social` · `Use the "<campaign>" artwork as it is (resize only)` · `New artwork for this campaign` · `The practice's own finished artwork (we check the sizes only)`. That line is the **Approach** item, the start of `look_and_feel` and the `Artwork:` line of the description. With no campaign name it says "the campaign artwork", and a name longer than 80 characters is shortened in this line (the full name is in "Runs alongside"). `flow.data.artwork` still carries the code (`adapt`, `as_is`, `new`, `own`), and the form's check step still shows the practice's own label. The planner's brief view (`BespokeBriefView`, through `BriefFlowBlock`) shows the sections and the photos under the title "Paid social brief" and skips the narrative block, so nothing is shown twice. The admin review modal hides the estimated-cost card, labels the creative "Campaign artwork" for accompany briefs and hides it for stand-alone ones. The admin `inProgress` email shows the sections first.

### The description

Plain English that reads well on its own (Trello card, campaign card, drawer). It starts with `Paid social campaign to run alongside "<campaign>".` or `Stand-alone paid social campaign.`, then a blank line, then one line per answer: `Dates`, `Ad spend` (the budget line above), `Focus`, `Offer`, `Offer terms`, `Message`, `Call to action`, `Link`, `Who and where` ("Ages: 35–55; within 5 miles of the practice; Interests: Parents, Sport; &lt;towns or areas&gt;"), `Artwork` (the designers' line for the choice, then ". Changes: …" and ". Note: …"), `Avoid`, `Photos` ("3 uploaded" or "None attached", then who gave consent; `Artwork files` with "Use our own artwork"), then `Practice: <name>, <postcode>, <website>`, one `Photo N: <url>` line per file and one `Link N: <url>` line per link. Long answers are shortened so it stays under 8,000 characters; the photo and link lines are never shortened.

## Statuses the practice sees

The planner status (`selections.status`) is never changed by paid social. For a paid social campaign the label shown is worked out by `derivePaidSocialStatus` from the brief's state, the planner status, the practice's access status and the dates (UK date). The first matching row wins:

::: info In progress means In Progress (12 Dec 2026)
A paid social campaign that is in progress shows the planner's own **In Progress** badge, like every other campaign, unless the practice's Meta access has a problem: then it reads **Access needs fixing** (row 2). The earlier "Waiting on access" and "With &lt;contact&gt;" labels were removed at the product owner's request. Where the access check stands is still shown by the dashboard notice and the sent screen, and to HQ by the **Access** column and the "Waiting on access" counter on the admin page.
:::

| # | Situation | Label | Colour | Hint |
| --- | --- | --- | --- | --- |
| 1 | Draft saved | Draft saved | gray | Finish and send it when you're ready. |
| 2 | `inProgress`, access problem | Access needs fixing | red | &lt;Contact&gt; couldn't confirm your Meta access. |
| 3 | `inProgress`, anything else (access not checked yet, or confirmed) | the planner's own **In Progress** | normal status colour | none |
| 4 | `awaitingApproval` | Awaiting approval | normal status colour | Your ads are ready to check. |
| 5 | `confirmed` / `live` / `completed`, access problem, not yet ended | Access needs fixing | red | Approved. Can't go live until access is fixed. |
| 6 | … access not confirmed, not yet ended | Approved | teal | Can't go live until access is confirmed. |
| 7 | … access not confirmed, end date passed | Ended | gray | Access was never confirmed, so these ads did not run. |
| 8 | … access confirmed, before the start date | Approved | teal | Starts &lt;d MMM&gt; |
| 9 | … access confirmed, between start and end | Live | green | Running until &lt;d MMM&gt; |
| 10 | … access confirmed, end date passed | Finished | gray | "Results are in" when results exist |

Any other planner status (`onPlan`, `requested`, `draft`, unknown) shows the normal status, and so does row 3 (`derivePaidSocialStatus` returns nothing for it). Because rows 8–10 use the dates, a paid social campaign that n8n marks `completed` straight after approval still reads Approved / Live / Finished correctly. An approved campaign whose access is not confirmed never reads Live (row 6). On the campaign it accompanies, the "Paid social:" line shows the same status in a small badge. That line finds the paid social campaign among every loaded row, so it keeps showing the status when a filter (a category, a date range) hides the paid social campaign itself.

Where the labels appear: campaign cards (with a small "Paid social" badge and "↳ for &lt;campaign&gt;" on an accompany campaign), the campaign drawer, the table's Status cell and the **Campaign Status Dashboard** in the notifications centre (which also gains its own **Paid social** column with the same add / continue / discard line, shown only while paid social is on). In My Plan's Selected tab and on the Status Dashboard, an accompany paid social campaign sits directly under the campaign it accompanies (with a "↳ " prefix on the dashboard). The admin Plans table and its Source filter label these rows "Paid social". On that table a campaign and its paid social campaign are drawn as one block that stands out, the paid social campaign as a child row under its campaign (see [In the Plans table](../admin/paid-social#in-the-plans-table)).

## When the accompanied campaign is removed

- A **sent** paid social campaign **stays**. It is its own campaign with its own dates, status and approval. Its link to the parent is cleared, it is listed as its own row, and its card then reads "Was alongside &lt;original campaign&gt;" (the admin page shows "Alongside &lt;name&gt;").
- An **unsent draft** for that campaign becomes an orphan. The dashboard shows "Paid social draft for "&lt;name&gt;" — The campaign this draft was for was removed." with **Discard draft**. It can no longer be sent.
- Removing the **paid social campaign itself** deletes its brief row, so the original campaign can have paid social added again.

## Results

There is no Meta connection. After a campaign has run, an admin types the results in on the admin page (**Campaigns & results** → **Add results**): people reached, how often they saw it, likes / comments / shares, visits to the page, and an optional note for the practice. The practice sees them in that campaign's drawer, under the brief; before then it reads "Results will appear here when the campaign has run." A finished campaign with results shows the hint "Results are in".

## The guide and FAQs

The "What is paid social?" link at the top of the brief form opens a side panel with the guide: what it is, what it does and doesn't do, the approach, what the results show, photo tips and four questions. The cost answer reads "You choose a total ad spend, from £150. It goes to Meta as one lifetime budget, spread across your dates." (with the current minimum). Three of the answers (cost, how soon, seeing the ads first) are placeholder wording awaiting the PO's approval. The FAQ page gains three paid social questions, shown only when paid social is on for the practice.

## Database and code

- Tables: `paid_social_settings`, `paid_social_setup`, `paid_social_briefs`, `paid_social_access_events`, `paid_social_excluded_campaigns` — see [Schema](../database/schema#paid-social).
- Functions: `paid_social_*` — see [RPC Functions](../database/rpc-functions#paid-social).
- SQL file: `supabase/supabase_paid_social.sql` (safe to re-apply; staging first, then production).
- Client: `client/src/paidSocial/` (models, logic, API, hooks, `PaidSocialProvider`, components, including the add tick box that `SubmitChoicesModal` and the bespoke campaign form show); admin page in `client/src/pages/admin/adminPages/paidSocial/`; the generic flow block in `client/src/components/assets/BriefFlowBlock.tsx`.

## Known gaps

- **No Meta API.** Results are typed in. Nothing in the planner tells the checker to launch approved ads on their start date (n8n closes the cards at approval); the **Approved, starting within 7 days** tile on the admin Campaigns tab is the only aid.
- **No confirmation email to the practice** on send. The Sent screen and My Plan are the confirmation.
- **Drafts do not keep photos or artwork files** (they do keep links). iPhone HEIC photos are not accepted (JPEG, PNG and WebP only).
- **Links are checked only for their form** (a full `https://` address). The planner cannot tell whether a WeTransfer link has expired or a Google Drive file is shared.
- **`paid_social_submit` checks only `flow.data`.** The ad spend, links and consent are checked there, but the description and `flow.sections` (the text the Trello card and the brief view show) are stored as the client wrote them and are not compared with `flow.data`. A practice user who calls the function by hand could send a description that says something else. The same was already true of the `Photo N:` lines.
- **The planner cannot see n8n failing.** A brief n8n drops just sits at "In Progress".
- **The status uses the access as it is now, not as it was while the campaign ran.** An approved campaign whose dates passed before the access was confirmed reads "Ended"; if the access is confirmed afterwards the same campaign reads "Finished" (and HQ's "Needs results" filter lists it), although its ads never ran.
- The bespoke **event** form's separate "Social Media / Paid" tick (about £150) and landing-page copy quoting a £150 minimum are untouched.
- The **calendar** opens the locked Edit drawer for any in-progress campaign, paid social included (existing behaviour).
- **Placeholders:** the Meta Business ID, the setup screen recording and three guide answers.
- **Bank holidays count as working days** in the access-check promise and reminders.
- **The checker is given the practice's name, not a link to its Page.** Since 15 Dec 2026 setup no longer asks for the Facebook Page link or the Instagram handle (the product owner's decision: they are not needed from the practice). The checker's email and the Access checks list show the practice's name, its answer and, for "Not sure", the contact it gave; the checker finds the practice in Meta Business Suite by its name.
- The **Status Dashboard** can split a child row from its parent across a page boundary.
- **With no Meta Business ID set**, setup step 2 "No" cannot give the practice the ID to paste (it tells them to choose "Not sure" so the contact sends it). Set the Business ID in Settings before the pilot is used by real practices; the database already refuses **Everyone** without it.
- **Photos uploaded before a failed send stay in storage** under `paid-social/<practiceId>/` (practice users cannot delete storage objects). A retry reuses them.
- **In United View, or while the paid social state has not loaded**, the "Access needs fixing" hint on the Status Dashboard names "the team" rather than the contact.
