import {
	Alert,
	Anchor,
	Badge,
	Box,
	Button,
	Checkbox,
	Flex,
	Group,
	Modal,
	Paper,
	Stack,
	Stepper,
	Text,
	TextInput,
	useMantineTheme,
} from "@mantine/core";
import {
	IconAlertTriangle,
	IconArrowLeft,
	IconArrowRight,
	IconCalendar,
	IconChecklist,
	IconChevronRight,
	IconCircleCheck,
	IconClock,
	IconCurrencyPound,
	IconDeviceFloppy,
	IconGift,
	IconHelpCircle,
	IconPalette,
	IconPhoto,
	IconSend,
	IconSpeakerphone,
	IconTarget,
	IconTrash,
	IconUsers,
} from "@tabler/icons-react";
import { format, isValid } from "date-fns";
import { useEffect, useId, useRef, useState } from "react";
import { useMediaQuery } from "@mantine/hooks";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import StyledButton from "@/components/styledButton/StyledButton";
import GradientDivider from "@/components/gradientDivider/GradientDivider";
import { useAuth } from "@/shared/AuthProvider";
import { useIsMobile } from "@/shared/shared.hooks";
import {
	PAID_SOCIAL_AVOID_MAX,
	PAID_SOCIAL_LEAVE_REMINDER_ID,
	PAID_SOCIAL_LEAVE_REMINDER_MS,
	cleanLinks,
	defaultAnswers,
	forwardJumpStop,
	leaveAfterAddText,
	normaliseDraftAnswers,
	parseDateKey,
	sameLinks,
	savedBriefPointer,
	stepOfField,
	validateAnswers,
} from "@/paidSocial/paidSocial.logic";
import {
	PAID_SOCIAL_KEY,
	useDiscardPaidSocialBrief,
	useSavePaidSocialBrief,
	useSubmitPaidSocial,
} from "@/paidSocial/paidSocial.hooks";
import { fetchPaidSocialState } from "@/paidSocial/paidSocial.api";
import { newUuid } from "@/paidSocial/paidSocial.uuid";
import type { PaidSocialLayer } from "@/paidSocial/PaidSocialProvider";
import type {
	PaidSocialAnswers,
	PaidSocialBriefRow,
	PaidSocialParentRef,
	PaidSocialRoute,
	PaidSocialState,
} from "@/paidSocial/paidSocial.models";
import FieldSection from "./fields/FieldSection";
import DatesField from "./fields/DatesField";
import BudgetField from "./fields/BudgetField";
import FocusField from "./fields/FocusField";
import ArtworkField from "./fields/ArtworkField";
import OfferFields from "./fields/OfferFields";
import AudienceFields from "./fields/AudienceFields";
import PhotosField from "./fields/PhotosField";
import LinksField from "./fields/LinksField";
import CheckAndSend from "./fields/CheckAndSend";

export interface PaidSocialFormProps {
	opened: boolean;
	/** Closed without sending (after an optional save). */
	onClose: () => void;
	route: PaidSocialRoute;
	/** Set for route "accompany", null for "standalone". */
	parent: PaidSocialParentRef | null;
	/** The practice's current state (settings, setup, practice, briefs). */
	state: PaidSocialState;
	/** When set, resume it: answers pre-filled, "Last saved by <name>" shown. */
	draft: PaidSocialBriefRow | null;
	/**
	 * Opened straight after its campaign was added with "Add paid social to
	 * this campaign" ticked. Closing before the brief is sent then always
	 * asks first, and says where paid social can be added later.
	 */
	afterAdd?: boolean;
	onSent: (sent: {
		selectionId: string;
		name: string;
		route: PaidSocialRoute;
		parentName: string | null;
	}) => void;
	onOpenGuide: () => void;
	onOpenSetup: (step?: 1 | 2) => void;
	/** Reopen the form on the draft a colleague saved while this one was open. */
	onOpenSavedDraft?: () => void;
	/** Stacking among the paid social overlays (set by the provider). */
	layer?: PaidSocialLayer;
}

type Step = 1 | 2 | 3 | 4 | 5 | 6;

const STEPS: { step: Step; label: string }[] = [
	{ step: 1, label: "Focus" },
	{ step: 2, label: "Offer and message" },
	{ step: 3, label: "Who and where" },
	{ step: 4, label: "Budget and dates" },
	{ step: 5, label: "Artwork and photos" },
	{ step: 6, label: "Check and send" },
];

/** Answers whose messages go away when a related answer changes. */
const RELATED_ERRORS: Record<string, string[]> = {
	from: ["from", "to", "parent"],
	to: ["from", "to"],
	focus: ["focus", "offer"],
	cta: ["cta", "link"],
	artwork: ["artwork", "photos"],
	links: ["links", "photo_consent"],
	// "Choose a distance, or name the towns": either answer settles it.
	radius_miles: ["area"],
	area_notes: ["area"],
};

/**
 * Next and Send share a spot in the footer. A press this soon after the step
 * changed was meant for the button that was there before (a double-click,
 * or Enter pressed twice), so it is ignored.
 */
const STEP_CHANGE_GUARD_MS = 500;

function longDate(key: string | null | undefined): string {
	const d = parseDateKey(key);
	return d ? format(d, "d MMM yyyy") : "";
}

function lastSavedLine(draft: PaidSocialBriefRow | null): string | null {
	if (!draft || draft.state !== "draft") return null;
	const when = draft.updated_at ? new Date(draft.updated_at) : null;
	const whenText = when && isValid(when) ? ` on ${format(when, "d MMM yyyy 'at' HH:mm")}` : "";
	const who = typeof draft.updated_by_name === "string" ? draft.updated_by_name.trim() : "";
	if (!who && !whenText) return null;
	return `Last saved${who ? ` by ${who}` : ""}${whenText}`;
}

interface Session {
	key: string;
	submissionId: string;
	/** The draft as it was when the form opened (its updated_at guards a colleague's newer save). */
	draftAtOpen: PaidSocialBriefRow | null;
}

/** "Setup complete" and the practice's Meta access state. */
function TopBadges({
	state,
	onOpenSetup,
}: {
	state: PaidSocialState;
	onOpenSetup: (step?: 1 | 2) => void;
}) {
	const setup = state?.setup ?? null;
	const who = (state?.settings?.contact_name ?? "").trim() || "The paid social team";
	const slaRaw = Math.floor(Number(state?.settings?.access_sla_working_days) || 0);
	const sla = slaRaw > 0 ? slaRaw : 2;
	// Long access wording wraps on a phone instead of being cut off.
	const badge = {
		variant: "light",
		size: "lg",
		radius: "sm",
		tt: "none",
		fw: 600,
		maw: "100%",
		styles: { root: { height: "auto", minHeight: 26, paddingBlock: 3 }, label: { whiteSpace: "normal" } },
	} as const;

	return (
		<Group gap={8} wrap="wrap">
			{setup?.setup_completed_at ? (
				<Badge {...badge} color="green" leftSection={<IconCircleCheck size={14} />}>
					Setup complete
				</Badge>
			) : setup?.access_status === "confirmed" ? null : (
				<Badge
					{...badge}
					component="button"
					type="button"
					color="gray"
					style={{ cursor: "pointer" }}
					leftSection={<IconClock size={14} />}
					rightSection={<IconChevronRight size={14} />}
					onClick={() => onOpenSetup(1)}
				>
					Setup not finished
				</Badge>
			)}
			{setup?.access_status === "confirmed" && (
				<Badge {...badge} color="green" leftSection={<IconCircleCheck size={14} />}>
					Access confirmed
				</Badge>
			)}
			{setup?.access_status === "waiting" && (
				<Badge {...badge} color="orange" leftSection={<IconClock size={14} />}>
					Access check: {who} confirms within {sla} working day{sla === 1 ? "" : "s"}
				</Badge>
			)}
			{setup?.access_status === "problem" && (
				<Badge
					{...badge}
					component="button"
					type="button"
					color="red"
					style={{ cursor: "pointer" }}
					leftSection={<IconAlertTriangle size={14} />}
					rightSection={<IconChevronRight size={14} />}
					onClick={() => onOpenSetup(2)}
				>
					Access needs fixing
				</Badge>
			)}
		</Group>
	);
}

/**
 * The paid social brief: the same six-step Stepper alongside a campaign
 * ("accompany", dates pre-filled and the automatic name) and stand-alone.
 * Every rule (defaults, validation, labels, the minimum start) comes from
 * paidSocial.logic; this file only lays them out and keeps the answers, the
 * files and the submission id for one opening of the modal.
 */
export function PaidSocialForm({
	opened,
	onClose,
	route,
	parent,
	state,
	draft,
	afterAdd = false,
	onSent,
	onOpenGuide,
	onOpenSetup,
	onOpenSavedDraft,
	layer,
}: PaidSocialFormProps) {
	const T = useMantineTheme();
	const isMobile = useIsMobile();
	// Six labelled steps fit on one line from here; narrower shows "Step N of 6".
	const stepLabels = useMediaQuery("(min-width: 62em)", true, { getInitialValueInEffect: false });
	const qc = useQueryClient();
	const { user, firstName, lastName } = useAuth();
	const uid = useId();
	const save = useSavePaidSocialBrief();
	const submit = useSubmitPaidSocial();
	const discard = useDiscardPaidSocialBrief();

	const [session, setSession] = useState<Session | null>(null);
	// True between an opening and the next close, so each opening starts fresh.
	const [openSeen, setOpenSeen] = useState(false);
	const [answers, setAnswers] = useState<PaidSocialAnswers>({});
	const [photos, setPhotos] = useState<File[]>([]);
	const [errors, setErrors] = useState<Record<string, string>>({});
	const [step, setStep] = useState<Step>(1);
	// Came back to a step from a "Change" link on step 6: offer the way straight back.
	const [returnToReview, setReturnToReview] = useState(false);
	const [dirty, setDirty] = useState(false);
	const [confirmClose, setConfirmClose] = useState(false);
	const [sending, setSending] = useState(false);
	const [checkingSave, setCheckingSave] = useState(false);
	const [confirmDiscard, setConfirmDiscard] = useState(false);
	// A colleague saved a draft for the same brief after this form opened.
	const [colleagueDraft, setColleagueDraft] = useState(false);
	const sendingRef = useRef(false);
	const topRef = useRef<HTMLDivElement>(null);
	const stepperRef = useRef<HTMLDivElement>(null);
	const confirmRef = useRef<HTMLDivElement>(null);
	const discardRef = useRef<HTMLDivElement>(null);
	// When the step last changed (see STEP_CHANGE_GUARD_MS), and whether focus should follow it.
	const stepChangedAtRef = useRef(0);
	const focusStepRef = useRef(false);

	const accompany = route === "accompany";
	const ready =
		!!state?.enabled &&
		!!state?.practice?.id &&
		!!state?.settings &&
		(route === "accompany" || route === "standalone");
	const sessionKey = `${route}|${accompany ? (parent?.selectionId ?? "") : ""}`;

	// Start (or restart) the form for this opening. Done while rendering, not in
	// an effect, so the first painted frame already shows the right answers.
	// Later changes to `state` (a refetch) never reset what the user typed.
	const begin = (from: PaidSocialBriefRow | null) => {
		const defaults = defaultAnswers(route, accompany ? parent : null, state);
		setAnswers(from ? normaliseDraftAnswers(route, from.answers, defaults, state.settings) : defaults);
		setPhotos([]);
		setErrors({});
		setStep(1);
		setReturnToReview(false);
		setDirty(false);
		setConfirmClose(false);
		setConfirmDiscard(false);
		setColleagueDraft(false);
		setSession({ key: sessionKey, submissionId: newUuid(), draftAtOpen: from ?? null });
	};
	if (opened && ready && (!openSeen || session?.key !== sessionKey)) {
		begin(draft ?? null);
		setOpenSeen(true);
	} else if (
		opened &&
		ready &&
		session &&
		!dirty &&
		draft?.state === "draft" &&
		session.draftAtOpen?.id !== draft.id
	) {
		// A saved draft showed up after opening and nothing has been typed yet: resume it.
		begin(draft);
	} else if (!opened && openSeen) {
		// Closed. The session is kept so the modal can animate out; the next
		// opening starts again with a new submission id.
		setOpenSeen(false);
	}

	useEffect(() => {
		// Move focus into the inline confirmation so keyboard users land on "Keep editing".
		if (confirmClose) confirmRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
	}, [confirmClose]);

	useEffect(() => {
		// Same for the discard confirmation: focus lands on "Keep it".
		if (confirmDiscard) discardRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
	}, [confirmDiscard]);

	useEffect(() => {
		// After a step change focus moves to the new step in the stepper (it reads
		// "Step N: name"), so it is never left on a footer button that changed or went.
		if (!focusStepRef.current) return;
		focusStepRef.current = false;
		stepperRef.current?.querySelector<HTMLElement>("[data-progress]")?.focus({ preventScroll: true });
	}, [step]);

	const saving = save.isPending || checkingSave;
	const discarding = discard.isPending;
	const busy = sending || saving || discarding;

	if (!ready || !session) return null;

	const practiceId = state.practice.id;
	const settings = state.settings;
	const parentName = accompany ? (parent?.name ?? "").trim() : "";
	const missingParent = accompany && !parent?.selectionId;
	const submitterName =
		[firstName, lastName].filter((s) => typeof s === "string" && s.trim()).join(" ").trim() ||
		user?.email ||
		"";
	const ctx = { state, parent: accompany ? parent : null, photoCount: photos.length };
	const draftAtOpen = session.draftAtOpen;
	const savedLine = lastSavedLine(draftAtOpen);
	const ownArtwork = answers.artwork === "own";
	// The consent tick covers every file and link that is sent.
	const needsConsent = photos.length > 0 || cleanLinks(answers.links).length > 0;

	const patch = (p: Partial<PaidSocialAnswers>) => {
		setAnswers((prev) => ({ ...prev, ...p }));
		setDirty(true);
		const keys = Object.keys(p).flatMap((k) => RELATED_ERRORS[k] ?? [k]);
		setErrors((prev) => {
			if (!keys.some((k) => prev[k])) return prev;
			const next = { ...prev };
			for (const k of keys) delete next[k];
			return next;
		});
	};

	// Consent always covers exactly what is sent, so new files or links clear it.
	const changePhotos = (files: File[]) => {
		setPhotos(files);
		setAnswers((prev) => (prev.photo_consent ? { ...prev, photo_consent: false } : prev));
		setDirty(true);
		setErrors((prev) => {
			if (!prev.photos && !prev.photo_consent) return prev;
			const { photos: _p, photo_consent: _c, ...rest } = prev;
			return rest;
		});
	};

	const changeLinks = (links: string[]) =>
		patch(sameLinks(links, answers.links) ? { links } : { links, photo_consent: false });

	const scrollToTop = () => {
		try {
			topRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
		} catch {
			// old browsers without smooth scrolling options
		}
	};

	const goToStep = (next: Step) => {
		setStep(next);
		stepChangedAtRef.current = Date.now();
		focusStepRef.current = true;
		if (next === 6) setReturnToReview(false);
		scrollToTop();
	};

	const justChangedStep = () => Date.now() - stepChangedAtRef.current < STEP_CHANGE_GUARD_MS;

	/**
	 * Back to any earlier step. Forward, every step from this one up to the
	 * one before the target is checked in order; the first with a problem is
	 * shown with its messages (as "Next" does), otherwise it jumps.
	 */
	const jumpTo = (target: Step) => {
		if (busy || target === step) return;
		if (target < step) {
			goToStep(target);
			return;
		}
		const stop = forwardJumpStop(step, target, route, answers, ctx);
		if (stop) {
			setErrors((prev) => ({ ...prev, ...stop.errors }));
			if (stop.step !== step) goToStep(stop.step);
			return;
		}
		goToStep(target);
	};

	const showErrors = (errs: Record<string, string>) => {
		setErrors(errs);
		const first = Object.keys(errs)
			.map((k) => stepOfField(k))
			.filter((s): s is Step => !!s)
			.sort((a, b) => a - b)[0];
		if (first && first !== step) goToStep(first);
	};

	// Straight after an add: the campaign is on the plan and paid social is not.
	// Closing must not be silent, typed anything or not (see leaveAfterAddText).
	const askBeforeLeaving = afterAdd && accompany && !missingParent;
	const leaveWords = askBeforeLeaving
		? leaveAfterAddText(parentName, "brief", { photos: photos.length > 0, typed: dirty, admin: !!state.is_admin })
		: null;

	const requestClose = () => {
		if (busy) return;
		if (dirty || askBeforeLeaving) {
			setConfirmDiscard(false);
			setConfirmClose(true);
			return;
		}
		onClose();
	};

	// "Close without saving" / "Leave for now".
	const closeWithoutSaving = () => {
		onClose();
		if (leaveWords) {
			toast.info(leaveWords.reminderTitle, {
				id: PAID_SOCIAL_LEAVE_REMINDER_ID,
				description: leaveWords.reminderText,
				duration: PAID_SOCIAL_LEAVE_REMINDER_MS,
			});
		}
	};

	const handleSave = async () => {
		if (busy) return;
		if (missingParent) {
			toast.error("The campaign this brief was for is no longer in your plan.");
			return;
		}
		// Opened without a draft: never replace one a colleague saved since.
		if (!draftAtOpen) {
			setCheckingSave(true);
			let theirs = false;
			try {
				const fresh = await qc.fetchQuery({
					queryKey: [PAID_SOCIAL_KEY, "state", practiceId],
					queryFn: () => fetchPaidSocialState(practiceId),
					staleTime: 0,
					retry: false,
				});
				theirs = (Array.isArray(fresh?.briefs) ? fresh.briefs : []).some(
					(b) =>
						b?.state === "draft" &&
						(accompany
							? b.route === "accompany" && !b.orphaned && b.parent_selection_id === parent?.selectionId
							: b.route === "standalone"),
				);
			} catch {
				// The save below reports any real problem.
			} finally {
				setCheckingSave(false);
			}
			if (theirs) {
				setColleagueDraft(true);
				return;
			}
		}
		try {
			await save.mutateAsync({
				practiceId,
				route,
				parentSelectionId: accompany ? parent.selectionId : null,
				state: "draft",
				answers: { ...answers, links: cleanLinks(answers.links) },
				expectedUpdatedAt:
					draftAtOpen && draftAtOpen.state !== "submitted" ? (draftAtOpen.updated_at ?? null) : null,
			});
			// A brief that goes with a campaign is finished from that campaign's
			// card (there is no dashboard notice for it): say so, and for longer
			// when the brief opened straight after the add.
			toast.success("Paid social brief saved", {
				description: accompany
					? `${savedBriefPointer(parentName)} Photos aren't kept with a saved brief: add them when you come back to send it.`
					: "Photos aren't kept with a saved brief. Add them when you come back to send it.",
				...(askBeforeLeaving ? { duration: PAID_SOCIAL_LEAVE_REMINDER_MS } : {}),
			});
			onClose();
		} catch {
			// The hook shows the error; the form stays open with every answer.
		}
	};

	const handleDiscard = async () => {
		if (busy || draftAtOpen?.state !== "draft") return;
		try {
			await discard.mutateAsync(draftAtOpen.id);
			toast.success("Paid social draft discarded");
			onClose();
		} catch {
			// The hook shows the error; the form stays open.
		}
	};

	const handleNext = () => {
		if (step < 6 && !justChangedStep()) jumpTo((step + 1) as Step);
	};

	const handleBack = () => {
		if (step > 1) goToStep((step - 1) as Step);
	};

	const handleSend = async () => {
		if (busy || sendingRef.current || missingParent || justChangedStep()) return;
		const errs = validateAnswers(route, answers, ctx);
		if (Object.keys(errs).length) {
			showErrors(errs);
			toast.error("Please check the answers marked in red.");
			return;
		}
		sendingRef.current = true;
		setSending(true);
		try {
			const result = await submit.mutateAsync({
				practiceId,
				route,
				parent: accompany ? parent : null,
				answers,
				photos,
				submissionId: session.submissionId,
				briefId: !accompany && draftAtOpen?.state === "draft" ? draftAtOpen.id : null,
				submitterName,
			});
			// Undefined: another send was already running; that one reports back.
			if (!result?.selection_id) return;
			setDirty(false);
			onSent({
				selectionId: result.selection_id,
				name: result.name,
				route,
				parentName: accompany ? parentName || null : null,
			});
		} catch {
			// The hook shows the error. The answers, photos and submission id are
			// kept, so trying again cannot create a second campaign.
		} finally {
			sendingRef.current = false;
			setSending(false);
		}
	};

	const stepHasError = (s: Step) => Object.keys(errors).some((k) => stepOfField(k) === s);
	const nextLabel = STEPS.find((s) => s.step === step + 1)?.label ?? "";
	const currentLabel = STEPS.find((s) => s.step === step)?.label ?? "";
	const parentFrom = accompany ? longDate(parent?.from) : "";
	const parentTo = accompany ? longDate(parent?.to) : "";

	const title = accompany
		? parentName
			? `Paid social for ${parentName}`
			: "Paid social"
		: "Brief a paid social campaign";
	const subtitle = accompany
		? "We've filled in what we can from the campaign. Check it and add your photos."
		: "Paid social builds your name locally. It won't fill next week's diary.";

	const body = (
		<Stack gap={18}>
			<Stepper
				ref={stepperRef}
				wrap={false}
				styles={{ separator: { marginInline: 8 } }}
				active={step - 1}
				onStepClick={(i) => jumpTo((i + 1) as Step)}
				size="xs"
				iconSize={28}
				color="violet"
			>
				{STEPS.map((s) => {
					const bad = stepHasError(s.step);
					return (
						<Stepper.Step
							key={s.step}
							label={stepLabels ? s.label : undefined}
							aria-label={`Step ${s.step}: ${s.label}${bad ? " (needs checking)" : ""}`}
							color={bad ? "red" : undefined}
							icon={bad ? <IconAlertTriangle size={14} /> : undefined}
							completedIcon={bad ? <IconAlertTriangle size={14} /> : undefined}
						/>
					);
				})}
			</Stepper>
			{!stepLabels && (
				<Text size="sm" fw={600} c="gray.7">
					Step {step} of 6: {currentLabel}
				</Text>
			)}

			{step === 1 && (
				<Stack gap={18}>
					{accompany && parent && (
						<Paper radius="md" p="sm" bg="gray.0" withBorder style={{ borderColor: T.colors.gray[2] }}>
							<Text size="sm" c="gray.7" style={{ wordBreak: "break-word" }}>
								Runs alongside{" "}
								<Text span fw={700} c="gray.9">
									{parentName}
								</Text>
								{parentFrom && parentTo ? ` · ${parentFrom} to ${parentTo}` : ""}
							</Text>
						</Paper>
					)}
					<FieldSection icon={<IconTarget size={14} />} title="What should your ads focus on?" color="violet">
						<FocusField
							value={answers.focus}
							onChange={(focus) => patch({ focus })}
							error={errors.focus}
							disabled={busy}
						/>
					</FieldSection>
				</Stack>
			)}
			{step === 2 && (
				<FieldSection icon={<IconGift size={14} />} title="Offer and message" color="teal">
					<OfferFields
						focus={answers.focus}
						value={{
							offer: answers.offer,
							offer_terms: answers.offer_terms,
							message: answers.message,
							cta: answers.cta,
							link: answers.link,
						}}
						onChange={patch}
						errors={{ offer: errors.offer, link: errors.link, cta: errors.cta }}
						disabled={busy}
					/>
				</FieldSection>
			)}
			{step === 3 && (
				<FieldSection icon={<IconUsers size={14} />} title="Who and where" color="teal">
					<AudienceFields
						value={{
							ages: answers.ages,
							radius_miles: answers.radius_miles,
							interests: answers.interests,
							area_notes: answers.area_notes,
						}}
						onChange={patch}
						errors={{ ages: errors.ages, area: errors.area }}
						disabled={busy}
					/>
				</FieldSection>
			)}
			{step === 4 && (
				<Stack gap={22}>
					<FieldSection icon={<IconCalendar size={14} />} title="When should it run?" color="blue">
						<DatesField
							from={answers.from}
							to={answers.to}
							onChange={(range) => patch(range)}
							state={state}
							parent={accompany ? parent : null}
							errors={{ from: errors.from, to: errors.to }}
						/>
					</FieldSection>
					<GradientDivider />
					<FieldSection
						icon={<IconCurrencyPound size={14} />}
						title="Total ad spend"
						description="Ad spend goes to Meta as one lifetime budget, spread across your dates. It shows on your brief but isn't charged as a planner asset."
						color="blue"
					>
						<BudgetField
							value={answers.total_budget}
							onChange={(total_budget) => patch({ total_budget })}
							settings={settings}
							from={answers.from}
							to={answers.to}
							error={errors.total_budget}
							disabled={busy}
						/>
					</FieldSection>
				</Stack>
			)}
			{step === 5 && (
				<Stack gap={22}>
					<FieldSection icon={<IconPalette size={14} />} title="Artwork" color="grape">
						<ArtworkField
							route={route}
							value={{
								artwork: answers.artwork,
								artwork_changes: answers.artwork_changes,
								artwork_note: answers.artwork_note,
							}}
							onChange={patch}
							error={errors.artwork}
							disabled={busy}
						/>
					</FieldSection>
					<GradientDivider />
					<FieldSection
						icon={<IconPhoto size={14} />}
						title={ownArtwork ? "Your artwork" : "Your photos"}
						color="grape"
					>
						<PhotosField
							files={photos}
							onFilesChange={changePhotos}
							ownArtwork={ownArtwork}
							error={errors.photos}
							disabled={busy}
						/>
						<LinksField value={answers.links} onChange={changeLinks} error={errors.links} disabled={busy} />
						{needsConsent && (
							<Checkbox
								color="violet"
								radius="sm"
								disabled={busy}
								checked={answers.photo_consent === true}
								onChange={(e) => patch({ photo_consent: e.currentTarget.checked })}
								label={
									<Text size="sm" fw={500} c="gray.8">
										Everyone shown in these photos, files or links has agreed to appear in our adverts
									</Text>
								}
								error={errors.photo_consent}
							/>
						)}
					</FieldSection>
					<GradientDivider />
					<TextInput
						radius={10}
						size="md"
						maxLength={PAID_SOCIAL_AVOID_MAX}
						disabled={busy}
						label="Anything to avoid? (optional)"
						placeholder="e.g. we don't use the word 'free'"
						value={answers.avoid ?? ""}
						error={errors.avoid}
						onChange={(e) => patch({ avoid: e.currentTarget.value })}
					/>
				</Stack>
			)}
			{step === 6 && (
				<FieldSection icon={<IconChecklist size={14} />} title="Check and send" color="violet">
					<CheckAndSend
						route={route}
						parent={accompany ? parent : null}
						answers={answers}
						photoCount={photos.length}
						onNameChange={(name) => patch({ name })}
						onEdit={(s) => {
							goToStep(s);
							setReturnToReview(true);
						}}
						nameError={errors.name}
						disabled={busy}
					/>
				</FieldSection>
			)}
		</Stack>
	);

	// Keyed apart from Next, so the browser never carries Next's focus onto Send.
	const sendButton = (
		<Button
			key="send"
			radius={10}
			color="blue.5"
			loading={sending}
			disabled={saving || missingParent}
			leftSection={<IconSend size={14} />}
			onClick={handleSend}
		>
			Send paid social brief
		</Button>
	);

	const canDiscard = draftAtOpen?.state === "draft";

	const colleagueAlert = colleagueDraft ? (
		<Alert icon={<IconAlertTriangle size={16} />} color="orange" radius={10} variant="light" mb="sm">
			<Flex justify="space-between" align="center" gap={8} wrap="wrap">
				<Text size="xs" c="gray.8" style={{ flex: "1 1 240px" }}>
					A colleague saved a draft of this brief while you had it open, so yours wasn't saved (it would
					have replaced theirs).
				</Text>
				{onOpenSavedDraft && (
					<Button size="compact-xs" radius={10} variant="light" color="orange" onClick={onOpenSavedDraft}>
						Open their draft
					</Button>
				)}
			</Flex>
		</Alert>
	) : null;

	const footer = confirmDiscard ? (
		<Paper
			ref={discardRef}
			radius="md"
			p="sm"
			withBorder
			bg="red.0"
			style={{ borderColor: T.colors.red[2] }}
			role="alertdialog"
			aria-labelledby={`${uid}-discard-title`}
		>
			<Text id={`${uid}-discard-title`} fw={700} size="sm" c="gray.9">
				Discard this draft?
			</Text>
			<Text size="xs" c="gray.7" mt={2}>
				The saved answers are deleted for everyone at the practice. This can't be undone.
			</Text>
			<Flex justify="flex-end" gap={8} mt="sm" wrap="wrap">
				<StyledButton onClick={() => setConfirmDiscard(false)} disabled={discarding}>
					Keep it
				</StyledButton>
				<Button
					radius={10}
					color="red"
					loading={discarding}
					disabled={sending || saving}
					leftSection={<IconTrash size={14} />}
					onClick={handleDiscard}
				>
					Discard draft
				</Button>
			</Flex>
		</Paper>
	) : confirmClose ? (
		<Paper
			ref={confirmRef}
			radius="md"
			p="sm"
			withBorder
			bg="orange.0"
			style={{ borderColor: T.colors.orange[3] }}
			role="alertdialog"
			aria-labelledby={`${uid}-confirm-title`}
			aria-describedby={`${uid}-confirm-text`}
		>
			<Text id={`${uid}-confirm-title`} fw={700} size="sm" c="gray.9">
				{leaveWords ? leaveWords.title : "Close without saving?"}
			</Text>
			<Text id={`${uid}-confirm-text`} size="xs" c="gray.7" mt={2}>
				{leaveWords ? (
					leaveWords.text
				) : (
					<>
						Your answers haven't been saved. Save them to finish later
						{photos.length ? " (photos aren't kept, so you'll add them again when you come back)" : ""}, or
						close and lose them.
					</>
				)}
			</Text>
			<Flex justify="flex-end" gap={8} mt="sm" wrap="wrap">
				<StyledButton onClick={() => setConfirmClose(false)} disabled={busy}>
					{leaveWords ? leaveWords.stay : "Keep editing"}
				</StyledButton>
				<Button radius={10} variant="light" color="red" disabled={busy} onClick={closeWithoutSaving}>
					{leaveWords ? leaveWords.leave : "Close without saving"}
				</Button>
				<Button
					radius={10}
					color="blue.5"
					loading={saving}
					disabled={sending || missingParent}
					leftSection={<IconDeviceFloppy size={14} />}
					onClick={handleSave}
				>
					Save and finish later
				</Button>
			</Flex>
		</Paper>
	) : (
		<Stack gap={6}>
			<Flex justify="space-between" align="center" gap={8} wrap="wrap">
				<Group gap={8} wrap="wrap">
					<StyledButton
						loading={saving}
						disabled={sending || discarding || missingParent}
						leftSection={<IconDeviceFloppy size={14} />}
						onClick={handleSave}
					>
						Save and finish later
					</StyledButton>
					{canDiscard && (
						<Button
							radius={10}
							variant="subtle"
							color="red"
							disabled={busy}
							leftSection={<IconTrash size={14} />}
							onClick={() => setConfirmDiscard(true)}
						>
							Discard draft
						</Button>
					)}
				</Group>
				<Group gap={8} wrap="wrap" justify="flex-end">
					{step > 1 && (
						<StyledButton leftSection={<IconArrowLeft size={14} />} disabled={busy} onClick={handleBack}>
							Back
						</StyledButton>
					)}
					{returnToReview && step < 6 && (
						<Button
							radius={10}
							variant="light"
							color="violet"
							disabled={busy}
							leftSection={<IconChecklist size={14} />}
							onClick={() => jumpTo(6)}
						>
							Back to check and send
						</Button>
					)}
					{step < 6 ? (
						<Button
							key="next"
							radius={10}
							color="blue.5"
							disabled={busy}
							rightSection={<IconArrowRight size={14} />}
							onClick={handleNext}
						>
							Next: {nextLabel.toLowerCase()}
						</Button>
					) : (
						sendButton
					)}
				</Group>
			</Flex>
			{photos.length > 0 && (
				<Text size="xs" c="gray.5">
					Saving keeps your answers but not your photos. You'll add them when you come back to send it.
				</Text>
			)}
		</Stack>
	);

	return (
		<Modal
			fullScreen={isMobile}
			opened={opened}
			onClose={requestClose}
			zIndex={layer?.zIndex}
			closeOnClickOutside={false}
			// Only the overlay opened last closes on Escape (the guide or setup over this form).
			closeOnEscape={!busy && layer?.topmost !== false}
			closeButtonProps={{ "aria-label": "Close the paid social brief", disabled: busy }}
			centered
			radius="lg"
			size="56rem"
			overlayProps={{ backgroundOpacity: 0.7, blur: 4 }}
			title={
				<Stack gap={2}>
					<Flex align="center" gap={10}>
						<IconSpeakerphone color={T.colors.blue[3]} size={21} />
						<Text fz="h4" fw={600}>
							{title}
						</Text>
					</Flex>
					<Text size="sm" c="gray.6">
						{subtitle}
					</Text>
				</Stack>
			}
		>
			<Stack gap={20}>
				<Box ref={topRef} style={{ scrollMarginTop: 80 }} />

				<TopBadges state={state} onOpenSetup={onOpenSetup} />

				<Flex justify="space-between" align="center" gap={8} wrap="wrap" mt={-8}>
					{savedLine ? (
						<Group gap={5} wrap="nowrap">
							<IconDeviceFloppy size={14} color={T.colors.gray[5]} />
							<Text size="xs" c="gray.6">
								{savedLine}
							</Text>
						</Group>
					) : (
						<span />
					)}
					<Anchor component="button" type="button" size="sm" fw={600} onClick={onOpenGuide}>
						<Group gap={4} wrap="nowrap">
							<IconHelpCircle size={15} />
							What is paid social?
						</Group>
					</Anchor>
				</Flex>

				{missingParent && (
					<Alert icon={<IconAlertTriangle size={16} />} color="red" radius={10} variant="light">
						<Text size="xs" c="gray.7">
							The campaign this brief was for is no longer in your plan, so this brief can't be sent.
						</Text>
					</Alert>
				)}
				{!missingParent && errors.parent && (
					<Alert icon={<IconAlertTriangle size={16} />} color="red" radius={10} variant="light">
						<Text size="xs" c="gray.7">
							{errors.parent}
						</Text>
					</Alert>
				)}

				{body}

				<Box
					pos="sticky"
					bottom={0}
					bg="white"
					pt="sm"
					pb={4}
					style={{ zIndex: 3, borderTop: `1px solid ${T.colors.gray[2]}` }}
				>
					{colleagueAlert}
					{footer}
				</Box>
			</Stack>
		</Modal>
	);
}

export default PaidSocialForm;
