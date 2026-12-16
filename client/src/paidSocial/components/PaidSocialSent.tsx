import { Badge, Button, Flex, Modal, Stack, Text, ThemeIcon, Timeline } from "@mantine/core";
import { IconCircleCheck, IconList } from "@tabler/icons-react";
import { useContext, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import StyledButton from "@/components/styledButton/StyledButton";
import GradientDivider from "@/components/gradientDivider/GradientDivider";
import AppContext from "@/shared/AppContext";
import { updateState } from "@/shared/shared.utilities";
import { AppRoutes } from "@/shared/shared.models";
import { UserTabModes } from "@/models/general.models";
import { useIsMobile } from "@/shared/shared.hooks";
import { PaidSocialBoundary, type PaidSocialLayer } from "../PaidSocialProvider";
import type { PaidSocialRoute, PaidSocialState } from "../paidSocial.models";

export interface PaidSocialSentInfo {
	selectionId: string;
	name: string;
	route: PaidSocialRoute;
	parentName: string | null;
}

export interface PaidSocialSentProps {
	opened: boolean;
	onClose: () => void;
	sent: PaidSocialSentInfo;
	state: PaidSocialState;
	/** Stacking among the paid social overlays (set by the provider). */
	layer?: PaidSocialLayer;
}

function capitalise(s: string): string {
	return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

function Sent({ opened, onClose, sent, state, layer }: PaidSocialSentProps) {
	const isMobile = useIsMobile();
	const navigate = useNavigate();
	const { pathname } = useLocation();
	const { setState } = useContext(AppContext);

	const who = state?.settings?.contact_name || "our paid social team";
	const sla = state?.settings?.access_sla_working_days ?? 2;
	const access = state?.setup?.access_status ?? "not_started";
	const accompany = sent?.route === "accompany";
	const subtitle =
		accompany && sent?.parentName ? `${sent.parentName} · Paid social` : sent?.name || "Paid social";

	const accessPill =
		access === "confirmed" ? (
			<Badge size="sm" variant="light" color="teal" tt="none">
				Access confirmed
			</Badge>
		) : access === "problem" ? (
			<Badge size="sm" variant="light" color="red" tt="none">
				Now: access needs fixing
			</Badge>
		) : access === "not_started" ? (
			<Badge size="sm" variant="light" color="orange" tt="none">
				Now: setup needed
			</Badge>
		) : (
			<Badge size="sm" variant="light" color="orange" tt="none">
				Now: checking your access
			</Badge>
		);

	// Step 1 depends on where the access check is: done, a problem to fix,
	// not startable yet (an admin sent it before the practice did its setup),
	// or under way.
	const accessStep =
		access === "confirmed"
			? { title: "Your Meta access is confirmed", body: "Nothing to do here." }
			: access === "problem"
				? {
						title: "The Meta access needs fixing",
						body: `${capitalise(who)} couldn't confirm the Meta access. The ads can't go live until it is fixed.`,
					}
				: access === "not_started"
				? {
						title: "The practice finishes its paid social setup",
						body: `The practice needs to finish the paid social setup first. Then ${who} checks its Meta access.`,
					}
				: {
						title: `${capitalise(who)} checks your Meta access`,
						body: `Within ${sla} working day${sla === 1 ? "" : "s"}. We'll tell you if anything needs fixing.`,
					};

	const steps: { title: string; body: string; extra?: ReactNode }[] = [
		{ ...accessStep, extra: accessPill },
		{
			title: "We build your ads",
			body: accompany ? "Using the campaign and your photos." : "Using your brief and your photos.",
		},
		{ title: "You approve the artwork", body: "In the planner, like your other campaigns." },
		{ title: "Your ads go live", body: "Then you'll see how many local people they reached." },
	];

	// Both buttons land on My Plan (the Selected tab of the dashboard).
	const goToPlan = () => {
		updateState(setState, "filters.userSelectedTab", UserTabModes.Selected);
		if (pathname !== AppRoutes.Dashboard) navigate(AppRoutes.Dashboard);
		onClose();
	};

	return (
		<Modal
			fullScreen={isMobile}
			opened={opened}
			onClose={onClose}
			zIndex={layer?.zIndex}
			closeOnEscape={layer?.topmost !== false}
			centered
			radius={10}
			size="36rem"
			overlayProps={{ backgroundOpacity: 0.7, blur: 4 }}
			title={
				<Stack gap={2}>
					<Flex align="center" gap={10}>
						<ThemeIcon size="md" radius="xl" variant="light" color="teal">
							<IconCircleCheck size={18} />
						</ThemeIcon>
						<Text fz="h4" fw={600}>
							Paid social brief sent
						</Text>
					</Flex>
					<Text size="sm" c="gray.6">
						{subtitle}
					</Text>
				</Stack>
			}
		>
			<Stack gap={18}>
				<Text component="h3" m={0} fw={700} size="sm" c="gray.8">
					What happens next
				</Text>
				<Timeline active={0} bulletSize={24} lineWidth={2} color="violet">
					{steps.map((s, i) => (
						<Timeline.Item
							key={s.title}
							bullet={
								<Text size="xs" fw={700}>
									{i + 1}
								</Text>
							}
							title={
								<Text size="sm" fw={600} c="gray.9">
									{s.title}
								</Text>
							}
						>
							<Stack gap={6} align="flex-start">
								<Text size="sm" c="gray.6">
									{s.body}
								</Text>
								{s.extra}
							</Stack>
						</Timeline.Item>
					))}
				</Timeline>

				<GradientDivider />

				<Flex
					justify="space-between"
					gap={8}
					direction={isMobile ? "column-reverse" : "row"}
					align={isMobile ? "stretch" : "center"}
				>
					<StyledButton leftSection={<IconList size={14} />} onClick={goToPlan}>
						Track it in My Plan
					</StyledButton>
					<Button radius={10} color="blue.5" onClick={goToPlan}>
						Back to my plan
					</Button>
				</Flex>
			</Stack>
		</Modal>
	);
}

export default function PaidSocialSent(props: PaidSocialSentProps) {
	return (
		<PaidSocialBoundary onError={props.onClose} resetKey={props.opened}>
			<Sent {...props} />
		</PaidSocialBoundary>
	);
}

export { PaidSocialSent };
