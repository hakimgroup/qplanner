import { forwardRef, useImperativeHandle, useMemo, useRef } from "react";
import { ColDef } from "ag-grid-community";
import Table, { TableHandle } from "@/components/table/Table";
import {
  ActionIcon,
  Badge,
  Button,
  Flex,
  Group,
  Stack,
  Switch,
  Text,
  Tooltip,
  useMantineTheme,
} from "@mantine/core";
import TierCell from "./TierCell";
import { activityColors } from "@/shared/shared.const";
import { BadgeList } from "@/components/badgeList/BadgeList";
import { formatAvailabilityForUI } from "@/shared/shared.utilities";
import { IconEdit } from "@tabler/icons-react";
import { startCase } from "lodash";
import AdminRequestAssetsButton from "@/components/assets/AdminRequestAssetsButton";
import { useToggleCampaignHidden } from "@/hooks/campaign.hooks";
import {
  usePaidSocialAdminMeta,
  usePaidSocialExcludedCampaigns,
  useSetPaidSocialCampaignExcluded,
} from "@/paidSocial/paidSocial.hooks";
import { useAuth } from "@/shared/AuthProvider";
import { UserRoles } from "@/shared/shared.models";

export type CampaignRow = {
  id: string;
  name: string;
  description?: string;
  category?: string;
  tiers?: string[] | null;
  status?: string | null;
  availability?: { from?: string | null; to?: string | null } | null;
  objectives?: string[];
  topics?: string[];
  hidden?: boolean;
  updated_at?: string;
};

// Stable while the paid social tag list is loading or unavailable, so the
// memoised columns below do not rebuild on every render.
const NO_EXCLUDED_IDS: string[] = [];

export type CampaignsTableHandle = {
  exportCsv: TableHandle["exportCsv"];
  getSelectedIds: () => string[];
};

const CampaignsTable = forwardRef<
  CampaignsTableHandle,
  {
    rows: CampaignRow[];
    loading?: boolean;
    onEdit: (row: CampaignRow) => void;
    onSelectionChange?: (ids: string[]) => void;
  }
>(function CampaignsTable({ rows, loading, onEdit, onSelectionChange }, ref) {
  const T = useMantineTheme().colors;
  const tableRef = useRef<TableHandle>(null);
  const selectedIdsRef = useRef<string[]>([]);
  const { mutate: toggleHidden, isPending: togglingHidden } =
    useToggleCampaignHidden();

  // Paid social "not for paid social" tag. Gated like the sidebar link:
  // super admins always, other admins once it is on for everyone. The column
  // only shows once the tag list has loaded, so a missing SQL function hides
  // it instead of showing every campaign as "On".
  const { role } = useAuth();
  const { data: paidSocialMeta } = usePaidSocialAdminMeta();
  const canSeePaidSocial =
    role === UserRoles.SuperAdmin || paidSocialMeta?.enabled_for === "all";
  const excludedQuery = usePaidSocialExcludedCampaigns({
    enabled: canSeePaidSocial,
  });
  const showPaidSocialCol = canSeePaidSocial && excludedQuery.isSuccess;
  const excludedIds = showPaidSocialCol ? excludedQuery.data : NO_EXCLUDED_IDS;
  const excludedSet = useMemo(
    () => new Set(Array.isArray(excludedIds) ? excludedIds : []),
    [excludedIds]
  );
  const { mutate: setExcluded, isPending: settingExcluded } =
    useSetPaidSocialCampaignExcluded();

  useImperativeHandle(ref, () => ({
    exportCsv: (opts) => tableRef.current?.exportCsv?.(opts),
    getSelectedIds: () => selectedIdsRef.current,
  }));

  const cols: ColDef[] = useMemo(() => [
    {
      field: "name",
      headerName: "Campaign",
      flex: 2, // grows on wide screens
      minWidth: 260, // don’t shrink below this
      tooltipField: "name",
      cellRenderer: ({ data }) => (
        <Stack gap={2}>
          <Text size="sm" fw={600} lineClamp={1} title={data?.name ?? ""}>
            {data?.name}
          </Text>
          <Text
            size="xs"
            c="gray.6"
            lineClamp={1}
            title={data?.description ?? ""}
          >
            {data?.description || "—"}
          </Text>
        </Stack>
      ),
    },

    {
      field: "category",
      headerName: "Activity",
      width: 160,
      minWidth: 140,
      tooltipField: "category",
      cellRenderer: ({ value }) => (
        <Badge
          variant="light"
          color={activityColors[value]}
          size="sm"
          fw={700}
          style={{ border: `1px solid ${T.blue[0]}` }}
        >
          {startCase(value)}
        </Badge>
      ),
    },

    {
      field: "tiers",
      headerName: "Tier",
      width: 200,
      minWidth: 170,
      sortable: false,
      filter: false,
      cellRenderer: (p) => <TierCell row={p.data} />,
    },

    {
      field: "objectives",
      headerName: "Objectives",
      flex: 1,
      minWidth: 200,
      sortable: false,
      filter: false,
      cellRenderer: ({ value }) => (
        <BadgeList items={Array.isArray(value) ? value : []} />
      ),
    },

    {
      field: "topics",
      headerName: "Topics",
      flex: 1,
      minWidth: 220,
      sortable: false,
      filter: false,
      cellRenderer: ({ value }) => (
        <BadgeList
          items={Array.isArray(value) ? value : []}
          firstBadgeColor="gray.1"
          firstBadgeVariant="outline"
          firstBadgeTextColor="gray.9"
        />
      ),
    },

    {
      field: "availability",
      headerName: "Dates",
      width: 220,
      minWidth: 200,
      sortable: false,
      filter: false,
      valueGetter: (p) => {
        const v = p.data?.availability ?? null;
        return (
          formatAvailabilityForUI({
            from: v?.from ?? null,
            to: v?.to ?? null,
          }) || "—"
        );
      },
      cellRenderer: ({ value }) => (
        <Text size="xs" c="gray.9" fw={500} title={value ?? ""}>
          {value ?? "—"}
        </Text>
      ),
    },

    {
      field: "hidden",
      headerName: "Visible",
      width: 120,
      minWidth: 110,
      sortable: true,
      filter: false,
      cellRenderer: ({ data }: { data: CampaignRow }) => {
        const isHidden = !!data?.hidden;
        return (
          <Tooltip
            label={
              isHidden
                ? "Hidden from practice browse — flip on to make it selectable"
                : "Visible to practices — flip off to hide"
            }
            withArrow
          >
            <Switch
              size="sm"
              color="blue.3"
              checked={!isHidden}
              disabled={togglingHidden}
              onLabel="On"
              offLabel="Off"
              onChange={(e) =>
                toggleHidden({
                  id: data.id,
                  hidden: !e.currentTarget.checked,
                })
              }
            />
          </Tooltip>
        );
      },
    },

    // Left out entirely (not just hidden) when the tag list is unavailable,
    // so the CSV export stays exactly as it was.
    ...(showPaidSocialCol
      ? [
          {
            colId: "paidSocial",
            headerName: "Paid social",
            width: 130,
            minWidth: 120,
            sortable: false,
            filter: false,
            valueGetter: ({ data }: { data?: CampaignRow }) =>
              data?.id && excludedSet.has(data.id) ? "Off" : "On",
            cellRenderer: ({ data }: { data: CampaignRow }) => {
              if (!data?.id) return null;
              const excluded = excludedSet.has(data.id);
              return (
                <Tooltip
                  label={
                    excluded
                      ? "Not for paid social — flip on to let practices add paid social to it"
                      : "Practices can add paid social to it — flip off to tag it \"not for paid social\""
                  }
                  withArrow
                >
                  <Switch
                    size="sm"
                    color="violet"
                    checked={!excluded}
                    disabled={settingExcluded}
                    onLabel="On"
                    offLabel="Off"
                    aria-label={`Paid social for ${data.name ?? "this campaign"}`}
                    onChange={(e) =>
                      setExcluded({
                        campaignId: data.id,
                        excluded: !e.currentTarget.checked,
                      })
                    }
                  />
                </Tooltip>
              );
            },
          } as ColDef,
        ]
      : []),

    {
      field: "actions",
      headerName: "Actions",
      pinned: "right",
      width: 120,
      minWidth: 110,
      lockPinned: true,
      sortable: false,
      filter: false,
      cellRenderer: ({ data }) => (
        <Flex align={"center"}>
          <AdminRequestAssetsButton
            selection={{
              id: null,
              name: data.name,
              isBespoke: false,
              campaign_id: data.id,
              bespoke_campaign_id: null,
              assets: data.assets,
              from_date: data.availability?.from,
              to_date: data.availability?.to,
              category: data.category,
              topics: data.topics,
              objectives: data.objectives,
              creatives: data.creatives,
            }}
          />

          <ActionIcon
            variant="subtle"
            size="xl"
            radius={10}
            color="violet.9"
            onClick={() => onEdit(data)}
            aria-label="Edit"
          >
            <IconEdit size={22} />
          </ActionIcon>
        </Flex>
      ),
    },
  ], [
    T.blue,
    onEdit,
    toggleHidden,
    togglingHidden,
    showPaidSocialCol,
    excludedSet,
    setExcluded,
    settingExcluded,
  ]);

  return (
    <Table
      ref={tableRef}
      rows={rows}
      cols={cols}
      loading={loading}
      enableSelection
      height={550}
      onSelect={(selectedRows) => {
        const ids = (selectedRows ?? [])
          .map((r: CampaignRow) => r?.id)
          .filter(Boolean);
        selectedIdsRef.current = ids;
        onSelectionChange?.(ids); // ⬅️ trigger parent update
      }}
    />
  );
});

export default CampaignsTable;
