import { UserTabModes } from "@/models/general.models";
import AppContext from "@/shared/AppContext";
import {
	Stack,
	TextInput,
	Title,
	Text,
	Select,
	Flex,
	Button,
	Badge,
	Group,
} from "@mantine/core";
import {
	IconCalendarPlus,
	IconEdit,
	IconPlus,
	IconSearch,
} from "@tabler/icons-react";
import { useContext, useEffect, useMemo, useState } from "react";
import { useDebouncedValue, useDisclosure } from "@mantine/hooks";
import filtersData from "@/filters.json";
import {
	ColDef,
	ICellRendererParams,
	IRowNode,
	PostSortRowsParams,
} from "ag-grid-community";
import { find, startCase } from "lodash";
import { BadgeList } from "@/components/badgeList/BadgeList";
import { statusColors } from "@/shared/shared.const";
import Table from "@/components/table/Table";
import Bespoke from "@/components/campaignsSetup/bespoke/Bespoke";
import Edit from "../Edit";
import View from "../View";
import {
	ADD_YEAR_GRADIENT,
	bookableYears,
	formatRecurringWindow,
} from "@/shared/planningYears";
import { CampaignBooking } from "@/models/campaign.models";
import { SelectionStatus } from "@/shared/shared.models";
import {
	filterCampaignsByQuery,
	formatAvailabilityForUI,
} from "@/shared/shared.utilities";
import { usePractice } from "@/shared/PracticeProvider";
import Event from "@/components/campaignsSetup/event/Event";
import PaidSocialButton from "@/paidSocial/components/PaidSocialButton";
import { usePaidSocial } from "@/paidSocial/PaidSocialProvider";
import {
	isPaidSocialRow,
	orderPaidSocialRows,
	paidSocialParentIdOf,
	parentRefFromCampaign,
} from "@/paidSocial/paidSocial.logic";
import PaidSocialStatus from "@/paidSocial/components/PaidSocialStatus";
import PaidSocialRowExtras from "@/paidSocial/components/PaidSocialRowExtras";

type Availability = { from: string; to: string } | null;

const toDate = (iso?: string | null) => {
	if (!iso) return null;
	const d = new Date(iso);
	return isNaN(d.getTime()) ? null : d;
};

const CampaignSelectorTable = () => {
	const {
		state: { filters, allCampaigns },
	} = useContext(AppContext);
	const { unitedView } = usePractice();
	const paidSocial = usePaidSocial();

	const isSelections = filters.userSelectedTab === UserTabModes.Selected;

	// status filter (local to this table)
	const [statusValue, setStatusValue] = useState<string | null>("all");

	const [mode, setMode] = useState<{
		type: "view" | "edit" | "add" | null;
		id: string | number | null;
	}>({
		type: null,
		id: null,
	});
	const [selectedRows, setSelectedRows] = useState<any[]>([]);
	const [rowData, setRowData] = useState<any[]>([]);

	// 🔎 local search (by campaign name)
	const [query, setQuery] = useState("");
	const [debounced] = useDebouncedValue(query, 200);

	// Column Definitions (defensive renderers).
	// Memoised on everything the renderers read. A new array on every render made
	// the grid rebuild every cell, and the Actions cell holds the drawer and the
	// add pop-ups: an unrelated re-render (the browser tab shown again, say)
	// threw away an open drawer and whatever had been chosen in it. `rowData` is
	// listed on purpose: when the list itself changes the cells are rebuilt, the
	// fresh start they have always had after an add, an edit or a removal.
	const { enabled: paidSocialEnabled, statusFor: paidSocialStatusFor } = paidSocial;
	const colDefs: ColDef[] = useMemo(() => [
		{
			field: "selection_practice_name",
			headerName: "Practice",
			hide: !unitedView,
			// Hidden (one practice): drop any sort left on it from "All
			// practices". The table keeps a chosen sort when the columns are
			// rebuilt, and a sort on a column nobody can see would reorder
			// the list with no arrow to explain it.
			...(unitedView ? {} : { sort: null }),
			minWidth: 160,
			width: 230,
			cellRenderer: ({ value }: any) => (
				<Text size="sm" fw={500} title={value ?? ""}>
					{value}
				</Text>
			),
			// optional: keep it visible when wide tables scroll
			pinned: unitedView ? "left" : undefined,
		},

		{
			field: "campaign",
			headerName: "Campaign",
			flex: 2, // grows, but never below minWidth
			minWidth: 280,
			cellRenderer: (p: any) => {
				const name = p?.value ?? "—";
				const desc = p?.data?.description ?? "";
				return (
					<Stack gap={5}>
						<Text size="xs" fw={600} lineClamp={1} title={name}>
							{name}
						</Text>
						<Text size="xs" c="gray.5" title={desc} lineClamp={1}>
							{desc || "—"}
						</Text>
					</Stack>
				);
			},
		},

		{
			field: "section",
			headerName: "Activity",
			width: 170,
			minWidth: 130,
			tooltipField: "section",
			cellRenderer: ({ value }: any) => {
				const isEvent = value === "Event";
				return (
					<Badge
						variant={isEvent ? "filled" : "outline"}
						color={isEvent ? "violet" : "gray.1"}
					>
						<Text
							size="xs"
							fw={500}
							c={isEvent ? "violet.0" : "gray.9"}
						>
							{startCase(value) ?? "—"}
						</Text>
					</Badge>
				);
			},
		},

		{
			field: "objectives",
			headerName: "Objectives",
			flex: 1,
			minWidth: 200,
			sortable: false,
			filter: false,
			cellRenderer: ({ value }: any) => (
				<BadgeList items={Array.isArray(value) ? value : []} />
			),
		},

		{
			field: "topics",
			headerName: "Categories",
			flex: 1,
			minWidth: 200,
			sortable: false,
			filter: false,
			cellRenderer: ({ value }: any) => (
				<BadgeList
					items={Array.isArray(value) ? value : []}
					firstBadgeColor="gray.1"
					firstBadgeVariant="outline"
					firstBadgeTextColor="gray.9"
				/>
			),
		},

		{
			field: "availableDates",
			headerName: "Dates",
			width: 190,
			minWidth: 160,
			sortable: false,
			filter: false,
			valueGetter: (p) => {
				if (!p?.data?.selected && !isSelections) {
					return formatRecurringWindow(p?.data?.availability);
				}
				const from = p?.data?.availableDates?.from ?? null;
				const to = p?.data?.availableDates?.to ?? null;
				return formatAvailabilityForUI({
					from: from ? new Date(from) : null,
					to: to ? new Date(to) : null,
				});
			},
			cellRenderer: ({ value }: any) => (
				<Text size="xs" c="gray.9" fw={500} title={value ?? ""}>
					{value ?? "—"}
				</Text>
			),
		},

		{
			field: "status",
			headerName: "Status",
			width: 150,
			minWidth: 140,
			sortable: false,
			filter: false,
			cellRenderer: ({ value, data }: any) => {
				// Paid social campaigns show their own status words.
				const paidSocialStatus = isPaidSocialRow(data)
					? paidSocialStatusFor(data)
					: null;
				if (paidSocialStatus) {
					return <PaidSocialStatus status={paidSocialStatus} />;
				}
				const v = value ?? "Available";
				const found = find(filtersData.status, { value: v });
				const name = found?.label ?? v ?? "—";
				const color = statusColors[v] ?? "gray";
				return (
					<Badge variant="light" color={color as any} fw={500}>
						{name}
					</Badge>
				);
			},
		},

		{
			field: "paidSocial",
			headerName: "Paid social",
			hide: !(paidSocialEnabled && isSelections),
			width: 190,
			minWidth: 170,
			sortable: false,
			filter: false,
			cellRenderer: ({ data }: ICellRendererParams) =>
				isPaidSocialRow(data) ? (
					<Badge variant="light" color="violet" fw={500}>
						Paid social
					</Badge>
				) : (
					<PaidSocialRowExtras
						parent={parentRefFromCampaign(data)}
						variant="compact"
					/>
				),
		},

		{
			field: "actions",
			headerName: "Actions",
			pinned: "right",
			lockPinned: true,
			width: 210,
			minWidth: 190,
			sortable: false,
			filter: false,
			cellRenderer: ({ data }: any) => {
				// One row per booking: key the drawers by booking, not campaign.
				const id = data?.rowKey ?? null;
				if (!id) return null;
				const isCatalogRow = !data?.is_bespoke && !data?.is_event;
				const openYears = isCatalogRow
					? bookableYears(
							data?.availability,
							(data?.bookings ?? []).map((b: CampaignBooking) => b.year),
						)
					: [];
				const showAddYear =
					!isSelections &&
					data.selected &&
					openYears.length > 0 &&
					data.status !== SelectionStatus.OnPlan &&
					data.status !== SelectionStatus.Draft;
				const showAdd = !data.selected && (!isCatalogRow || openYears.length > 0);
				return (
					<Flex justify="flex-end" align="center" gap={8} w="inherit">
						<Button
							variant="subtle"
							color="violet"
							radius={10}
							size="xs"
							c="gray.9"
							onClick={() => setMode({ type: "view", id })}
						>
							View
						</Button>
						{showAddYear ? (
							<Button
								size="xs"
								radius={10}
								variant="gradient"
								gradient={ADD_YEAR_GRADIENT}
								fw={700}
								leftSection={<IconCalendarPlus size={14} stroke={3} />}
								onClick={() => setMode({ type: "add", id })}
							>
								{openYears.length === 1 ? `Add ${openYears[0]}` : "Add"}
							</Button>
						) : isSelections || data.selected ? (
							<Button
								size="xs"
								radius={10}
								color={
									data?.category === "Event"
										? "violet"
										: "red.4"
								}
								leftSection={<IconEdit size={14} />}
								onClick={() => setMode({ type: "edit", id })}
							>
								Edit
							</Button>
						) : showAdd ? (
							<Button
								size="xs"
								radius={10}
								color="blue.3"
								leftSection={<IconPlus size={14} />}
								onClick={() => setMode({ type: "add", id })}
							>
								Add
							</Button>
						) : null}
						<Edit
							selection={data}
							opened={mode.type === "edit" && mode.id === id}
							closeModal={() => setMode({ type: null, id: null })}
						/>{" "}
						<View
							c={data}
							mode={mode.type as any}
							opened={
								(mode.type === "view" || mode.type === "add") &&
								mode.id === id
							}
							closeDrawer={() =>
								setMode({ type: null, id: null })
							}
						/>
					</Flex>
				);
			},
		},
	// eslint-disable-next-line react-hooks/exhaustive-deps
	], [unitedView, isSelections, paidSocialEnabled, paidSocialStatusFor, mode, rowData]);

	// Map app-wide campaigns -> table rows (defensive)
	useEffect(() => {
		const source = Array.isArray(allCampaigns?.data)
			? allCampaigns.data
			: [];

		const mapped = source.map((c) => {
			const av: Availability =
				isSelections || c.selected
					? { from: c.selection_from_date, to: c.selection_to_date }
					: c.availability;
			const from = toDate(av?.from ?? null);
			const to = toDate(av?.to ?? null);

			return {
				// expose full original campaign row
				...c,

				// keep the fields your column defs expect
				id: c?.id ?? String(Math.random()),
				// Unique per row: a campaign can have one booking per year.
				rowKey: c?.selection_id ?? c?.id ?? String(Math.random()),
				campaign: c?.name ?? "—",
				description: c?.description ?? "",
				section: c?.category ?? "—",
				objectives: Array.isArray(c?.objectives) ? c.objectives : [],
				topics: Array.isArray(c?.topics) ? c.topics : [],
				availableDates: from && to ? { from, to } : null,
				status: c?.status ?? "Available",

				// extra action label for your actions column
				actions: "View | Edit",
			};
		});

		setRowData(mapped);
	}, [allCampaigns?.data]);

	// Apply local search and status filtering
	const viewRows = useMemo(() => {
		const rows = Array.isArray(rowData) ? rowData : [];

		// text search across all standard fields + the "campaign" label from the table rows
		const searched = filterCampaignsByQuery(rows, debounced, {
			extraKeys: ["campaign"],
		});

		// status filter (only on Selected tab)
		const s = (statusValue || "all").toLowerCase();
		if (isSelections && s !== "all") {
			return searched.filter(
				(r) => String(r?.status ?? "").toLowerCase() === s
			);
		}
		return searched;
	}, [rowData, debounced, statusValue, isSelections]);

	const totalCount = Array.isArray(viewRows) ? viewRows.length : 0;

	// My Plan: a paid social campaign sits straight under the campaign it
	// accompanies (AppProvider orders the rows that way). A header sort would
	// pull the two apart, so they are put back together after every sort, as on
	// the Status Dashboard. Absent when there is nothing to keep together.
	const postSortRows = useMemo(() => {
		if (!isSelections) return undefined;
		const rows = Array.isArray(viewRows) ? viewRows : [];
		const present = new Set(rows.map((r) => r?.selection_id).filter(Boolean));
		const hasChild = rows.some((r) => {
			const parentId = paidSocialParentIdOf(r);
			return !!parentId && parentId !== r?.selection_id && present.has(parentId);
		});
		if (!hasChild) return undefined;
		return (params: PostSortRowsParams) => {
			const nodes = params?.nodes;
			if (!Array.isArray(nodes)) return;
			const ordered = orderPaidSocialRows(nodes, {
				id: (n: IRowNode) => n?.data?.selection_id,
				parentId: (n: IRowNode) => paidSocialParentIdOf(n?.data),
			});
			if (ordered !== nodes) nodes.splice(0, nodes.length, ...ordered);
		};
	}, [isSelections, viewRows]);

	return (
		<Stack gap={20} pb={50}>
			{isSelections && (
				<Stack gap={5}>
					<Title order={3}>Your Practice Campaigns</Title>
					<Text size="sm" c={"gray.8"}>
						Manage your selected campaigns and track their progress
					</Text>
				</Stack>
			)}

			<Group align="center" justify={"space-between"} wrap="wrap">
				<TextInput
					miw={200}
					style={{ flex: 1, maxWidth: 400 }}
					radius={10}
					size="sm"
					fz={"sm"}
					placeholder={
						isSelections
							? "Search your campaigns..."
							: "Search campaigns..."
					}
					leftSection={<IconSearch size={18} />}
					value={query}
					onChange={(e) => setQuery(e.currentTarget.value)}
				/>

				{!isSelections && (
					<Group gap={10}>
						<Bespoke />
						<Event />
						<PaidSocialButton />
					</Group>
				)}

				{isSelections && (
					<Select
						size="sm"
						radius={10}
						data={[{ label: "All Status", value: "all" }].concat(
							filtersData.status
						)}
						value={statusValue}
						onChange={(v) => setStatusValue(v ?? "all")}
					/>
				)}
			</Group>

			<Group align="center" justify={"space-between"}>
				<Text size="sm" c="gray.6">
					Showing {totalCount} campaign
					{totalCount === 1 ? "" : "s"}
				</Text>
				{isSelections && !unitedView ? (
					<Group gap={10}>
						<Bespoke />
						<Event />
						<PaidSocialButton />
					</Group>
				) : (
					<Text c="gray.6" size="sm">
						Sorted by name (A-Z)
					</Text>
				)}
			</Group>

			<Table
				loading={!!allCampaigns?.loading}
				rows={Array.isArray(viewRows) ? viewRows : []}
				cols={colDefs}
				rowIdField="rowKey"
				enableSelection={false}
				height={550}
				onSelect={(r) => setSelectedRows(r.map((cp) => cp.id))}
				postSortRows={postSortRows}
			/>
		</Stack>
	);
};

export default CampaignSelectorTable;
