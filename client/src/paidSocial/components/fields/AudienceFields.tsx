import { Badge, Box, Chip, Group, Select, Stack, Text, Textarea } from "@mantine/core";
import { IconMapPin } from "@tabler/icons-react";
import { useId } from "react";
import {
	AGE_OPTIONS,
	INTEREST_OPTIONS,
	RADIUS_OPTIONS,
	applyAgeChoice,
	cleanAges,
	cleanInterests,
} from "@/paidSocial/paidSocial.logic";
import type { PaidSocialAge, PaidSocialInterest } from "@/paidSocial/paidSocial.models";

export interface AudienceValue {
	ages?: PaidSocialAge[];
	radius_miles?: number | null;
	interests?: PaidSocialInterest[];
	area_notes?: string;
}

interface AudienceFieldsProps {
	value: AudienceValue;
	onChange: (patch: AudienceValue) => void;
	/** `area`: neither a distance nor towns was given. */
	errors?: { ages?: string; area?: string };
	disabled?: boolean;
}

const RADIUS_DATA = RADIUS_OPTIONS.map((o) => ({ value: String(o.value), label: o.label }));

/**
 * Step 3: the ages to reach (at least one; "Everyone over 18" on its own),
 * how far around the practice, interests to lean into, and named towns.
 */
export default function AudienceFields({ value, onChange, errors, disabled }: AudienceFieldsProps) {
	const agesLabelId = useId();
	const agesHintId = useId();
	const interestsLabelId = useId();
	const ages = cleanAges(value?.ages);
	const interests = cleanInterests(value?.interests);
	const radius =
		typeof value?.radius_miles === "number" && RADIUS_DATA.some((o) => o.value === String(value.radius_miles))
			? String(value.radius_miles)
			: null;
	// The brief has to say where: with no distance, the towns are no longer optional
	// (the same test validateAnswers uses: a distance above 0).
	const hasDistance = typeof value?.radius_miles === "number" && value.radius_miles > 0;

	return (
		<Stack gap={16}>
			<Box role="group" aria-labelledby={agesLabelId} aria-describedby={agesHintId}>
				<Text id={agesLabelId} size="sm" fw={500} c="gray.8" mb={8}>
					Ages{" "}
					<Text span c="red.6" aria-hidden>
						*
					</Text>
				</Text>
				<Chip.Group multiple value={ages} onChange={(next) => onChange({ ages: applyAgeChoice(ages, next) })}>
					<Group gap={6}>
						{AGE_OPTIONS.map((o) => {
							const selected = ages.includes(o.value);
							return (
								<Chip
									key={o.value}
									value={o.value}
									color="blue.3"
									size="sm"
									fw={600}
									disabled={disabled}
									variant={selected ? "filled" : "outline"}
								>
									{o.label}
									{o.recommended && (
										// On a selected (filled) chip a light badge is unreadable: use a white one there.
										<Badge
											component="span"
											size="xs"
											variant={selected ? "white" : "light"}
											color={selected ? "blue.3" : "teal"}
											tt="none"
											ml={6}
										>
											Recommended
										</Badge>
									)}
								</Chip>
							);
						})}
					</Group>
				</Chip.Group>
				<Text id={agesHintId} size="xs" c="gray.6" mt={8}>
					35–55 is where we see the most long-term value. Meta finds older audiences on its own.
				</Text>
				{errors?.ages && (
					<Text size="xs" c="red.6" mt={4} role="alert">
						{errors.ages}
					</Text>
				)}
			</Box>
			<Select
				radius={10}
				size="md"
				disabled={disabled}
				clearable
				allowDeselect
				leftSection={<IconMapPin size={16} />}
				label="How far around the practice?"
				description="Clear it if you'd rather name towns or areas below."
				placeholder="Choose a distance"
				data={RADIUS_DATA}
				value={radius}
				error={errors?.area}
				errorProps={{ role: "alert" }}
				onChange={(v) => {
					const n = v ? Number(v) : NaN;
					onChange({ radius_miles: Number.isFinite(n) ? n : null });
				}}
			/>
			<Box role="group" aria-labelledby={interestsLabelId}>
				<Text id={interestsLabelId} size="sm" fw={500} c="gray.8" mb={8}>
					Interests to lean into (optional)
				</Text>
				<Chip.Group
					multiple
					value={interests}
					onChange={(next) => onChange({ interests: cleanInterests(next) })}
				>
					<Group gap={6}>
						{INTEREST_OPTIONS.map((o) => (
							<Chip
								key={o.value}
								value={o.value}
								color="blue.3"
								size="sm"
								fw={600}
								disabled={disabled}
								variant={interests.includes(o.value) ? "filled" : "outline"}
							>
								{o.label}
							</Chip>
						))}
					</Group>
				</Chip.Group>
			</Box>
			<Textarea
				radius={10}
				autosize
				minRows={2}
				maxLength={1000}
				disabled={disabled}
				label={
					hasDistance
						? "Any towns or areas to include or avoid? (optional)"
						: "Which towns or areas should we cover? (and any to avoid)"
				}
				withAsterisk={!hasDistance}
				placeholder="e.g. Include Harrogate and Knaresborough. Avoid Leeds city centre."
				value={value?.area_notes ?? ""}
				onChange={(e) => onChange({ area_notes: e.currentTarget.value })}
			/>
		</Stack>
	);
}
