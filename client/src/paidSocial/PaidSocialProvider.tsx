// Paid social: the practice-side provider.
//
// Holds the practice's paid social state, starts paid social after an add
// when the practice ticked it, and owns the overlays (setup, form, sent, guide).
// Everything fails closed: outside the provider, while loading, on any error,
// in United View or when the switch does not cover the practice, `enabled` is
// false and every component renders nothing.

import {
	Component,
	createContext,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
	type ErrorInfo,
	type ReactNode,
} from "react";
import { useSearchParams } from "react-router-dom";
import { getDefaultZIndex } from "@mantine/core";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/shared/AuthProvider";
import { usePractice } from "@/shared/PracticeProvider";
import { fetchPaidSocialState } from "./paidSocial.api";
import { PAID_SOCIAL_KEY, usePaidSocialState } from "./paidSocial.hooks";
import {
	budgetLimits,
	canAccompany as canAccompanyLogic,
	derivePaidSocialStatus,
	paidSocialFirstScreen,
	parseDateKey,
	type PaidSocialAccompanyReason,
} from "./paidSocial.logic";
import type {
	PaidSocialBriefRow,
	PaidSocialDisplayStatus,
	PaidSocialParentRef,
	PaidSocialParentSnapshot,
	PaidSocialResults,
	PaidSocialRoute,
	PaidSocialSetup as PaidSocialSetupRow,
	PaidSocialState,
} from "./paidSocial.models";
import PaidSocialSetup from "./components/PaidSocialSetup";
import PaidSocialForm from "./components/PaidSocialForm";
import PaidSocialSent, { type PaidSocialSentInfo } from "./components/PaidSocialSent";
import PaidSocialGuide from "./components/PaidSocialGuide";

// ─── Public contract ──────────────────────────────────────────────────────

export interface PaidSocialContextValue {
	enabled: boolean; // state loaded AND state.enabled AND not united view
	loading: boolean;
	state: PaidSocialState | null;
	isAdmin: boolean;
	/** A paid social overlay is open: a drawer underneath must not close on Escape. */
	overlayOpen: boolean;
	/**
	 * After an add with "Add paid social to this campaign" ticked: starts its
	 * brief (as `start` does) once the add's own pop-up has closed. Never throws.
	 */
	startAfterAdd(parent: PaidSocialParentRef): void;
	/**
	 * The add screen's tick box calls this while it is mounted (its pop-up or
	 * form is open or closing) and calls the returned release when it unmounts.
	 */
	registerAddScreen(): () => void;
	start(opts: { route: "standalone" } | { route: "accompany"; parent: PaidSocialParentRef }): void;
	openSetup(step?: 1 | 2): void;
	openGuide(): void;
	briefForParent(selectionId?: string | null): PaidSocialBriefRow | undefined;
	briefForSelection(selectionId?: string | null): PaidSocialBriefRow | undefined;
	statusFor(row: {
		selection_id?: string | null;
		status?: string | null;
		selection_from_date?: string | null;
		selection_to_date?: string | null;
	}): PaidSocialDisplayStatus | null;
	canAccompany(parent: PaidSocialParentRef): { ok: boolean; reason?: string };
}

type StartTarget =
	| { route: "standalone" }
	| {
			route: "accompany";
			parent: PaidSocialParentRef;
			/**
			 * Started by ticking "Add paid social to this campaign" while adding
			 * the campaign (set by startAfterAdd only). Closing the setup or the
			 * brief before it is sent then asks first and says where paid social
			 * can be added later.
			 */
			afterAdd?: boolean;
	  };

const OFF: PaidSocialContextValue = {
	enabled: false,
	loading: false,
	state: null,
	isAdmin: false,
	overlayOpen: false,
	startAfterAdd: () => undefined,
	registerAddScreen: () => () => undefined,
	start: () => undefined,
	openSetup: () => undefined,
	openGuide: () => undefined,
	briefForParent: () => undefined,
	briefForSelection: () => undefined,
	statusFor: () => null,
	canAccompany: () => ({ ok: false, reason: "not_eligible" }),
};

const PaidSocialCtx = createContext<PaidSocialContextValue | null>(null);

/** Soft fallback: outside the provider paid social is simply off. */
export function usePaidSocial(): PaidSocialContextValue {
	return useContext(PaidSocialCtx) ?? OFF;
}

// ─── Error boundary ───────────────────────────────────────────────────────

interface PaidSocialBoundaryProps {
	children?: ReactNode;
	/** Called once after a render error (e.g. to close the overlay that failed). */
	onError?: (error: unknown) => void;
	/** When this value changes after a failure, the children get another try. */
	resetKey?: unknown;
}

/**
 * Hides a failing paid social component instead of letting the error reach
 * the planner. Renders nothing after a render error and logs it.
 */
export class PaidSocialBoundary extends Component<PaidSocialBoundaryProps, { failed: boolean }> {
	state = { failed: false };

	static getDerivedStateFromError() {
		return { failed: true };
	}

	componentDidCatch(error: unknown, info: ErrorInfo) {
		console.error("[Paid social] A paid social component failed and was hidden:", error, info?.componentStack);
		try {
			this.props.onError?.(error);
		} catch (err) {
			console.error("[Paid social] onError failed:", err);
		}
	}

	componentDidUpdate(prev: PaidSocialBoundaryProps) {
		if (this.state.failed && !Object.is(prev.resetKey, this.props.resetKey)) {
			this.setState({ failed: false });
		}
	}

	render() {
		return this.state.failed ? null : (this.props.children ?? null);
	}
}

// ─── State hygiene ────────────────────────────────────────────────────────

function str(v: unknown): string {
	return typeof v === "string" ? v.trim() : "";
}

function strOrNull(v: unknown): string | null {
	return typeof v === "string" && v.trim() ? v : null;
}

function isObject(v: unknown): v is Record<string, any> {
	return !!v && typeof v === "object" && !Array.isArray(v);
}

/**
 * Checks and normalises what the server sent, so no paid social screen ever
 * reads a missing or oddly typed field. Returns null when the essentials are
 * missing (treated as "paid social is off").
 */
function sanitiseState(raw: unknown): PaidSocialState | null {
	if (!isObject(raw)) return null;
	const p = raw.practice;
	const s = raw.settings;
	if (!isObject(p) || !str(p.id) || !isObject(s)) return null;

	// An older database sends budget_tiers and no limits: the fall-backs apply.
	const budget = budgetLimits(s);
	const lead = Number(s.lead_days);
	const sla = Number(s.access_sla_working_days);

	let setup: PaidSocialSetupRow | null = null;
	if (isObject(raw.setup) && str(raw.setup.access_status)) {
		const r = raw.setup;
		setup = {
			...(r as PaidSocialSetupRow),
			partner_added: !!r.partner_added,
			overdue: !!r.overdue,
			waiting_working_days: typeof r.waiting_working_days === "number" ? r.waiting_working_days : null,
		};
	}

	// A retired "not_now" row counts as no row: the campaign shows "+ Add paid
	// social", and saving or sending its brief turns that row into a draft or sends it.
	const briefs: PaidSocialBriefRow[] = (Array.isArray(raw.briefs) ? raw.briefs : [])
		.filter((b: unknown) => isObject(b) && str(b.id) && str(b.state) && b.state !== "not_now" && str(b.route))
		.map((b: Record<string, any>) => ({
			...(b as PaidSocialBriefRow),
			orphaned: !!b.orphaned,
			answers: isObject(b.answers) ? b.answers : {},
			results: isObject(b.results) ? (b.results as PaidSocialResults) : null,
			parent_snapshot: isObject(b.parent_snapshot) ? (b.parent_snapshot as PaidSocialParentSnapshot) : null,
		}));

	return {
		enabled: raw.enabled === true,
		is_admin: raw.is_admin === true,
		today: str(raw.today),
		practice: {
			id: String(p.id),
			name: str(p.name),
			address: strOrNull(p.address),
			post_code: strOrNull(p.post_code),
			website: strOrNull(p.website),
			phone: strOrNull(p.phone),
		},
		settings: {
			lead_days: Number.isFinite(lead) && lead >= 0 ? Math.floor(lead) : 30,
			contact_name: str(s.contact_name),
			contact_email: str(s.contact_email),
			meta_business_id: strOrNull(s.meta_business_id),
			budget_min: budget.min,
			budget_max: budget.max,
			budget_step: budget.step,
			access_sla_working_days: Number.isFinite(sla) && sla > 0 ? Math.floor(sla) : 2,
		},
		setup,
		briefs,
		excluded_campaign_ids: (Array.isArray(raw.excluded_campaign_ids) ? raw.excluded_campaign_ids : []).filter(
			(id: unknown): id is string => typeof id === "string",
		),
	};
}

export function hasPaidSocialResults(r: PaidSocialResults | null | undefined): boolean {
	if (!isObject(r)) return false;
	const nums = [r.reach, r.frequency, r.engagements, r.page_visits];
	return nums.some((n) => n !== null && n !== undefined && Number.isFinite(Number(n))) || !!str(r.note);
}

/** A sentence for why a campaign cannot be accompanied right now. */
function accompanyMessage(reason: PaidSocialAccompanyReason | undefined, state: PaidSocialState): string {
	const who = state.settings.contact_name || "the paid social team";
	const email = state.settings.contact_email;
	switch (reason) {
		case "already":
			return "This campaign already has a paid social campaign.";
		case "lead_time":
			return (
				`Paid social needs ${state.settings.lead_days} days' notice.` +
				(email ? ` Email ${who} at ${email} if you need it sooner.` : "")
			);
		case "ended":
			return "This campaign has already ended.";
		case "excluded":
			return "This campaign isn't available for paid social.";
		default:
			return "Paid social can't be added to this campaign.";
	}
}

function briefForParentIn(st: PaidSocialState | null, selectionId?: string | null) {
	return selectionId
		? st?.briefs.find((b) => b.parent_selection_id === selectionId && !b.orphaned)
		: undefined;
}

// ─── Provider ─────────────────────────────────────────────────────────────

interface SetupOverlay {
	open: boolean;
	step: 1 | 2;
	/** Where the user was heading; the form opens after setup finishes. */
	then: StartTarget | null;
	/** Opened from the banner / a link: show the read-only summary when settled. */
	summary: boolean;
	key: number;
}

interface FormOverlay {
	open: boolean;
	target: StartTarget;
	draft: PaidSocialBriefRow | null;
	key: number;
}

// After an add, once its pop-up or form has gone: a short pause before paid social opens.
const START_AFTER_ADD_DELAY_MS = 300;

type OverlayId = "form" | "setup" | "sent" | "guide";
const OVERLAY_IDS: OverlayId[] = ["form", "setup", "sent", "guide"];
// Every Mantine modal and drawer sits at this z-index, and between equals the
// one whose portal was added last wins, whatever was opened last. Paid social
// overlays sit just above it, the latest opened on top. Popovers (date pickers,
// select dropdowns) sit at 300, so they still open above any of these.
const OVERLAY_BASE_Z = getDefaultZIndex("modal");

export interface PaidSocialLayer {
	zIndex: number;
	/** The overlay opened last: the only one Escape closes. */
	topmost: boolean;
}

export function PaidSocialProvider({ children }: { children: ReactNode }) {
	const qc = useQueryClient();
	const { user, allowed, isAdmin: authIsAdmin } = useAuth();
	const { activePracticeId, unitedView } = usePractice();
	const [searchParams, setSearchParams] = useSearchParams();

	const queryEnabled = !!user && allowed === true && !!activePracticeId && !unitedView;
	const q = usePaidSocialState(activePracticeId, { enabled: queryEnabled });

	// React Query keeps the last good data through a failed refetch: open
	// overlays keep using it so a background blip never wipes a half-filled
	// form, while `enabled` (everything else) goes off on any error.
	const lastGood = useMemo(() => sanitiseState(q.data), [q.data]);
	const overlayState = queryEnabled ? lastGood : null;
	const state = queryEnabled && !q.isError ? lastGood : null;
	const enabled = !!state?.enabled;
	const isAdmin = state ? state.is_admin : authIsAdmin;

	// Overlays
	const [setup, setSetup] = useState<SetupOverlay>({ open: false, step: 1, then: null, summary: false, key: 0 });
	const [form, setForm] = useState<FormOverlay | null>(null);
	const [sent, setSent] = useState<PaidSocialSentInfo | null>(null);
	const [sentOpen, setSentOpen] = useState(false);
	const [guideOpen, setGuideOpen] = useState(false);

	const anyOpen = setup.open || !!form?.open || sentOpen || guideOpen;

	// Which overlays are open, in the order they were opened, and the z-index
	// each one got when it opened. A closed overlay keeps its z-index so it
	// animates out where it was. Recomputing gives the same result, so a
	// repeated render (StrictMode) is harmless.
	const formOpen = !!form?.open;
	const layersRef = useRef<{ order: OverlayId[]; z: Partial<Record<OverlayId, number>> }>({ order: [], z: {} });
	const layers = useMemo(() => {
		const openNow: Record<OverlayId, boolean> = {
			form: formOpen,
			setup: setup.open,
			sent: sentOpen,
			guide: guideOpen,
		};
		const prev = layersRef.current;
		const order = prev.order.filter((id) => openNow[id]);
		const added = OVERLAY_IDS.filter((id) => openNow[id] && !order.includes(id));
		const z = { ...prev.z };
		if (added.length) {
			order.push(...added);
			order.forEach((id, i) => {
				z[id] = OVERLAY_BASE_Z + 1 + i;
			});
		}
		layersRef.current = { order, z };
		return layersRef.current;
	}, [formOpen, setup.open, sentOpen, guideOpen]);
	const layer = (id: OverlayId): PaidSocialLayer => ({
		zIndex: layers.z[id] ?? OVERLAY_BASE_Z + 1,
		topmost: layers.order[layers.order.length - 1] === id,
	});

	// Refs so callbacks captured by other hooks (startAfterAdd from an add hook) see
	// the current values without being recreated.
	const stateRef = useRef<PaidSocialState | null>(null);
	const enabledRef = useRef(false);
	const anyOpenRef = useRef(false);
	const practiceIdRef = useRef<string | null>(null);
	const queryEnabledRef = useRef(false);
	const setupThenRef = useRef<StartTarget | null>(null);
	stateRef.current = state;
	enabledRef.current = enabled;
	anyOpenRef.current = anyOpen;
	practiceIdRef.current = activePracticeId ?? null;
	queryEnabledRef.current = queryEnabled;
	setupThenRef.current = setup.then;

	const afterAddTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
	// A start after an add waits here while an add screen is still mounted.
	const afterAddWaiting = useRef<(() => void) | null>(null);
	const addScreensRef = useRef(0);
	const startingRef = useRef(false);

	const cancelStartAfterAdd = useCallback(() => {
		if (afterAddTimer.current) clearTimeout(afterAddTimer.current);
		afterAddTimer.current = null;
		afterAddWaiting.current = null;
	}, []);

	const registerAddScreen = useCallback(() => {
		addScreensRef.current += 1;
		let released = false;
		return () => {
			if (released) return;
			released = true;
			addScreensRef.current = Math.max(0, addScreensRef.current - 1);
			if (addScreensRef.current === 0) afterAddWaiting.current?.();
		};
	}, []);

	const closeAll = useCallback(() => {
		cancelStartAfterAdd();
		setSetup((s) => ({ ...s, open: false, then: null }));
		setForm((f) => (f ? { ...f, open: false } : f));
		setSentOpen(false);
		setGuideOpen(false);
	}, [cancelStartAfterAdd]);

	// A different practice, United View or signing out: nothing stays open.
	useEffect(() => {
		closeAll();
	}, [activePracticeId, queryEnabled, closeAll]);

	// Switched off (or the practice taken out of the pilot) while something was
	// open: the overlays stop rendering, so their open flags must not linger.
	// Otherwise `overlayOpen` would stay true (campaign drawers would ignore
	// Escape) and the form would pop back up if it were switched on again.
	// A failed refetch keeps the last good state, so a network blip closes nothing.
	const overlaysUsable = !!overlayState?.enabled;
	useEffect(() => {
		if (!overlaysUsable) closeAll();
	}, [overlaysUsable, closeAll]);

	useEffect(() => cancelStartAfterAdd, [cancelStartAfterAdd]);

	const fetchFresh = useCallback(
		async (practiceId: string): Promise<PaidSocialState | null> => {
			const raw = await qc.fetchQuery({
				queryKey: [PAID_SOCIAL_KEY, "state", practiceId],
				queryFn: () => fetchPaidSocialState(practiceId),
				staleTime: 0,
				retry: false,
			});
			return sanitiseState(raw);
		},
		[qc],
	);

	const openForm = useCallback((target: StartTarget, st: PaidSocialState) => {
		const draft =
			(target.route === "accompany"
				? st.briefs.find(
						(b) =>
							b.route === "accompany" &&
							b.state === "draft" &&
							!b.orphaned &&
							b.parent_selection_id === target.parent.selectionId,
					)
				: st.briefs.find((b) => b.route === "standalone" && b.state === "draft")) ?? null;
		setForm((f) => ({ open: true, target, draft, key: (f?.key ?? 0) + 1 }));
	}, []);

	const openSetupWith = useCallback(
		(step: 1 | 2, then: StartTarget | null, summary: boolean) => {
			const st = stateRef.current;
			// The step 1 tick is part of setup: never skip it for a practice that has not done it.
			const neverStarted = !st?.setup?.setup_completed_at && !st?.setup?.expectations_ack_at;
			setSetup((s) => ({
				open: true,
				step: neverStarted ? 1 : step,
				then,
				summary,
				key: s.key + 1,
			}));
		},
		[],
	);

	// ── start ─────────────────────────────────────────────────────────────
	const runStart = useCallback(
		async (opts: StartTarget) => {
			if (!opts || startingRef.current) return;
			const practiceId = practiceIdRef.current;
			if (!practiceId || !queryEnabledRef.current) return;
			startingRef.current = true;
			try {
				let fresh: PaidSocialState | null;
				try {
					fresh = await fetchFresh(practiceId);
				} catch (err) {
					console.error("[Paid social] could not refresh before starting:", err);
					toast.error("Paid social isn't available right now. Please try again.");
					return;
				}
				if (!fresh?.enabled || practiceIdRef.current !== practiceId) return;

				let target: StartTarget = { route: "standalone" };
				if (opts.route === "accompany") {
					if (!opts.parent?.selectionId) return;
					const check = canAccompanyLogic(opts.parent, fresh);
					if (!check.ok) {
						toast.info(accompanyMessage(check.reason, fresh));
						return;
					}
					target = { route: "accompany", parent: opts.parent, ...(opts.afterAdd ? { afterAdd: true } : {}) };
				}

				// Admins may send for a practice without doing its setup (design section 11.3).
				// Once the access is confirmed, setup is never asked for again.
				// The rule lives in paidSocialFirstScreen, which the add screens'
				// tick box also reads to say what will open.
				const first = paidSocialFirstScreen(fresh);
				if (first === "setup") {
					openSetupWith(1, target, false);
					return;
				}
				if (first === "fix_access") {
					openSetupWith(2, target, false);
					return;
				}
				openForm(target, fresh);
			} finally {
				startingRef.current = false;
			}
		},
		[fetchFresh, openForm, openSetupWith],
	);

	const start = useCallback(
		(opts: StartTarget) => {
			void runStart(opts);
		},
		[runStart],
	);

	// ── start after an add ────────────────────────────────────────────────
	const startAfterAdd = useCallback(
		(parent: PaidSocialParentRef) => {
			try {
				if (!parent?.selectionId || !enabledRef.current) return;
				cancelStartAfterAdd();
				const practiceAtCall = practiceIdRef.current;
				// Called from the add's own onSuccess. Wait until no add screen is
				// mounted: the pop-up has closed (a bespoke form stays open until
				// the add's emails are done) or vanished with its campaign card.
				const startWhenClosed = () => {
					afterAddWaiting.current = null;
					if (addScreensRef.current > 0) {
						afterAddWaiting.current = startWhenClosed;
						return;
					}
					afterAddTimer.current = setTimeout(() => {
						afterAddTimer.current = null;
						// Switched practice or off meanwhile, or another paid social overlay opened: nothing opens.
						if (practiceIdRef.current !== practiceAtCall || !enabledRef.current || anyOpenRef.current) return;
						// Another add screen opened meanwhile: wait for that one too.
						if (addScreensRef.current > 0) startWhenClosed();
						else start({ route: "accompany", parent, afterAdd: true });
					}, START_AFTER_ADD_DELAY_MS);
				};
				startWhenClosed();
			} catch (err) {
				// Called from add hooks: a paid social fault must never break the add.
				console.error("[Paid social] start after add failed:", err);
			}
		},
		[cancelStartAfterAdd, start],
	);

	const openSetup = useCallback(
		(step?: 1 | 2) => {
			const st = stateRef.current;
			if (!enabledRef.current || !st) return;
			openSetupWith(step ?? (st.setup?.setup_completed_at ? 2 : 1), null, true);
		},
		[openSetupWith],
	);

	const openGuide = useCallback(() => {
		if (!enabledRef.current) return;
		setGuideOpen(true);
	}, []);

	// After setup, carry on to the form the user was heading for.
	const handleSetupFinished = useCallback(async () => {
		const then = setupThenRef.current;
		setSetup((s) => ({ ...s, open: false, then: null }));
		if (!then) return;
		const practiceId = practiceIdRef.current;
		let fresh = stateRef.current;
		if (practiceId) {
			try {
				fresh = (await fetchFresh(practiceId)) ?? fresh;
			} catch (err) {
				console.error("[Paid social] could not refresh after setup:", err);
			}
		}
		if (!fresh?.enabled || practiceIdRef.current !== practiceId) return;
		openForm(then, fresh);
	}, [fetchFresh, openForm]);

	// ── ?paidSocialSetup=1|2 (the "problem" email links here) ───────────────
	const setupParam = searchParams.get("paidSocialSetup");
	const waitingForPracticeParam = searchParams.has("practice");
	useEffect(() => {
		if (!setupParam) return;
		// PracticeProvider applies ?practice= first; wait so setup opens for the right practice.
		if (waitingForPracticeParam || !queryEnabled || q.status === "pending") return;
		if (enabled && (setupParam === "1" || setupParam === "2")) {
			openSetup(setupParam === "2" ? 2 : 1);
		}
		const next = new URLSearchParams(searchParams);
		next.delete("paidSocialSetup");
		setSearchParams(next, { replace: true });
	}, [setupParam, waitingForPracticeParam, queryEnabled, q.status, enabled, openSetup, searchParams, setSearchParams]);

	// ── Lookups ───────────────────────────────────────────────────────────
	const briefForParent = useCallback(
		(selectionId?: string | null) => (enabled ? briefForParentIn(state, selectionId) : undefined),
		[enabled, state],
	);

	const briefForSelection = useCallback(
		(selectionId?: string | null) =>
			enabled && selectionId ? state?.briefs.find((b) => b.selection_id === selectionId) : undefined,
		[enabled, state],
	);

	const statusFor = useCallback<PaidSocialContextValue["statusFor"]>(
		(row) => {
			if (!enabled || !state || !row) return null;
			try {
				const brief = row.selection_id
					? state.briefs.find((b) => b.selection_id === row.selection_id)
					: undefined;
				return derivePaidSocialStatus({
					state: brief?.state ?? "submitted",
					selectionStatus: row.status ?? null,
					accessStatus: state.setup?.access_status ?? null,
					from: row.selection_from_date ?? null,
					to: row.selection_to_date ?? null,
					hasResults: hasPaidSocialResults(brief?.results),
					contactName: state.settings.contact_name,
					today: parseDateKey(state.today) ?? undefined,
				});
			} catch (err) {
				console.error("[Paid social] status failed:", err);
				return null;
			}
		},
		// While paid social is off the answer is always null, so the function must
		// not change with `state` (a failed background refresh flips it to null and
		// back): the table view rebuilds its cells whenever this function changes.
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[enabled, enabled ? state : null],
	);

	const canAccompany = useCallback(
		(parent: PaidSocialParentRef) => {
			if (!enabled || !state || !parent) return { ok: false, reason: "not_eligible" };
			try {
				return canAccompanyLogic(parent, state);
			} catch (err) {
				console.error("[Paid social] eligibility check failed:", err);
				return { ok: false, reason: "not_eligible" };
			}
		},
		[enabled, state],
	);

	const value = useMemo<PaidSocialContextValue>(
		() => ({
			enabled,
			loading: queryEnabled && q.isLoading,
			state,
			isAdmin,
			overlayOpen: anyOpen && overlaysUsable,
			startAfterAdd,
			registerAddScreen,
			start,
			openSetup,
			openGuide,
			briefForParent,
			briefForSelection,
			statusFor,
			canAccompany,
		}),
		[
			enabled,
			queryEnabled,
			q.isLoading,
			state,
			isAdmin,
			anyOpen,
			overlaysUsable,
			startAfterAdd,
			registerAddScreen,
			start,
			openSetup,
			openGuide,
			briefForParent,
			briefForSelection,
			statusFor,
			canAccompany,
		],
	);

	// ── Overlay handlers ──────────────────────────────────────────────────
	const handleSent = (info: {
		selectionId: string;
		name: string;
		route: PaidSocialRoute;
		parentName: string | null;
	}) => {
		setForm((f) => (f ? { ...f, open: false } : f));
		setSent(info);
		setSentOpen(true);
	};

	const formTarget = form?.target ?? null;

	return (
		<PaidSocialCtx.Provider value={value}>
			{children}

			{overlayState && form && formTarget && (
				<PaidSocialBoundary
					resetKey={form.key}
					onError={() => setForm((f) => (f ? { ...f, open: false } : f))}
				>
					<PaidSocialForm
						key={form.key}
						opened={form.open}
						onClose={() => setForm((f) => (f ? { ...f, open: false } : f))}
						route={formTarget.route}
						parent={formTarget.route === "accompany" ? formTarget.parent : null}
						afterAdd={formTarget.route === "accompany" && !!formTarget.afterAdd}
						state={overlayState}
						draft={form.draft}
						onSent={handleSent}
						onOpenGuide={() => setGuideOpen(true)}
						onOpenSetup={(step) => openSetupWith(step ?? 2, null, true)}
						onOpenSavedDraft={() => start(formTarget)}
						layer={layer("form")}
					/>
				</PaidSocialBoundary>
			)}

			{overlayState && (
				<PaidSocialSetup
					key={setup.key}
					opened={setup.open}
					onClose={() => setSetup((s) => ({ ...s, open: false, then: null }))}
					state={overlayState}
					initialStep={setup.step}
					showSummaryWhenSettled={setup.summary}
					leaveNotice={
						setup.then?.route === "accompany" && setup.then.afterAdd
							? { campaignName: setup.then.parent.name }
							: null
					}
					onFinished={() => void handleSetupFinished()}
					layer={layer("setup")}
				/>
			)}

			{overlayState && sent && (
				<PaidSocialSent
					opened={sentOpen}
					onClose={() => setSentOpen(false)}
					sent={sent}
					state={overlayState}
					layer={layer("sent")}
				/>
			)}

			{overlayState && (
				<PaidSocialGuide
					opened={guideOpen}
					onClose={() => setGuideOpen(false)}
					settings={overlayState.settings}
					backLabel={form?.open ? "Back to my brief" : "Close"}
					layer={layer("guide")}
				/>
			)}
		</PaidSocialCtx.Provider>
	);
}

export default PaidSocialProvider;
