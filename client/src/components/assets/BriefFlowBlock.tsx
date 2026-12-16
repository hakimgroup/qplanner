import { Box, Group, Stack, Text, ThemeIcon } from "@mantine/core";
import { IconListDetails } from "@tabler/icons-react";

// Briefs are jsonb written by several forms over time (and by later journeys
// through `brief.flow`), so nothing read from one can be trusted to have the
// type its model claims. These guards are the single place that decides what
// a stored value means; every brief reader goes through them so a wrongly
// typed value is skipped instead of crashing the drawer, the admin modal or
// God Mode.

export interface BriefFlowItem {
	label: string;
	value: string;
}

export interface BriefFlowSection {
	title: string;
	items: BriefFlowItem[];
}

/** A plain object (not null, not an array), else null. */
export function asRecord(v: unknown): Record<string, unknown> | null {
	return v !== null && typeof v === "object" && !Array.isArray(v)
		? (v as Record<string, unknown>)
		: null;
}

/** Text for display: strings as they are, finite numbers as digits, anything else "". */
export function asText(v: unknown): string {
	if (typeof v === "string") return v;
	if (typeof v === "number" && Number.isFinite(v)) return String(v);
	return "";
}

/** The value when it is an array, else an empty array. */
export function asList(v: unknown): unknown[] {
	return Array.isArray(v) ? v : [];
}

/** `brief.flow` when it is an object, else null. */
export function flowOf(brief: unknown): Record<string, unknown> | null {
	return asRecord(asRecord(brief)?.flow);
}

/** A flow value shown to people: primitives through String(); objects and arrays are dropped. */
function flowValue(v: unknown): string {
	if (typeof v === "string") return v.trim();
	if (typeof v === "number") return Number.isFinite(v) ? String(v) : "";
	if (typeof v === "boolean" || typeof v === "bigint") return String(v);
	return "";
}

function sectionsOfFlow(flow: unknown): BriefFlowSection[] {
	try {
		const sections: BriefFlowSection[] = [];
		for (const raw of asList(asRecord(flow)?.sections)) {
			const section = asRecord(raw);
			if (!section) continue;
			const items: BriefFlowItem[] = [];
			for (const rawItem of asList(section.items)) {
				const item = asRecord(rawItem);
				if (!item) continue;
				const value = flowValue(item.value);
				if (!value) continue;
				items.push({ label: flowValue(item.label), value });
			}
			if (items.length > 0) sections.push({ title: flowValue(section.title), items });
		}
		return sections;
	} catch {
		return [];
	}
}

/** The flow's sections with at least one readable item; [] for anything else. */
export function flowSections(brief: unknown): BriefFlowSection[] {
	return sectionsOfFlow(flowOf(brief));
}

/** `brief.flow.type` (e.g. "paid_social"), or null. */
export function flowTypeOf(brief: unknown): string | null {
	try {
		return flowValue(flowOf(brief)?.type) || null;
	} catch {
		return null;
	}
}

/** `brief.flow.label` (e.g. "Paid social"), or "". */
export function flowLabelOf(brief: unknown): string {
	try {
		return flowValue(flowOf(brief)?.label);
	} catch {
		return "";
	}
}

/** `brief.flow.route` (e.g. "accompany" / "standalone"), or null. */
export function flowRouteOf(brief: unknown): string | null {
	try {
		return flowValue(flowOf(brief)?.route) || null;
	} catch {
		return null;
	}
}

/**
 * Read-only rendering of `brief.flow.sections`: one headed group per section,
 * one "label: value" line per item. Generic on purpose (any journey that
 * writes sections gets a readable brief); renders nothing when there is
 * nothing readable.
 */
export function BriefFlowBlock({ flow }: { flow: unknown }) {
	const sections = sectionsOfFlow(flow);
	if (sections.length === 0) return null;

	return (
		<Stack gap={16}>
			{sections.map((section, si) => (
				<Box key={`${section.title}-${si}`}>
					{section.title && (
						<Group gap={8} mb={5}>
							<ThemeIcon size="sm" radius="xl" variant="light" color="violet">
								<IconListDetails size={13} />
							</ThemeIcon>
							<Text
								fw={700}
								size="xs"
								tt="uppercase"
								c="gray.7"
								style={{ letterSpacing: 0.4 }}
							>
								{section.title}
							</Text>
						</Group>
					)}
					<Stack gap={4} pl={section.title ? 30 : 0}>
						{section.items.map((item, ii) => (
							<Text
								key={`${item.label}-${ii}`}
								size="sm"
								c="gray.8"
								style={{ whiteSpace: "pre-wrap", lineHeight: 1.6 }}
							>
								{item.label && (
									<Text component="span" fw={600} c="gray.7">
										{item.label}:{" "}
									</Text>
								)}
								{item.value}
							</Text>
						))}
					</Stack>
				</Box>
			))}
		</Stack>
	);
}

export default BriefFlowBlock;
