import { useEffect, useState } from "react";
import { Alert, Button, Chip, Flex, Group, Modal, Stack, Text, Textarea, useMantineTheme } from "@mantine/core";
import { IconAlertTriangle, IconInfoCircle } from "@tabler/icons-react";
import StyledButton from "@/components/styledButton/StyledButton";
import { useIsMobile } from "@/shared/shared.hooks";
import type { PaidSocialAccessQueueRow } from "@/paidSocial/paidSocial.models";

const NOTE_MAX = 2000;

/** Quick picks that match the "What to check in Meta" card; each adds a line to the note. */
const QUICK_PICKS = [
	"Hakim Group is not listed as a partner yet.",
	"The Facebook Page has not been shared with Hakim Group.",
	"The Instagram account has not been shared with Hakim Group.",
	"The ad account has not been shared, or it is missing ad permissions.",
];

interface Props {
	row: PaidSocialAccessQueueRow | null;
	opened: boolean;
	saving: boolean;
	onClose: () => void;
	onSave: (note: string) => void;
}

/** Asks the checker what is missing; the parent saves it and emails the practice. */
export default function AccessProblemModal({ row, opened, saving, onClose, onSave }: Props) {
	const T = useMantineTheme();
	const isMobile = useIsMobile();
	const [note, setNote] = useState("");

	// Start from the current note when the practice already has a problem recorded.
	useEffect(() => {
		if (opened) setNote(row?.access_status === "problem" ? (row.problem_note ?? "") : "");
	}, [opened, row]);

	const trimmed = note.trim();
	const tooLong = note.length > NOTE_MAX;

	const togglePick = (pick: string) => {
		setNote((prev) => {
			const lines = prev.split("\n").map((l) => l.trim());
			if (lines.includes(pick)) return lines.filter((l) => l !== pick).join("\n");
			return prev.trim() ? `${prev.trim()}\n${pick}` : pick;
		});
	};

	const practiceName = row?.practice_name || "this practice";

	return (
		<Modal
			fullScreen={isMobile}
			opened={opened}
			onClose={saving ? () => {} : onClose}
			title={
				<Stack gap={0}>
					<Flex align="center" gap={10}>
						<IconAlertTriangle color={T.colors.red[5]} size={21} />
						<Text fz="h4" fw={600}>
							Access problem
						</Text>
					</Flex>
					<Text size="sm" c="gray.6">
						{practiceName}
					</Text>
				</Stack>
			}
			centered
			radius={10}
			size="36rem"
			overlayProps={{ backgroundOpacity: 0.7, blur: 4 }}
		>
			<Stack gap={18}>
				<Alert variant="light" color="blue" radius={10} icon={<IconInfoCircle size={18} />}>
					The practice is emailed what you write here, and setup step 2 opens again for them. Their paid
					social ads can't go live until you confirm access.
				</Alert>

				<Stack gap={6}>
					<Text size="sm" fw={600} c="gray.8">
						Common problems
					</Text>
					<Group gap={6}>
						{QUICK_PICKS.map((pick) => (
							<Chip
								key={pick}
								size="xs"
								color="red"
								variant="light"
								checked={note.split("\n").map((l) => l.trim()).includes(pick)}
								onChange={() => togglePick(pick)}
							>
								{pick}
							</Chip>
						))}
					</Group>
				</Stack>

				<Textarea
					label="What is missing?"
					description="Write it for the practice: what they need to do in Meta Business Suite."
					placeholder="e.g. We can see your Facebook Page, but the ad account has not been shared with Hakim Group."
					autosize
					minRows={4}
					maxRows={10}
					radius={10}
					required
					value={note}
					onChange={(e) => setNote(e.currentTarget.value)}
					error={tooLong ? `Keep it under ${NOTE_MAX} characters.` : undefined}
				/>

				<Flex justify="flex-end" gap={8}>
					<StyledButton onClick={onClose} disabled={saving}>
						Cancel
					</StyledButton>
					<Button
						radius={10}
						color="red.6"
						loading={saving}
						disabled={!trimmed || tooLong}
						onClick={() => onSave(trimmed)}
					>
						Save and email the practice
					</Button>
				</Flex>
			</Stack>
		</Modal>
	);
}
