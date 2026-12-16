import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
	Alert,
	Anchor,
	Badge,
	Button,
	Card,
	Flex,
	Group,
	SegmentedControl,
	SimpleGrid,
	Stack,
	Text,
	Title,
	useMantineTheme,
} from "@mantine/core";
import {
	IconAlertTriangle,
	IconBuildings,
	IconCheck,
	IconMailForward,
	IconPhoneCall,
	IconShieldCheck,
} from "@tabler/icons-react";
import { ColDef } from "ag-grid-community";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import Table from "@/components/table/Table";
import {
	PAID_SOCIAL_KEY,
	usePaidSocialAccessQueue,
	useSetPaidSocialAccess,
} from "@/paidSocial/paidSocial.hooks";
import { sendPaidSocialAccessEmail, type PaidSocialAccessAction } from "@/paidSocial/paidSocial.api";
import { ACCESS_ANSWER_LABELS } from "@/paidSocial/paidSocial.logic";
import type { PaidSocialAccessQueueRow } from "@/paidSocial/paidSocial.models";
import AccessProblemModal from "./AccessProblemModal";
import { CoverCard, MetaChecklistCard } from "./AccessSideCards";
import {
	Counter,
	EmptyState,
	LoadingState,
	UnavailableState,
	fmtDate,
	fmtDateTime,
	normaliseSettings,
	plural,
	workingDaysLabel,
} from "./paidSocialAdmin.shared";

type Bucket = "waiting" | "problem" | "confirmed";

/** 'not_started' practices wait with the others: they have a setup row but have not finished it. */
function bucketOf(row: PaidSocialAccessQueueRow): Bucket {
	if (row.access_status === "confirmed") return "confirmed";
	if (row.access_status === "problem") return "problem";
	return "waiting";
}

const time = (v: string | null | undefined) => {
	const t = v ? Date.parse(v) : NaN;
	return Number.isFinite(t) ? t : 0;
};

/** True when the email for the latest trigger went out (stamp at or after the trigger). */
function emailedSince(stamp: string | null | undefined, trigger: string | null | undefined): boolean {
	if (!stamp) return false;
	if (!trigger) return true;
	return time(stamp) >= time(trigger);
}

/** Rows that are usable at all; anything without a practice id is dropped rather than crashing a cell. */
function cleanRows(raw: unknown): PaidSocialAccessQueueRow[] {
	if (!Array.isArray(raw)) return [];
	return raw.filter((r): r is PaidSocialAccessQueueRow => !!r && typeof r === "object" && !!(r as any).practice_id);
}

function sortRows(rows: PaidSocialAccessQueueRow[], bucket: Bucket): PaidSocialAccessQueueRow[] {
	const copy = [...rows];
	if (bucket === "waiting") {
		// Overdue first, then longest waiting; practices that have not set up go last.
		copy.sort((a, b) => {
			const aNs = a.access_status === "not_started" ? 1 : 0;
			const bNs = b.access_status === "not_started" ? 1 : 0;
			if (aNs !== bNs) return aNs - bNs;
			if (!!a.overdue !== !!b.overdue) return a.overdue ? -1 : 1;
			return (b.waiting_working_days ?? -1) - (a.waiting_working_days ?? -1);
		});
	} else if (bucket === "problem") {
		copy.sort((a, b) => time(b.problem_at) - time(a.problem_at));
	} else {
		copy.sort((a, b) => time(b.confirmed_at) - time(a.confirmed_at));
	}
	return copy;
}

interface Props {
	isSuperAdmin: boolean;
	/** Practice named in ?psPractice=<id> (the access-check email links here). */
	highlightPracticeId: string | null;
	onClearHighlight: () => void;
}

export default function AccessChecks({ isSuperAdmin, highlightPracticeId, onClearHighlight }: Props) {
	const T = useMantineTheme().colors;
	const qc = useQueryClient();
	const queue = usePaidSocialAccessQueue();
	// mutateAsync is stable, so the column definitions do not churn on every render.
	const { mutateAsync: setAccessAsync } = useSetPaidSocialAccess();

	const [tab, setTab] = useState<Bucket>("waiting");
	const [busy, setBusy] = useState<{ id: string; action: string } | null>(null);
	const [problemRow, setProblemRow] = useState<PaidSocialAccessQueueRow | null>(null);

	const rows = useMemo(() => cleanRows(queue.data?.rows), [queue.data?.rows]);
	const settings = useMemo(() => normaliseSettings(queue.data?.settings), [queue.data?.settings]);

	const byBucket = useMemo(() => {
		const out: Record<Bucket, PaidSocialAccessQueueRow[]> = { waiting: [], problem: [], confirmed: [] };
		for (const r of rows) out[bucketOf(r)].push(r);
		return out;
	}, [rows]);

	const highlightRow = useMemo(
		() => (highlightPracticeId ? (rows.find((r) => r.practice_id === highlightPracticeId) ?? null) : null),
		[rows, highlightPracticeId],
	);

	// Open the tab that holds the linked practice, once per link: a refetch after
	// an action (which may move the row) must not pull the admin back.
	const openedFor = useRef<string | null>(null);
	useEffect(() => {
		if (!highlightRow || openedFor.current === highlightRow.practice_id) return;
		openedFor.current = highlightRow.practice_id;
		setTab(bucketOf(highlightRow));
	}, [highlightRow]);

	const tabRows = useMemo(() => {
		const sorted = sortRows(byBucket[tab], tab);
		if (!highlightRow || bucketOf(highlightRow) !== tab) return sorted;
		// The linked practice goes to the top so it is the first thing seen.
		return [highlightRow, ...sorted.filter((r) => r.practice_id !== highlightRow.practice_id)];
	}, [byBucket, tab, highlightRow]);

	const counts = useMemo(
		() => ({
			waiting: byBucket.waiting.length,
			overdue: byBucket.waiting.filter((r) => r.access_status === "waiting" && r.overdue).length,
			problem: byBucket.problem.length,
			confirmed: byBucket.confirmed.length,
		}),
		[byBucket],
	);

	const refresh = useCallback(
		() => qc.invalidateQueries({ queryKey: [PAID_SOCIAL_KEY], exact: false }),
		[qc],
	);

	/** Emails the practice about a problem and says plainly what happened. */
	const emailPractice = useCallback(
		async (row: PaidSocialAccessQueueRow, opts?: { force?: boolean }) => {
			const name = row.practice_name || "the practice";
			const res = await sendPaidSocialAccessEmail(row.practice_id, "problem", opts);
			if (!res.ok) {
				toast.error("The email failed — the practice has not been told", {
					description: res.reason,
				});
			} else if (res.sent > 0) {
				toast.success(`Emailed ${plural(res.sent, "person", "people")} at ${name}`);
			} else if (res.reason === "nothing_to_send") {
				toast.info("Not emailed: paid social is switched off for this practice, or it has already been emailed");
			} else {
				toast.warning("No one at this practice could be emailed");
			}
			refresh();
		},
		[refresh],
	);

	/** Re-sends the "new access check" email to the checker (or the backup). */
	const emailChecker = useCallback(
		async (row: PaidSocialAccessQueueRow, opts?: { force?: boolean }) => {
			const res = await sendPaidSocialAccessEmail(row.practice_id, "new_check", opts);
			if (!res.ok) {
				toast.error("The email failed — the checker has not been told", { description: res.reason });
			} else if (res.sent > 0) {
				toast.success(`Access check for ${row.practice_name || "the practice"} emailed`);
			} else if (res.reason === "no_recipients") {
				toast.warning("No checker email is set, so no one was emailed");
			} else {
				toast.info("Nothing to send: this check has already been emailed");
			}
			refresh();
		},
		[refresh],
	);

	const runAction = useCallback(
		async (row: PaidSocialAccessQueueRow, action: Exclude<PaidSocialAccessAction, "problem">) => {
			setBusy({ id: row.practice_id, action });
			try {
				await setAccessAsync({ practiceId: row.practice_id, action });
				const name = row.practice_name || "the practice";
				toast.success(action === "confirm" ? `Access confirmed for ${name}` : `Marked ${name} as contacted`);
			} catch {
				// The hook has already toasted the server's sentence.
			} finally {
				setBusy(null);
			}
		},
		[setAccessAsync],
	);

	const resend = useCallback(
		async (row: PaidSocialAccessQueueRow, kind: "new_check" | "problem", force: boolean) => {
			setBusy({ id: row.practice_id, action: `email_${kind}` });
			try {
				// force: send again although the email is recorded as sent (it may never have left).
				const opts = force ? { force: true } : undefined;
				if (kind === "problem") await emailPractice(row, opts);
				else await emailChecker(row, opts);
			} finally {
				setBusy(null);
			}
		},
		[emailPractice, emailChecker],
	);

	const saveProblem = async (note: string) => {
		const row = problemRow;
		if (!row) return;
		setBusy({ id: row.practice_id, action: "problem" });
		try {
			const res = await setAccessAsync({ practiceId: row.practice_id, action: "problem", note });
			setProblemRow(null);
			if (res.notify_practice) await emailPractice(row);
			else toast.success(`Problem saved for ${row.practice_name || "the practice"}`);
		} catch {
			// Saving failed and the hook toasted why; the modal stays open with the note.
		} finally {
			setBusy(null);
		}
	};

	const cols: ColDef[] = useMemo(() => {
		const isBusy = (id: string) => busy?.id === id;
		const isLoading = (id: string, action: string) => busy?.id === id && busy.action === action;

		return [
			{
				field: "practice_name",
				headerName: "Practice",
				flex: 1.3,
				minWidth: 220,
				cellRenderer: ({ data }: { data: PaidSocialAccessQueueRow }) => {
					if (!data) return null;
					const linked = data.practice_id === highlightPracticeId;
					return (
						<Stack gap={3} py={8}>
							<Flex gap={6} align="center" wrap="nowrap">
								<IconBuildings size={16} color={linked ? T.violet[6] : undefined} style={{ flexShrink: 0 }} />
								<Text size="sm" c="gray.9" fw={600} lh={1.3}>
									{data.practice_name || "Unnamed practice"}
								</Text>
							</Flex>
							{linked && (
								<Badge size="xs" variant="light" color="violet" w="fit-content">
									From the email link
								</Badge>
							)}
						</Stack>
					);
				},
			},
			{
				field: "access_answer",
				headerName: "Their answer",
				flex: 1,
				minWidth: 190,
				sortable: false,
				cellRenderer: ({ data }: { data: PaidSocialAccessQueueRow }) => {
					if (!data) return null;
					if (data.access_status === "not_started" || !data.access_answer) {
						return (
							<Stack gap={3} py={8}>
								<Badge variant="light" color="gray" size="sm" w="fit-content">
									Not set up by the practice yet
								</Badge>
								{data.contacted_at && (
									<Text size="xs" c="gray.6">
										Contacted {fmtDateTime(data.contacted_at)}
									</Text>
								)}
							</Stack>
						);
					}
					const label = ACCESS_ANSWER_LABELS[data.access_answer] ?? "—";
					const color = data.access_answer === "not_sure" ? "orange" : data.access_answer === "yes" ? "teal" : "blue";
					const contact = String(data.help_contact ?? "").trim();
					const contactHref = contact
						? contact.includes("@")
							? `mailto:${contact}`
							: `tel:${contact.replace(/[^\d+]/g, "")}`
						: null;
					return (
						<Stack gap={3} py={8}>
							<Badge variant="light" color={color} size="sm" w="fit-content">
								{label}
							</Badge>
							{data.access_answer === "no" && data.partner_added && (
								<Text size="xs" c="gray.6">
									Ticked "I've added Hakim Group as a partner"
								</Text>
							)}
							{contact && contactHref && (
								<Anchor href={contactHref} size="xs" c="violet.6" fw={500}>
									{contact}
								</Anchor>
							)}
							{data.contacted_at && (
								<Text size="xs" c="gray.6">
									Contacted {fmtDateTime(data.contacted_at)}
								</Text>
							)}
						</Stack>
					);
				},
			},
			{
				field: "first_brief_name",
				headerName: "First brief",
				flex: 1,
				minWidth: 170,
				cellRenderer: ({ data }: { data: PaidSocialAccessQueueRow }) => {
					if (!data) return null;
					const n = Number(data.briefs_submitted) || 0;
					return (
						<Stack gap={2} py={8}>
							<Text size="sm" c={data.first_brief_name ? "gray.8" : "gray.5"} lh={1.3}>
								{data.first_brief_name || "No brief sent yet"}
							</Text>
							{n > 0 && (
								<Text size="xs" c="gray.6">
									{plural(n, "brief", "briefs")} sent
								</Text>
							)}
						</Stack>
					);
				},
			},
			{
				colId: "since",
				headerName: tab === "waiting" ? "Waiting" : tab === "problem" ? "Problem" : "Confirmed",
				flex: 1,
				minWidth: 170,
				valueGetter: (p: any) =>
					tab === "waiting"
						? (p.data?.waiting_working_days ?? -1)
						: time(tab === "problem" ? p.data?.problem_at : p.data?.confirmed_at),
				cellRenderer: ({ data }: { data: PaidSocialAccessQueueRow }) => {
					if (!data) return null;
					if (data.access_status === "not_started") {
						return (
							<Text size="sm" c="gray.5">
								—
							</Text>
						);
					}
					if (data.access_status === "problem") {
						const note = String(data.problem_note ?? "").trim();
						return (
							<Stack gap={2} py={8}>
								<Text size="xs" c="gray.6">
									Since {fmtDate(data.problem_at)}
								</Text>
								{note && (
									<Text size="xs" c="red.8" lineClamp={3} title={note}>
										{note}
									</Text>
								)}
							</Stack>
						);
					}
					if (data.access_status === "confirmed") {
						return (
							<Text size="sm" c="gray.7">
								{fmtDate(data.confirmed_at)}
							</Text>
						);
					}
					return (
						<Stack gap={3} py={8}>
							<Group gap={6}>
								<Text size="sm" c={data.overdue ? "red.7" : "gray.8"} fw={data.overdue ? 700 : 500}>
									{workingDaysLabel(data.waiting_working_days)}
								</Text>
								{data.overdue && (
									<Badge size="xs" color="red" variant="filled">
										Overdue
									</Badge>
								)}
							</Group>
							{data.access_requested_at && (
								<Text size="xs" c="gray.6">
									Since {fmtDateTime(data.access_requested_at)}
								</Text>
							)}
						</Stack>
					);
				},
			},
			{
				colId: "emails",
				headerName: "Emails",
				flex: 1,
				minWidth: 190,
				sortable: false,
				cellRenderer: ({ data }: { data: PaidSocialAccessQueueRow }) => {
					if (!data) return null;
					const kind =
						data.access_status === "waiting" ? "new_check" : data.access_status === "problem" ? "problem" : null;
					if (!kind) {
						return (
							<Text size="sm" c="gray.5">
								—
							</Text>
						);
					}
					const stamp = kind === "new_check" ? data.new_check_emailed_at : data.problem_emailed_at;
					const trigger = kind === "new_check" ? data.access_requested_at : data.problem_at;
					const sent = emailedSince(stamp, trigger);
					return (
						<Stack gap={3} py={8}>
							<Group gap={6}>
								{sent ? (
									<Text size="xs" c="gray.7">
										{kind === "new_check" ? "Checker emailed" : "Practice emailed"} {fmtDateTime(stamp)}
									</Text>
								) : (
									<Text size="xs" c="gray.5" fs="italic">
										Not emailed
									</Text>
								)}
								<Button
									size="compact-xs"
									variant="light"
									color="violet"
									leftSection={<IconMailForward size={12} />}
									disabled={isBusy(data.practice_id)}
									loading={isLoading(data.practice_id, `email_${kind}`)}
									onClick={(e) => {
										e.stopPropagation();
										resend(data, kind, sent);
									}}
								>
									Send again
								</Button>
							</Group>
							{kind === "new_check" && data.reminder_sent_at && (
								<Text size="xs" c="gray.6">
									Reminder {fmtDateTime(data.reminder_sent_at)}
								</Text>
							)}
						</Stack>
					);
				},
			},
			{
				colId: "actions",
				headerName: "Actions",
				pinned: "right",
				lockPinned: true,
				width: 250,
				minWidth: 200,
				sortable: false,
				filter: false,
				cellRenderer: ({ data }: { data: PaidSocialAccessQueueRow }) => {
					if (!data) return null;
					const id = data.practice_id;
					const status = data.access_status;
					const canContact = status === "waiting" || status === "problem" || status === "not_started";
					return (
						<Group gap={4} py={8}>
							{status !== "confirmed" && (
								<Button
									size="compact-xs"
									color="teal"
									leftSection={<IconCheck size={12} />}
									disabled={isBusy(id)}
									loading={isLoading(id, "confirm")}
									onClick={(e) => {
										e.stopPropagation();
										runAction(data, "confirm");
									}}
								>
									Confirm
								</Button>
							)}
							<Button
								size="compact-xs"
								variant="light"
								color="red"
								leftSection={<IconAlertTriangle size={12} />}
								disabled={isBusy(id)}
								onClick={(e) => {
									e.stopPropagation();
									setProblemRow(data);
								}}
							>
								{status === "problem" ? "Edit problem" : status === "confirmed" ? "Report problem" : "Problem"}
							</Button>
							{canContact && (
								<Button
									size="compact-xs"
									variant="light"
									color="gray"
									leftSection={<IconPhoneCall size={12} />}
									disabled={isBusy(id)}
									loading={isLoading(id, "contacted")}
									onClick={(e) => {
										e.stopPropagation();
										runAction(data, "contacted");
									}}
								>
									Mark contacted
								</Button>
							)}
						</Group>
					);
				},
			},
		];
	}, [T, tab, busy, highlightPracticeId, resend, runAction]);

	if (queue.isLoading) return <LoadingState label="Loading access checks…" />;
	if (queue.isError || !queue.data) return <UnavailableState />;

	const segment = [
		{ value: "waiting", label: `Waiting (${counts.waiting})` },
		{ value: "problem", label: `Problems (${counts.problem})` },
		{ value: "confirmed", label: `Confirmed (${counts.confirmed})` },
	];

	const emptyText: Record<Bucket, string> = {
		waiting: "No practice is waiting for an access check.",
		problem: "No practice has an access problem.",
		confirmed: "No practice has confirmed access yet.",
	};

	return (
		<Stack gap={25}>
			<Flex gap={10} wrap="wrap">
				<Counter label="Waiting" value={counts.waiting} color="orange.7" />
				<Counter label="Overdue" value={counts.overdue} color="red.7" />
				<Counter label="Problems" value={counts.problem} color="pink.7" />
				<Counter label="Confirmed" value={counts.confirmed} color="teal.7" />
			</Flex>

			<Card p={25} radius={10} style={{ border: `1px solid ${T.blue[0]}` }} shadow="xs">
				<Stack gap={20}>
					<Flex justify="space-between" align="center" wrap="wrap" gap={10}>
						<Title order={3}>
							<Group gap={8} align="center">
								<IconShieldCheck size={22} color={T.violet[5]} />
								Access checks
								<Badge variant="light" color="blue.3" size="lg">
									{tabRows.length}
								</Badge>
							</Group>
						</Title>
						<SegmentedControl
							size="xs"
							value={tab}
							onChange={(v) => setTab(v as Bucket)}
							data={segment}
							aria-label="Which access checks to show"
						/>
					</Flex>

					{highlightPracticeId &&
						(highlightRow ? (
							<Alert variant="light" color="violet" radius={10}>
								<Flex justify="space-between" align="center" gap={10} wrap="wrap">
									<Text size="sm">
										Showing <b>{highlightRow.practice_name || "the practice"}</b> first, from the link you
										opened.
									</Text>
									<Button size="compact-xs" variant="subtle" color="violet" onClick={onClearHighlight}>
										Clear
									</Button>
								</Flex>
							</Alert>
						) : (
							<Alert variant="light" color="orange" radius={10}>
								<Flex justify="space-between" align="center" gap={10} wrap="wrap">
									<Text size="sm">The practice in the link has not started paid social setup.</Text>
									<Button size="compact-xs" variant="subtle" color="orange" onClick={onClearHighlight}>
										Dismiss
									</Button>
								</Flex>
							</Alert>
						))}

					{tabRows.length === 0 ? (
						<EmptyState
							icon={<IconShieldCheck size={32} color={T.violet[4]} stroke={1.5} />}
							title={emptyText[tab]}
							text={
								rows.length === 0
									? "Practices appear here once they start the paid social setup."
									: undefined
							}
						/>
					) : (
						<Table
							rows={tabRows}
							cols={cols}
							rowIdField="practice_id"
							enableSelection={false}
							height={560}
						/>
					)}

					<Text size="xs" c="gray.6">
						Confirm lets the practice's paid social go live and hides setup for that practice for good.
						Problem emails the practice saying what's missing and shows setup step 2 again.
					</Text>
				</Stack>
			</Card>

			<SimpleGrid cols={{ base: 1, md: 2 }} spacing={20}>
				<CoverCard settings={settings} canEdit={isSuperAdmin} />
				<MetaChecklistCard metaBusinessId={settings.meta_business_id} />
			</SimpleGrid>

			<AccessProblemModal
				row={problemRow}
				opened={!!problemRow}
				saving={!!problemRow && busy?.id === problemRow.practice_id && busy.action === "problem"}
				onClose={() => setProblemRow(null)}
				onSave={saveProblem}
			/>
		</Stack>
	);
}
