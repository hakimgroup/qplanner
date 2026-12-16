import { useCallback, useMemo, useState } from "react";
import { Badge, Button, Card, Flex, Group, SegmentedControl, Stack, Text, Title, useMantineTheme } from "@mantine/core";
import { IconChartBar, IconEye, IconSpeakerphone } from "@tabler/icons-react";
import { ColDef } from "ag-grid-community";
import { addDays, format } from "date-fns";
import { startCase } from "lodash";
import Table from "@/components/table/Table";
import Status from "@/components/status/Status";
import { usePaidSocialAccessQueue, usePaidSocialAdminCampaigns } from "@/paidSocial/paidSocial.hooks";
import {
	ACCESS_STATUS_LABELS,
	adminBriefSummary,
	derivePaidSocialStatus,
	isHeldUpByAccess,
	toDateKey,
	type PaidSocialAdminSummary,
} from "@/paidSocial/paidSocial.logic";
import type {
	PaidSocialAccessStatus,
	PaidSocialAdminCampaignRow,
	PaidSocialDisplayStatus,
} from "@/paidSocial/paidSocial.models";
import BriefDrawer from "./BriefDrawer";
import ResultsModal from "./ResultsModal";
import {
	Counter,
	DisplayStatusBadge,
	EmptyState,
	LoadingState,
	UnavailableState,
	fmtDate,
	fmtDateTime,
	hasResults,
} from "./paidSocialAdmin.shared";

type Filter = "all" | "soon" | "needs_results";

const APPROVED_STATUSES = ["confirmed", "live", "completed"];

const ACCESS_COLORS: Record<PaidSocialAccessStatus, string> = {
	not_started: "gray",
	waiting: "orange",
	problem: "red",
	confirmed: "teal",
};

interface Row extends PaidSocialAdminCampaignRow {
	/** The Ad spend and Audience cells, read from what the practice sent. */
	_summary: PaidSocialAdminSummary;
	_status: PaidSocialDisplayStatus | null;
	/** In progress or approved, and the practice's Meta access is not confirmed. */
	_heldUpByAccess: boolean;
	_hasResults: boolean;
	_startsSoon: boolean;
	_needsResults: boolean;
}

function cleanRows(raw: unknown): PaidSocialAdminCampaignRow[] {
	if (!Array.isArray(raw)) return [];
	return raw.filter((r): r is PaidSocialAdminCampaignRow => !!r && typeof r === "object" && !!(r as any).brief_id);
}

/** Every submitted paid social campaign, with the label the practice sees, and its results. */
export default function PaidSocialCampaigns() {
	const T = useMantineTheme().colors;
	const campaigns = usePaidSocialAdminCampaigns();
	// Only for the contact's name in the status hints; the tab works without it.
	const queue = usePaidSocialAccessQueue();
	const contactName = typeof queue.data?.settings?.contact_name === "string" ? queue.data.settings.contact_name : "";

	const [filter, setFilter] = useState<Filter>("all");
	const [resultsRow, setResultsRow] = useState<Row | null>(null);
	const [briefRow, setBriefRow] = useState<Row | null>(null);

	const rows: Row[] = useMemo(() => {
		const today = new Date();
		const todayKey = toDateKey(today) ?? "";
		const weekKey = toDateKey(addDays(today, 7)) ?? "";
		return cleanRows(campaigns.data).map((r) => {
			const results = hasResults(r.results);
			const fromKey = toDateKey(r.from_date);
			const approved = APPROVED_STATUSES.includes(r.selection_status);
			const status = derivePaidSocialStatus({
				state: "submitted",
				selectionStatus: r.selection_status,
				accessStatus: r.access_status,
				from: r.from_date,
				to: r.to_date,
				hasResults: results,
				contactName,
				today,
			});
			return {
				...r,
				_summary: adminBriefSummary(r),
				_status: status,
				_heldUpByAccess: isHeldUpByAccess({
					selectionStatus: r.selection_status,
					accessStatus: r.access_status,
					to: r.to_date,
					today,
				}),
				_hasResults: results,
				// The checker launches approved ads on their start date: this is the only prompt for it.
				_startsSoon: approved && !!fromKey && fromKey >= todayKey && fromKey <= weekKey,
				// Only ads that ran (access confirmed, dates over) have results to type in.
				_needsResults: status?.key === "finished" && !results,
			};
		});
	}, [campaigns.data, contactName]);

	const counts = useMemo(
		() => ({
			total: rows.length,
			soon: rows.filter((r) => r._startsSoon).length,
			live: rows.filter((r) => r._status?.key === "live").length,
			// Counted from the access state itself: an in-progress campaign shows the
			// ordinary "In Progress" now, so there is no status to count.
			waiting: rows.filter((r) => r._heldUpByAccess).length,
			needsResults: rows.filter((r) => r._needsResults).length,
		}),
		[rows],
	);

	const shown = useMemo(() => {
		if (filter === "soon") return rows.filter((r) => r._startsSoon);
		if (filter === "needs_results") return rows.filter((r) => r._needsResults);
		return rows;
	}, [rows, filter]);

	const openResults = useCallback((r: Row) => setResultsRow(r), []);
	const openBrief = useCallback((r: Row) => setBriefRow(r), []);

	const cols: ColDef[] = useMemo(
		() => [
			{
				field: "practice_name",
				headerName: "Practice",
				flex: 1,
				minWidth: 170,
				cellRenderer: ({ value }: any) => (
					<Text size="sm" c="gray.9" fw={600} lh={1.3}>
						{value || "—"}
					</Text>
				),
			},
			{
				field: "name",
				headerName: "Campaign",
				flex: 1.4,
				minWidth: 220,
				cellRenderer: ({ data }: { data: Row }) => {
					if (!data) return null;
					return (
						<Stack gap={2} py={8}>
							<Text size="sm" c="gray.8" fw={500} lh={1.3}>
								{data.name || "Paid social"}
							</Text>
							<Text size="xs" c="gray.6">
								{data.route === "accompany"
									? data.parent_name
										? `Alongside ${data.parent_name}`
										: "Alongside a campaign that was removed"
									: "Stand-alone"}
							</Text>
						</Stack>
					);
				},
			},
			{
				field: "from_date",
				headerName: "Dates",
				width: 200,
				minWidth: 170,
				valueGetter: (p: any) => toDateKey(p.data?.from_date) ?? "",
				cellRenderer: ({ data }: { data: Row }) => {
					if (!data) return null;
					return (
						<Stack gap={0} py={8}>
							<Text size="sm" c="gray.7">
								{fmtDate(data.from_date)}
							</Text>
							<Text size="xs" c="gray.6">
								to {fmtDate(data.to_date)}
							</Text>
						</Stack>
					);
				},
			},
			{
				colId: "status",
				headerName: "Paid social status",
				flex: 1.2,
				minWidth: 210,
				// Sorts by what the cell shows: the paid social words, or the planner's
				// own status spelt as its badge spells it ("In Progress").
				valueGetter: (p: any) => p.data?._status?.label ?? startCase(p.data?.selection_status ?? ""),
				cellRenderer: ({ data }: { data: Row }) => {
					if (!data) return null;
					// Statuses outside the paid social labels (e.g. legacy ones) show as the planner does.
					return data._status ? (
						<DisplayStatusBadge status={data._status} />
					) : (
						<Status status={data.selection_status} />
					);
				},
			},
			{
				field: "access_status",
				headerName: "Access",
				width: 190,
				minWidth: 160,
				cellRenderer: ({ value }: any) => {
					const key = value as PaidSocialAccessStatus | null;
					const label = key ? ACCESS_STATUS_LABELS[key] : null;
					return label ? (
						<Badge variant="light" color={ACCESS_COLORS[key as PaidSocialAccessStatus] ?? "gray"} size="sm">
							{label}
						</Badge>
					) : (
						<Text size="sm" c="gray.5">
							Not set up yet
						</Text>
					);
				},
			},
			// After Status and Access, so those stay on screen on a laptop as before.
			{
				colId: "spend",
				headerName: "Ad spend",
				width: 165,
				minWidth: 150,
				// Sorts by the amount; briefs without one (sent before the ad spend slider) sort first.
				valueGetter: (p: any) => p.data?._summary?.total ?? -1,
				cellRenderer: ({ data }: { data: Row }) => {
					if (!data) return null;
					const { spend, spendDetail } = data._summary;
					if (!spend) {
						return (
							<Text size="sm" c="gray.5">
								—
							</Text>
						);
					}
					return (
						<Stack gap={0} py={8}>
							<Text size="sm" c="gray.8" fw={600}>
								{spend}
							</Text>
							{spendDetail && (
								<Text size="xs" c="gray.6">
									{spendDetail}
								</Text>
							)}
						</Stack>
					);
				},
			},
			{
				colId: "audience",
				headerName: "Audience",
				flex: 1,
				minWidth: 180,
				valueGetter: (p: any) => p.data?._summary?.audience ?? "",
				cellRenderer: ({ data }: { data: Row }) => {
					if (!data) return null;
					const { audience, audienceDetail } = data._summary;
					if (!audience && !audienceDetail) {
						return (
							<Text size="sm" c="gray.5">
								—
							</Text>
						);
					}
					return (
						<Stack gap={0} py={8}>
							<Text size="sm" c="gray.7" lh={1.3}>
								{audience || "—"}
							</Text>
							{audienceDetail && (
								<Text size="xs" c="gray.6" lh={1.3}>
									{audienceDetail}
								</Text>
							)}
						</Stack>
					);
				},
			},
			{
				colId: "results",
				headerName: "Results",
				width: 180,
				minWidth: 150,
				valueGetter: (p: any) => (p.data?._hasResults ? 1 : 0),
				cellRenderer: ({ data }: { data: Row }) => {
					if (!data) return null;
					if (data._hasResults) {
						return (
							<Stack gap={2} py={8}>
								<Badge variant="light" color="green" size="sm" w="fit-content">
									Results in
								</Badge>
								{data.results_updated_at && (
									<Text size="xs" c="gray.6">
										{fmtDateTime(data.results_updated_at)}
									</Text>
								)}
							</Stack>
						);
					}
					return (
						<Text size="sm" c={data._needsResults ? "orange.7" : "gray.5"} fw={data._needsResults ? 600 : 400}>
							{data._needsResults ? "Ended, no results yet" : "No results yet"}
						</Text>
					);
				},
			},
			{
				colId: "actions",
				headerName: "Actions",
				pinned: "right",
				lockPinned: true,
				width: 220,
				minWidth: 190,
				sortable: false,
				filter: false,
				cellRenderer: ({ data }: { data: Row }) => {
					if (!data) return null;
					return (
						<Group gap={4} py={8}>
							<Button
								size="compact-xs"
								variant="light"
								color="blue"
								leftSection={<IconChartBar size={12} />}
								onClick={(e) => {
									e.stopPropagation();
									openResults(data);
								}}
							>
								{data._hasResults ? "Edit results" : "Add results"}
							</Button>
							<Button
								size="compact-xs"
								variant="light"
								color="violet"
								leftSection={<IconEye size={12} />}
								onClick={(e) => {
									e.stopPropagation();
									openBrief(data);
								}}
							>
								View brief
							</Button>
						</Group>
					);
				},
			},
		],
		[openResults, openBrief],
	);

	if (campaigns.isLoading) return <LoadingState label="Loading paid social campaigns…" />;
	if (campaigns.isError) return <UnavailableState />;

	return (
		<Stack gap={25}>
			<Flex gap={10} wrap="wrap">
				<Counter label="Campaigns" value={counts.total} color="gray.9" />
				<Counter label="Approved, starting within 7 days" value={counts.soon} color="teal.7" />
				<Counter label="Live" value={counts.live} color="green.7" />
				<Counter label="Waiting on access" value={counts.waiting} color="orange.7" />
				<Counter label="Ended, no results" value={counts.needsResults} color="pink.7" />
			</Flex>

			<Card p={25} radius={10} style={{ border: `1px solid ${T.blue[0]}` }} shadow="xs">
				<Stack gap={20}>
					<Flex justify="space-between" align="center" wrap="wrap" gap={10}>
						<Title order={3}>
							<Group gap={8} align="center">
								<IconSpeakerphone size={22} color={T.violet[5]} />
								Campaigns
								<Badge variant="light" color="blue.3" size="lg">
									{shown.length}
								</Badge>
							</Group>
						</Title>
						<SegmentedControl
							size="xs"
							value={filter}
							onChange={(v) => setFilter(v as Filter)}
							aria-label="Which campaigns to show"
							data={[
								{ value: "all", label: "All" },
								{ value: "soon", label: `Starting within 7 days (${counts.soon})` },
								{ value: "needs_results", label: `Needs results (${counts.needsResults})` },
							]}
						/>
					</Flex>

					{shown.length === 0 ? (
						<EmptyState
							icon={<IconSpeakerphone size={32} color={T.violet[4]} stroke={1.5} />}
							title={rows.length === 0 ? "No paid social campaigns yet" : "Nothing matches this filter"}
							text={
								rows.length === 0
									? "Campaigns appear here once a practice sends a paid social brief."
									: undefined
							}
						/>
					) : (
						<Table rows={shown} cols={cols} rowIdField="brief_id" enableSelection={false} height={560} />
					)}

					<Text size="xs" c="gray.6">
						Statuses are worked out from the planner status, the practice's Meta access and the campaign
						dates (today is {format(new Date(), "dd MMM yyyy")}). Approved ads are not launched
						automatically: check the "starting within 7 days" list.
					</Text>
				</Stack>
			</Card>

			<ResultsModal row={resultsRow} opened={!!resultsRow} onClose={() => setResultsRow(null)} />
			<BriefDrawer row={briefRow} opened={!!briefRow} onClose={() => setBriefRow(null)} />
		</Stack>
	);
}
