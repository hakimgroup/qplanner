import { Card, Group, Paper, SimpleGrid, Stack, Text, ThemeIcon } from "@mantine/core";
import { IconChartBar } from "@tabler/icons-react";
import { format, isValid, parseISO } from "date-fns";
import { PaidSocialBoundary, usePaidSocial } from "../PaidSocialProvider";
import type { PaidSocialResults as PaidSocialResultsData } from "../paidSocial.models";

export interface PaidSocialResultsProps {
	results: PaidSocialResultsData | null;
	updatedAt?: string | null;
	/** Show even when paid social is off for the active practice (admin screens). */
	alwaysShow?: boolean;
	/** The ads never ran (access was never confirmed), so no results will come. */
	didNotRun?: boolean;
}

const METRICS: { key: "reach" | "frequency" | "engagements" | "page_visits"; label: string; decimals: number }[] = [
	{ key: "reach", label: "People reached", decimals: 0 },
	{ key: "frequency", label: "How often they saw it", decimals: 1 },
	{ key: "engagements", label: "Likes, comments and shares", decimals: 0 },
	{ key: "page_visits", label: "Visits to your page", decimals: 0 },
];

function toNumber(v: unknown): number | null {
	if (v === null || v === undefined || v === "") return null;
	const n = Number(v);
	return Number.isFinite(n) ? n : null;
}

function formatUpdated(v: string | null | undefined): string {
	if (!v || typeof v !== "string") return "";
	const d = parseISO(v);
	return isValid(d) ? format(d, "d MMM yyyy") : "";
}

/** The four numbers and note typed in after a paid social campaign has run. */
function Results({ results, updatedAt, alwaysShow = false, didNotRun = false }: PaidSocialResultsProps) {
	const { enabled } = usePaidSocial();
	const r = results && typeof results === "object" ? (results as unknown as Record<string, unknown>) : null;
	const values = METRICS.map((m) => ({ ...m, value: toNumber(r?.[m.key]) }));
	const note = typeof r?.note === "string" ? r.note.trim() : "";
	const hasAny = values.some((v) => v.value !== null) || !!note;
	const updated = formatUpdated(updatedAt);
	if (!enabled && !alwaysShow) return null;

	return (
		<Card withBorder radius="md" p="md">
			<Stack gap={12}>
				<Group gap={8} align="center">
					<ThemeIcon size="sm" radius="xl" variant="light" color="teal">
						<IconChartBar size={14} />
					</ThemeIcon>
					<Text component="h3" m={0} fw={700} size="sm" c="gray.8">
						Paid social results
					</Text>
				</Group>

				{!hasAny ? (
					<Text size="sm" c="gray.6">
						{didNotRun
							? "These ads didn't run, so there are no results."
							: "Results will appear here when the campaign has run."}
					</Text>
				) : (
					<>
						<SimpleGrid cols={{ base: 2, sm: 4 }} spacing={8}>
							{values.map((m) => (
								<Paper key={m.key} radius="md" p="sm" bg="gray.0">
									<Stack gap={2}>
										<Text fw={800} size="lg" c="gray.9">
											{m.value === null
												? "–"
												: m.value.toLocaleString("en-GB", { maximumFractionDigits: m.decimals })}
										</Text>
										<Text size="xs" c="gray.6">
											{m.label}
										</Text>
									</Stack>
								</Paper>
							))}
						</SimpleGrid>
						{note && (
							<Text size="sm" c="gray.7" style={{ whiteSpace: "pre-wrap" }}>
								{note}
							</Text>
						)}
						{updated && (
							<Text size="xs" c="gray.5">
								Updated {updated}
							</Text>
						)}
					</>
				)}
			</Stack>
		</Card>
	);
}

export default function PaidSocialResults(props: PaidSocialResultsProps) {
	return (
		<PaidSocialBoundary>
			<Results {...props} />
		</PaidSocialBoundary>
	);
}

export { PaidSocialResults };
