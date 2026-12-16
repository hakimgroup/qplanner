import { Flex, Group, Paper, SimpleGrid, Slider, Stack, Text, useMantineTheme } from "@mantine/core";
import { useEffect, useRef } from "react";
import { budgetDays, budgetLimits, budgetReadout, budgetSummary, formatPounds } from "@/paidSocial/paidSocial.logic";
import type { PaidSocialSettingsPublic } from "@/paidSocial/paidSocial.models";

interface BudgetFieldProps {
	/** Total ad spend in whole pounds. */
	value: number | null | undefined;
	onChange: (total: number) => void;
	settings: PaidSocialSettingsPublic | null | undefined;
	/** The chosen dates, for the read-out under the slider. */
	from: string | null | undefined;
	to: string | null | undefined;
	error?: string | null;
	disabled?: boolean;
}

/**
 * The total ad spend: a slider between the minimum and maximum from Settings
 * (the minimum is also the recommended amount), then the days, the rough
 * amount per day and the total, updated as the slider or the dates move.
 */
export default function BudgetField({ value, onChange, settings, from, to, error, disabled }: BudgetFieldProps) {
	const T = useMantineTheme();
	const { min, max, step } = budgetLimits(settings);
	const amount = typeof value === "number" && Number.isFinite(value) ? value : min;
	const sliderValue = Math.min(max, Math.max(min, amount));
	const showSlider = max > min;
	const readout = budgetReadout(value, from, to);
	const boxes: [string, string][] = [
		["Days", readout.days],
		["About per day", readout.perDay],
		["Ad spend", readout.total],
	];
	const sliderRef = useRef<HTMLDivElement>(null);
	const valueText = budgetSummary(sliderValue, budgetDays(from, to));

	useEffect(() => {
		// Read out as "£150 over 80 days (about £1.88 a day)" rather than "150", so moving
		// the slider also says what changed below it. Mantine's thumb takes no aria-valuetext.
		sliderRef.current?.querySelector('[role="slider"]')?.setAttribute("aria-valuetext", valueText);
	}, [valueText, showSlider]);

	return (
		<Stack gap={12}>
			<Group gap={6} align="baseline">
				<Text fz={24} fw={700} c="gray.9" lh={1.2}>
					{formatPounds(amount)}
				</Text>
				{amount === min && (
					<Text size="sm" fw={600} c="teal.7">
						· recommended
					</Text>
				)}
			</Group>

			{showSlider && (
				<Stack gap={4}>
					<Slider
						ref={sliderRef}
						color="blue.3"
						min={min}
						max={max}
						step={step}
						value={sliderValue}
						onChange={onChange}
						disabled={disabled}
						label={(v) => formatPounds(v)}
						thumbLabel="Total ad spend"
						thumbSize={20}
						styles={{ thumb: { borderWidth: 2, padding: 3 } }}
						marks={[{ value: min }, { value: max }]}
					/>
					<Flex justify="space-between" gap={8}>
						<Text size="xs" c="gray.6">
							{formatPounds(min)} minimum
						</Text>
						<Text size="xs" c="gray.6">
							{formatPounds(max)}
						</Text>
					</Flex>
				</Stack>
			)}

			{error && (
				<Text size="xs" c="red.6" role="alert">
					{error}
				</Text>
			)}
			<Text size="xs" c="gray.6">
				{formatPounds(min)} is the minimum and what we recommend. Paid social builds awareness, so
				spending more rarely means more bookings.
			</Text>

			<SimpleGrid cols={3} spacing="sm">
				{boxes.map(([label, shown]) => (
					<Paper key={label} radius="md" p="sm" bg="gray.0" withBorder style={{ borderColor: T.colors.gray[2] }}>
						<Text size="xs" c="gray.6">
							{label}
						</Text>
						<Text size="lg" fw={700} c="gray.9">
							{shown}
						</Text>
					</Paper>
				))}
			</SimpleGrid>
		</Stack>
	);
}
