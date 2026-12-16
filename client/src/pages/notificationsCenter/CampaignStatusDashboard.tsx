import Table from "@/components/table/Table";
import { usePlans } from "@/hooks/selection.hooks";
import { activityColors, statusColors } from "@/shared/shared.const";
import {
	currentStage,
	formatAvailabilityForUI,
	toExternalUrl,
} from "@/shared/shared.utilities";
import {
	Badge,
	Box,
	Button,
	Stack,
	Text,
	Title,
	useMantineTheme,
} from "@mantine/core";
import { IconExternalLink } from "@tabler/icons-react";
import { ColDef, IRowNode, PostSortRowsParams } from "ag-grid-community";
import { format } from "date-fns";
import { startCase, toLower } from "lodash";
import { useCallback, useContext, useMemo } from "react";
import AppContext from "@/shared/AppContext";
import { PlanRow } from "@/models/selection.models";
import { usePaidSocial } from "@/paidSocial/PaidSocialProvider";
import { usePaidSocialLinks } from "@/paidSocial/paidSocial.hooks";
import {
	derivePaidSocialStatus,
	isPaidSocialRow,
	orderPaidSocialRows,
	paidSocialParentIdOf,
	parentRefFromCampaign,
	parseDateKey,
} from "@/paidSocial/paidSocial.logic";
import type { PaidSocialLink } from "@/paidSocial/paidSocial.models";
import PaidSocialStatus from "@/paidSocial/components/PaidSocialStatus";
import PaidSocialRowExtras from "@/paidSocial/components/PaidSocialRowExtras";

const EMPTY_ROWS: PlanRow[] = [];
const EMPTY_LINKS: PaidSocialLink[] = [];

const CampaignStatusDashboard = () => {
	const T = useMantineTheme().colors;
	const { data, isLoading } = usePlans();

	// ── Paid social ───────────────────────────────────────────────────────
	// A paid social campaign sits straight under the campaign it accompanies
	// and shows its own status words. With no paid social rows (every
	// practice while the feature is off) the rows, sorting and cells are
	// exactly as before.
	const paidSocial = usePaidSocial();
	const linksQuery = usePaidSocialLinks();
	// A stable empty list while loading or on error, so nothing recomputes.
	const paidSocialLinks = linksQuery.isSuccess ? linksQuery.data : EMPTY_LINKS;
	const {
		state: { allCampaigns },
		unfilteredCampaigns,
	} = useContext(AppContext);

	const linkBySelection = useMemo(() => {
		const map = new Map<string, PaidSocialLink>();
		for (const l of Array.isArray(paidSocialLinks) ? paidSocialLinks : []) {
			if (l?.selection_id) map.set(l.selection_id, l);
		}
		return map;
	}, [paidSocialLinks]);

	const paidSocialParentOf = useCallback(
		(row: PlanRow | null | undefined): string | null => {
			if (!row?.id) return null;
			const link = linkBySelection.get(row.id);
			if (link) return link.parent_selection_id ?? null;
			return paidSocialParentIdOf(row);
		},
		[linkBySelection]
	);

	const isPaidSocialPlanRow = useCallback(
		(row: PlanRow | null | undefined) =>
			!!row?.id && (linkBySelection.has(row.id) || isPaidSocialRow(row)),
		[linkBySelection]
	);

	const planRows: PlanRow[] = data && data.data ? data.data : EMPTY_ROWS;
	const rows = useMemo(
		() =>
			orderPaidSocialRows(planRows, {
				id: (r) => r?.id,
				parentId: paidSocialParentOf,
			}),
		[planRows, paidSocialParentOf]
	);

	// Rows placed under their parent (the parent is in this list).
	const childIds = useMemo(() => {
		const ids = new Set<string>();
		// Same array back = nothing was moved under a parent.
		if (rows === planRows) return ids;
		const present = new Set(rows.map((r) => r?.id).filter(Boolean));
		for (const r of rows) {
			const pid = paidSocialParentOf(r);
			if (r?.id && pid && pid !== r.id && present.has(pid)) ids.add(r.id);
		}
		return ids;
	}, [rows, planRows, paidSocialParentOf]);

	// Keeps children under their parents after a header sort; absent when
	// there is nothing to keep together.
	const postSortRows = useMemo(() => {
		if (childIds.size === 0) return undefined;
		return (params: PostSortRowsParams<PlanRow>) => {
			const nodes = params?.nodes;
			if (!Array.isArray(nodes)) return;
			const ordered = orderPaidSocialRows(nodes, {
				id: (n: IRowNode<PlanRow>) => n?.data?.id,
				parentId: (n: IRowNode<PlanRow>) => paidSocialParentOf(n?.data),
			});
			if (ordered !== nodes) nodes.splice(0, nodes.length, ...ordered);
		};
	}, [childIds, paidSocialParentOf]);

	const paidSocialStatusOf = (row: PlanRow | null | undefined) => {
		if (!row?.id || !isPaidSocialPlanRow(row)) return null;
		// The access state comes from the link; without it, the planner status stays.
		const link = linkBySelection.get(row.id);
		if (!link) return null;
		try {
			return derivePaidSocialStatus({
				state: link.state ?? "submitted",
				selectionStatus: row.status ?? null,
				accessStatus: link.access_status ?? null,
				from: row.from ?? null,
				to: row.end ?? null,
				hasResults: !!link.has_results,
				contactName: paidSocial.state?.settings?.contact_name,
				today: parseDateKey(paidSocial.state?.today) ?? undefined,
			});
		} catch (err) {
			console.error("[Paid social] status failed:", err);
			return null;
		}
	};

	// The active practice's own campaigns can take a paid social campaign.
	const paidSocialParentRefOf = (row: PlanRow | null | undefined) => {
		if (!paidSocial.enabled || !row?.id || isPaidSocialPlanRow(row)) {
			return null;
		}
		// Among every loaded campaign, not only the ones the planner's filters
		// leave on the dashboard page: this table does not follow those filters.
		const list = Array.isArray(unfilteredCampaigns)
			? unfilteredCampaigns
			: Array.isArray(allCampaigns?.data)
				? allCampaigns.data
				: [];
		const match = list.find((c) => c?.selection_id === row.id);
		return match ? parentRefFromCampaign(match) : null;
	};

	const colDefs: ColDef[] = [
		{
			field: "practice",
			headerName: "Practice",
			flex: 1.2, // grows on wide screens
			minWidth: 200, // but never collapse below this
			cellRenderer: ({ value }) => (
				<Text size="sm" c="gray.9" title={value ?? ""}>
					{value}
				</Text>
			),
		},

		{
			field: "campaign",
			headerName: "Campaign",
			flex: 2, // primary text column can grow
			minWidth: 260,
			cellRenderer: ({ value, data }) => (
				<Text size="sm" c="gray.9" title={value ?? ""} lineClamp={1}>
					{data?.id && childIds.has(data.id) ? `↳ ${value ?? ""}` : value}
				</Text>
			),
		},

		{
			field: "category",
			headerName: "Activity",
			width: 160,
			minWidth: 140,
			sortable: false,
			cellRenderer: ({ value }) => (
				<Badge
					variant="light"
					color={activityColors[toLower(value)]}
					size="sm"
					fw={700}
					style={{ border: `1px solid ${T.blue[0]}` }}
				>
					{startCase(value)}
				</Badge>
			),
		},

		{
			field: "status",
			headerName: "Status",
			width: 160,
			minWidth: 140,
			sortable: false,
			cellRenderer: ({ value, data }) => {
				const paidSocialStatus = paidSocialStatusOf(data);
				if (paidSocialStatus) {
					return <PaidSocialStatus status={paidSocialStatus} size="sm" />;
				}
				return (
					<Badge
						variant="light"
						color={statusColors[value]}
						size="sm"
						fw={700}
						style={{ border: `1px solid ${T.blue[0]}` }}
					>
						{startCase(value)}
					</Badge>
				);
			},
		},

		// keep raw dates hidden (useful if you filter later)
		{ field: "from", headerName: "From", hide: true },
		{ field: "end", headerName: "To", hide: true },

		{
			field: "av",
			headerName: "Dates",
			width: 200,
			minWidth: 180,
			sortable: false,
			filter: false,
			valueGetter: (p) => {
				const from = p?.data?.from ?? null;
				const to = p?.data?.end ?? null;

				if (p?.data?.category === "Event") {
					return from ? format(new Date(from), "MMMM dd, yyyy") : "—";
				}
				return formatAvailabilityForUI({
					from: from ? new Date(from) : null,
					to: to ? new Date(to) : null,
				});
			},
			cellRenderer: ({ value }) => (
				<Text size="xs" c="gray.9" fw={500} title={value ?? ""}>
					{value ?? "—"}
				</Text>
			),
		},

		{
			field: "action",
			headerName: "Action",
			width: 150,
			minWidth: 140,
			sortable: false,
			filter: false,
			cellRenderer: (p) => (
				<Badge
					variant="light"
					color={currentStage(p?.data.status).color}
					size="sm"
					fw={700}
					style={{ border: `1px solid ${T.blue[0]}` }}
				>
					{currentStage(p?.data.status).label}
				</Badge>
			),
		},

		// Paid social gets its own column, only while the feature is on for
		// the active practice; otherwise the table is exactly as before.
		...(paidSocial.enabled
			? [
					{
						colId: "paidSocial",
						headerName: "Paid social",
						width: 300,
						minWidth: 240,
						sortable: false,
						filter: false,
						cellRenderer: (p: { data?: PlanRow }) => {
							const paidSocialParent = paidSocialParentRefOf(p?.data);
							return paidSocialParent ? (
								<PaidSocialRowExtras parent={paidSocialParent} variant="compact" />
							) : null;
						},
					} as ColDef,
				]
			: []),

		{
			field: "markup_link",
			headerName: "Review Document",
			width: 160,
			minWidth: 140,
			sortable: false,
			filter: false,
			pinned: "right",
			cellRenderer: ({ value }) =>
				value ? (
					<Button
						component="a"
						href={toExternalUrl(value)}
						target="_blank"
						size="compact-xs"
						variant="light"
						color="violet"
						rightSection={<IconExternalLink size={14} />}
					>
						Review Document
					</Button>
				) : (
					<Text size="sm" c="gray.4">
						—
					</Text>
				),
		},

		{
			field: "assets_link",
			headerName: "Assets",
			width: 130,
			minWidth: 110,
			sortable: false,
			filter: false,
			pinned: "right",
			cellRenderer: ({ value }) =>
				value ? (
					<Button
						component="a"
						href={toExternalUrl(value)}
						target="_blank"
						size="compact-xs"
						variant="light"
						color="teal"
						rightSection={<IconExternalLink size={14} />}
					>
						Assets
					</Button>
				) : (
					<Text size="sm" c="gray.4">
						—
					</Text>
				),
		},
	];

	return (
		<Stack>
			<Stack gap={7}>
				<Title order={2}>Campaign Status Dashboard</Title>
				<Text c={"gray.6"}>
					Track and manage campaign actions across all practices
				</Text>
			</Stack>

			<Table
				loading={isLoading}
				rows={rows}
				cols={colDefs}
				height={650}
				postSortRows={postSortRows}
			/>
		</Stack>
	);
};

export default CampaignStatusDashboard;
