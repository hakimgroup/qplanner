import { Alert, Button, Group, Stack, Text } from "@mantine/core";
import { IconTrash, IconUnlink } from "@tabler/icons-react";
import { useState } from "react";
import { toast } from "sonner";
import { PaidSocialBoundary, usePaidSocial } from "../PaidSocialProvider";
import { useDiscardPaidSocialBrief } from "../paidSocial.hooks";

export interface PaidSocialOrphanNoticeProps {
	/** One draft only; when left out, every orphaned draft of the active practice. */
	briefId?: string | null;
}

/**
 * A saved paid social draft whose campaign was removed from the plan: it can
 * no longer be sent alongside it, so the practice is offered to discard it.
 */
function Notice({ briefId }: PaidSocialOrphanNoticeProps) {
	const { enabled, state } = usePaidSocial();
	const { mutate: discard } = useDiscardPaidSocialBrief();
	const [busyId, setBusyId] = useState<string | null>(null);
	if (!enabled || !state) return null;

	const orphans = state.briefs.filter(
		(b) => b.orphaned && b.state === "draft" && (!briefId || b.id === briefId),
	);
	if (!orphans.length) return null;

	const handleDiscard = (id: string) => {
		setBusyId(id);
		discard(id, {
			onSuccess: () => toast.success("Paid social draft discarded"),
			onSettled: () => setBusyId(null),
		});
	};

	return (
		<Stack gap={8} mt={15}>
			{orphans.map((b) => {
				const name = typeof b.parent_snapshot?.name === "string" ? b.parent_snapshot.name.trim() : "";
				return (
					<Alert
						key={b.id}
						radius={10}
						variant="light"
						color="gray"
						icon={<IconUnlink size={18} />}
						title={name ? `Paid social draft for "${name}"` : "Paid social draft"}
					>
						<Group justify="space-between" gap={10} wrap="wrap">
							<Text size="sm" c="gray.8">
								The campaign this draft was for was removed.
							</Text>
							<Button
								size="xs"
								radius={10}
								variant="light"
								color="red"
								leftSection={<IconTrash size={14} />}
								loading={busyId === b.id}
								disabled={!!busyId && busyId !== b.id}
								onClick={(e) => {
									e.stopPropagation();
									handleDiscard(b.id);
								}}
							>
								Discard draft
							</Button>
						</Group>
					</Alert>
				);
			})}
		</Stack>
	);
}

export default function PaidSocialOrphanNotice(props: PaidSocialOrphanNoticeProps) {
	return (
		<PaidSocialBoundary>
			<Notice {...props} />
		</PaidSocialBoundary>
	);
}

export { PaidSocialOrphanNotice };
