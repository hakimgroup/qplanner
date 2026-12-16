import {
	Alert,
	Anchor,
	Badge,
	Box,
	Button,
	Card,
	Checkbox,
	Code,
	CopyButton,
	Flex,
	Group,
	List,
	Modal,
	Radio,
	SimpleGrid,
	Stack,
	Stepper,
	Text,
	TextInput,
	ThemeIcon,
	useMantineTheme,
} from "@mantine/core";
import {
	IconAlertTriangle,
	IconArrowRight,
	IconCheck,
	IconCircleCheck,
	IconClock,
	IconCopy,
	IconInfoCircle,
	IconSettings,
} from "@tabler/icons-react";
import { useRef, useState, type ReactNode } from "react";
import { format } from "date-fns";
import { toast } from "sonner";
import StyledButton from "@/components/styledButton/StyledButton";
import GradientDivider from "@/components/gradientDivider/GradientDivider";
import { useIsMobile } from "@/shared/shared.hooks";
import { PaidSocialBoundary, type PaidSocialLayer } from "../PaidSocialProvider";
import { useFinishPaidSocialSetup } from "../paidSocial.hooks";
import { sendPaidSocialAccessEmail } from "../paidSocial.api";
import {
	ACCESS_ANSWER_OPTIONS,
	ACCESS_STATUS_LABELS,
	PAID_SOCIAL_LEAVE_REMINDER_ID,
	PAID_SOCIAL_LEAVE_REMINDER_MS,
	leaveAfterAddText,
	parseDateKey,
	type PaidSocialLeaveText,
} from "../paidSocial.logic";
import type { PaidSocialAccessAnswer, PaidSocialState } from "../paidSocial.models";
import { PaidSocialDoesDoesnt } from "./PaidSocialGuide";

export interface PaidSocialSetupProps {
	opened: boolean;
	onClose: () => void;
	state: PaidSocialState;
	/** 1 = What to expect, 2 = Give us access. */
	initialStep?: 1 | 2;
	/** Opened from the banner or a link: show a read-only summary while waiting or confirmed. */
	showSummaryWhenSettled?: boolean;
	/** Called after "Finish setup" saved. */
	onFinished: () => void;
	/**
	 * Set when setup opened straight after a campaign was added with "Add paid
	 * social to this campaign" ticked (the brief comes after it). Closing
	 * before it is finished then asks first, and says where paid social can
	 * be added later.
	 */
	leaveNotice?: { campaignName: string } | null;
	/** Stacking among the paid social overlays (set by the provider). */
	layer?: PaidSocialLayer;
}

const SETUP_DOES = [
	"Get your practice seen by lots of local people",
	"Keep you front of mind for when they need you",
	"Build recognition over weeks",
];
const SETUP_DOESNT = [
	"Fill your diary next week",
	"Guarantee a number of bookings",
	"Work as a one-week burst",
];

function capitalise(s: string): string {
	return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

/** "Thu 19 Nov", or "" when the date is missing. */
export function formatConfirmBy(v: string | null | undefined): string {
	const d = parseDateKey(v ?? null);
	return d ? format(d, "EEE d MMM") : "";
}

function SectionHeader({ icon, title, color }: { icon: ReactNode; title: string; color: string }) {
	return (
		<Group gap={8} align="center">
			<ThemeIcon size="sm" radius="xl" variant="light" color={color}>
				{icon}
			</ThemeIcon>
			<Text component="h3" m={0} fw={700} size="sm" c="gray.8">
				{title}
			</Text>
		</Group>
	);
}

function SummaryRow({ label, children }: { label: string; children: ReactNode }) {
	return (
		<Group gap={8} align="flex-start" wrap="nowrap">
			<Text size="sm" c="gray.6" w={150} style={{ flexShrink: 0 }}>
				{label}
			</Text>
			<Box style={{ minWidth: 0, overflowWrap: "anywhere" }}>{children}</Box>
		</Group>
	);
}

function Setup({
	opened,
	onClose,
	state,
	initialStep = 1,
	showSummaryWhenSettled = false,
	onFinished,
	leaveNotice = null,
	layer,
}: PaidSocialSetupProps) {
	const T = useMantineTheme();
	const isMobile = useIsMobile();
	const { mutateAsync: finishSetup, isPending } = useFinishPaidSocialSetup();

	const setup = state?.setup ?? null;
	const settings = state?.settings;
	const who = settings?.contact_name || "our paid social team";
	const Who = capitalise(who);
	const sla = settings?.access_sla_working_days ?? 2;
	const slaText = `${sla} working day${sla === 1 ? "" : "s"}`;
	const businessId = settings?.meta_business_id?.trim() || "";
	const practiceName = state?.practice?.name?.trim() || "this practice";
	const status = setup?.access_status ?? "not_started";
	const settled = !!setup?.setup_completed_at && (status === "waiting" || status === "confirmed");

	const [mode, setMode] = useState<"summary" | "edit">(showSummaryWhenSettled && settled ? "summary" : "edit");
	const [step, setStep] = useState<1 | 2>(initialStep);
	const [ack, setAck] = useState<boolean>(!!setup?.expectations_ack_at);
	const [answer, setAnswer] = useState<PaidSocialAccessAnswer | null>(setup?.access_answer ?? null);
	const [partnerAdded, setPartnerAdded] = useState<boolean>(!!setup?.partner_added);
	const [helpContact, setHelpContact] = useState<string>(setup?.help_contact ?? "");
	// Asked to close straight after an add: the question takes the place of the
	// steps. Its words are fixed when it opens: the provider clears
	// `leaveNotice` the moment the pop-up is told to close, and the question
	// must not turn back into the steps while the pop-up fades out.
	const [leaving, setLeaving] = useState<PaidSocialLeaveText | null>(null);
	const stepsRef = useRef<HTMLDivElement>(null);

	// The X, Escape, a click outside and step 1's Back all come here. While the
	// question is showing they do nothing more: one of its two buttons decides.
	const requestClose = () => {
		if (leaveNotice && mode === "edit") {
			if (leaving || isPending) return;
			setLeaving(
				leaveAfterAddText(leaveNotice.campaignName, "setup", {
					typed: !!answer || !!helpContact.trim(),
					admin: !!state?.is_admin,
				}),
			);
			return;
		}
		onClose();
	};

	const keepGoing = () => {
		setLeaving(null);
		// The button that had the focus is gone: put it back inside the steps.
		setTimeout(() => stepsRef.current?.querySelector<HTMLElement>("input, button")?.focus(), 0);
	};

	const leaveForNow = () => {
		if (!leaving) return;
		onClose();
		toast.info(leaving.reminderTitle, {
			id: PAID_SOCIAL_LEAVE_REMINDER_ID,
			description: leaving.reminderText,
			duration: PAID_SOCIAL_LEAVE_REMINDER_MS,
		});
	};

	const canFinish =
		!!answer && (answer !== "no" || partnerAdded) && (answer !== "not_sure" || !!helpContact.trim());

	const handleFinish = async () => {
		if (!canFinish || !answer || !state?.practice?.id || isPending) return;
		const practiceId = state.practice.id;
		try {
			const res = await finishSetup({
				practiceId,
				accessAnswer: answer,
				partnerAdded: answer === "no" ? partnerAdded : false,
				helpContact: answer === "not_sure" ? helpContact : null,
			});
			// Tell the checker; never holds up the practice (the send logs its own outcome).
			if (res?.notify_checker) {
				sendPaidSocialAccessEmail(practiceId, "new_check").catch((err) =>
					console.error("[Paid social] access check email failed:", err),
				);
			}
			toast.success("Paid social setup finished");
			onFinished();
		} catch {
			// The hook has already shown the error.
		}
	};

	const confirmBy = formatConfirmBy(setup?.confirm_by);
	const statusLine =
		status === "confirmed"
			? "Your Meta access is confirmed. Your paid social ads can go live once you've approved them."
			: setup?.overdue
				? `${Who} is checking your Meta access. This is taking longer than usual.`
				: `We're checking your Meta access. ${Who} will confirm ${confirmBy ? `by ${confirmBy}` : `within ${slaText}`}. Your paid social ads can't go live until then.`;

	const answerOption = ACCESS_ANSWER_OPTIONS.find((o) => o.value === setup?.access_answer);

	const title = (
		<Stack gap={0}>
			<Flex align="center" gap={10}>
				<IconSettings color={T.colors.blue[3]} size={21} aria-hidden />
				<Text fz="h4" fw={600}>
					Paid social setup
				</Text>
			</Flex>
			<Text size="sm" c="gray.6">
				{mode === "summary" ? "Your practice's answers and where the access check is." : `Step ${step} of 2 · One time only`}
			</Text>
		</Stack>
	);

	return (
		<Modal
			fullScreen={isMobile}
			opened={opened}
			onClose={requestClose}
			zIndex={layer?.zIndex}
			closeOnEscape={layer?.topmost !== false}
			title={title}
			centered
			radius={10}
			size="44rem"
			overlayProps={{ backgroundOpacity: 0.7, blur: 4 }}
			closeOnClickOutside={!isPending}
		>
			{leaving ? (
				// On "Keep going" the steps come back exactly as they were: the
				// answers live in this component, not in the steps.
				<Stack gap={18} role="alertdialog" aria-labelledby="ps-setup-leave-title" aria-describedby="ps-setup-leave-text">
					<Alert
						radius={10}
						variant="light"
						color="orange"
						icon={<IconAlertTriangle size={18} />}
						title={<span id="ps-setup-leave-title">{leaving.title}</span>}
					>
						<Text id="ps-setup-leave-text" size="sm" c="gray.8">
							{leaving.text}
						</Text>
					</Alert>
					<Flex justify="flex-end" gap={8} wrap="wrap">
						<Button radius={10} variant="light" color="red" onClick={leaveForNow}>
							{leaving.leave}
						</Button>
						<Button radius={10} color="blue.5" autoFocus onClick={keepGoing}>
							{leaving.stay}
						</Button>
					</Flex>
				</Stack>
			) : mode === "summary" ? (
				<Stack gap={18}>
					<Alert
						radius={10}
						variant="light"
						color={status === "confirmed" ? "teal" : "orange"}
						icon={status === "confirmed" ? <IconCircleCheck size={18} /> : <IconClock size={18} />}
						title={ACCESS_STATUS_LABELS[status] ?? "Access check"}
					>
						<Text size="sm" c="gray.8">
							{statusLine}
						</Text>
					</Alert>

					<Stack gap={10}>
						<SummaryRow label="Hakim Group listed?">
							<Text size="sm" c="gray.8">
								{answerOption ? `${answerOption.label}: ${answerOption.description}` : "Not answered"}
							</Text>
						</SummaryRow>
						{setup?.help_contact && (
							<SummaryRow label="Contact for help">
								<Text size="sm" c="gray.8">
									{setup.help_contact}
								</Text>
							</SummaryRow>
						)}
					</Stack>

					<GradientDivider />

					<Flex justify="flex-end" gap={8} wrap="wrap">
						{status === "waiting" && (
							<StyledButton
								onClick={() => {
									setMode("edit");
									setStep(2);
								}}
							>
								Change my answers
							</StyledButton>
						)}
						<Button radius={10} color="blue.5" onClick={onClose}>
							Close
						</Button>
					</Flex>
				</Stack>
			) : (
				<Stack gap={20} ref={stepsRef}>
					{state?.is_admin && (
						<Alert
							radius={10}
							variant="light"
							color="orange"
							icon={<IconAlertTriangle size={18} />}
							title="You're doing this on the practice's behalf"
						>
							<Text size="sm" c="gray.8">
								Only finish this setup for {practiceName} if the practice has asked you to. Once it's
								finished, the practice won't be shown these steps again.
							</Text>
						</Alert>
					)}

					<Stepper active={step - 1} size="sm" color="violet" allowNextStepsSelect={false}>
						<Stepper.Step label="What to expect" allowStepSelect={false} />
						<Stepper.Step label="Give us access" allowStepSelect={false} />
					</Stepper>

					{step === 1 ? (
						<Stack gap={18}>
							<SectionHeader icon={<IconInfoCircle size={14} />} title="What to expect" color="blue" />
							<Card radius="md" p="md" bg="violet.0" style={{ border: `1px solid ${T.colors.violet[1]}` }}>
								<Text fw={700} size="sm" c="violet.8">
									Think of it as a local billboard that only people near your practice see.
								</Text>
							</Card>
							<PaidSocialDoesDoesnt does={SETUP_DOES} doesnt={SETUP_DOESNT} />
							<Text size="sm" c="gray.7">
								The best ads put your practice and team at the heart. You'll be asked for a few photos.
							</Text>
							<Checkbox
								radius="sm"
								color="blue.5"
								checked={ack}
								onChange={(e) => setAck(e.currentTarget.checked)}
								label="I understand paid social builds awareness, not instant bookings"
							/>

							<GradientDivider />

							<Flex justify="space-between" gap={8}>
								<StyledButton onClick={requestClose}>Back</StyledButton>
								<Button
									radius={10}
									color="blue.5"
									disabled={!ack}
									rightSection={<IconArrowRight size={14} />}
									onClick={() => setStep(2)}
								>
									Continue
								</Button>
							</Flex>
						</Stack>
					) : (
						<Stack gap={18}>
							<Stack gap={4}>
								<SectionHeader icon={<IconSettings size={14} />} title="Give us access" color="grape" />
								<Text size="sm" c="gray.7">
									Your ads run from your own Facebook and Instagram, so we need partner access.
								</Text>
							</Stack>

							{status === "problem" && (
								<Alert
									radius={10}
									variant="light"
									color="red"
									icon={<IconAlertTriangle size={18} />}
									title={`${Who} couldn't confirm your Meta access`}
								>
									<Text size="sm" c="gray.8" style={{ whiteSpace: "pre-wrap" }}>
										{setup?.problem_note?.trim() || "Please check the steps below and finish setup again."}
									</Text>
								</Alert>
							)}

							<Radio.Group
								value={answer}
								onChange={(v) => setAnswer(v as PaidSocialAccessAnswer)}
								label="Can you see Hakim Group in your Meta Business Suite partners?"
								withAsterisk
							>
								<SimpleGrid cols={{ base: 1, xs: 3 }} spacing={8} mt={8}>
									{ACCESS_ANSWER_OPTIONS.map((o) => (
										<Radio.Card key={o.value} value={o.value} radius="md" p="sm">
											<Group gap={10} wrap="nowrap" align="flex-start">
												<Radio.Indicator size="sm" mt={2} />
												<Stack gap={0}>
													<Text fw={600} size="sm" c="gray.9">
														{o.label}
													</Text>
													<Text size="xs" c="gray.6">
														{o.description}
													</Text>
												</Stack>
											</Group>
										</Radio.Card>
									))}
								</SimpleGrid>
							</Radio.Group>

							{answer === "yes" && (
								<Text size="sm" c="teal.8">
									Great, you're all set. {Who} will double-check within {slaText}.
								</Text>
							)}

							{answer === "no" && (
								<Card withBorder radius="md" p="md">
									<Stack gap={12}>
										<List type="ordered" spacing={10} size="sm">
											<List.Item>
												In{" "}
												<Anchor href="https://business.facebook.com/" target="_blank" rel="noopener noreferrer" size="sm">
													business.facebook.com
												</Anchor>
												, go to Settings › Partners and choose Add
											</List.Item>
											<List.Item>
												{businessId ? (
													<Group gap={8} align="center">
														<Text size="sm">Paste our Business ID</Text>
														<Code fz="sm">{businessId}</Code>
														<CopyButton value={businessId} timeout={2000}>
															{({ copied, copy }) => (
																<Button
																	size="compact-xs"
																	radius="sm"
																	variant="light"
																	color={copied ? "teal" : "blue"}
																	leftSection={copied ? <IconCheck size={12} /> : <IconCopy size={12} />}
																	onClick={copy}
																	aria-label="Copy the Hakim Group Business ID"
																>
																	{copied ? "Copied" : "Copy"}
																</Button>
															)}
														</CopyButton>
													</Group>
												) : (
													<Text size="sm">
														Our Business ID isn't ready yet. Choose "Not sure" above and {who} will send it
														to you.
													</Text>
												)}
											</List.Item>
											<List.Item>Tick your Page, Instagram and ad account, then save</List.Item>
										</List>
										<Checkbox
											radius="sm"
											color="blue.5"
											checked={partnerAdded}
											onChange={(e) => setPartnerAdded(e.currentTarget.checked)}
											label="I've added Hakim Group as a partner"
										/>
									</Stack>
								</Card>
							)}

							{answer === "not_sure" && (
								<Stack gap={8}>
									<Text size="sm" c="gray.8">
										No problem. {Who} will get in touch within {slaText}.
									</Text>
									<TextInput
										radius={10}
										withAsterisk
										label="Phone number or email"
										description={`So ${who} can reach the right person.`}
										placeholder="e.g. 01234 567890 or manager@practice.co.uk"
										value={helpContact}
										onChange={(e) => setHelpContact(e.currentTarget.value)}
										maxLength={200}
									/>
								</Stack>
							)}

							<Alert icon={<IconInfoCircle size={16} />} color="blue.3" radius={10} variant="light">
								<Text size="xs" c="gray.7">
									You can carry on with your brief now. Your ads can't go live until {who} has confirmed
									access.
								</Text>
							</Alert>

							<GradientDivider />

							<Flex justify="space-between" gap={8} align="center">
								<StyledButton onClick={() => setStep(1)} disabled={isPending}>
									Back
								</StyledButton>
								<Group gap={8}>
									{status !== "not_started" && (
										<Badge variant="light" color={status === "problem" ? "red" : "gray"} tt="none" visibleFrom="sm">
											{ACCESS_STATUS_LABELS[status]}
										</Badge>
									)}
									<Button
										radius={10}
										color="blue.5"
										loading={isPending}
										disabled={!canFinish}
										rightSection={<IconArrowRight size={14} />}
										onClick={handleFinish}
									>
										Finish setup
									</Button>
								</Group>
							</Flex>
						</Stack>
					)}
				</Stack>
			)}
		</Modal>
	);
}

export default function PaidSocialSetup(props: PaidSocialSetupProps) {
	return (
		<PaidSocialBoundary onError={props.onClose} resetKey={props.opened}>
			<Setup {...props} />
		</PaidSocialBoundary>
	);
}

export { PaidSocialSetup };
