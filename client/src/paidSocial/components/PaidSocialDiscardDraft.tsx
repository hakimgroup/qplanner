import { Button, Group, Text } from "@mantine/core";
import { IconTrash } from "@tabler/icons-react";
import { useState, type SyntheticEvent } from "react";
import { toast } from "sonner";
import { useDiscardPaidSocialBrief } from "../paidSocial.hooks";

export interface PaidSocialDiscardDraftProps {
	briefId: string;
	size?: "compact-xs" | "xs";
}

// Cards and rows open their own drawer on click; these buttons must not.
const stop = (e: SyntheticEvent) => e.stopPropagation();

/** "Discard" for a saved paid social draft, with an inline "are you sure". */
export default function PaidSocialDiscardDraft({ briefId, size = "xs" }: PaidSocialDiscardDraftProps) {
	const { mutate: discard, isPending } = useDiscardPaidSocialBrief();
	const [confirming, setConfirming] = useState(false);

	if (!confirming) {
		return (
			<Button
				size={size}
				radius={10}
				variant="subtle"
				color="red"
				leftSection={<IconTrash size={12} />}
				onClick={(e) => {
					e.stopPropagation();
					setConfirming(true);
				}}
				onKeyDown={stop}
				aria-label="Discard the paid social draft"
			>
				Discard
			</Button>
		);
	}

	return (
		<Group gap={6} align="center" wrap="wrap" onClick={stop} onKeyDown={stop}>
			<Text size="xs" c="gray.7" fw={500}>
				Discard the draft?
			</Text>
			<Button
				size={size}
				radius={10}
				color="red"
				loading={isPending}
				onClick={() =>
					discard(briefId, {
						onSuccess: () => toast.success("Paid social draft discarded"),
						onSettled: () => setConfirming(false),
					})
				}
			>
				Yes, discard
			</Button>
			<Button size={size} radius={10} variant="default" disabled={isPending} onClick={() => setConfirming(false)}>
				Keep it
			</Button>
		</Group>
	);
}

export { PaidSocialDiscardDraft };
