import { Group, Stack, Text, ThemeIcon } from "@mantine/core";
import type { ReactNode } from "react";

interface FieldSectionProps {
	icon: ReactNode;
	title: string;
	description?: ReactNode;
	color?: string;
	children: ReactNode;
}

/**
 * A titled part of the paid social brief, in the same style as the bespoke
 * form's section headers (small light ThemeIcon + bold title).
 */
export default function FieldSection({ icon, title, description, color = "blue", children }: FieldSectionProps) {
	return (
		<Stack gap={12}>
			<Stack gap={4}>
				<Group gap={8} align="center" wrap="nowrap">
					<ThemeIcon size="sm" radius="xl" variant="light" color={color}>
						{icon}
					</ThemeIcon>
					<Text component="h3" m={0} fw={700} size="sm" c="gray.8">
						{title}
					</Text>
				</Group>
				{description && (
					<Text size="xs" c="gray.6">
						{description}
					</Text>
				)}
			</Stack>
			{children}
		</Stack>
	);
}
