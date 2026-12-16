// Paid social: pure functions (see docs/workflow/paid-social.md; since the
// 12 Dec 2026 round: one six-step brief for both routes, total ad spend,
// ages, interests, artwork on both routes, links and "anything to avoid").
//
// No React, no Supabase, and no hidden clock: every function that needs
// "today" or "now" takes it as a parameter with a default. The only runtime
// import is date-fns and every local import is `import type`, so this file
// also runs under plain Node (node --experimental-strip-types) for checks.

import { addDays, addYears, differenceInCalendarDays, format, isValid } from "date-fns";
import type { BespokeBrief, BriefFlow } from "@/models/bespokeBrief.models";
import type { Campaign } from "@/models/campaign.models";
import type {
	PaidSocialAccessAnswer,
	PaidSocialAccessStatus,
	PaidSocialAddCandidate,
	PaidSocialAge,
	PaidSocialAnswers,
	PaidSocialArtwork,
	PaidSocialArtworkChange,
	PaidSocialBriefState,
	PaidSocialCta,
	PaidSocialDisplayStatus,
	PaidSocialFocus,
	PaidSocialInterest,
	PaidSocialParentRef,
	PaidSocialParentSnapshot,
	PaidSocialRoute,
	PaidSocialSetup,
	PaidSocialState,
} from "./paidSocial.models";

// ─── Constants ────────────────────────────────────────────────────────────

export const PAID_SOCIAL_SOURCE = "paid_social";
/** The old £5-a-day line on catalogue campaigns, retired by this feature. */
export const OLD_PAID_SOCIAL_ASSET_NAME = "Paid Social Media";

export const PAID_SOCIAL_MAX_PHOTOS = 12;
export const PAID_SOCIAL_MAX_PHOTO_BYTES = 25 * 1024 * 1024;
/** Same list the server checks; HEIC is not accepted by the bucket. */
export const PAID_SOCIAL_PHOTO_TYPES: readonly string[] = ["image/jpeg", "image/png", "image/webp"];
export const PAID_SOCIAL_NAME_MAX = 200;
export const PAID_SOCIAL_DESCRIPTION_MAX = 8000;
/** The SQL rejects an end date further out than this. */
export const PAID_SOCIAL_MAX_YEARS_AHEAD = 3;
/** Links to videos or other material: at most this many, each at most PAID_SOCIAL_LINK_MAX characters. */
export const PAID_SOCIAL_MAX_LINKS = 5;
export const PAID_SOCIAL_LINK_MAX = 500;
/** "Anything to avoid?" is one line of at most this many characters. */
export const PAID_SOCIAL_AVOID_MAX = 500;

/** Mirrors statusColors[awaitingApproval] in shared.const.ts (not imported: this file stays pure). */
const AWAITING_APPROVAL_COLOR = "#8e44ad";

// ─── Option lists and labels ──────────────────────────────────────────────

export interface PaidSocialOption<V extends string | number> {
	value: V;
	label: string;
	description?: string;
	hint?: string;
	recommended?: boolean;
}

/** The same three focus choices on both routes. */
export const FOCUS_OPTIONS: PaidSocialOption<PaidSocialFocus>[] = [
	{
		value: "who_you_are",
		label: "Who you are",
		description: "Your team, your care and your practice.",
		hint: "Best for most practices. People remember who you are.",
		recommended: true,
	},
	{
		value: "you_plus_offer",
		label: "You, plus an offer",
		description: "Your practice first, tied in with something running in store.",
		hint: "Good when you have a strong offer on for a month.",
	},
	{
		value: "offer_only",
		label: "Just the offer, brand or service",
		description: "One offer, frame brand or service on its own.",
		hint: "Fine if you already post regularly, or want to match another campaign.",
	},
];

export function focusLabel(focus: PaidSocialFocus | null | undefined): string {
	return FOCUS_OPTIONS.find((o) => o.value === focus)?.label ?? "";
}

/** Every artwork choice; artworkOptions(route) gives the ones a route offers. */
export const ARTWORK_OPTIONS: PaidSocialOption<PaidSocialArtwork>[] = [
	{
		value: "adapt",
		label: "Adapt it for social",
		description:
			"Social ads with your team in them stand out more than window artwork on a phone. We'll make social versions using the campaign and your photos.",
		recommended: true,
	},
	{
		value: "as_is",
		label: "Use it as it is",
		description: "Quicker. We'll just resize it for Facebook and Instagram.",
	},
	{
		value: "new",
		label: "New artwork",
		description: "Built for this campaign from your brief and photos.",
	},
	{
		value: "own",
		label: "Use our own artwork",
		description: "Upload finished ads. We check the sizes and run them.",
	},
];

/** Alongside a campaign: adapt, as is, new, own. Stand-alone (no campaign artwork): new, own. */
export function artworkOptions(route: PaidSocialRoute): PaidSocialOption<PaidSocialArtwork>[] {
	if (route === "accompany") return ARTWORK_OPTIONS;
	return ARTWORK_OPTIONS.filter((o) => o.value === "new" || o.value === "own");
}

/** The pre-selected artwork choice: "adapt" alongside a campaign, "new" stand-alone. */
export function defaultArtwork(route: PaidSocialRoute): PaidSocialArtwork {
	return route === "accompany" ? "adapt" : "new";
}

function artworkOffered(route: PaidSocialRoute, v: unknown): v is PaidSocialArtwork {
	return artworkOptions(route).some((o) => o.value === v);
}

/** The "Anything you'd like changed?" chips and the note are asked only when we make the artwork. */
export function artworkAsksChanges(artwork: PaidSocialArtwork | null | undefined): boolean {
	return artwork === "adapt" || artwork === "new";
}

export const AGE_OPTIONS: PaidSocialOption<PaidSocialAge>[] = [
	{ value: "18-34", label: "18–34" },
	{ value: "35-55", label: "35–55", recommended: true },
	{ value: "55+", label: "55+" },
	{ value: "all", label: "Everyone over 18" },
];

export const INTEREST_OPTIONS: PaidSocialOption<PaidSocialInterest>[] = [
	{ value: "parents", label: "Parents" },
	{ value: "fashion_style", label: "Fashion and style" },
	{ value: "sport", label: "Sport" },
	{ value: "health_wellbeing", label: "Health and wellbeing" },
	{ value: "screen_work", label: "Screen-heavy work" },
];

export const ARTWORK_CHANGE_OPTIONS: PaidSocialOption<PaidSocialArtworkChange>[] = [
	{ value: "team_photos", label: "Add our team photos" },
	{ value: "practice_name_town", label: "Add our practice name and town" },
	{ value: "wording_or_offer", label: "Change the wording or offer" },
];

export const CTA_OPTIONS: PaidSocialOption<PaidSocialCta>[] = [
	{ value: "book", label: "Book an appointment" },
	{ value: "visit", label: "Pop into the practice" },
	{ value: "call", label: "Call the practice" },
	{ value: "website", label: "Visit a web page" },
];

export const RADIUS_OPTIONS: PaidSocialOption<number>[] = [3, 5, 10, 15, 20].map((v) => ({
	value: v,
	label: `${v} miles`,
}));

/** The three answers to "Can you see Hakim Group in your Meta Business Suite partners?". */
export const ACCESS_ANSWER_OPTIONS: PaidSocialOption<PaidSocialAccessAnswer>[] = [
	{ value: "yes", label: "Yes", description: "We are listed" },
	{ value: "no", label: "No", description: "Show me how" },
	{ value: "not_sure", label: "Not sure", description: "Help me with it" },
];

/** How the checker's queue reads each answer ("Their answer" column). */
export const ACCESS_ANSWER_LABELS: Record<PaidSocialAccessAnswer, string> = {
	yes: "Listed already",
	no: "Says it's done",
	not_sure: "Asked for help",
};

export const ACCESS_STATUS_LABELS: Record<PaidSocialAccessStatus, string> = {
	not_started: "Not set up yet",
	waiting: "Waiting on access check",
	problem: "Access needs fixing",
	confirmed: "Access confirmed",
};

export function artworkLabel(v: PaidSocialArtwork | null | undefined): string {
	return ARTWORK_OPTIONS.find((o) => o.value === v)?.label ?? "";
}

/** The longest campaign name the artwork line carries in full. */
const ARTWORK_LINE_NAME_MAX = 80;

/**
 * The artwork choice as an instruction for whoever makes the ads. The
 * choices' own labels ("Use our own artwork") are written for the practice
 * and stay on the form; this is the line that is sent on (the Approach
 * item, the look-and-feel text and the description).
 */
export function artworkInstruction(
	artwork: PaidSocialArtwork | null | undefined,
	campaignName?: string | null,
): string {
	// The full name is already in the brief ("Runs alongside"); a very long one is shortened here.
	const campaign = clip(typeof campaignName === "string" ? campaignName.trim() : "", ARTWORK_LINE_NAME_MAX);
	const theArtwork = campaign ? `the "${campaign}" artwork` : "the campaign artwork";
	switch (artwork) {
		case "adapt":
			return `Adapt ${theArtwork} for social`;
		case "as_is":
			return `Use ${theArtwork} as it is (resize only)`;
		case "new":
			return "New artwork for this campaign";
		case "own":
			return "The practice's own finished artwork (we check the sizes only)";
		default:
			return "";
	}
}

export function artworkChangeLabel(v: PaidSocialArtworkChange): string {
	return ARTWORK_CHANGE_OPTIONS.find((o) => o.value === v)?.label ?? "";
}

export function ctaLabel(v: PaidSocialCta | null | undefined): string {
	return CTA_OPTIONS.find((o) => o.value === v)?.label ?? "";
}

/** A distance that is sent on: a number above 0. */
function hasDistance(miles: unknown): miles is number {
	return typeof miles === "number" && miles > 0;
}

export function radiusLabel(miles: number | null | undefined): string {
	return hasDistance(miles) ? `Within ${miles} miles of the practice` : "";
}

/** The values of `raw` that are options, once each, in the options' order. */
function pickValues<V extends string>(options: PaidSocialOption<V>[], raw: unknown): V[] {
	const list: unknown[] = Array.isArray(raw) ? raw : [];
	return options.map((o) => o.value).filter((v) => list.includes(v));
}

/** Known age values only; "Everyone over 18" alone when it is there. */
export function cleanAges(raw: unknown): PaidSocialAge[] {
	const ages = pickValues(AGE_OPTIONS, raw);
	return ages.includes("all") ? ["all"] : ages;
}

export function cleanInterests(raw: unknown): PaidSocialInterest[] {
	return pickValues(INTEREST_OPTIONS, raw);
}

/**
 * The ages after a chip change (`next` is the chip group's new value):
 * choosing "Everyone over 18" clears the bands, choosing a band clears
 * "Everyone over 18". Unchoosing leaves the rest as they are.
 */
export function applyAgeChoice(previous: unknown, next: unknown): PaidSocialAge[] {
	const before = pickValues(AGE_OPTIONS, previous);
	const after = pickValues(AGE_OPTIONS, next);
	const added = after.filter((v) => !before.includes(v));
	if (added.includes("all")) return ["all"];
	if (added.length) return after.filter((v) => v !== "all");
	return cleanAges(after);
}

export function ageLabel(v: PaidSocialAge | null | undefined): string {
	return AGE_OPTIONS.find((o) => o.value === v)?.label ?? "";
}

export function interestLabel(v: PaidSocialInterest | null | undefined): string {
	return INTEREST_OPTIONS.find((o) => o.value === v)?.label ?? "";
}

/** "18–34, 35–55" (known values only, in the options' order). */
export function agesText(ages: unknown): string {
	return cleanAges(ages).map(ageLabel).join(", ");
}

/** "Parents, Sport" (known values only, in the options' order). */
export function interestsText(interests: unknown): string {
	return cleanInterests(interests).map(interestLabel).join(", ");
}

/** The filled links, trimmed; empty rows and anything that is not a string are left out. */
export function cleanLinks(raw: unknown): string[] {
	return (Array.isArray(raw) ? raw : []).map(text).filter(Boolean);
}

/** The same filled links, in the same order (empty rows and spaces around a link don't count). */
export function sameLinks(a: unknown, b: unknown): boolean {
	const x = cleanLinks(a);
	const y = cleanLinks(b);
	return x.length === y.length && x.every((l, i) => l === y[i]);
}

// ─── Dates (all comparisons on yyyy-MM-dd keys, local calendar days) ──────

const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})/;

/** Any date-ish value → "yyyy-MM-dd", or null. Strings keep their calendar day (no timezone shift). */
export function toDateKey(v: string | Date | null | undefined): string | null {
	if (!v) return null;
	if (v instanceof Date) return isValid(v) ? format(v, "yyyy-MM-dd") : null;
	const m = DATE_KEY_RE.exec(String(v));
	if (!m) return null;
	const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
	return isValid(d) ? format(d, "yyyy-MM-dd") : null;
}

/** "yyyy-MM-dd" (or a Date) → local-midnight Date, or null. */
export function parseDateKey(v: string | Date | null | undefined): Date | null {
	const key = toDateKey(v);
	if (!key) return null;
	const m = DATE_KEY_RE.exec(key);
	return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function addDaysToKey(key: string, days: number): string {
	return format(addDays(parseDateKey(key), days), "yyyy-MM-dd");
}

/**
 * Today's key. An explicit `today` wins; otherwise the server's London date
 * from the state (so the client agrees with the SQL checks); otherwise the
 * device clock.
 */
export function todayKeyOf(
	state?: { today?: string | null } | null,
	today?: Date | null,
): string {
	if (today) return toDateKey(today) ?? format(new Date(), "yyyy-MM-dd");
	return toDateKey(state?.today) ?? format(new Date(), "yyyy-MM-dd");
}

function shortDate(key: string | null): string {
	const d = parseDateKey(key);
	return d ? format(d, "d MMM") : "";
}

function longDate(key: string | null): string {
	const d = parseDateKey(key);
	return d ? format(d, "d MMM yyyy") : "";
}

/** The earliest start a user may pick: today for admins, else today + lead days. */
export function minStartDate(leadDays: number, isAdmin: boolean, today: Date = new Date()): Date {
	const base = parseDateKey(today) ?? new Date();
	if (isAdmin) return base;
	return addDays(base, Math.max(0, Math.floor(Number(leadDays) || 0)));
}

function minStartKey(state: PaidSocialState, today?: Date): string {
	const todayKey = todayKeyOf(state, today);
	if (state?.is_admin) return todayKey;
	return addDaysToKey(todayKey, Math.max(0, Math.floor(Number(state?.settings?.lead_days) || 0)));
}

/** The notice above the dates on step 4 (practice users; admins see the on-behalf alert instead). */
export interface PaidSocialLeadTimeNotice {
	/** today + lead days, "yyyy-MM-dd": the practice's earliest start. */
	earliestStart: string;
	/** "Fri 8 Jan 2027" */
	earliestStartLabel: string;
	leadDays: number;
	/** "Earliest start: Fri 8 Jan 2027" */
	title: string;
	/** "30-day lead time" */
	badge: string;
	/** "We need 30 days to design, approve and set up your ads, so earlier dates are greyed out." */
	text: string;
	/** The contact's name, or "the paid social team". */
	contactName: string;
	/** null when no contact email is set: then the "Need it sooner?" line is not shown. */
	contactEmail: string | null;
	/** "Need it sooner? Email Jad before you send this brief:" (followed by the address), or null. */
	soonerText: string | null;
}

/** Everything the step 4 notice shows, from the practice's notice period (never the admin exemption). */
export function leadTimeNotice(
	state: Pick<PaidSocialState, "today" | "settings"> | null | undefined,
	today?: Date,
): PaidSocialLeadTimeNotice {
	const settings = state?.settings;
	const leadDays = Math.max(0, Math.floor(Number(settings?.lead_days) || 0));
	const earliestStart = addDaysToKey(todayKeyOf(state, today), leadDays);
	const earliestStartLabel = format(parseDateKey(earliestStart), "EEE d MMM yyyy");
	const contactName = text(settings?.contact_name) || "the paid social team";
	const contactEmail = text(settings?.contact_email) || null;
	return {
		earliestStart,
		earliestStartLabel,
		leadDays,
		title: `Earliest start: ${earliestStartLabel}`,
		badge: `${leadDays}-day lead time`,
		text: `We need ${leadDays} day${leadDays === 1 ? "" : "s"} to design, approve and set up your ads, so earlier dates are greyed out.`,
		contactName,
		contactEmail,
		soonerText: contactEmail ? `Need it sooner? Email ${contactName} before you send this brief:` : null,
	};
}

// ─── Starting paid social ─────────────────────────────────────────────────

/** What opens first when someone starts paid social for a practice. */
export type PaidSocialFirstScreen = "brief" | "setup" | "fix_access";

/**
 * The rule PaidSocialProvider follows when paid social is started: admins
 * go straight to the brief (they may send for a practice without doing its
 * setup); a practice that has not finished setup gets it first, unless its
 * access is already confirmed; a practice whose access has a problem goes
 * back to the access step.
 */
export function paidSocialFirstScreen(
	state: { is_admin?: boolean; setup?: Pick<PaidSocialSetup, "setup_completed_at" | "access_status"> | null } | null | undefined,
): PaidSocialFirstScreen {
	if (state?.is_admin) return "brief";
	const s = state?.setup;
	if (!s?.setup_completed_at && s?.access_status !== "confirmed") return "setup";
	if (s?.access_status === "problem") return "fix_access";
	return "brief";
}

/** The three sentences under "Add paid social to this campaign" in the add screens. */
export interface PaidSocialAddTickText {
	/** What paid social is. */
	about: string;
	/** The minimum ad spend and, for a practice user, the notice period with the earliest start. */
	facts: string;
	/** What happens after submitting: setup first, the access step first, or straight to the brief. */
	next: string;
}

export function addTickText(
	state: Pick<PaidSocialState, "is_admin" | "today" | "settings" | "setup"> | null | undefined,
	today?: Date,
): PaidSocialAddTickText {
	const facts = [`Ad spend is from ${formatPounds(budgetLimits(state?.settings).min)}.`];
	// Admins are not held to the notice period, so it is not quoted to them.
	const notice = leadTimeNotice(state, today);
	if (!state?.is_admin && notice.leadDays > 0) {
		facts.push(
			`The ads need ${notice.leadDays} day${notice.leadDays === 1 ? "'s" : "s'"} notice, so they can start from ${notice.earliestStartLabel}.`,
		);
	}
	const first = paidSocialFirstScreen(state);
	return {
		about: "Facebook and Instagram ads that run alongside this campaign, so more people near you see your practice.",
		facts: facts.join(" "),
		next:
			first === "setup"
				? "Tick this and, once you submit, we'll take you through a quick 2-step setup and then the paid social brief."
				: first === "fix_access"
					? "Tick this and, once you submit, we'll first ask you to fix your Meta access, then take you to the paid social brief."
					: "Tick this and we'll take you straight to the paid social brief once you submit.",
	};
}

// ─── Leaving before the brief is sent, straight after an add ──────────────

/**
 * Someone ticked "Add paid social to this campaign", the campaign was added
 * and paid social opened, and now they are closing it before the brief is
 * sent. That must never happen silently: the campaign is on the plan
 * WITHOUT paid social, and many people do not know that it can be added
 * later from the campaign's card.
 */
export interface PaidSocialLeaveText {
	title: string;
	text: string;
	/** Stay in paid social. */
	stay: string;
	/** Close it without saving. */
	leave: string;
	/** The reminder shown once they have left. */
	reminderTitle: string;
	reminderText: string;
}

/** Where paid social can be added to a campaign that is already on the plan. */
const ADD_LATER_HOW = 'open the campaign in Practice Selections and press "Add paid social"';

export function leaveAfterAddText(
	campaignName: string | null | undefined,
	at: "brief" | "setup",
	opts?: {
		/** The brief: photos were added (a saved brief does not keep them). */
		photos?: boolean;
		/** Answers were entered (leaving loses them). */
		typed?: boolean;
		/** An admin doing it for a practice: the plan is the practice's, not theirs. */
		admin?: boolean;
	},
): PaidSocialLeaveText {
	const name = clip(text(campaignName), ARTWORK_LINE_NAME_MAX);
	const campaign = name ? `"${name}"` : opts?.admin ? "The campaign" : "Your campaign";
	const plan = opts?.admin ? "the practice's plan" : "your plan";
	return {
		title: "Paid social isn't added yet",
		text:
			at === "setup"
				? `${campaign} is on ${plan}, but paid social needs this quick setup and a short brief first.${
						opts?.typed ? " What you've entered here won't be kept." : ""
					} To come back to it, ${ADD_LATER_HOW}.`
				: // The brief can be saved or left, and the campaign's card then shows a
					// different button for each ("Continue" / "Add paid social"): the
					// question names the card, and the message after each choice the button.
					`${campaign} is on ${plan}, but its paid social brief hasn't been sent. Save it to finish later${
						opts?.photos ? " (photos aren't kept, so you'll add them again when you come back)" : ""
					}, or leave it for now${
						opts?.typed ? " and lose what you've entered" : ""
					}. Either way, you can come back to it from the campaign's card in Practice Selections.`,
		stay: "Keep going",
		leave: "Leave for now",
		reminderTitle: name ? `Paid social isn't added to "${name}"` : "Paid social isn't added yet",
		reminderText: `To add it later, ${ADD_LATER_HOW}.`,
	};
}

/** Said after "Save and finish later" on a brief that goes with a campaign: where the saved brief is. */
export function savedBriefPointer(campaignName: string | null | undefined): string {
	const name = clip(text(campaignName), ARTWORK_LINE_NAME_MAX);
	return `To finish it, open ${name ? `"${name}"` : "the campaign"} in Practice Selections and press "Continue".`;
}

/** How long the reminder stays on screen after leaving (the usual toast is gone in about four seconds). */
export const PAID_SOCIAL_LEAVE_REMINDER_MS = 12000;
/** One reminder at a time: a second press of "Leave for now" replaces it. */
export const PAID_SOCIAL_LEAVE_REMINDER_ID = "paid-social-leave-reminder";

// ─── Ad spend (one lifetime budget billed by Meta) ────────────────────────

export interface PaidSocialBudgetLimits {
	min: number;
	max: number;
	step: number;
}

/** Used when the server sends no limits (an older database) or a minimum and maximum that break the rules. */
export const PAID_SOCIAL_BUDGET_DEFAULTS: Readonly<PaidSocialBudgetLimits> = { min: 150, max: 1000, step: 25 };
/** The database refuses a minimum or maximum above this. */
export const PAID_SOCIAL_BUDGET_CAP = 100000;

function isWhole(v: unknown): v is number {
	return typeof v === "number" && Number.isInteger(v);
}

function isAmount(v: unknown): v is number {
	return typeof v === "number" && Number.isFinite(v);
}

/**
 * The database's rules for the three settings: whole pounds, minimum 1 to
 * the cap, maximum from the minimum to the cap, step at least 1 and not
 * above maximum − minimum (unless they are equal).
 */
export function isValidBudgetLimits(limits: { min: unknown; max: unknown; step: unknown }): boolean {
	const { min, max, step } = limits;
	if (!isWhole(min) || !isWhole(max) || !isWhole(step)) return false;
	if (min < 1 || min > PAID_SOCIAL_BUDGET_CAP) return false;
	if (max < min || max > PAID_SOCIAL_BUDGET_CAP) return false;
	return step >= 1 && (max === min || step <= max - min);
}

/**
 * The slider's limits from the settings. A missing or non-whole value takes
 * its fall-back (150 / 1000 / 25). If the minimum and maximum then break
 * the rules, all three fall back. Otherwise they are kept, because
 * paid_social_submit checks the ad spend against the stored minimum and
 * maximum. A step that does not fit between them (the table allows one)
 * becomes the default step, or the gap when that is smaller.
 */
export function budgetLimits(
	settings: { budget_min?: unknown; budget_max?: unknown; budget_step?: unknown } | null | undefined,
): PaidSocialBudgetLimits {
	const d = PAID_SOCIAL_BUDGET_DEFAULTS;
	const min = isWhole(settings?.budget_min) ? settings.budget_min : d.min;
	const max = isWhole(settings?.budget_max) ? settings.budget_max : d.max;
	if (!isValidBudgetLimits({ min, max, step: 1 })) return { ...d };
	const step = isWhole(settings?.budget_step) ? settings.budget_step : d.step;
	if (isValidBudgetLimits({ min, max, step })) return { min, max, step };
	return { min, max, step: isValidBudgetLimits({ min, max, step: d.step }) ? d.step : max - min };
}

/** Days from start to end, counting both; null until both are valid dates and the end is not before the start. */
export function budgetDays(
	from: string | Date | null | undefined,
	to: string | Date | null | undefined,
): number | null {
	const start = parseDateKey(from);
	const end = parseDateKey(to);
	if (!start || !end) return null;
	const days = differenceInCalendarDays(end, start) + 1;
	return days >= 1 ? days : null;
}

/** Total ÷ days in pounds, to the penny; null without a total or without days. */
export function dailyBudget(total: unknown, days: number | null | undefined): number | null {
	if (!isAmount(total) || !isWhole(days) || days < 1) return null;
	return Math.round((total * 100) / days) / 100;
}

/** "£1,000" (no decimals when whole, else two); with `pence` always two ("£1.88"). "" for a non-number. */
export function formatPounds(amount: unknown, opts?: { pence?: boolean }): string {
	if (!isAmount(amount)) return "";
	const decimals = opts?.pence || !Number.isInteger(amount) ? 2 : 0;
	return `£${amount.toLocaleString("en-GB", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`;
}

/**
 * "£150 over 80 days (about £1.88 a day)" ("1 day" for one), as the check
 * step shows it. Just "£150" until there are days; "" without a total.
 */
export function budgetSummary(total: unknown, days: number | null | undefined): string {
	const totalText = formatPounds(total);
	if (!totalText) return "";
	const daily = dailyBudget(total, days);
	if (daily === null) return totalText;
	return `${totalText} over ${days} day${days === 1 ? "" : "s"} (about ${formatPounds(daily, { pence: true })} a day)`;
}

/** The one budget line sent everywhere: "£150 over 80 days (about £1.88 a day), lifetime budget billed by Meta". */
export function budgetLine(total: unknown, days: number | null | undefined): string {
	const summary = budgetSummary(total, days);
	return summary ? `${summary}, lifetime budget billed by Meta` : "";
}

/** The three read-out boxes under the slider; "–" until there is something to show. */
export interface PaidSocialBudgetReadout {
	days: string;
	perDay: string;
	total: string;
}

export function budgetReadout(
	total: unknown,
	from: string | Date | null | undefined,
	to: string | Date | null | undefined,
): PaidSocialBudgetReadout {
	const days = budgetDays(from, to);
	const daily = dailyBudget(total, days);
	return {
		days: days === null ? "–" : String(days),
		perDay: daily === null ? "–" : formatPounds(daily, { pence: true }),
		total: formatPounds(total) || "–",
	};
}

// ─── The admin list ───────────────────────────────────────────────────────

/** The "Ad spend" and "Audience" cells of the admin Campaigns tab for one sent brief. */
export interface PaidSocialAdminSummary {
	/** The total ad spend in pounds; null for a brief sent before the ad spend slider. */
	total: number | null;
	/** "£150", or "" without a total. */
	spend: string;
	/** "31 days · about £4.84 a day", or "". */
	spendDetail: string;
	/** "35–55 · within 5 miles" (" + towns" when towns are named as well; "named towns or areas" when no distance was given), or "". */
	audience: string;
	/** "Parents, Sport", or "". */
	audienceDetail: string;
}

/**
 * Read from what was sent (brief.flow.data), falling back to the stored
 * answers. The days and the daily amount follow the campaign's dates as
 * they are NOW (an admin can move them after sending), so the cell agrees
 * with the Dates column. A brief sent before 12 Dec 2026 has no total (its
 * Ad spend is empty) and no ages (its Audience shows only its distance and
 * whether it named towns).
 */
export function adminBriefSummary(
	row: { brief?: unknown; answers?: unknown; from_date?: string | null; to_date?: string | null } | null | undefined,
): PaidSocialAdminSummary {
	const rawData = flowOf(row?.brief)?.data;
	const data = (rawData && typeof rawData === "object" ? rawData : {}) as Record<string, unknown>;
	const answers = (row?.answers && typeof row.answers === "object" ? row.answers : {}) as Record<string, unknown>;

	const total = isAmount(data.total_budget_gbp) ? data.total_budget_gbp : isAmount(answers.total_budget) ? answers.total_budget : null;
	const sentDays = isWhole(data.days) && data.days >= 1 ? data.days : null;
	const days = budgetDays(row?.from_date, row?.to_date) ?? sentDays;
	const daily = dailyBudget(total, days);
	const spendDetail =
		total !== null && days
			? `${days} day${days === 1 ? "" : "s"}` + (daily !== null ? ` · about ${formatPounds(daily, { pence: true })} a day` : "")
			: "";

	const ages = agesText(Array.isArray(data.ages) ? data.ages : answers.ages);
	const miles = hasDistance(data.radius_miles) ? data.radius_miles : hasDistance(answers.radius_miles) ? answers.radius_miles : null;
	const towns = text(data.area_notes) || text(answers.area_notes);
	const where = miles !== null ? `within ${miles} miles${towns ? " + towns" : ""}` : towns ? "named towns or areas" : "";

	return {
		total,
		spend: total !== null ? formatPounds(total) : "",
		spendDetail,
		audience: [ages, where].filter(Boolean).join(" · "),
		audienceDetail: interestsText(Array.isArray(data.interests) ? data.interests : answers.interests),
	};
}

// ─── Rows ─────────────────────────────────────────────────────────────────

function text(v: unknown): string {
	return typeof v === "string" ? v.trim() : "";
}

function flowOf(brief: unknown): Record<string, unknown> | null {
	if (!brief || typeof brief !== "object") return null;
	const flow = (brief as { flow?: unknown }).flow;
	return flow && typeof flow === "object" ? (flow as Record<string, unknown>) : null;
}

/** True for a paid social campaign row (planner source, or defensively its brief's flow type). */
export function isPaidSocialRow(
	row: { source?: string | null; brief?: unknown } | null | undefined,
): boolean {
	if (!row) return false;
	if (row.source === PAID_SOCIAL_SOURCE) return true;
	return flowOf(row.brief)?.type === PAID_SOCIAL_SOURCE;
}

/** The selection a paid social row accompanies, read from its brief (null for stand-alone). */
export function paidSocialParentIdOf(
	row: { source?: string | null; brief?: unknown } | null | undefined,
): string | null {
	if (!isPaidSocialRow(row)) return null;
	const id = flowOf(row.brief)?.parent_selection_id;
	return typeof id === "string" && id ? id : null;
}

export function parentRefFromCampaign(c: Campaign): PaidSocialParentRef | null {
	if (!c?.selection_id || !text(c.name)) return null;
	const from = toDateKey(c.selection_from_date);
	const to = toDateKey(c.selection_to_date);
	if (!from || !to) return null;
	const isBespoke = !!c.is_bespoke;
	return {
		selectionId: c.selection_id,
		name: c.name.trim(),
		from,
		to,
		isBespoke,
		// The SQL only refuses bespoke EVENTS; catalogue rows are never events here.
		isEvent: isBespoke && (!!c.is_event || c.category === "Event"),
		status: c.status ?? null,
		source: c.source ?? null,
		campaignId: isBespoke ? null : (c.id ?? null),
		bespokeCampaignId: c.bespoke_campaign_id ?? (isBespoke ? (c.id ?? null) : null),
	};
}

/** What the SQL stores as `parent_snapshot` (the server rebuilds it; this is for the client copy). */
export function snapshotFromParentRef(ref: PaidSocialParentRef): PaidSocialParentSnapshot {
	return {
		selection_id: ref.selectionId,
		campaign_id: ref.campaignId ?? null,
		bespoke_campaign_id: ref.bespokeCampaignId ?? null,
		name: ref.name,
		from_date: toDateKey(ref.from) ?? ref.from,
		to_date: toDateKey(ref.to) ?? ref.to,
		is_bespoke: !!ref.isBespoke,
	};
}

export type PaidSocialAccompanyReason = "not_eligible" | "excluded" | "ended" | "lead_time" | "already";

/**
 * Mirrors paid_social_parent_check: not a draft, not a bespoke event, not
 * itself paid social, catalogue campaign not excluded, end date not passed,
 * and (non-admins) end date at least lead_days away. "already" when a
 * submitted paid social campaign exists for it. Reasons are checked in that
 * order, except "already" comes before the date reasons so a campaign that
 * has its paid social never shows a lead-time note.
 */
export function canAccompany(
	parent: PaidSocialParentRef,
	state: PaidSocialState,
	today?: Date,
): { ok: boolean; reason?: PaidSocialAccompanyReason } {
	if (!parent?.selectionId || !state) return { ok: false, reason: "not_eligible" };
	if (parent.status === "draft") return { ok: false, reason: "not_eligible" };
	if (parent.isBespoke && parent.isEvent) return { ok: false, reason: "not_eligible" };
	const briefs = state.briefs ?? [];
	if (
		parent.source === PAID_SOCIAL_SOURCE ||
		briefs.some((b) => b.selection_id && b.selection_id === parent.selectionId)
	) {
		return { ok: false, reason: "not_eligible" };
	}
	if (
		!parent.isBespoke &&
		parent.campaignId &&
		(state.excluded_campaign_ids ?? []).includes(parent.campaignId)
	) {
		return { ok: false, reason: "excluded" };
	}
	if (briefs.some((b) => b.parent_selection_id === parent.selectionId && b.state === "submitted")) {
		return { ok: false, reason: "already" };
	}
	const toKey = toDateKey(parent.to);
	if (!toKey) return { ok: false, reason: "not_eligible" };
	const todayKey = todayKeyOf(state, today);
	if (toKey < todayKey) return { ok: false, reason: "ended" };
	if (!state.is_admin) {
		const lead = Math.max(0, Math.floor(Number(state.settings?.lead_days) || 0));
		if (toKey < addDaysToKey(todayKey, lead)) return { ok: false, reason: "lead_time" };
	}
	return { ok: true };
}

/**
 * Whether the "Add paid social to this campaign" tick box may show while a
 * campaign is being added. The same answer canAccompany gives for the new
 * selection once it exists (sent to the design team, so never a draft,
 * never itself paid social and with no paid social yet): not a bespoke
 * event, a catalogue campaign not tagged "not for paid social", and an end
 * date that has not passed and, for anyone who is not an admin, is at
 * least lead_days away.
 */
export function canTickAtAdd(
	candidate: PaidSocialAddCandidate | null | undefined,
	state: PaidSocialState | null | undefined,
	today?: Date,
): boolean {
	if (!candidate || !state) return false;
	if (candidate.isBespoke && candidate.isEvent) return false;
	if (
		!candidate.isBespoke &&
		candidate.campaignId &&
		(state.excluded_campaign_ids ?? []).includes(candidate.campaignId)
	) {
		return false;
	}
	const toKey = toDateKey(candidate.to);
	if (!toKey) return false;
	const todayKey = todayKeyOf(state, today);
	if (toKey < todayKey) return false;
	if (state.is_admin) return true;
	const lead = Math.max(0, Math.floor(Number(state.settings?.lead_days) || 0));
	return toKey >= addDaysToKey(todayKey, lead);
}

// ─── Answers ──────────────────────────────────────────────────────────────

/**
 * A fresh form. Both routes ask every question. Alongside a campaign the
 * dates come from it (start = the later of its start and the earliest
 * allowed start; end = its end) and the artwork starts on "adapt";
 * stand-alone the dates start empty and the artwork on "new".
 */
export function defaultAnswers(
	route: PaidSocialRoute,
	parent: PaidSocialParentRef | null,
	state: PaidSocialState,
	today?: Date,
): PaidSocialAnswers {
	let from: string | null = null;
	let to: string | null = null;
	if (route === "accompany") {
		const minKey = state ? minStartKey(state, today) : todayKeyOf(null, today);
		const parentFrom = toDateKey(parent?.from);
		from = parentFrom ? (parentFrom > minKey ? parentFrom : minKey) : null;
		to = toDateKey(parent?.to);
	}
	return {
		name: "",
		from,
		to,
		total_budget: budgetLimits(state?.settings).min,
		focus: "who_you_are",
		offer: "",
		offer_terms: "",
		message: "",
		cta: "book",
		link: "",
		ages: ["35-55"],
		radius_miles: 5,
		interests: [],
		area_notes: "",
		artwork: defaultArtwork(route),
		artwork_changes: ["team_photos", "practice_name_town"],
		artwork_note: "",
		links: [],
		avoid: "",
		photo_consent: false,
	};
}

const DRAFT_TEXT_KEYS = [
	"name",
	"artwork_note",
	"offer",
	"offer_terms",
	"message",
	"link",
	"area_notes",
	"avoid",
] as const;

/**
 * A saved draft's answers made safe for the form on `route`. Every answer
 * starts from `defaults` (defaultAnswers for the same route) and takes the
 * saved value only when it has the expected shape, so retired keys
 * (budget_tier, audience) and unknown keys are dropped and missing keys
 * keep their defaults. The retired focus "practice_plus_campaign" becomes
 * "who_you_are" and "campaign_only" becomes "offer_only"; an artwork the
 * route does not offer becomes the route's default; a saved ad spend is
 * kept inside the current limits; only filled links are kept. Consent is
 * never resumed.
 */
export function normaliseDraftAnswers(
	route: PaidSocialRoute,
	raw: unknown,
	defaults: PaidSocialAnswers,
	settings: { budget_min?: unknown; budget_max?: unknown; budget_step?: unknown } | null | undefined,
): PaidSocialAnswers {
	const out: PaidSocialAnswers = { ...defaults, photo_consent: false };
	if (!artworkOffered(route, out.artwork)) out.artwork = defaultArtwork(route);
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
	const r = raw as Record<string, unknown>;

	for (const k of DRAFT_TEXT_KEYS) if (typeof r[k] === "string") out[k] = r[k];
	for (const k of ["from", "to"] as const) {
		const key = typeof r[k] === "string" ? toDateKey(r[k]) : null;
		if (key) out[k] = key;
	}
	if (isAmount(r.total_budget)) {
		const { min, max } = budgetLimits(settings);
		out.total_budget = Math.min(max, Math.max(min, r.total_budget));
	}
	const focus =
		r.focus === "practice_plus_campaign" ? "who_you_are" : r.focus === "campaign_only" ? "offer_only" : r.focus;
	if (FOCUS_OPTIONS.some((o) => o.value === focus)) out.focus = focus as PaidSocialFocus;
	if (artworkOffered(route, r.artwork)) out.artwork = r.artwork;
	if (Array.isArray(r.artwork_changes)) out.artwork_changes = pickValues(ARTWORK_CHANGE_OPTIONS, r.artwork_changes);
	if (r.cta === null || CTA_OPTIONS.some((o) => o.value === r.cta)) out.cta = r.cta as PaidSocialCta | null;
	if (r.radius_miles === null || isAmount(r.radius_miles)) out.radius_miles = r.radius_miles as number | null;
	if (Array.isArray(r.ages)) out.ages = cleanAges(r.ages);
	if (Array.isArray(r.interests)) out.interests = cleanInterests(r.interests);
	if (Array.isArray(r.links)) out.links = cleanLinks(r.links);
	return out;
}

export interface PaidSocialValidationContext {
	state: PaidSocialState;
	parent: PaidSocialParentRef | null;
	/** Files attached on step 5 (photos, or the finished artwork for "own"). */
	photoCount: number;
	today?: Date;
}

const HTTPS_RE = /^https:\/\/[^\s/]+\.[^\s]+$/i;

/**
 * A link step 5 accepts: a full https:// address of at most 500 characters.
 * Pass it trimmed (as cleanLinks gives it); paid_social_submit applies the
 * same rule to the links it is sent.
 */
export function isAcceptedLink(link: unknown): boolean {
	return typeof link === "string" && link.length <= PAID_SOCIAL_LINK_MAX && HTTPS_RE.test(link);
}

/**
 * field → message for every rule that fails; `{}` means valid. The same
 * rules on both routes, listed in step order (stepOfField maps a field to
 * its step), so the first message belongs to the earliest step.
 */
export function validateAnswers(
	route: PaidSocialRoute,
	answers: PaidSocialAnswers,
	ctx: PaidSocialValidationContext,
): Record<string, string> {
	const errors: Record<string, string> = {};
	const a = answers ?? {};
	const state = ctx?.state;
	const settings = state?.settings;
	const accompany = route === "accompany";

	// 1 · Focus (and, alongside a campaign, the campaign itself)
	if (accompany && !ctx?.parent) {
		errors.parent = "Choose the campaign this paid social runs alongside.";
	}
	if (!FOCUS_OPTIONS.some((o) => o.value === a.focus)) {
		errors.focus = "Choose what the ads should focus on.";
	}

	// 2 · Offer and message
	if ((a.focus === "you_plus_offer" || a.focus === "offer_only") && !text(a.offer)) {
		errors.offer = "Tell us about the offer.";
	}
	const link = text(a.link);
	if (a.cta === "website" && !link) {
		errors.link = "Add the web address people should go to.";
	} else if (link && !HTTPS_RE.test(link)) {
		errors.link = "The link must be a full web address starting with https://";
	}

	// 3 · Who and where
	if (!cleanAges(a.ages).length) {
		errors.ages = "Choose at least one age group.";
	}
	// A distance (the same test buildSubmission uses for the one it sends) or
	// named towns: one of the two, or the brief says nothing about where.
	if (!hasDistance(a.radius_miles) && !text(a.area_notes)) {
		errors.area = "Choose a distance, or name the towns or areas to cover.";
	}

	// 4 · Budget and dates
	const fromKey = toDateKey(a.from);
	const toKey = toDateKey(a.to);
	const todayKey = todayKeyOf(state, ctx?.today);
	if (!fromKey) errors.from = "Choose a start date.";
	if (!toKey) errors.to = "Choose an end date.";
	if (fromKey && toKey && toKey < fromKey) {
		errors.to = "The end date must be on or after the start date.";
	}
	if (fromKey && state) {
		const minKey = minStartKey(state, ctx?.today);
		if (fromKey < minKey) {
			if (state.is_admin) {
				errors.from = "The start date can't be in the past.";
			} else {
				const lead = settings?.lead_days ?? 30;
				const who = text(settings?.contact_name) || "the paid social team";
				const email = text(settings?.contact_email);
				errors.from =
					`Paid social needs ${lead} days' notice, so the earliest start is ${longDate(minKey)}.` +
					(email ? ` If you need it sooner, email ${who} at ${email}.` : "");
			}
		}
	}
	if (toKey && !errors.to) {
		const maxKey = format(addYears(parseDateKey(todayKey), PAID_SOCIAL_MAX_YEARS_AHEAD), "yyyy-MM-dd");
		if (toKey > maxKey) errors.to = "The end date must be within three years.";
	}
	if (accompany && ctx?.parent) {
		const parentTo = toDateKey(ctx.parent.to);
		if (fromKey && parentTo && fromKey > parentTo && !errors.from) {
			errors.from = `The paid social campaign has to start before "${ctx.parent.name}" ends.`;
		}
	}
	const { min, max } = budgetLimits(settings);
	if (!isAmount(a.total_budget) || a.total_budget < min) {
		errors.total_budget = `Choose an ad spend of at least ${formatPounds(min)}.`;
	} else if (a.total_budget > max) {
		errors.total_budget = `The most you can choose is ${formatPounds(max)}.`;
	}

	// 5 · Artwork and photos
	if (!artworkOffered(route, a.artwork)) {
		errors.artwork = "Choose what we should do for the artwork.";
	}
	const photoCount = Math.max(0, Number(ctx?.photoCount) || 0);
	if (photoCount > PAID_SOCIAL_MAX_PHOTOS) {
		errors.photos = `You can add up to ${PAID_SOCIAL_MAX_PHOTOS} photos.`;
	} else if (a.artwork === "own" && photoCount === 0) {
		errors.photos = "Add at least one file of your finished artwork.";
	}
	const links = cleanLinks(a.links);
	if (links.some((l) => !isAcceptedLink(l))) {
		errors.links = "Each link must be a full web address starting with https://";
	} else if (links.length > PAID_SOCIAL_MAX_LINKS) {
		errors.links = `You can add up to ${PAID_SOCIAL_MAX_LINKS} links.`;
	}
	if ((photoCount > 0 || links.length > 0) && a.photo_consent !== true) {
		errors.photo_consent = "Please confirm that everyone shown has agreed to appear in adverts.";
	}
	if (text(a.avoid).length > PAID_SOCIAL_AVOID_MAX) {
		errors.avoid = `Keep this to ${PAID_SOCIAL_AVOID_MAX} characters or fewer.`;
	}

	// 6 · Check and send (the name is asked on a stand-alone brief only)
	if (!accompany && text(a.name).length > PAID_SOCIAL_NAME_MAX) {
		errors.name = `Keep the name to ${PAID_SOCIAL_NAME_MAX} characters or fewer.`;
	}

	return errors;
}

/** Which validation fields each of steps 1 to 5 owns, on both routes (step 6 checks everything). */
export const PAID_SOCIAL_STEP_FIELDS: Record<1 | 2 | 3 | 4 | 5, string[]> = {
	1: ["parent", "focus"],
	2: ["offer", "link"],
	3: ["ages", "area"],
	4: ["from", "to", "total_budget"],
	5: ["artwork", "photos", "links", "photo_consent", "avoid"],
};

/** The step that shows a validation field's message (6 for the name); null for an unknown field. */
export function stepOfField(field: string): 1 | 2 | 3 | 4 | 5 | 6 | null {
	if (field === "name") return 6;
	for (const step of [1, 2, 3, 4, 5] as const) {
		if (PAID_SOCIAL_STEP_FIELDS[step].includes(field)) return step;
	}
	return null;
}

/** validateAnswers narrowed to one step (step 6 = the whole form). */
export function validateStep(
	step: 1 | 2 | 3 | 4 | 5 | 6,
	route: PaidSocialRoute,
	answers: PaidSocialAnswers,
	ctx: PaidSocialValidationContext,
): Record<string, string> {
	const all = validateAnswers(route, answers, ctx);
	if (step === 6) return all;
	const fields = PAID_SOCIAL_STEP_FIELDS[step] ?? [];
	const out: Record<string, string> = {};
	for (const f of fields) if (all[f]) out[f] = all[f];
	return out;
}

/**
 * A move forward from `current` to `target` (Next, a later step, "Back to
 * check and send"): every step from `current` up to the one before `target`
 * is checked in order. The first with a problem is returned with its
 * messages, so the form stops there; null means it may jump.
 */
export function forwardJumpStop(
	current: 1 | 2 | 3 | 4 | 5 | 6,
	target: 1 | 2 | 3 | 4 | 5 | 6,
	route: PaidSocialRoute,
	answers: PaidSocialAnswers,
	ctx: PaidSocialValidationContext,
): { step: 1 | 2 | 3 | 4 | 5; errors: Record<string, string> } | null {
	for (const step of [1, 2, 3, 4, 5] as const) {
		if (step < current || step >= target) continue;
		const errors = validateStep(step, route, answers, ctx);
		if (Object.keys(errors).length) return { step, errors };
	}
	return null;
}

// ─── Submission (docs: "What is created on send") ────────────────────────

export interface PaidSocialSubmissionInput {
	route: PaidSocialRoute;
	parent: PaidSocialParentSnapshot | null;
	answers: PaidSocialAnswers;
	state: PaidSocialState;
	photos: { name: string; url: string }[];
	submissionId: string;
	submitterName: string;
	now?: Date;
}

export interface PaidSocialSubmission {
	name: string;
	description: string;
	from: string;
	to: string;
	brief: BespokeBrief;
	answers: PaidSocialAnswers;
}

type Section = { title: string; items: { label: string; value: string }[] };

/** Per-answer length limits tried in turn so the description stays under 8000 characters. */
const DESCRIPTION_VALUE_STEPS = [600, 300, 120, 60];

function clip(v: string, max: number): string {
	if (v.length <= max) return v;
	// Never leave half of a two-part character (an emoji) at the cut.
	const cut = v.slice(0, max - 1).replace(/[\uD800-\uDBFF]$/, "");
	return `${cut.trimEnd()}…`;
}

/** True when the text already ends a sentence (. ! ? …). */
function endsSentence(v: string): boolean {
	return /[.!?…]$/.test(v);
}

/** The text with a full stop at the end, unless it already ends a sentence. */
function sentence(v: string): string {
	return endsSentence(v) ? v : `${v}.`;
}

function section(title: string, pairs: [string, string][]): Section | null {
	const items = pairs
		.filter(([, value]) => !!value)
		.map(([label, value]) => ({ label, value }));
	return items.length ? { title, items } : null;
}

/**
 * Builds the name, description and brief as docs/workflow/paid-social.md
 * ("What is created on send") describes, with the 12 Dec 2026 contents: the same
 * sections on both routes, the ad spend as one budget line, links after
 * the photos.
 */
export function buildSubmission(input: PaidSocialSubmissionInput): PaidSocialSubmission {
	const { route, parent, state, submissionId } = input;
	const now = input.now ?? new Date();
	const accompany = route === "accompany";
	if (accompany && !parent) {
		throw new Error("A paid social campaign for a campaign needs that campaign.");
	}

	const { photo_consent: _consent, ...answersToStore } = input.answers ?? {};
	const a = input.answers ?? {};
	const settings = state?.settings;
	const practice = state?.practice;
	const submitter = text(input.submitterName) || "The person who sent this brief";
	const photos = (input.photos ?? [])
		.filter((p) => p && typeof p.url === "string" && p.url)
		.map((p) => ({ name: String(p.name ?? ""), url: p.url }));
	const links = cleanLinks(a.links);

	const from = toDateKey(a.from) ?? "";
	const to = toDateKey(a.to) ?? "";
	const parentName = accompany ? text(parent?.name) : "";

	// Answers as plain text.
	const datesText = from && to ? `${longDate(from)} to ${longDate(to)}` : longDate(from || to);
	const total = isAmount(a.total_budget) ? a.total_budget : null;
	const days = budgetDays(from, to);
	const daily = dailyBudget(total, days);
	const budgetText = budgetLine(total, days);
	const focus = FOCUS_OPTIONS.some((o) => o.value === a.focus) ? (a.focus as PaidSocialFocus) : null;
	const focusText = focusLabel(focus);

	const artwork = artworkOffered(route, a.artwork) ? a.artwork : null;
	const ownArtwork = artwork === "own";
	const asksChanges = artworkAsksChanges(artwork);
	// Written for the designers, not the practice's button label.
	const artworkText = artworkInstruction(artwork, parentName);
	const changes = asksChanges ? pickValues(ARTWORK_CHANGE_OPTIONS, a.artwork_changes) : [];
	const changesText = changes.map(artworkChangeLabel).join("; ");
	const artworkNote = asksChanges ? text(a.artwork_note) : "";
	const artworkSummary = (note: string) =>
		artworkText
			? artworkText + (changesText ? `. Changes: ${changesText}` : "") + (note ? `. Note: ${note}` : "")
			: "";
	const avoid = text(a.avoid);

	const offer = text(a.offer);
	const offerTerms = text(a.offer_terms);
	const message = text(a.message);
	const cta = CTA_OPTIONS.some((o) => o.value === a.cta) ? (a.cta as PaidSocialCta) : null;
	const ctaText = ctaLabel(cta);
	const link = text(a.link);
	const ages = cleanAges(a.ages);
	const agesLine = agesText(ages);
	const interests = cleanInterests(a.interests);
	const interestsLine = interestsText(interests);
	const radius = typeof a.radius_miles === "number" ? a.radius_miles : null;
	const radiusText = radiusLabel(radius);
	const radiusLower = radiusText ? radiusText.charAt(0).toLowerCase() + radiusText.slice(1) : "";
	const areaNotes = text(a.area_notes);

	const photoCount = photos.length;
	const consentGiven = (photoCount > 0 || links.length > 0) && a.photo_consent === true;
	const consentText = consentGiven
		? `${submitter} confirmed on ${format(now, "d MMM yyyy")} that everyone shown in the photos, files and links has agreed to appear in adverts`
		: "";
	const photosLabel = ownArtwork ? "Artwork files" : "Photos";
	const photosText = photoCount ? `${photoCount} uploaded` : "None attached";

	const practiceName = text(practice?.name);
	const postCode = text(practice?.post_code);
	const website = text(practice?.website);

	// Sections: plain string values, unanswered questions left out. The same list on both routes.
	const sections = [
		section("Campaign", [
			["Runs alongside", parentName],
			["Dates", datesText],
			["Budget", budgetText],
			["Focus", focusText],
		]),
		section("Offer and message", [
			["Offer", offer],
			["Offer terms", offerTerms],
			["Main message", message],
			["Call to action", ctaText],
			["Link", link],
		]),
		section("Who and where", [
			["Ages", agesLine],
			["Area", radiusText],
			["Interests", interestsLine],
			["Towns or areas", areaNotes],
		]),
		section("Artwork", [
			["Approach", artworkText],
			["Changes asked for", changesText],
			["Anything else", artworkNote],
			["Avoid", avoid],
		]),
		section("Photos and links", [
			[photosLabel, photosText],
			...links.map((l, i): [string, string] => [`Link ${i + 1}`, l]),
			["Consent", consentText],
		]),
		section("Practice", [
			["Practice", practiceName],
			["Postcode", postCode],
			["Website", website],
		]),
	].filter((s): s is Section => !!s);

	// The server's Europe/London date unless the caller passes one: the device clock may be wrong.
	const todayKey = todayKeyOf(state, input.now ?? null);
	const leadDays = Math.max(0, Math.floor(Number(settings?.lead_days) || 0));
	const underLeadTime = !!from && from < addDaysToKey(todayKey, leadDays);

	const data: Record<string, unknown> = {
		focus,
		budget_type: "lifetime",
		total_budget_gbp: total,
		days,
		daily_budget_gbp: daily,
		artwork,
		artwork_changes: changes,
		artwork_note: artworkNote,
		avoid,
		offer,
		offer_terms: offerTerms,
		message,
		cta,
		link,
		ages,
		interests,
		radius_miles: radius,
		area_notes: areaNotes,
		photo_count: photoCount,
		links,
		photo_consent: consentGiven,
		photo_consent_by: consentGiven ? submitter : null,
		photo_consent_at: consentGiven ? now.toISOString() : null,
		lead_days: leadDays,
		under_lead_time: underLeadTime,
		sent_by_admin: !!state?.is_admin,
	};

	const flow: BriefFlow = {
		type: PAID_SOCIAL_SOURCE,
		version: 1,
		label: "Paid social",
		route,
		submission_id: submissionId,
		parent_selection_id: accompany ? (parent?.selection_id ?? null) : null,
		parent: accompany ? parent : null,
		sections,
		data,
	};

	const purpose = accompany
		? `Paid social campaign to run alongside "${parentName}".`
		: "Stand-alone paid social campaign.";

	const whoAndWhere = [
		agesLine ? `Ages: ${agesLine}` : "",
		radiusLower,
		interestsLine ? `Interests: ${interestsLine}` : "",
		areaNotes,
	]
		.filter(Boolean)
		.join("; ");

	// Narrative keys the Trello mapping already knows. A part gets a closing
	// full stop only when the practice's own words do not already end the
	// sentence, so nothing is doubled and their words are never changed.
	const audienceNotes = [
		agesLine ? `Ages: ${agesLine}.` : "",
		radiusLower ? `Area: ${radiusLower}.` : "",
		interestsLine ? `Interests: ${interestsLine}.` : "",
		areaNotes ? sentence(`Towns or areas: ${areaNotes}`) : "",
	]
		.filter(Boolean)
		.join(" ");
	const offersCta = [
		offer
			? offerTerms
				? `Offer: ${offer} (terms: ${offerTerms})${endsSentence(offerTerms) ? "" : "."}`
				: sentence(`Offer: ${offer}`)
			: "",
		message ? sentence(`Message: ${message}`) : "",
		ctaText ? `Call to action: ${ctaText}${link ? ` (${link})` : ""}.` : "",
	]
		.filter(Boolean)
		.join(" ");
	const lookAndFeel = artworkSummary(artworkNote);

	const brief: BespokeBrief = {
		has_content: false,
		content_files: [],
		has_imagery: photoCount > 0,
		imagery_files: photos,
		has_examples: false,
		example_files: [],
		purpose,
		...(audienceNotes ? { audience_notes: audienceNotes } : {}),
		...(offersCta ? { offers_cta: offersCta } : {}),
		...(lookAndFeel ? { look_and_feel: lookAndFeel } : {}),
		...(avoid ? { what_to_avoid: avoid } : {}),
		flow,
	};

	// Description: reads well on its own (Trello card, campaign card, drawer).
	// Long answers are shortened (never the photo or link lines) until it fits.
	const describe = (max: number): string => {
		const v = (s: string) => clip(s, max);
		const lines: string[] = [];
		if (datesText) lines.push(`Dates: ${datesText}`);
		if (budgetText) lines.push(`Ad spend: ${budgetText}`);
		if (focusText) lines.push(`Focus: ${focusText}`);
		if (offer) lines.push(`Offer: ${v(offer)}`);
		if (offerTerms) lines.push(`Offer terms: ${v(offerTerms)}`);
		if (message) lines.push(`Message: ${v(message)}`);
		if (ctaText) lines.push(`Call to action: ${ctaText}`);
		if (link) lines.push(`Link: ${v(link)}`);
		if (whoAndWhere) lines.push(`Who and where: ${v(whoAndWhere)}`);
		if (artworkText) lines.push(`Artwork: ${artworkSummary(v(artworkNote))}`);
		if (avoid) lines.push(`Avoid: ${v(avoid)}`);
		lines.push(`${photosLabel}: ${photosText}${consentText ? `. ${consentText}.` : ""}`);
		const practiceLine = [practiceName, postCode, website].filter(Boolean).join(", ");
		if (practiceLine) lines.push(`Practice: ${v(practiceLine)}`);
		photos.forEach((p, i) => lines.push(`Photo ${i + 1}: ${p.url}`));
		links.forEach((l, i) => lines.push(`Link ${i + 1}: ${l}`));
		return `${purpose}\n\n${lines.join("\n")}`;
	};
	let description = "";
	for (const max of DESCRIPTION_VALUE_STEPS) {
		description = describe(max);
		if (description.length <= PAID_SOCIAL_DESCRIPTION_MAX) break;
	}
	description = clip(description, PAID_SOCIAL_DESCRIPTION_MAX);

	const fromDate = parseDateKey(from);
	const name = accompany
		? `Paid social – ${parentName}`
		: text(a.name) || (fromDate ? `Paid social – ${format(fromDate, "MMMM yyyy")}` : "Paid social");

	return {
		name: clip(name, PAID_SOCIAL_NAME_MAX),
		description,
		from,
		to,
		brief,
		// Every answer except the consent tick; links as sent (filled ones only).
		answers: { ...answersToStore, links },
	};
}

// ─── Display status (docs: "Statuses the practice sees") ──────────────────

export interface DerivePaidSocialStatusInput {
	state: PaidSocialBriefState;
	selectionStatus?: string | null;
	accessStatus?: PaidSocialAccessStatus | null;
	from?: string | null;
	to?: string | null;
	hasResults?: boolean;
	contactName?: string;
	today?: Date;
}

/**
 * The table "Statuses the practice sees" in docs/workflow/paid-social.md,
 * row by row (the numbers below are its rows), first match wins; null =
 * render the normal planner status. Since 12 Dec 2026 (the product owner:
 * "it should be in progress just like the rest of the other campaigns") a
 * paid social campaign that is in progress shows the planner's own
 * "In Progress": there is no "Waiting on access" and no "With <contact>"
 * status any more. Only a PROBLEM with the access has its own words,
 * because the practice has to act on it.
 */
export function derivePaidSocialStatus(input: DerivePaidSocialStatusInput): PaidSocialDisplayStatus | null {
	if (!input) return null;
	const { state, selectionStatus, accessStatus } = input;

	// 1: not sent yet. (The old "Not now" state is retired: such a row reads
	// as no row, so it falls through to the campaign's own status below.)
	if (state === "draft") {
		return { key: "draft", label: "Draft saved", color: "gray", hint: "Finish and send it when you're ready." };
	}

	const who = text(input.contactName) || "the team";
	const Who = who.charAt(0).toUpperCase() + who.slice(1);
	const todayKey = toDateKey(input.today ?? new Date());
	const fromKey = toDateKey(input.from);
	const toKey = toDateKey(input.to);
	// A missing end date never counts as ended; a missing start as started.
	const ended = !!toKey && todayKey > toKey;
	const started = !fromKey || todayKey >= fromKey;

	switch (selectionStatus) {
		// 2-3: in progress like any other campaign, whatever the access check
		// says, unless the access has a problem.
		case "inProgress":
			if (accessStatus === "problem") {
				return { key: "access_problem", label: "Access needs fixing", color: "red", hint: `${Who} couldn't confirm your Meta access.` };
			}
			return null;

		// 4
		case "awaitingApproval":
			return { key: "awaiting_approval", label: "Awaiting approval", color: AWAITING_APPROVAL_COLOR, hint: "Your ads are ready to check." };

		// 5-10
		case "confirmed":
		case "live":
		case "completed":
			if (accessStatus !== "confirmed") {
				if (!ended && accessStatus === "problem") {
					return { key: "access_problem", label: "Access needs fixing", color: "red", hint: "Approved. Can't go live until access is fixed." };
				}
				// Approved, but the ads cannot start: it stays "Approved" (never
				// "Live") and the hint says why.
				if (!ended) {
					return { key: "approved", label: "Approved", color: "teal", hint: "Can't go live until access is confirmed." };
				}
				return { key: "ended", label: "Ended", color: "gray", hint: "Access was never confirmed, so these ads did not run." };
			}
			if (!started) {
				return { key: "approved", label: "Approved", color: "teal", hint: `Starts ${shortDate(fromKey)}` };
			}
			if (!ended) {
				return {
					key: "live",
					label: "Live",
					color: "green",
					...(toKey ? { hint: `Running until ${shortDate(toKey)}` } : {}),
				};
			}
			return {
				key: "finished",
				label: "Finished",
				color: "gray",
				...(input.hasResults ? { hint: "Results are in" } : {}),
			};

		default:
			return null;
	}
}

/**
 * True while a sent paid social campaign is held up by the practice's Meta
 * access: it is in progress, or approved and not yet over, and the access is
 * not confirmed (not checked yet, or a problem). The admin page counts
 * these; the practice sees the ordinary status.
 */
export function isHeldUpByAccess(input: {
	selectionStatus?: string | null;
	accessStatus?: PaidSocialAccessStatus | null;
	to?: string | null;
	today?: Date;
}): boolean {
	if (!input || input.accessStatus === "confirmed") return false;
	const status = input.selectionStatus;
	if (status === "inProgress") return true;
	if (status !== "confirmed" && status !== "live" && status !== "completed") return false;
	const toKey = toDateKey(input.to);
	const todayKey = toDateKey(input.today ?? new Date());
	return !(toKey && todayKey && todayKey > toKey);
}

// ─── Lists ────────────────────────────────────────────────────────────────

/**
 * Puts each paid social child directly after its parent; everything else
 * keeps its order. Returns the SAME array when no row's parent is in the list
 * (so memoised consumers do not re-render).
 */
export function orderPaidSocialRows<T>(
	rows: T[],
	get: {
		id: (r: T) => string | null | undefined;
		parentId: (r: T) => string | null | undefined;
	},
): T[] {
	if (!Array.isArray(rows) || rows.length < 2) return rows;
	const ids = new Set<string>();
	for (const r of rows) {
		const id = get.id(r);
		if (id) ids.add(id);
	}
	const childrenOf = new Map<string, T[]>();
	const isChild = new Set<T>();
	for (const r of rows) {
		const pid = get.parentId(r);
		if (!pid || !ids.has(pid) || pid === get.id(r)) continue;
		const list = childrenOf.get(pid) ?? [];
		list.push(r);
		childrenOf.set(pid, list);
		isChild.add(r);
	}
	if (isChild.size === 0) return rows;

	const out: T[] = [];
	const placed = new Set<T>();
	const place = (r: T) => {
		if (placed.has(r)) return;
		placed.add(r);
		out.push(r);
		const id = get.id(r);
		for (const c of (id && childrenOf.get(id)) || []) place(c);
	};
	for (const r of rows) if (!isChild.has(r)) place(r);
	// Anything left (a parent cycle) keeps its original order at the end.
	for (const r of rows) if (!placed.has(r)) place(r);
	return out;
}

function isOldPaidSocialItem(item: unknown): boolean {
	const name = (item as { name?: unknown } | null)?.name;
	return typeof name === "string" && name.trim().toLowerCase() === OLD_PAID_SOCIAL_ASSET_NAME.toLowerCase();
}

/** Removes the old "Paid Social Media" line from the three lists; returns a copy. */
export function stripOldPaidSocialLine<
	A extends { printedAssets?: any[]; digitalAssets?: any[]; externalPlacements?: any[] },
>(assets: A): A {
	if (!assets || typeof assets !== "object") return assets;
	const copy = { ...assets };
	for (const key of ["printedAssets", "digitalAssets", "externalPlacements"] as const) {
		const list = assets[key];
		if (Array.isArray(list)) {
			(copy as Record<string, unknown>)[key] = list.filter((item) => !isOldPaidSocialItem(item));
		}
	}
	return copy;
}
