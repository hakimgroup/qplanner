// Shared types for paid social (see docs/workflow/paid-social.md). Every paid social
// slice imports these; do not redefine them elsewhere.
// String unions only (no enums) so the pure logic file can run under Node.

import type { BespokeBrief } from "@/models/bespokeBrief.models";

export type PaidSocialRoute = "accompany" | "standalone";
/**
 * "not_now" was written by the retired offer pop-up. The planner no longer
 * writes it and treats such a row as no row (the provider drops it), but
 * the database still allows it, so what the server sends can contain it.
 */
export type PaidSocialBriefState = "not_now" | "draft" | "submitted";
export type PaidSocialAccessStatus = "not_started" | "waiting" | "problem" | "confirmed";
export type PaidSocialAccessAnswer = "yes" | "no" | "not_sure";
export type PaidSocialEnabledFor = "off" | "pilot" | "all";

export interface PaidSocialPractice {
	id: string;
	name: string;
	address: string | null;
	post_code: string | null;
	website: string | null;
	phone: string | null;
}

export interface PaidSocialSettingsPublic {
	lead_days: number;
	contact_name: string;
	contact_email: string;
	meta_business_id: string | null;
	/** Total ad spend limits in whole pounds (the slider's range and step). */
	budget_min: number;
	budget_max: number;
	budget_step: number;
	access_sla_working_days: number;
}

export interface PaidSocialSettingsAdmin {
	enabled_for: PaidSocialEnabledFor;
	pilot_practice_ids: string[];
	lead_days: number;
	contact_name: string;
	contact_email: string;
	meta_business_id: string | null;
	budget_min: number;
	budget_max: number;
	budget_step: number;
	checker_email: string;
	backup_email: string | null;
	send_new_checks_to_backup: boolean;
	remind_after_working_days: number;
	updated_at?: string | null;
}

export interface PaidSocialSetup {
	practice_id: string;
	expectations_ack_at: string | null;
	access_answer: PaidSocialAccessAnswer | null;
	partner_added: boolean;
	help_contact: string | null;
	setup_completed_at: string | null;
	access_status: PaidSocialAccessStatus;
	access_requested_at: string | null;
	contacted_at: string | null;
	problem_note: string | null;
	problem_at: string | null;
	confirmed_at: string | null;
	confirm_by: string | null;
	waiting_working_days: number | null;
	overdue: boolean;
}

export interface PaidSocialParentSnapshot {
	selection_id: string;
	campaign_id: string | null;
	bespoke_campaign_id: string | null;
	name: string;
	from_date: string;
	to_date: string;
	is_bespoke: boolean;
}

export interface PaidSocialResults {
	reach: number | null;
	frequency: number | null;
	engagements: number | null;
	page_visits: number | null;
	note: string | null;
}

/** The same three choices on both routes. */
export type PaidSocialFocus = "who_you_are" | "you_plus_offer" | "offer_only";
/** adapt / as_is only alongside a campaign; new / own on both routes. */
export type PaidSocialArtwork = "adapt" | "as_is" | "new" | "own";
export type PaidSocialArtworkChange = "team_photos" | "practice_name_town" | "wording_or_offer";
export type PaidSocialCta = "book" | "visit" | "call" | "website";
/** "all" (Everyone over 18) is never chosen together with a band. */
export type PaidSocialAge = "18-34" | "35-55" | "55+" | "all";
export type PaidSocialInterest = "parents" | "fashion_style" | "sport" | "health_wellbeing" | "screen_work";

/**
 * The brief's answers. Rows saved by an older form can still hold retired
 * keys (budget_tier, audience) and values (focus practice_plus_campaign /
 * campaign_only): read a saved draft through normaliseDraftAnswers.
 */
export interface PaidSocialAnswers {
	name?: string;
	from?: string | null;
	to?: string | null;
	/** Total ad spend in whole pounds, a lifetime budget billed by Meta. */
	total_budget?: number | null;
	focus?: PaidSocialFocus | null;
	artwork?: PaidSocialArtwork | null;
	artwork_changes?: PaidSocialArtworkChange[];
	artwork_note?: string;
	offer?: string;
	offer_terms?: string;
	message?: string;
	cta?: PaidSocialCta | null;
	link?: string;
	ages?: PaidSocialAge[];
	radius_miles?: number | null;
	interests?: PaidSocialInterest[];
	area_notes?: string;
	/** Links to videos or other material (empty entries are ignored everywhere). */
	links?: string[];
	avoid?: string;
	photo_consent?: boolean;
}

export interface PaidSocialBriefRow {
	id: string;
	route: PaidSocialRoute;
	state: PaidSocialBriefState;
	orphaned: boolean;
	parent_selection_id: string | null;
	parent_snapshot: PaidSocialParentSnapshot | null;
	selection_id: string | null;
	answers: PaidSocialAnswers;
	results: PaidSocialResults | null;
	results_updated_at: string | null;
	updated_at: string;
	updated_by_name: string | null;
	submitted_at: string | null;
}

export interface PaidSocialState {
	enabled: boolean;
	is_admin: boolean;
	today: string;
	practice: PaidSocialPractice;
	settings: PaidSocialSettingsPublic;
	setup: PaidSocialSetup | null;
	briefs: PaidSocialBriefRow[];
	excluded_campaign_ids: string[];
}

export interface PaidSocialLink {
	brief_id: string;
	practice_id: string;
	route: PaidSocialRoute;
	state: PaidSocialBriefState;
	selection_id: string | null;
	parent_selection_id: string | null;
	parent_name: string | null;
	access_status: PaidSocialAccessStatus | null;
	has_results: boolean;
}

/** A campaign that might be accompanied. Built from an add-hook result or from a Campaign row. */
export interface PaidSocialParentRef {
	selectionId: string;
	name: string;
	from: string;
	to: string;
	isBespoke: boolean;
	isEvent?: boolean;
	status?: string | null;
	source?: string | null;
	campaignId?: string | null;
	bespokeCampaignId?: string | null;
}

/** A campaign being added, before its selection exists: what the add screens know (see canTickAtAdd). */
export interface PaidSocialAddCandidate {
	/** The catalogue campaign; null or left out for a bespoke campaign. */
	campaignId?: string | null;
	isBespoke: boolean;
	isEvent?: boolean;
	/** The end date being submitted ("yyyy-MM-dd" or a Date). */
	to: string | Date | null;
}

export type PaidSocialStatusKey =
	| "draft"
	| "access_problem"
	| "awaiting_approval"
	| "approved"
	| "live"
	| "finished"
	| "ended";

export interface PaidSocialDisplayStatus {
	key: PaidSocialStatusKey;
	label: string;
	color: string;
	hint?: string;
}

export interface PaidSocialAccessQueueRow {
	practice_id: string;
	practice_name: string;
	access_answer: PaidSocialAccessAnswer | null;
	partner_added: boolean;
	help_contact: string | null;
	access_status: PaidSocialAccessStatus;
	setup_completed_at: string | null;
	access_requested_at: string | null;
	waiting_working_days: number | null;
	overdue: boolean;
	contacted_at: string | null;
	problem_note: string | null;
	problem_at: string | null;
	problem_emailed_at: string | null;
	new_check_emailed_at: string | null;
	confirmed_at: string | null;
	reminder_sent_at: string | null;
	first_brief_name: string | null;
	briefs_submitted: number;
}

export interface PaidSocialAdminCampaignRow {
	brief_id: string;
	practice_id: string;
	practice_name: string;
	selection_id: string;
	name: string;
	description: string | null;
	brief: BespokeBrief | null;
	from_date: string;
	to_date: string;
	selection_status: string;
	route: PaidSocialRoute;
	parent_name: string | null;
	access_status: PaidSocialAccessStatus | null;
	answers: PaidSocialAnswers;
	results: PaidSocialResults | null;
	results_updated_at: string | null;
	submitted_at: string | null;
}
