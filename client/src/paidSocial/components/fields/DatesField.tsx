import { Alert, Anchor, Badge, Button, CopyButton, Group, Stack, Text } from "@mantine/core";
import { IconCalendar, IconCheck, IconCopy, IconInfoCircle, IconUserShield } from "@tabler/icons-react";
import { addYears, format } from "date-fns";
import CampaignDates from "@/components/campaignDates/CampaignDates";
import {
	PAID_SOCIAL_MAX_YEARS_AHEAD,
	leadTimeNotice,
	minStartDate,
	parseDateKey,
	toDateKey,
} from "@/paidSocial/paidSocial.logic";
import type { PaidSocialParentRef, PaidSocialState } from "@/paidSocial/paidSocial.models";

interface DatesFieldProps {
	from: string | null | undefined;
	to: string | null | undefined;
	onChange: (range: { from: string | null; to: string | null }) => void;
	state: PaidSocialState;
	/** Set on the accompany route: the dates came from this campaign. */
	parent?: PaidSocialParentRef | null;
	errors?: { from?: string; to?: string };
}

function longDate(key: string | null | undefined): string {
	const d = parseDateKey(key);
	return d ? format(d, "d MMM yyyy") : "";
}

/** The earliest start a practice can choose, and how to ask the contact for sooner. */
function LeadTimeNotice({ state }: { state: PaidSocialState }) {
	const notice = leadTimeNotice(state);
	const email = notice.contactEmail;
	return (
		<Alert icon={<IconInfoCircle size={16} />} color="blue.3" radius={10} variant="light">
			<Stack gap={6}>
				<Group gap={8} wrap="wrap">
					<Text size="sm" fw={700} c="gray.9">
						{notice.title}
					</Text>
					<Badge size="sm" variant="light" color="blue" tt="none">
						{notice.badge}
					</Badge>
				</Group>
				<Text size="xs" c="gray.7">
					{notice.text}
				</Text>
				{notice.soonerText && email && (
					<Group gap={6} wrap="wrap">
						<Text size="xs" c="gray.7">
							{notice.soonerText}
						</Text>
						<Anchor href={`mailto:${email}`} size="xs" fw={600} style={{ wordBreak: "break-all" }}>
							{email}
						</Anchor>
						<CopyButton value={email} timeout={2000}>
							{({ copied, copy }) => (
								<Button
									size="compact-xs"
									radius="sm"
									variant="light"
									color={copied ? "teal" : "blue"}
									leftSection={copied ? <IconCheck size={12} /> : <IconCopy size={12} />}
									onClick={copy}
									aria-label={copied ? "Copied" : `Copy ${email}`}
								>
									{copied ? "Copied" : "Copy"}
								</Button>
							)}
						</CopyButton>
					</Group>
				)}
			</Stack>
		</Alert>
	);
}

/**
 * Start and end dates (the planner's CampaignDates) with the notice period
 * as the minimum start, under the notice. Admins send on the practice's
 * behalf and skip the notice period.
 */
export default function DatesField({ from, to, onChange, state, parent, errors }: DatesFieldProps) {
	const today = parseDateKey(state?.today) ?? new Date();
	const isAdmin = !!state?.is_admin;
	const leadDays = Math.max(0, Math.floor(Number(state?.settings?.lead_days) || 0));
	const minDate = minStartDate(leadDays, isAdmin, today);
	const maxDate = addYears(today, PAID_SOCIAL_MAX_YEARS_AHEAD);

	const parentFrom = longDate(parent?.from);
	const parentTo = longDate(parent?.to);
	const parentName = (parent?.name ?? "").trim();
	const practiceName = (state?.practice?.name ?? "").trim() || "the practice";

	return (
		<Stack gap={10}>
			{isAdmin ? (
				<Alert icon={<IconUserShield size={16} />} color="violet" radius={10} variant="light">
					<Text size="xs" c="gray.7">
						You're sending this on behalf of {practiceName}. As an admin, the{" "}
						{leadDays}-day notice period doesn't apply to you, so it can start
						from today.
					</Text>
				</Alert>
			) : (
				<LeadTimeNotice state={state} />
			)}

			<CampaignDates
				required
				minDate={minDate}
				maxDate={maxDate}
				icon={<IconCalendar size={16} />}
				dateRange={{ from: parseDateKey(from), to: parseDateKey(to) }}
				onChange={(range) =>
					onChange({ from: toDateKey(range.from), to: toDateKey(range.to) })
				}
				startLabel="Start date"
				endLabel="End date"
				startPlaceholder="Start date"
				endPlaceholder="End date"
				inputSize="md"
				labelSize="sm"
			/>
			{(errors?.from || errors?.to) && (
				<Stack gap={2} role="alert">
					{errors?.from && (
						<Text size="xs" c="red.6">
							{errors.from}
						</Text>
					)}
					{errors?.to && (
						<Text size="xs" c="red.6">
							{errors.to}
						</Text>
					)}
				</Stack>
			)}

			{parent && parentFrom && parentTo && (
				<Text size="xs" c="gray.6">
					From the campaign dates ({parentFrom} to {parentTo}). The paid social
					campaign has to start before {parentName ? `"${parentName}"` : "the campaign"} ends.
				</Text>
			)}
			<Text size="xs" c="gray.6">
				Running up to an event? End the ads on the event day and we'll spread the budget across the
				days before it.
			</Text>
		</Stack>
	);
}
