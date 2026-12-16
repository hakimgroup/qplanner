import { Anchor, Badge, Button, Group, Stack, Text } from "@mantine/core";
import { IconArrowRight, IconPlus, IconSpeakerphone } from "@tabler/icons-react";
import { useContext, type SyntheticEvent } from "react";
import AppContext from "@/shared/AppContext";
import Status from "@/components/status/Status";
import { PaidSocialBoundary, usePaidSocial } from "../PaidSocialProvider";
import { derivePaidSocialStatus } from "../paidSocial.logic";
import type { PaidSocialParentRef } from "../paidSocial.models";
import PaidSocialStatus from "./PaidSocialStatus";
import PaidSocialDiscardDraft from "./PaidSocialDiscardDraft";

export interface PaidSocialRowExtrasProps {
	parent: PaidSocialParentRef | null;
	/** "card": its own line in a card or drawer; "compact": a table cell. */
	variant?: "card" | "compact";
}

// Cards and rows open their own drawer on click; paid social actions must not.
const stop = (e: SyntheticEvent) => e.stopPropagation();

/**
 * The paid social line on a campaign that could be accompanied: "Add paid
 * social", a saved draft, the sent campaign's status, or the notice-period
 * note. A saved draft always shows, with Discard, even when it can no longer
 * be sent. Nothing for anything else.
 */
function Extras({ parent, variant = "card" }: PaidSocialRowExtrasProps) {
	const ps = usePaidSocial();
	const { state: app, unfilteredCampaigns } = useContext(AppContext);
	if (!ps.enabled || !ps.state || !parent?.selectionId) return null;

	const compact = variant === "compact";
	const buttonSize = compact ? "compact-xs" : "xs";
	const brief = ps.briefForParent(parent.selectionId);
	// A table cell already sits under a "Paid social" column header.
	const prefix = compact ? null : (
		<Text size="xs" c="gray.7" fw={500}>
			Paid social:
		</Text>
	);

	// Wraps in a narrow table cell too (the row grows) instead of being cut off.
	const line = (content: React.ReactNode) => (
		<Group gap={6} align="center" wrap="wrap">
			{!compact && <IconSpeakerphone size={14} color="var(--mantine-color-violet-6)" aria-hidden />}
			{content}
		</Group>
	);

	// Sent: the paid social campaign's own status. It is looked up among every
	// loaded row, not only the ones on screen: a filter (a category, a date
	// range) can keep this campaign and hide its paid social campaign.
	if (brief?.state === "submitted") {
		const loaded = unfilteredCampaigns ?? app?.allCampaigns?.data ?? [];
		const child = brief.selection_id
			? loaded.find((c) => c?.selection_id === brief.selection_id)
			: undefined;
		const status = child ? ps.statusFor(child) : null;
		return line(
			<>
				{prefix}
				{status ? (
					<PaidSocialStatus status={status} size="xs" withHint={!compact} />
				) : child ? (
					// No paid social words for it (in progress, say): the planner's
					// own status, like any other campaign.
					<Status status={child.status} size="xs" />
				) : (
					<Badge size="xs" variant="light" color="violet" tt="none">
						Sent
					</Badge>
				)}
			</>,
		);
	}

	const go = (e: SyntheticEvent) => {
		e.stopPropagation();
		ps.start({ route: "accompany", parent });
	};

	const check = ps.canAccompany(parent);
	const { lead_days, contact_name, contact_email } = ps.state.settings;
	const noticeLine = () => {
		const who = contact_name || "the paid social team";
		return (
			<Text size="xs" c="gray.6">
				Paid social needs {lead_days} days' notice
				{contact_email ? (
					<>
						{" — email "}
						<Anchor href={`mailto:${contact_email}`} size="xs" onClick={stop} title={contact_email}>
							{who}
						</Anchor>
					</>
				) : null}
			</Text>
		);
	};
	if (!check.ok) {
		// A saved draft stays findable and removable. Inside the notice period
		// Continue still opens it (an admin can send it; anyone else is told why not).
		if (brief?.state === "draft") {
			const leadTime = check.reason === "lead_time";
			return (
				<Stack gap={2} align="flex-start">
					{line(
						<>
							{prefix}
							<PaidSocialStatus status={derivePaidSocialStatus({ state: "draft" })} size="xs" />
							{leadTime && (
								<Button
									size={buttonSize}
									radius={10}
									variant="light"
									color="violet"
									rightSection={<IconArrowRight size={12} />}
									onClick={go}
									onKeyDown={stop}
									aria-label="Continue the paid social draft"
								>
									Continue
								</Button>
							)}
							<PaidSocialDiscardDraft briefId={brief.id} size={buttonSize} />
						</>,
					)}
					{leadTime && noticeLine()}
				</Stack>
			);
		}
		if (check.reason !== "lead_time") return null;
		return noticeLine();
	}

	if (brief?.state !== "draft") {
		return line(
			<Button
				size={buttonSize}
				radius={10}
				variant="light"
				color="violet"
				leftSection={<IconPlus size={12} />}
				onClick={go}
				onKeyDown={stop}
			>
				Add paid social
			</Button>,
		);
	}

	return line(
		<>
			{prefix}
			<PaidSocialStatus status={derivePaidSocialStatus({ state: "draft" })} size="xs" />
			<Button
				size={buttonSize}
				radius={10}
				variant="light"
				color="violet"
				rightSection={<IconArrowRight size={12} />}
				onClick={go}
				onKeyDown={stop}
				aria-label="Continue the paid social draft"
			>
				Continue
			</Button>
			<PaidSocialDiscardDraft briefId={brief.id} size={buttonSize} />
		</>,
	);
}

export default function PaidSocialRowExtras(props: PaidSocialRowExtrasProps) {
	return (
		<PaidSocialBoundary>
			<Extras {...props} />
		</PaidSocialBoundary>
	);
}

export { PaidSocialRowExtras };
