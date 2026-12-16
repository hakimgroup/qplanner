import { Alert, Stack, Text } from "@mantine/core";
import { IconBulb } from "@tabler/icons-react";
import { FOCUS_OPTIONS } from "@/paidSocial/paidSocial.logic";
import type { PaidSocialFocus } from "@/paidSocial/paidSocial.models";
import OptionCards from "./OptionCards";

interface FocusFieldProps {
	value: PaidSocialFocus | null | undefined;
	onChange: (focus: PaidSocialFocus) => void;
	error?: string | null;
	disabled?: boolean;
}

/** "What should the ads focus on?": the same three choices on both routes. */
export default function FocusField({ value, onChange, error, disabled }: FocusFieldProps) {
	return (
		<Stack gap={10}>
			<OptionCards
				label="What should the ads focus on?"
				value={value}
				onChange={onChange}
				error={error}
				disabled={disabled}
				cols={{ base: 1, sm: 3 }}
				options={FOCUS_OPTIONS}
			/>
			<Alert icon={<IconBulb size={16} />} color="blue.3" radius={10} variant="light">
				<Text size="xs" c="gray.7">
					Not sure? Choose "Who you are". It's what we recommend for most practices.
				</Text>
			</Alert>
		</Stack>
	);
}
