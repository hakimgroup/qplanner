// Paid social: React Query hooks.
//
// Queries fail closed: no retry, no toast, documented fallbacks, so a missing
// SQL function or a switched-off feature leaves the planner exactly as it was.
// Mutations toast their own errors and refresh every paid social query.

import { useCallback } from "react";
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/shared/AuthProvider";
import { DatabaseTables, RPCFunctions } from "@/shared/shared.models";
import { sendNotificationEmail } from "@/api/emails";
import {
	discardPaidSocialBrief,
	fetchPaidSocialAccessQueue,
	fetchPaidSocialAdminCampaigns,
	fetchPaidSocialAdminMeta,
	fetchPaidSocialExcludedCampaigns,
	fetchPaidSocialLinks,
	fetchPaidSocialState,
	finishPaidSocialSetup,
	queuePracticeOnboardingEmail,
	savePaidSocialBrief,
	savePaidSocialResults,
	setPaidSocialAccess,
	setPaidSocialCampaignExcluded,
	submitPaidSocial,
	updatePaidSocialSettings,
	uploadPaidSocialPhotos,
	type FinishPaidSocialSetupArgs,
	type PaidSocialAccessAction,
	type SavePaidSocialBriefArgs,
	type SubmitPaidSocialResult,
} from "./paidSocial.api";
import { buildSubmission, snapshotFromParentRef, validateAnswers } from "./paidSocial.logic";
import type {
	PaidSocialAnswers,
	PaidSocialParentRef,
	PaidSocialResults,
	PaidSocialRoute,
	PaidSocialSettingsAdmin,
	PaidSocialState,
} from "./paidSocial.models";

export const PAID_SOCIAL_KEY = "paid_social";

const stateKey = (practiceId: string | null | undefined) => [PAID_SOCIAL_KEY, "state", practiceId ?? null];

/** Keeps the query's flags (isError etc.) but never hands the caller undefined data. */
function withFallback<T>(q: UseQueryResult<T>, fallback: T): UseQueryResult<T> & { data: T } {
	return { ...q, data: q.isError || q.data === undefined ? fallback : q.data } as UseQueryResult<T> & { data: T };
}

function errorMessage(err: unknown, fallback: string): string {
	return (err as { message?: string } | null)?.message || fallback;
}

/** Refresh every paid social query (state, links, admin lists, excluded ids). */
function invalidatePaidSocial(qc: ReturnType<typeof useQueryClient>) {
	return qc.invalidateQueries({ queryKey: [PAID_SOCIAL_KEY], exact: false });
}

// ─── Practice-facing queries ──────────────────────────────────────────────

export function usePaidSocialState(practiceId: string | null | undefined, opts?: { enabled?: boolean }) {
	const { user, allowed } = useAuth();
	return useQuery({
		queryKey: stateKey(practiceId),
		queryFn: () => fetchPaidSocialState(practiceId as string),
		enabled: !!user && allowed === true && !!practiceId && opts?.enabled !== false,
		retry: false,
		staleTime: 60_000,
		refetchInterval: 10 * 60_000,
	});
}

/** Every paid social link the caller can see; `[]` on any error. */
export function usePaidSocialLinks(opts?: { enabled?: boolean }) {
	const { user, allowed } = useAuth();
	const q = useQuery({
		queryKey: [PAID_SOCIAL_KEY, "links"],
		queryFn: fetchPaidSocialLinks,
		enabled: !!user && allowed === true && opts?.enabled !== false,
		retry: false,
		staleTime: 60_000,
		refetchInterval: 10 * 60_000,
	});
	return withFallback(q, []);
}

// ─── Practice-facing mutations ────────────────────────────────────────────

export function useFinishPaidSocialSetup() {
	const qc = useQueryClient();
	return useMutation({
		mutationFn: (args: FinishPaidSocialSetupArgs) => finishPaidSocialSetup(args),
		onSuccess: () => invalidatePaidSocial(qc),
		onError: (err) => toast.error(errorMessage(err, "Could not finish the paid social setup.")),
	});
}

export function useSavePaidSocialBrief() {
	const qc = useQueryClient();
	return useMutation({
		mutationFn: (args: SavePaidSocialBriefArgs) => savePaidSocialBrief(args),
		// Also after a refusal (e.g. a colleague changed or sent it): show what is there now.
		onSettled: () => invalidatePaidSocial(qc),
		onError: (err) => toast.error(errorMessage(err, "Could not save the paid social brief.")),
	});
}

export function useDiscardPaidSocialBrief() {
	const qc = useQueryClient();
	return useMutation({
		mutationFn: (briefId: string) => discardPaidSocialBrief(briefId),
		// Also after a refusal (e.g. a colleague already sent it), so the stale draft notice goes.
		onSettled: () => invalidatePaidSocial(qc),
		onError: (err) => toast.error(errorMessage(err, "Could not discard the paid social draft.")),
	});
}

export interface SubmitPaidSocialVariables {
	practiceId: string;
	route: PaidSocialRoute;
	parent: PaidSocialParentRef | null;
	answers: PaidSocialAnswers;
	photos: File[];
	submissionId: string;
	briefId?: string | null;
	submitterName: string;
}

export type SubmitPaidSocialOutcome = SubmitPaidSocialResult & { name: string };

// Single-flight across every instance of the hook: a second submit while one
// is running is ignored (a double click must not create two campaigns).
let submitInFlight = false;

// Photos already uploaded for a submission id that reached the RPC. A retry of
// the same submission (e.g. the response was lost) reuses them instead of
// leaving a second public copy behind, and skips the "already sent" pre-check
// because the SQL answers a replayed submission id with the same campaign.
const attemptedSubmissions = new Map<string, { signature: string; photos: { name: string; url: string }[] }>();

// Submission ids whose admin email this tab has already asked for. A send whose
// response was lost is answered "already_submitted" on the retry; the admins
// were never emailed then, so the retry emails them unless this tab already did.
const adminEmailedFor = new Set<string>();

const filesSignature = (files: File[]) =>
	(files ?? []).map((f) => `${f.name}:${f.size}:${f.lastModified}`).join("|");

function firstError(errors: Record<string, string>): string | null {
	const keys = Object.keys(errors);
	return keys.length ? errors[keys[0]] : null;
}

export function useSubmitPaidSocial() {
	const qc = useQueryClient();
	const { user } = useAuth();

	const mutation = useMutation({
		mutationFn: async (v: SubmitPaidSocialVariables): Promise<SubmitPaidSocialOutcome> => {
			if (!v?.practiceId) throw new Error("No practice selected.");
			const photos = v.photos ?? [];
			const parentId = v.route === "accompany" ? (v.parent?.selectionId ?? null) : null;

			// 1. Validate against what the form was showing.
			const cached = qc.getQueryData<PaidSocialState>(stateKey(v.practiceId));
			if (cached) {
				const msg = firstError(
					validateAnswers(v.route, v.answers, { state: cached, parent: v.parent, photoCount: photos.length }),
				);
				if (msg) throw new Error(msg);
			}

			// 2. Check nothing changed since the form opened (fresh state, also refreshes the cache).
			const fresh = await qc.fetchQuery({
				queryKey: stateKey(v.practiceId),
				queryFn: () => fetchPaidSocialState(v.practiceId),
				staleTime: 0,
				retry: false,
			});
			if (!fresh.enabled) throw new Error("Paid social is switched off at the moment.");
			const prior = attemptedSubmissions.get(v.submissionId);
			if (!prior) {
				if (v.route === "accompany") {
					// No parent: leave it to the validation below, which names the problem.
					const taken =
						!!parentId &&
						fresh.briefs.some((b) => b.parent_selection_id === parentId && b.state === "submitted");
					if (taken) throw new Error("This campaign already has a paid social campaign.");
				} else if (v.briefId) {
					const row = fresh.briefs.find((b) => b.id === v.briefId);
					if (row?.state === "submitted") throw new Error("A colleague has already sent this brief.");
					if (!row || row.state !== "draft") {
						throw new Error("This draft has changed. Close it and open it again.");
					}
				}
			}
			// Settings (notice period, ad spend limits) may have moved on: validate again on the fresh state.
			const freshMsg = firstError(
				validateAnswers(v.route, v.answers, { state: fresh, parent: v.parent, photoCount: photos.length }),
			);
			if (freshMsg) throw new Error(freshMsg);

			// 3. Upload photos (or reuse the ones a failed attempt already uploaded).
			const signature = filesSignature(photos);
			const uploaded =
				prior && prior.signature === signature
					? prior.photos
					: photos.length
						? await uploadPaidSocialPhotos(v.practiceId, photos)
						: [];

			// 4. Build the brief, the description and the name.
			const built = buildSubmission({
				route: v.route,
				parent: v.route === "accompany" && v.parent ? snapshotFromParentRef(v.parent) : null,
				answers: v.answers,
				state: fresh,
				photos: uploaded,
				submissionId: v.submissionId,
				submitterName: v.submitterName,
			});

			// 5. Send. The SQL is idempotent on submission id.
			attemptedSubmissions.set(v.submissionId, { signature, photos: uploaded });
			const result = await submitPaidSocial({
				practiceId: v.practiceId,
				route: v.route,
				parentSelectionId: parentId,
				submissionId: v.submissionId,
				name: built.name,
				description: built.description,
				from: built.from,
				to: built.to,
				brief: built.brief,
				answers: built.answers,
				briefId: v.route === "standalone" ? (v.briefId ?? null) : null,
			});
			attemptedSubmissions.delete(v.submissionId);
			return { ...result, name: built.name };
		},

		onSuccess: (result, v) => {
			invalidatePaidSocial(qc);
			qc.invalidateQueries({ queryKey: [DatabaseTables.CampaignsCatalog], exact: false });
			qc.invalidateQueries({ queryKey: [DatabaseTables.Selections], exact: false });
			qc.invalidateQueries({ queryKey: [RPCFunctions.GetPlans], exact: false });
			qc.invalidateQueries({ queryKey: [DatabaseTables.Notifications], exact: false });

			// A replay must not email the admins or queue onboarding a second time,
			// unless this tab never got as far as doing it (the response was lost).
			if (!result.already_submitted || !adminEmailedFor.has(v.submissionId)) {
				adminEmailedFor.add(v.submissionId);
				if (result.notification_id) {
					sendNotificationEmail({ notificationId: result.notification_id });
				}
				if (user?.id) queuePracticeOnboardingEmail(v.practiceId, user.id);
			}
			// No actor email and no bespokeAdded notification: both say "bespoke".
		},

		onError: (err) => toast.error(errorMessage(err, "Could not send the paid social brief.")),

		onSettled: () => {
			submitInFlight = false;
		},
	});

	const { mutate: rawMutate, mutateAsync: rawMutateAsync } = mutation;

	const mutate = useCallback<typeof rawMutate>(
		(variables, options) => {
			if (submitInFlight) return;
			submitInFlight = true;
			rawMutate(variables, options);
		},
		[rawMutate],
	);

	/** Resolves to undefined when ignored because another submit is running. */
	const mutateAsync = useCallback(
		async (
			variables: SubmitPaidSocialVariables,
			options?: Parameters<typeof rawMutateAsync>[1],
		): Promise<SubmitPaidSocialOutcome | undefined> => {
			if (submitInFlight) return undefined;
			submitInFlight = true;
			return rawMutateAsync(variables, options);
		},
		[rawMutateAsync],
	);

	return { ...mutation, mutate, mutateAsync };
}

// ─── Admin ────────────────────────────────────────────────────────────────

export function usePaidSocialAdminMeta() {
	const { user, allowed, isAdmin } = useAuth();
	return useQuery({
		queryKey: [PAID_SOCIAL_KEY, "admin_meta"],
		queryFn: fetchPaidSocialAdminMeta,
		enabled: !!user && allowed === true && isAdmin,
		retry: false,
		staleTime: 5 * 60_000,
	});
}

export function usePaidSocialAccessQueue(opts?: { enabled?: boolean }) {
	const { user, allowed, isAdmin } = useAuth();
	return useQuery({
		queryKey: [PAID_SOCIAL_KEY, "access_queue"],
		queryFn: fetchPaidSocialAccessQueue,
		enabled: !!user && allowed === true && isAdmin && opts?.enabled !== false,
		retry: false,
	});
}

export function useSetPaidSocialAccess() {
	const qc = useQueryClient();
	return useMutation({
		mutationFn: (args: { practiceId: string; action: PaidSocialAccessAction; note?: string | null }) =>
			setPaidSocialAccess(args),
		onSuccess: () => invalidatePaidSocial(qc),
		onError: (err) => toast.error(errorMessage(err, "Could not update the access check.")),
	});
}

export function usePaidSocialAdminCampaigns(opts?: { enabled?: boolean }) {
	const { user, allowed, isAdmin } = useAuth();
	return useQuery({
		queryKey: [PAID_SOCIAL_KEY, "admin_campaigns"],
		queryFn: fetchPaidSocialAdminCampaigns,
		enabled: !!user && allowed === true && isAdmin && opts?.enabled !== false,
		retry: false,
	});
}

export function useSavePaidSocialResults() {
	const qc = useQueryClient();
	return useMutation({
		mutationFn: (args: { briefId: string; results: PaidSocialResults }) => savePaidSocialResults(args),
		onSuccess: () => invalidatePaidSocial(qc),
		onError: (err) => toast.error(errorMessage(err, "Could not save the results.")),
	});
}

export function useUpdatePaidSocialSettings() {
	const qc = useQueryClient();
	return useMutation({
		mutationFn: (patch: Partial<PaidSocialSettingsAdmin>) => updatePaidSocialSettings(patch),
		onSuccess: () => invalidatePaidSocial(qc),
		onError: (err) => toast.error(errorMessage(err, "Could not save the paid social settings.")),
	});
}

/** Catalogue ids tagged "not for paid social"; `[]` on error (check `isError` to hide the column). */
export function usePaidSocialExcludedCampaigns(opts?: { enabled?: boolean }) {
	const { user, allowed, isAdmin } = useAuth();
	const q = useQuery({
		queryKey: [PAID_SOCIAL_KEY, "excluded"],
		queryFn: fetchPaidSocialExcludedCampaigns,
		enabled: !!user && allowed === true && isAdmin && opts?.enabled !== false,
		retry: false,
	});
	return withFallback(q, []);
}

export function useSetPaidSocialCampaignExcluded() {
	const qc = useQueryClient();
	return useMutation({
		mutationFn: (args: { campaignId: string; excluded: boolean }) => setPaidSocialCampaignExcluded(args),
		onSuccess: () => invalidatePaidSocial(qc),
		onError: (err) => toast.error(errorMessage(err, "Could not update the paid social tag.")),
	});
}
