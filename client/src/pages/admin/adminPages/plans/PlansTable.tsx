import Table, { TableHandle } from "@/components/table/Table";
import { PlanRow } from "@/models/selection.models";
import {
  activityColors,
  sourceColors,
  statusColors,
} from "@/shared/shared.const";
import { formatAvailabilityForUI } from "@/shared/shared.utilities";
import {
  ActionIcon,
  Badge,
  Flex,
  Text,
  Tooltip,
  VisuallyHidden,
  useMantineTheme,
} from "@mantine/core";
import {
  IconEye,
  IconClockHour4,
  IconCornerDownRight,
  IconSpeakerphone,
} from "@tabler/icons-react";
import { formatDistanceToNowStrict } from "date-fns";
import {
  ColDef,
  IRowNode,
  PostSortRowsParams,
  RowClassRules,
} from "ag-grid-community";
import { format } from "date-fns";
import { isEmpty, startCase, toLower, upperFirst } from "lodash";
import {
  forwardRef,
  useCallback,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import PlansActions from "./PlansActions";
import AdminRequestAssetsButton from "@/components/assets/AdminRequestAssetsButton";
import { SelectionStatus, SelectionsSource } from "@/shared/shared.models";
import {
  orderPaidSocialRows,
  paidSocialParentIdOf,
} from "@/paidSocial/paidSocial.logic";

import classes from "./plansTable.module.scss";

// A stable empty list, so nothing below recomputes while there are no rows.
const NO_ROWS: PlanRow[] = [];

/**
 * A plan row as this table shows it. A campaign and the paid social campaign
 * that goes with it (both on this page) are marked, so the two can be drawn
 * as one block that stands out from every other row.
 */
type PlansTableRow = PlanRow & {
  /** "parent" = the campaign; "child" = its paid social campaign. */
  _paidSocialPair?: "parent" | "child";
  /** On a child: the name of the campaign it sits under. */
  _paidSocialParentName?: string;
};

// Read from the row's own data, so AG Grid checks them again whenever a
// row joins or leaves a pair.
const PAIR_ROW_CLASSES: RowClassRules<PlansTableRow> = {
  [classes.pairParent]: (p) => p.data?._paidSocialPair === "parent",
  [classes.pairChild]: (p) => p.data?._paidSocialPair === "child",
};

// Source values whose label is not just the value with a capital letter.
const SOURCE_LABELS: Record<string, string> = {
  [SelectionsSource.PaidSocial]: "Paid social",
};

interface Props {
  loading: boolean;
  data: PlanRow[];
  setSelectedRowIds: (ids: string[]) => void;
}

// Re-export a handle so parent can call exportCsv()
export type PlansTableHandle = TableHandle;

const PlansTable = forwardRef<PlansTableHandle, Props>(
  ({ loading, data, setSelectedRowIds }, ref) => {
    const T = useMantineTheme().colors;
    const tableRef = useRef<TableHandle>(null);
    const [row, setRow] = useState<PlanRow>(null);

    // 🔁 Forward the inner table's methods (like exportCsv) to the parent
    useImperativeHandle(ref, () => ({
      exportCsv: (overrides) => tableRef.current?.exportCsv(overrides),
      clearSelection: () => tableRef.current?.clearSelection(),
    }));

    const openRow = useCallback((data: PlanRow) => setRow(data), []);
    const closeRow = useCallback(() => setRow(null), []);

    // ── Paid social ───────────────────────────────────────────────────
    // A paid social campaign is a CHILD ROW straight under the campaign it
    // goes with, when that campaign is on this page of the list, and the two
    // rows stand out together (see plansTable.module.scss). get_plans lists
    // the two together; ordering them here as well puts the campaign first
    // and covers a database that has not got that change yet. With no such
    // pair on the page the rows, the cells and the sorting are exactly as
    // before.
    const planRows = data && data.length ? data : NO_ROWS;
    const { rows, hasPairs } = useMemo((): {
      rows: PlansTableRow[];
      hasPairs: boolean;
    } => {
      const ordered = orderPaidSocialRows(planRows, {
        id: (r) => r?.id,
        parentId: (r) => paidSocialParentIdOf(r),
      });
      // The same array back = no paid social campaign has its campaign here.
      if (ordered === planRows) return { rows: planRows, hasPairs: false };

      const byId = new Map(ordered.map((r) => [r?.id, r]));
      // Child row id → the campaign row it sits under.
      const parentOf = new Map<string, PlanRow>();
      for (const r of ordered) {
        const parentId = paidSocialParentIdOf(r);
        if (!r?.id || !parentId || parentId === r.id) continue;
        const parent = byId.get(parentId);
        if (parent) parentOf.set(r.id, parent);
      }
      const parentIds = new Set(
        Array.from(parentOf.values(), (parent) => parent.id)
      );
      // Only the rows of a pair get a new object (with its mark); every
      // other row stays the very object the list gave.
      return {
        rows: ordered.map((r): PlansTableRow => {
          const parent = r?.id ? parentOf.get(r.id) : undefined;
          if (parent) {
            return {
              ...r,
              _paidSocialPair: "child",
              _paidSocialParentName: parent.campaign ?? "",
            };
          }
          return r?.id && parentIds.has(r.id)
            ? { ...r, _paidSocialPair: "parent" }
            : r;
        }),
        hasPairs: parentOf.size > 0,
      };
    }, [planRows]);

    // Keeps each child under its campaign after a header sort; absent when
    // there is nothing to keep together.
    const postSortRows = useMemo(() => {
      if (!hasPairs) return undefined;
      return (params: PostSortRowsParams<PlanRow>) => {
        const nodes = params?.nodes;
        if (!Array.isArray(nodes)) return;
        const ordered = orderPaidSocialRows(nodes, {
          id: (n: IRowNode<PlanRow>) => n?.data?.id,
          parentId: (n: IRowNode<PlanRow>) => paidSocialParentIdOf(n?.data),
        });
        if (ordered !== nodes) nodes.splice(0, nodes.length, ...ordered);
      };
    }, [hasPairs]);

    // Memoize colDefs so AG Grid doesn't reset sort/filter state on re-render
    const colDefs: ColDef[] = useMemo(
      () => [
        {
          field: "practice",
          headerName: "Practice",
          flex: 1.2,
          minWidth: 200,
          cellRenderer: ({ value }) => (
            <Text size="sm" c="gray.9" title={value ?? ""}>
              {value}
            </Text>
          ),
        },

        {
          field: "campaign",
          headerName: "Campaign",
          flex: 2,
          minWidth: 260,
          cellRenderer: ({
            value,
            data,
          }: {
            value?: string | null;
            data?: PlansTableRow;
          }) => {
            const pair = data?._paidSocialPair;
            // The campaign of a pair: its name in bold, and a badge that
            // says why the row stands out.
            if (pair === "parent") {
              return (
                <Flex
                  align="center"
                  gap={8}
                  miw={0}
                  title={`${value ?? ""} (has a paid social campaign: the row below)`}
                >
                  <Text size="sm" c="gray.9" fw={700} lineClamp={1}>
                    {value}
                  </Text>
                  {/* "+": this campaign HAS paid social; the paid social
                      campaign itself is the row below. */}
                  <Badge
                    size="xs"
                    variant="filled"
                    color="violet.5"
                    tt="none"
                    leftSection={<IconSpeakerphone size={11} aria-hidden />}
                    style={{ flexShrink: 0 }}
                  >
                    + Paid social
                  </Badge>
                  <VisuallyHidden>
                    (its paid social campaign is the next row)
                  </VisuallyHidden>
                </Flex>
              );
            }
            // Its paid social campaign: set in, with an arrow that comes
            // down from the campaign above and points at this one.
            if (pair === "child") {
              const parentName = data?._paidSocialParentName;
              return (
                <Flex
                  align="center"
                  gap={8}
                  pl={12}
                  miw={0}
                  title={
                    parentName
                      ? `${value ?? ""} (paid social for ${parentName})`
                      : (value ?? "")
                  }
                >
                  <IconCornerDownRight
                    size={20}
                    stroke={2.4}
                    color={T.violet[6]}
                    style={{ flexShrink: 0 }}
                    aria-hidden
                  />
                  <Text size="sm" c="gray.9" fw={600} lineClamp={1}>
                    {parentName ? (
                      <VisuallyHidden>
                        Paid social for {parentName}:{" "}
                      </VisuallyHidden>
                    ) : null}
                    {value}
                  </Text>
                </Flex>
              );
            }
            return (
              <Text size="sm" c="gray.9" title={value ?? ""} lineClamp={1}>
                {value}
              </Text>
            );
          },
        },

        {
          field: "category",
          headerName: "Activity",
          width: 160,
          minWidth: 140,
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
          field: "source",
          headerName: "Source",
          width: 130,
          minWidth: 120,
          cellRenderer: ({ value }) => (
            <Badge
              variant="light"
              color={sourceColors[value]}
              size="sm"
              fw={700}
              style={{ border: `1px solid ${T.blue[0]}` }}
            >
              {SOURCE_LABELS[value] ?? upperFirst(value)}
            </Badge>
          ),
        },

        {
          field: "status",
          headerName: "Status",
          width: 180,
          minWidth: 160,
          cellRenderer: ({ value, data }) => {
            const isAwaitingApproval =
              value === SelectionStatus.AwaitingApproval;
            const markupViewedAt = data?.markup_opened_at;
            const showMarkupViewedIndicator =
              isAwaitingApproval && !!markupViewedAt;

            const tooltipLabel = markupViewedAt
              ? `Practice viewed the markup ${formatDistanceToNowStrict(new Date(markupViewedAt), { addSuffix: true })}`
              : "";

            return (
              <Flex align="center" gap={6}>
                <Badge
                  variant="light"
                  color={statusColors[value]}
                  size="sm"
                  fw={700}
                  style={{ border: `1px solid ${T.blue[0]}` }}
                >
                  {startCase(value)}
                </Badge>
                {showMarkupViewedIndicator && (
                  <Tooltip label={tooltipLabel} withArrow>
                    <Flex
                      align="center"
                      justify="center"
                      style={{
                        width: 20,
                        height: 20,
                        borderRadius: "50%",
                        background: T.orange[0],
                        border: `1px solid ${T.orange[2]}`,
                        cursor: "help",
                      }}
                    >
                      <IconClockHour4
                        size={12}
                        stroke={2}
                        color={T.orange[7]}
                      />
                    </Flex>
                  </Tooltip>
                )}
              </Flex>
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
          filter: false,
          sortable: true,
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
          comparator: (valueA, valueB, nodeA, nodeB) => {
            const tA = nodeA?.data?.from
              ? new Date(nodeA.data.from).getTime()
              : Number.POSITIVE_INFINITY;
            const tB = nodeB?.data?.from
              ? new Date(nodeB.data.from).getTime()
              : Number.POSITIVE_INFINITY;
            return tA - tB;
          },
          cellRenderer: ({ value }) => (
            <Text size="xs" c="gray.9" fw={500} title={value ?? ""}>
              {value ?? "—"}
            </Text>
          ),
        },

        {
          field: "updated_at",
          headerName: "Last Updated",
          width: 150,
          minWidth: 140,
          filter: false,
          valueFormatter: (p) =>
            p.value ? format(new Date(p.value), "MMM dd, yyyy") : "—",
          cellRenderer: ({ value }) => (
            <Text size="xs" c="gray.9" fw={500}>
              {" "}
              {format(value, "MMM dd, yyyy")}{" "}
            </Text>
          ),
        },

        {
          field: "actions",
          headerName: "Actions",
          pinned: "right",
          lockPinned: true,
          width: 120,
          minWidth: 110,
          sortable: false,
          filter: false,
          cellRenderer: (p) => (
            <Flex justify={"center"}>
              <AdminRequestAssetsButton
                disabled={p.data.status !== SelectionStatus.OnPlan}
                selection={{
                  id: p.data.id,
                  name: p.data.campaign,
                  isBespoke: !isEmpty(p.data.bespoke_id),
                  bespoke_campaign_id: p.data.bespoke_id,
                  assets: p.data.assets,
                  from_date: p.data.from,
                  to_date: p.data.end,
                  category: p.data.category,
                  topics: p.data.topics,
                  objectives: p.data.objectives,
                  creatives: p.data.creatives,
                }}
              />

              <ActionIcon
                variant="subtle"
                size="xl"
                radius={10}
                color="violet.9"
                onClick={() => openRow(p.data)}
                aria-label="View"
              >
                <IconEye size={24} />
              </ActionIcon>
            </Flex>
          ),
        },
      ],
      [T.blue, T.violet, openRow]
    );

    return (
      <>
        <Table
          ref={tableRef}
          loading={loading}
          rows={rows}
          cols={colDefs}
          postSortRows={postSortRows}
          rowClassRules={PAIR_ROW_CLASSES}
          enableSelection={true}
          pagination={false}
          height={550}
          onSelect={(r) => {
            setSelectedRowIds(r.map((cp) => cp.id));
          }}
        />

        <PlansActions
          opened={!!row}
          row={row}
          closePanel={closeRow}
        />
      </>
    );
  }
);

export default PlansTable;
