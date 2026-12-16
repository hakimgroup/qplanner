import { ActionIcon, Box, Button, Group, Stack, Text, TextInput } from "@mantine/core";
import { IconLink, IconPlus, IconTrash } from "@tabler/icons-react";
import { useEffect, useId, useRef } from "react";
import { PAID_SOCIAL_LINK_MAX, PAID_SOCIAL_MAX_LINKS, isAcceptedLink } from "@/paidSocial/paidSocial.logic";

interface LinksFieldProps {
	/** The rows as typed; empty rows are ignored when the brief is checked, saved and sent. */
	value: string[] | null | undefined;
	onChange: (links: string[]) => void;
	error?: string | null;
	disabled?: boolean;
}

/**
 * Links to videos or other material (a WeTransfer, Google Drive or YouTube
 * link): one empty row to start, "Add another link" up to five, and a
 * remove button on each row.
 */
export default function LinksField({ value, onChange, error, disabled }: LinksFieldProps) {
	const labelId = useId();
	const descriptionId = useId();
	const inputsRef = useRef<(HTMLInputElement | null)[]>([]);
	// The row to focus once a remove or an add has rendered (the button pressed may have gone or been disabled).
	const focusRowRef = useRef<number | null>(null);
	const typed = Array.isArray(value) ? value.filter((l): l is string => typeof l === "string") : [];
	const rows = typed.length ? typed : [""];
	const full = rows.length >= PAID_SOCIAL_MAX_LINKS;

	useEffect(() => {
		if (focusRowRef.current === null) return;
		inputsRef.current[focusRowRef.current]?.focus();
		focusRowRef.current = null;
	}, [value]);

	return (
		<Stack gap={8} role="group" aria-labelledby={labelId} aria-describedby={descriptionId}>
			<Stack gap={2}>
				<Text id={labelId} size="sm" fw={500} c="gray.8">
					Links to videos or anything else (optional)
				</Text>
				<Text id={descriptionId} size="xs" c="gray.6">
					If you have videos or other material for us, paste a link here, for example a WeTransfer,
					Google Drive or YouTube link.
				</Text>
			</Stack>

			{rows.map((link, i) => (
				<Group key={i} gap={6} wrap="nowrap" align="center">
					<TextInput
						ref={(el) => {
							inputsRef.current[i] = el;
						}}
						style={{ flex: 1, minWidth: 0 }}
						radius={10}
						size="md"
						type="url"
						inputMode="url"
						maxLength={PAID_SOCIAL_LINK_MAX}
						disabled={disabled}
						leftSection={<IconLink size={16} />}
						placeholder="https://"
						aria-label={`Link ${i + 1}`}
						// While the message shows, the rows it is about are marked (red, and invalid for screen readers).
						error={!!error && !!link.trim() && !isAcceptedLink(link.trim())}
						value={link}
						onChange={(e) => {
							const next = e.currentTarget.value;
							onChange(rows.map((l, idx) => (idx === i ? next : l)));
						}}
					/>
					<ActionIcon
						variant="subtle"
						color="red"
						size="lg"
						radius="xl"
						disabled={disabled || (rows.length === 1 && !link)}
						aria-label={`Remove link ${i + 1}`}
						onClick={() => {
							focusRowRef.current = Math.max(0, i - 1);
							onChange(rows.filter((_, idx) => idx !== i));
						}}
					>
						<IconTrash size={16} />
					</ActionIcon>
				</Group>
			))}

			{error && (
				<Text size="xs" c="red.6" role="alert">
					{error}
				</Text>
			)}
			{!full && (
				<Box>
					<Button
						variant="subtle"
						size="compact-sm"
						radius={10}
						leftSection={<IconPlus size={14} />}
						disabled={disabled}
						onClick={() => {
							focusRowRef.current = rows.length;
							onChange([...rows, ""]);
						}}
					>
						Add another link
					</Button>
				</Box>
			)}
		</Stack>
	);
}
