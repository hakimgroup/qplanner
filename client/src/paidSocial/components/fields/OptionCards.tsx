import {
	Badge,
	Group,
	Radio,
	SimpleGrid,
	Stack,
	Text,
	VisuallyHidden,
	useMantineTheme,
} from "@mantine/core";
import type { ReactNode } from "react";

export interface OptionCardItem<V extends string> {
	value: V;
	label: ReactNode;
	description?: ReactNode;
	hint?: ReactNode;
	recommended?: boolean;
}

interface OptionCardsProps<V extends string> {
	/** The question, read out by screen readers (the section title shows it on screen). */
	label: string;
	value: V | null | undefined;
	onChange: (value: V) => void;
	options: OptionCardItem<V>[];
	error?: string | null;
	disabled?: boolean;
	cols?: { base?: number; sm?: number };
}

/**
 * Single-choice cards, built like the approve / revise choice in
 * PracticeApprovalModal: Radio.Card with an indicator, so the choice is shown
 * by the filled radio and the border, not by colour alone.
 */
export default function OptionCards<V extends string>({
	label,
	value,
	onChange,
	options,
	error,
	disabled,
	cols = { base: 1 },
}: OptionCardsProps<V>) {
	const T = useMantineTheme().colors;
	const list = Array.isArray(options) ? options : [];

	return (
		<Radio.Group
			value={value ?? ""}
			onChange={(v) => {
				if (!disabled) onChange(v as V);
			}}
			label={<VisuallyHidden>{label}</VisuallyHidden>}
			error={error || undefined}
		>
			<SimpleGrid cols={cols} spacing="sm">
				{list.map((o) => {
					const selected = value === o.value;
					return (
						<Radio.Card
							key={o.value}
							value={o.value}
							radius="md"
							p="md"
							disabled={disabled}
							style={{
								backgroundColor: selected ? T.violet[0] : "white",
								borderColor: selected
									? T.violet[5]
									: error
										? T.red[4]
										: T.gray[3],
								opacity: disabled ? 0.7 : 1,
							}}
						>
							<Group align="flex-start" wrap="nowrap" gap="sm">
								<Radio.Indicator color="violet" style={{ marginTop: 2 }} />
								<Stack gap={4} style={{ minWidth: 0 }}>
									<Group gap={6} wrap="wrap">
										<Text fw={700} size="sm" c="gray.9">
											{o.label}
										</Text>
										{o.recommended && (
											<Badge size="xs" variant="light" color="teal" tt="none">
												Recommended
											</Badge>
										)}
									</Group>
									{o.description && (
										<Text size="xs" c="gray.6" style={{ lineHeight: 1.5 }}>
											{o.description}
										</Text>
									)}
									{o.hint && (
										<Text size="xs" c="gray.5" fs="italic" style={{ lineHeight: 1.5 }}>
											{o.hint}
										</Text>
									)}
								</Stack>
							</Group>
						</Radio.Card>
					);
				})}
			</SimpleGrid>
		</Radio.Group>
	);
}
