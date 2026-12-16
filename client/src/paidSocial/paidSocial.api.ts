// Paid social: thin calls to the SQL functions and the Express route
// (see docs/database/rpc-functions.md). Each RPC wrapper throws a readable Error on any
// failure; the hooks decide whether that is shown or swallowed.

import api from "@/api/express";
import { supabase } from "@/api/supabase";
import { RPCFunctions } from "@/shared/shared.models";
import {
	PAID_SOCIAL_MAX_PHOTO_BYTES,
	PAID_SOCIAL_MAX_PHOTOS,
	PAID_SOCIAL_PHOTO_TYPES,
	budgetLimits,
} from "./paidSocial.logic";
import { newUuid } from "./paidSocial.uuid";
import type {
	PaidSocialAccessAnswer,
	PaidSocialAccessQueueRow,
	PaidSocialAdminCampaignRow,
	PaidSocialAnswers,
	PaidSocialEnabledFor,
	PaidSocialLink,
	PaidSocialResults,
	PaidSocialRoute,
	PaidSocialSettingsAdmin,
	PaidSocialSetup,
	PaidSocialState,
} from "./paidSocial.models";
import type { BespokeBrief } from "@/models/bespokeBrief.models";

/** The shared call shape: transport error → throw; `success: false` → throw its sentence. */
async function callRpc<T = any>(
	fn: RPCFunctions,
	args: Record<string, unknown> | undefined,
	fallback: string,
): Promise<T> {
	const { data, error } = await supabase.rpc(fn, args);
	if (error) throw error;
	if (!data?.success) throw new Error(data?.error || fallback);
	return data as T;
}

/**
 * Settings with the ad spend limits always filled. A database without this
 * round's SQL still sends budget_tiers and no limits: the tiers are dropped
 * and the fall-backs (150 / 1000 / 25) apply. A missing settings object is
 * passed on as it is (the provider then treats paid social as off).
 */
function withBudgetLimits<S>(settings: S): S {
	if (!settings || typeof settings !== "object") return settings;
	const { budget_tiers: _retired, ...rest } = settings as Record<string, unknown>;
	const { min, max, step } = budgetLimits(rest);
	return { ...rest, budget_min: min, budget_max: max, budget_step: step } as S;
}

// ─── Practice-facing ──────────────────────────────────────────────────────

export async function fetchPaidSocialState(practiceId: string): Promise<PaidSocialState> {
	const data = await callRpc(
		RPCFunctions.PaidSocialState,
		{ p_practice: practiceId },
		"Could not load paid social.",
	);
	return {
		enabled: !!data.enabled,
		is_admin: !!data.is_admin,
		today: data.today,
		practice: data.practice,
		settings: withBudgetLimits(data.settings),
		setup: data.setup ?? null,
		briefs: Array.isArray(data.briefs) ? data.briefs : [],
		excluded_campaign_ids: Array.isArray(data.excluded_campaign_ids) ? data.excluded_campaign_ids : [],
	};
}

export async function fetchPaidSocialLinks(): Promise<PaidSocialLink[]> {
	const data = await callRpc(RPCFunctions.PaidSocialLinks, undefined, "Could not load paid social links.");
	return Array.isArray(data.links) ? data.links : [];
}

export interface FinishPaidSocialSetupArgs {
	practiceId: string;
	accessAnswer: PaidSocialAccessAnswer;
	partnerAdded: boolean;
	helpContact?: string | null;
}

export async function finishPaidSocialSetup(
	args: FinishPaidSocialSetupArgs,
): Promise<{ setup: PaidSocialSetup; notify_checker: boolean }> {
	const data = await callRpc(
		RPCFunctions.PaidSocialFinishSetup,
		{
			p_practice: args.practiceId,
			p_access_answer: args.accessAnswer,
			p_partner_added: !!args.partnerAdded,
			p_help_contact: args.helpContact?.trim() || null,
		},
		"Could not finish the paid social setup.",
	);
	return { setup: data.setup, notify_checker: !!data.notify_checker };
}

export interface SavePaidSocialBriefArgs {
	practiceId: string;
	route: PaidSocialRoute;
	parentSelectionId?: string | null;
	state: "draft";
	answers: PaidSocialAnswers;
	/** The row's updated_at when it was opened; a colleague's newer save is refused. */
	expectedUpdatedAt?: string | null;
}

export async function savePaidSocialBrief(
	args: SavePaidSocialBriefArgs,
): Promise<{ brief_id: string; updated_at: string }> {
	// Consent is never kept in a draft (the SQL strips it too).
	const { photo_consent: _consent, ...answers } = args.answers ?? {};
	const data = await callRpc(
		RPCFunctions.PaidSocialSaveBrief,
		{
			p_practice: args.practiceId,
			p_route: args.route,
			p_parent_selection_id: args.route === "accompany" ? (args.parentSelectionId ?? null) : null,
			p_state: args.state,
			p_answers: answers,
			p_expected_updated_at: args.expectedUpdatedAt ?? null,
		},
		"Could not save the paid social brief.",
	);
	return { brief_id: data.brief_id, updated_at: data.updated_at };
}

export async function discardPaidSocialBrief(briefId: string): Promise<void> {
	await callRpc(
		RPCFunctions.PaidSocialDiscardBrief,
		{ p_brief_id: briefId },
		"Could not discard the paid social draft.",
	);
}

export interface SubmitPaidSocialArgs {
	practiceId: string;
	route: PaidSocialRoute;
	parentSelectionId: string | null;
	submissionId: string;
	name: string;
	description: string;
	from: string;
	to: string;
	brief: BespokeBrief;
	answers: PaidSocialAnswers;
	briefId?: string | null;
}

export interface SubmitPaidSocialResult {
	selection_id: string;
	bespoke_campaign_id: string | null;
	notification_id: string | null;
	brief_id: string;
	already_submitted: boolean;
}

export async function submitPaidSocial(args: SubmitPaidSocialArgs): Promise<SubmitPaidSocialResult> {
	const data = await callRpc(
		RPCFunctions.PaidSocialSubmit,
		{
			p_practice: args.practiceId,
			p_route: args.route,
			p_parent_selection_id: args.route === "accompany" ? args.parentSelectionId : null,
			p_submission_id: args.submissionId,
			p_name: args.name,
			p_description: args.description,
			p_from_date: args.from,
			p_to_date: args.to,
			p_brief: args.brief,
			p_answers: args.answers,
			p_brief_id: args.briefId ?? null,
		},
		"Could not send the paid social brief.",
	);
	return {
		selection_id: data.selection_id,
		bespoke_campaign_id: data.bespoke_campaign_id ?? null,
		notification_id: data.notification_id ?? null,
		brief_id: data.brief_id,
		already_submitted: !!data.already_submitted,
	};
}

// ─── Admin-facing ─────────────────────────────────────────────────────────

export async function fetchPaidSocialAdminMeta(): Promise<{
	enabled_for: PaidSocialEnabledFor;
	is_super_admin: boolean;
}> {
	const data = await callRpc(RPCFunctions.PaidSocialAdminMeta, undefined, "Could not load paid social.");
	return { enabled_for: data.enabled_for, is_super_admin: !!data.is_super_admin };
}

export async function fetchPaidSocialAccessQueue(): Promise<{
	rows: PaidSocialAccessQueueRow[];
	settings: PaidSocialSettingsAdmin;
}> {
	const data = await callRpc(
		RPCFunctions.PaidSocialAccessQueue,
		undefined,
		"Could not load the access checks.",
	);
	return { rows: Array.isArray(data.rows) ? data.rows : [], settings: withBudgetLimits(data.settings) };
}

export type PaidSocialAccessAction = "confirm" | "problem" | "contacted";

export async function setPaidSocialAccess(args: {
	practiceId: string;
	action: PaidSocialAccessAction;
	note?: string | null;
}): Promise<{ setup: PaidSocialSetup; notify_practice: boolean }> {
	const data = await callRpc(
		RPCFunctions.PaidSocialSetAccess,
		{ p_practice: args.practiceId, p_action: args.action, p_note: args.note?.trim() || null },
		"Could not update the access check.",
	);
	return { setup: data.setup, notify_practice: !!data.notify_practice };
}

export async function fetchPaidSocialAdminCampaigns(): Promise<PaidSocialAdminCampaignRow[]> {
	const data = await callRpc(
		RPCFunctions.PaidSocialAdminCampaigns,
		undefined,
		"Could not load the paid social campaigns.",
	);
	return Array.isArray(data.rows) ? data.rows : [];
}

export async function savePaidSocialResults(args: {
	briefId: string;
	results: PaidSocialResults;
}): Promise<void> {
	await callRpc(
		RPCFunctions.PaidSocialSaveResults,
		{ p_brief_id: args.briefId, p_results: args.results },
		"Could not save the results.",
	);
}

export async function updatePaidSocialSettings(
	patch: Partial<PaidSocialSettingsAdmin>,
): Promise<PaidSocialSettingsAdmin> {
	const data = await callRpc(
		RPCFunctions.PaidSocialUpdateSettings,
		{ p_patch: patch },
		"Could not save the paid social settings.",
	);
	return withBudgetLimits(data.settings);
}

export async function fetchPaidSocialExcludedCampaigns(): Promise<string[]> {
	const data = await callRpc(
		RPCFunctions.PaidSocialExcludedCampaigns,
		undefined,
		"Could not load the paid social campaign tags.",
	);
	return Array.isArray(data.campaign_ids) ? data.campaign_ids : [];
}

export async function setPaidSocialCampaignExcluded(args: {
	campaignId: string;
	excluded: boolean;
}): Promise<void> {
	await callRpc(
		RPCFunctions.PaidSocialSetCampaignExcluded,
		{ p_campaign_id: args.campaignId, p_excluded: args.excluded },
		"Could not update the paid social tag.",
	);
}

// ─── Photos ───────────────────────────────────────────────────────────────

const BRIEF_BUCKET = "bespoke-brief-files";

/**
 * Uploads photos to the public brief bucket under paid-social/<practiceId>/
 * (the SQL only accepts URLs under that prefix). Everything is checked before
 * the first upload so a bad file never leaves its siblings behind.
 */
export async function uploadPaidSocialPhotos(
	practiceId: string,
	files: File[],
): Promise<{ name: string; url: string }[]> {
	if (!practiceId) throw new Error("No practice selected.");
	const list = files ?? [];
	if (list.length > PAID_SOCIAL_MAX_PHOTOS) {
		throw new Error(`You can add up to ${PAID_SOCIAL_MAX_PHOTOS} photos.`);
	}
	for (const file of list) {
		if (!PAID_SOCIAL_PHOTO_TYPES.includes(file.type)) {
			throw new Error(`${file.name} is not a JPEG, PNG or WebP photo.`);
		}
		if (file.size > PAID_SOCIAL_MAX_PHOTO_BYTES) {
			throw new Error(`${file.name} is larger than 25 MB.`);
		}
	}

	const out: { name: string; url: string }[] = [];
	for (const file of list) {
		// Keep the tail (extension) of long names so URLs stay short in the description.
		const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-80);
		const path = `paid-social/${practiceId}/${newUuid()}-${safeName}`;
		const { error } = await supabase.storage.from(BRIEF_BUCKET).upload(path, file, {
			cacheControl: "3600",
			upsert: false,
			contentType: file.type,
		});
		if (error) {
			const msg = error.message || "upload failed";
			const sizeHint = /size|large|payload|exceeded|maximum/i.test(msg)
				? " — the photo may exceed the 25 MB limit"
				: "";
			console.error("[paid-social-upload]", file.name, error);
			throw new Error(`Couldn't upload ${file.name}: ${msg}${sizeHint}`);
		}
		const { data } = supabase.storage.from(BRIEF_BUCKET).getPublicUrl(path);
		out.push({ name: file.name, url: data.publicUrl });
	}
	return out;
}

// ─── Emails ───────────────────────────────────────────────────────────────

/** Pre-flight attempt row (same RPC as api/emails.ts, whose helper is private). Never throws. */
async function logAttempt(emailType: string, practiceId: string): Promise<string | null> {
	try {
		const { data, error } = await supabase.rpc(RPCFunctions.LogEmailAttempt, {
			p_notification_id: null,
			p_email_type: emailType,
			p_attempt_source: "client",
			p_recipient_email: null,
			p_practice_id: practiceId,
			p_selection_id: null,
		});
		if (error) {
			console.warn("[Paid social email] log_email_attempt error:", error.message);
			return null;
		}
		return (data as string) ?? null;
	} catch (err) {
		console.warn("[Paid social email] log_email_attempt threw:", err);
		return null;
	}
}

async function finaliseAttempt(
	attemptId: string | null,
	status: "dispatched" | "failed",
	errorMessage?: string | null,
): Promise<void> {
	if (!attemptId) return;
	try {
		await supabase.rpc(RPCFunctions.FinaliseEmailAttempt, {
			p_attempt_id: attemptId,
			p_status: status,
			p_error_message: errorMessage ?? null,
			p_resend_message_id: null,
		});
	} catch (err) {
		console.warn("[Paid social email] finalise_email_attempt threw:", err);
	}
}

/**
 * Asks the server to email the access checker ("new_check") or the practice
 * ("problem"). The server picks recipients and wording; this only names the
 * practice. Never throws: the caller reads `ok` / `sent` / `reason`.
 * `force` (admins only) sends it again even when it was already sent.
 */
export async function sendPaidSocialAccessEmail(
	practiceId: string,
	kind: "new_check" | "problem",
	opts?: { force?: boolean },
): Promise<{ ok: boolean; sent: number; reason?: string }> {
	const emailType = kind === "problem" ? "paid_social_access_problem" : "paid_social_access_check";
	const attemptId = await logAttempt(emailType, practiceId);
	try {
		const { data: session } = await supabase.auth.getSession();
		const token = session.session?.access_token;
		if (!token) {
			await finaliseAttempt(attemptId, "failed", "not signed in");
			return { ok: false, sent: 0, reason: "You need to be signed in." };
		}
		const res = await api.post(
			"/paid-social/access-email",
			{ practiceId, kind, ...(opts?.force ? { force: true } : {}) },
			{ headers: { Authorization: `Bearer ${token}` } },
		);
		const body = res?.data ?? {};
		if (body.ok) {
			const sent = Number(body.sent) || 0;
			if (sent === 0 && body.reason === "no_recipients") {
				// Nobody was told: show it as a failure in Email Health.
				await finaliseAttempt(attemptId, "failed", "no recipients: nobody to email");
			} else if (sent === 0) {
				// An intended skip (already emailed, or switched off): not a failure.
				await finaliseAttempt(attemptId, "dispatched", `nothing sent: ${String(body.reason || "nothing to send")}`);
			} else {
				await finaliseAttempt(attemptId, "dispatched");
			}
			return { ok: true, sent, ...(body.reason ? { reason: String(body.reason) } : {}) };
		}
		const reason = String(body.error || body.reason || "The email could not be sent.");
		await finaliseAttempt(attemptId, "failed", reason);
		return { ok: false, sent: 0, reason };
	} catch (error: any) {
		const status = error?.response?.status;
		const reason = String(error?.response?.data?.error || error?.message || error || "The email could not be sent.");
		console.error("[Paid social email] send failed:", error);
		await finaliseAttempt(attemptId, "failed", status ? `${status} ${reason}` : reason);
		return { ok: false, sent: 0, reason };
	}
}

/**
 * Queues the practice's first-time onboarding email (idempotent RPC). The
 * copies in the hooks files are private; errors are logged, never thrown.
 */
export async function queuePracticeOnboardingEmail(practiceId: string, userId: string): Promise<void> {
	try {
		const { error } = await supabase.rpc(RPCFunctions.QueuePracticeOnboardingEmail, {
			p_practice_id: practiceId,
			p_triggered_by: userId,
		});
		if (error) console.error("[Onboarding Email] Failed to queue:", error.message);
	} catch (err) {
		console.error("[Onboarding Email] Unexpected error:", err);
	}
}
