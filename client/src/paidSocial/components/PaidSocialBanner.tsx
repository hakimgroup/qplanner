import { Alert, Button, Group, Text } from "@mantine/core";
import { IconAlertTriangle, IconArrowRight, IconClock, IconDeviceFloppy, IconSettings } from "@tabler/icons-react";
import { format, isValid } from "date-fns";
import type { ReactNode } from "react";
import { PaidSocialBoundary, usePaidSocial } from "../PaidSocialProvider";
import type { PaidSocialBriefRow } from "../paidSocial.models";
import { formatConfirmBy } from "./PaidSocialSetup";
import PaidSocialOrphanNotice from "./PaidSocialOrphanNotice";
import PaidSocialDiscardDraft from "./PaidSocialDiscardDraft";

function capitalise(s: string): string {
	return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

/** "(last saved by Sam on 9 Dec 2026)", or "" when neither is known. */
function lastSavedNote(b: PaidSocialBriefRow): string {
	const when = b.updated_at ? new Date(b.updated_at) : null;
	const date = when && isValid(when) ? format(when, "d MMM yyyy") : "";
	const who = typeof b.updated_by_name === "string" ? b.updated_by_name.trim() : "";
	if (!who && !date) return "";
	return ` (last saved${who ? ` by ${who}` : ""}${date ? ` on ${date}` : ""})`;
}

interface BannerMessage {
	color: string;
	icon: ReactNode;
	title?: string;
	body: ReactNode;
	action: string;
	step: 1 | 2;
}

/**
 * Dashboard notice about the practice's paid social setup: not finished,
 * waiting on the access check, or a problem to fix. Also shows a saved
 * stand-alone brief and lists drafts whose campaign was removed. Nothing when
 * confirmed or when there is nothing to say.
 */
function Banner() {
	const { enabled, state, openSetup, start } = usePaidSocial();
	if (!enabled || !state) return null;

	const setup = state.setup;
	const who = state.settings.contact_name || "our paid social team";
	const Who = capitalise(who);
	const sla = state.settings.access_sla_working_days;
	const status = setup?.access_status ?? "not_started";
	const hasBriefs = state.briefs.some((b) => !b.orphaned && (b.state === "draft" || b.state === "submitted"));
	const standaloneDraft = state.briefs.find((b) => b.route === "standalone" && b.state === "draft");

	let msg: BannerMessage | null = null;
	if (status === "problem") {
		msg = {
			color: "red",
			icon: <IconAlertTriangle size={18} />,
			title: "Paid social: access needs fixing",
			body: (
				<>
					<Text size="sm" c="gray.8">
						{Who} couldn't confirm your Meta access.
					</Text>
					{setup?.problem_note?.trim() && (
						<Text size="sm" c="gray.8" mt={4} style={{ whiteSpace: "pre-wrap" }}>
							{setup.problem_note.trim()}
						</Text>
					)}
				</>
			),
			action: "Fix access",
			step: 2,
		};
	} else if (!setup?.setup_completed_at && status !== "confirmed") {
		// Once the access is confirmed, setup is never asked for again.
		if (hasBriefs) {
			msg = {
				color: "blue",
				icon: <IconSettings size={18} />,
				body: (
					<Text size="sm" c="gray.8">
						Finish your paid social setup so {who} can check your Meta access.
					</Text>
				),
				action: "Start setup",
				step: 1,
			};
		}
	} else if (status === "waiting") {
		const confirmBy = formatConfirmBy(setup.confirm_by);
		msg = {
			color: "orange",
			icon: <IconClock size={18} />,
			body: (
				<Text size="sm" c="gray.8">
					{setup.overdue
						? `${Who} is checking your Meta access. This is taking longer than usual.`
						: `Paid social setup: we're checking your Meta access. ${Who} will confirm ${
								confirmBy ? `by ${confirmBy}` : `within ${sla} working day${sla === 1 ? "" : "s"}`
							}. Your paid social ads can't go live until then.`}
				</Text>
			),
			action: "View setup",
			step: 2,
		};
	}

	return (
		<>
			{msg && (
				<Alert radius={10} variant="light" color={msg.color} icon={msg.icon} title={msg.title} mt={15}>
					<Group justify="space-between" align="center" gap={12} wrap="wrap">
						<div style={{ flex: "1 1 260px", minWidth: 0 }}>{msg.body}</div>
						<Button size="xs" radius={10} color={msg.color} onClick={() => openSetup(msg.step)}>
							{msg.action}
						</Button>
					</Group>
				</Alert>
			)}
			{standaloneDraft && (
				<Alert radius={10} variant="light" color="violet" icon={<IconDeviceFloppy size={18} />} mt={15}>
					<Group justify="space-between" align="center" gap={12} wrap="wrap">
						<Text size="sm" c="gray.8" style={{ flex: "1 1 260px", minWidth: 0 }}>
							You have a saved paid social brief{lastSavedNote(standaloneDraft)}.
						</Text>
						<Group gap={8} wrap="wrap">
							<PaidSocialDiscardDraft briefId={standaloneDraft.id} />
							<Button
								size="xs"
								radius={10}
								color="violet"
								rightSection={<IconArrowRight size={14} />}
								onClick={() => start({ route: "standalone" })}
							>
								Continue
							</Button>
						</Group>
					</Group>
				</Alert>
			)}
			<PaidSocialOrphanNotice />
		</>
	);
}

export default function PaidSocialBanner() {
	return (
		<PaidSocialBoundary>
			<Banner />
		</PaidSocialBoundary>
	);
}

export { PaidSocialBanner };
