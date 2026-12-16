// Small pieces shared by the paid social admin tabs: counter tiles, the
// loading / empty / unavailable states, a local error boundary, the display
// status badge and the date helpers. Kept here so the tabs stay readable.

import { Component, type ReactNode } from "react";
import { Badge, Box, Card, Flex, Loader, Stack, Text, useMantineTheme } from "@mantine/core";
import { IconPlugConnectedX } from "@tabler/icons-react";
import { format, isValid, parseISO } from "date-fns";
import { budgetLimits, parseDateKey } from "@/paidSocial/paidSocial.logic";
import type {
	PaidSocialDisplayStatus,
	PaidSocialResults,
	PaidSocialSettingsAdmin,
} from "@/paidSocial/paidSocial.models";

/** The seeded test inbox: access-check emails go here during the pilot. */
export const PAID_SOCIAL_TEST_INBOX = "test.planner@hakimgroup.co.uk";
/** Practices whose only members are test inboxes (safe to pilot on). */
export const PAID_SOCIAL_TEST_PRACTICE_NAMES = ["Digital Test Practice", "Staging Test Practice"];

/** Timestamp, in the format the Email Health page uses (without seconds). */
export function fmtDateTime(v?: string | null): string {
	if (!v) return "—";
	try {
		const d = parseISO(String(v));
		return isValid(d) ? format(d, "dd MMM yyyy, HH:mm") : "—";
	} catch {
		return "—";
	}
}

/** Calendar date ("yyyy-MM-dd" or ISO) with no timezone shift. */
export function fmtDate(v?: string | null): string {
	const d = parseDateKey(v ?? null);
	return d ? format(d, "dd MMM yyyy") : "—";
}

export function workingDaysLabel(n: number | null | undefined): string {
	if (typeof n !== "number" || !Number.isFinite(n)) return "—";
	if (n <= 0) return "Today";
	return `${n} working day${n === 1 ? "" : "s"}`;
}

export function plural(n: number, one: string, many: string): string {
	return `${n} ${n === 1 ? one : many}`;
}

/** True when a results object carries at least one number or a note. */
export function hasResults(r: PaidSocialResults | null | undefined): boolean {
	if (!r || typeof r !== "object") return false;
	const nums = [r.reach, r.frequency, r.engagements, r.page_visits];
	return nums.some((n) => typeof n === "number" && Number.isFinite(n)) || !!String(r.note ?? "").trim();
}

/** Settings from the queue RPC with safe defaults, so an odd shape never breaks a render. */
export function normaliseSettings(s: unknown): PaidSocialSettingsAdmin {
	const o = (s && typeof s === "object" ? s : {}) as Partial<PaidSocialSettingsAdmin>;
	const enabled = o.enabled_for === "off" || o.enabled_for === "all" ? o.enabled_for : "pilot";
	// Missing or unusable ad spend limits (an older database) show the fall-backs.
	const budget = budgetLimits(o);
	return {
		enabled_for: enabled,
		pilot_practice_ids: Array.isArray(o.pilot_practice_ids) ? o.pilot_practice_ids.map(String) : [],
		lead_days: typeof o.lead_days === "number" ? o.lead_days : 30,
		contact_name: typeof o.contact_name === "string" ? o.contact_name : "",
		contact_email: typeof o.contact_email === "string" ? o.contact_email : "",
		meta_business_id: typeof o.meta_business_id === "string" ? o.meta_business_id : null,
		budget_min: budget.min,
		budget_max: budget.max,
		budget_step: budget.step,
		checker_email: typeof o.checker_email === "string" ? o.checker_email : "",
		backup_email: typeof o.backup_email === "string" ? o.backup_email : null,
		send_new_checks_to_backup: !!o.send_new_checks_to_backup,
		remind_after_working_days:
			typeof o.remind_after_working_days === "number" ? o.remind_after_working_days : 2,
		updated_at: typeof o.updated_at === "string" ? o.updated_at : null,
	};
}

/** The "confirms within N working days" promise: N is the reminder setting, 2 when reminders are off. */
export function slaDays(settings: PaidSocialSettingsAdmin): number {
	const n = settings.remind_after_working_days;
	return typeof n === "number" && n > 0 ? n : 2;
}

/** Matches the counter-card style used across the admin pages (Bug Reports, Email Health). */
export function Counter({
	label,
	value,
	color = "gray.9",
}: {
	label: string;
	value: number | undefined;
	color?: string;
}) {
	const family = color.split(".")[0];
	return (
		<Card
			p="md"
			radius={10}
			bg={`${family}.0`}
			style={{
				border: `1px solid var(--mantine-color-${family}-1)`,
				flex: 1,
				minWidth: 150,
			}}
			shadow="xs"
		>
			<Stack gap={2}>
				<Text size="xs" c="gray.6" fw={600} tt="uppercase">
					{label}
				</Text>
				<Text size="xl" fw={800} c={color}>
					{value ?? "—"}
				</Text>
			</Stack>
		</Card>
	);
}

export function LoadingState({ label }: { label: string }) {
	return (
		<Flex align="center" justify="center" gap={10} py={60}>
			<Loader size="sm" color="violet" />
			<Text size="sm" c="gray.6">
				{label}
			</Text>
		</Flex>
	);
}

/** Dashed gradient empty state, as on the Practices of Interest page. */
export function EmptyState({ icon, title, text }: { icon: ReactNode; title: string; text?: string }) {
	const T = useMantineTheme().colors;
	return (
		<Box
			p="xl"
			style={{
				background: `linear-gradient(135deg, ${T.blue[0]}, ${T.violet[0]})`,
				borderRadius: 10,
				border: `1px dashed ${T.violet[2]}`,
				textAlign: "center",
			}}
		>
			<Stack align="center" gap={6}>
				{icon}
				<Text size="sm" c="violet.7" fw={600}>
					{title}
				</Text>
				{text && (
					<Text size="xs" c="gray.6" maw={440}>
						{text}
					</Text>
				)}
			</Stack>
		</Box>
	);
}

/** Shown when the paid social SQL is not there yet or a load failed: plain words, no crash. */
export function UnavailableState({ text }: { text?: string }) {
	const T = useMantineTheme().colors;
	return (
		<EmptyState
			icon={<IconPlugConnectedX size={32} color={T.violet[4]} stroke={1.5} />}
			title="Paid social is not available yet"
			text={text ?? "The paid social data could not be loaded. Try again later, or ask the planner team to check it has been set up."}
		/>
	);
}

/** Catches a render error in one tab (or one block) and shows a message instead of a blank admin area. */
export class AdminTabBoundary extends Component<{ children: ReactNode; fallback?: ReactNode }, { failed: boolean }> {
	state = { failed: false };

	static getDerivedStateFromError() {
		return { failed: true };
	}

	componentDidCatch(error: unknown) {
		console.error("[Paid social admin] render error:", error);
	}

	render() {
		if (this.state.failed) {
			if (this.props.fallback !== undefined) return this.props.fallback;
			return <UnavailableState text="Something on this tab could not be shown. Reload the page to try again." />;
		}
		return this.props.children;
	}
}

/** A paid social display status in the same badge style as the planner's Status component. */
export function DisplayStatusBadge({ status, showHint = true }: { status: PaidSocialDisplayStatus; showHint?: boolean }) {
	return (
		<Stack gap={2} py={6}>
			<Badge variant="light" color={status.color} miw={100} w="fit-content">
				<Text fw={700} size="xs" mt={1} tt="uppercase">
					{status.label}
				</Text>
			</Badge>
			{showHint && status.hint && (
				<Text size="xs" c="gray.6" lh={1.3}>
					{status.hint}
				</Text>
			)}
		</Stack>
	);
}
