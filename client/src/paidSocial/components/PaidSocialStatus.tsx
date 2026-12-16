import { Badge, Stack, Text } from "@mantine/core";
import { PaidSocialBoundary } from "../PaidSocialProvider";
import type { PaidSocialDisplayStatus } from "../paidSocial.models";

export interface PaidSocialStatusProps {
	status: PaidSocialDisplayStatus | null;
	/** Show the hint line under the badge. */
	withHint?: boolean;
	size?: "xs" | "sm" | "md";
}

// Text size inside the badge per badge size; "md" matches the planner's <Status>.
const LABEL_SIZE = { xs: 9, sm: 10, md: "xs" } as const;

/** The paid social label in the same badge style as the planner's <Status>. */
function StatusBadge({ status, withHint = false, size = "md" }: PaidSocialStatusProps) {
	if (!status || typeof status !== "object" || typeof status.label !== "string" || !status.label) {
		return null;
	}
	const hint = typeof status.hint === "string" ? status.hint : "";
	const badge = (
		<Badge
			variant="light"
			color={status.color || "gray"}
			size={size}
			miw={size === "md" ? 100 : undefined}
			title={hint || undefined}
		>
			<Text fw={700} fz={LABEL_SIZE[size] ?? "xs"} mt={1} tt="uppercase" component="span">
				{status.label}
			</Text>
		</Badge>
	);
	if (!withHint || !hint) return badge;
	return (
		<Stack gap={2} align="flex-start">
			{badge}
			<Text size="xs" c="gray.6">
				{hint}
			</Text>
		</Stack>
	);
}

export default function PaidSocialStatus(props: PaidSocialStatusProps) {
	return (
		<PaidSocialBoundary>
			<StatusBadge {...props} />
		</PaidSocialBoundary>
	);
}

export { PaidSocialStatus };
