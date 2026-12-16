import { Badge, Flex, Text } from "@mantine/core";
import { IconCircleCheck } from "@tabler/icons-react";
import { statusColors } from "@/shared/shared.const";

type StatusValue =
  | "draft"
  | "onPlan"
  | "inProgress"
  | "awaitingApproval"
  | "requested"
  | "confirmed"
  | "completed"
  | "live";

const STATUS_LABELS: Record<StatusValue, string> = {
  draft: "Draft",
  onPlan: "On Plan",
  requested: "Request Assets",
  inProgress: "In Progress",
  awaitingApproval: "Awaiting Approval",
  confirmed: "Confirmed",
  completed: "Completed",
  live: "Live",
};

// Allow passing either a value ("onPlan") or a label ("On Plan")
// We'll normalize common spellings and map to a StatusValue
const toStatusValue = (raw?: string | null): StatusValue | undefined => {
  if (!raw) return undefined;
  const key = raw.toLowerCase().replace(/[\s_-]/g, "");
  const map: Record<string, StatusValue> = {
    draft: "draft",
    onplan: "onPlan",
    inprogress: "inProgress",
    requested: "requested",
    awaitingapproval: "awaitingApproval",
    confirmed: "confirmed",
    completed: "completed",
    complete: "completed",
    live: "live",
  };
  return map[key];
};

interface StatusProps {
  status?: string | null;
  /**
   * A smaller badge for tight places (a line inside a card, a table cell).
   * Left out, the badge is exactly as it has always been.
   */
  size?: "xs" | "sm";
}

// Text size inside a small badge (the same as the paid social labels use).
const SMALL_LABEL_SIZE = { xs: 9, sm: 10 } as const;

const Status: React.FC<StatusProps> = ({ status, size }) => {
  const value = toStatusValue(status);
  const label = value ? STATUS_LABELS[value] : "Available";
  const color = value ? statusColors[value] : "black";

  return (
    <Badge variant="light" color={color} miw={size ? undefined : 100} size={size}>
      <Flex align={"center"} gap={size ? 3 : 5}>
        {value === "onPlan" && <IconCircleCheck size={size ? 11 : 15} stroke={2.4} />}
        <Text fw={700} size="xs" fz={size ? SMALL_LABEL_SIZE[size] : undefined} mt={1} tt="uppercase">
          {label}
        </Text>
      </Flex>
    </Badge>
  );
};

export default Status;
