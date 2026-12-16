import {
	ActionIcon,
	Box,
	Group,
	Paper,
	Stack,
	Text,
	ThemeIcon,
	Tooltip,
	useMantineTheme,
} from "@mantine/core";
import {
	IconBulb,
	IconUsers,
	IconGift,
	IconPalette,
	IconAlertTriangle,
	IconBox,
	IconExternalLink,
	IconDownload,
	IconPhoto,
	IconFileText,
	IconClipboardText,
	IconPaperclip,
	IconSparkles,
	IconBuildingStore,
	IconDiscount2,
	IconConfetti,
	IconSpeakerphone,
	IconCalendarEvent,
	IconClock,
} from "@tabler/icons-react";
import { format, isValid } from "date-fns";
import { BespokeBrief, BriefFile, DateSlot } from "@/models/bespokeBrief.models";
import GradientDivider from "@/components/gradientDivider/GradientDivider";
import {
	BriefFlowBlock,
	asList,
	asRecord,
	asText,
	flowLabelOf,
	flowSections,
} from "./BriefFlowBlock";

type NarrativeKey =
	| "purpose"
	| "audience_notes"
	| "offers_cta"
	| "look_and_feel"
	| "what_to_avoid"
	| "other_deliverable"
	| "theme"
	| "brands"
	| "discounts"
	| "on_the_day";

const NARRATIVE_KEYS: NarrativeKey[] = [
	"purpose",
	"audience_notes",
	"offers_cta",
	"look_and_feel",
	"what_to_avoid",
	"other_deliverable",
	"theme",
	"brands",
	"discounts",
	"on_the_day",
];

/** File entries that can actually be opened; anything else in the list is skipped. */
function readFiles(v: unknown): BriefFile[] {
	const files: BriefFile[] = [];
	for (const raw of asList(v)) {
		const f = asRecord(raw);
		const url = asText(f?.url);
		if (!url) continue;
		files.push({ name: asText(f?.name) || url, url });
	}
	return files;
}

/** Date slots that are objects with at least one readable part. */
function readSlots(v: unknown): DateSlot[] {
	const slots: DateSlot[] = [];
	for (const raw of asList(v)) {
		const s = asRecord(raw);
		if (!s) continue;
		const slot = { date: asText(s.date), start: asText(s.start), end: asText(s.end) };
		if (slot.date || slot.start || slot.end) slots.push(slot);
	}
	return slots;
}

/** True when the brief has any narrative text, uploaded files or flow sections worth showing. */
export function hasBriefContent(brief?: BespokeBrief | null): boolean {
	const b = asRecord(brief);
	if (!b) return false;
	const text = NARRATIVE_KEYS.some((k) => asText(b[k]).trim().length > 0);
	const files =
		readFiles(b.content_files).length +
			readFiles(b.imagery_files).length +
			readFiles(b.example_files).length >
		0;
	const events =
		readSlots(b.date_slots).length > 0 || b.pr === true || b.pr === false;
	return text || files || events || flowSections(b).length > 0;
}

const isImage = (name: string) => /\.(png|jpe?g|gif|webp|svg|avif)$/i.test(name);

/** "17:30" -> "5:30 PM". Passes through anything not in HH:mm form. */
function to12Hour(t?: string): string {
	if (!t) return "";
	const m = /^(\d{1,2}):(\d{2})$/.exec(t.trim());
	if (!m) return t;
	const h = Number(m[1]);
	const period = h < 12 ? "AM" : "PM";
	const h12 = h % 12 === 0 ? 12 : h % 12;
	return `${h12}:${m[2]} ${period}`;
}

/** One narrative field: icon + heading + readable, paragraph-aware body. */
const NARRATIVE: {
	key: NarrativeKey;
	label: string;
	icon: typeof IconBulb;
	color: string;
}[] = [
	{ key: "purpose", label: "Purpose", icon: IconBulb, color: "blue" },
	{ key: "audience_notes", label: "About the audience", icon: IconUsers, color: "teal" },
	{ key: "offers_cta", label: "Offers, promotions & CTA", icon: IconGift, color: "grape" },
	{ key: "look_and_feel", label: "Look & feel", icon: IconPalette, color: "pink" },
	{ key: "what_to_avoid", label: "What to avoid", icon: IconAlertTriangle, color: "orange" },
	// Event fields
	{ key: "theme", label: "Theme", icon: IconSparkles, color: "violet" },
	{ key: "brands", label: "Brands", icon: IconBuildingStore, color: "teal" },
	{ key: "discounts", label: "Exclusive discounts", icon: IconDiscount2, color: "grape" },
	{ key: "on_the_day", label: "On the day", icon: IconConfetti, color: "orange" },
	{ key: "other_deliverable", label: "Other deliverable", icon: IconBox, color: "indigo" },
];

/** Dates & times section for events. */
function DateSlotsSection({ slots }: { slots: DateSlot[] }) {
	const T = useMantineTheme();
	if (slots.length === 0) return null;
	return (
		<Box>
			<Group gap={8} mb={6}>
				<ThemeIcon size="sm" radius="xl" variant="light" color="blue">
					<IconCalendarEvent size={13} />
				</ThemeIcon>
				<Text fw={700} size="xs" tt="uppercase" c="gray.7" style={{ letterSpacing: 0.4 }}>
					Dates & times
				</Text>
			</Group>
			<Stack gap={6} pl={30}>
				{slots.map((s, i) => (
					<Group key={i} gap={10} wrap="nowrap">
						<Text size="sm" fw={600} c="gray.8">
							{s.date && isValid(new Date(s.date))
								? format(new Date(s.date), "EEE d MMM yyyy")
								: s.date}
						</Text>
						<Group gap={4} wrap="nowrap">
							<IconClock size={13} color={T.colors.gray[5]} />
							<Text size="sm" c="gray.7">
								{to12Hour(s.start)} – {to12Hour(s.end)}
							</Text>
						</Group>
					</Group>
				))}
			</Stack>
		</Box>
	);
}

function Field({
	label,
	icon: Icon,
	color,
	value,
}: {
	label: string;
	icon: typeof IconBulb;
	color: string;
	value: string;
}) {
	// Split into paragraphs on blank lines; keep single line-breaks inside.
	const paragraphs = value
		.split(/\n{2,}/)
		.map((p) => p.trim())
		.filter(Boolean);

	return (
		<Box>
			<Group gap={8} mb={5}>
				<ThemeIcon size="sm" radius="xl" variant="light" color={color}>
					<Icon size={13} />
				</ThemeIcon>
				<Text
					fw={700}
					size="xs"
					tt="uppercase"
					c="gray.7"
					style={{ letterSpacing: 0.4 }}
				>
					{label}
				</Text>
			</Group>
			<Stack gap={6} pl={30}>
				{paragraphs.map((p, i) => (
					<Text
						key={i}
						size="sm"
						c="gray.8"
						style={{ whiteSpace: "pre-wrap", lineHeight: 1.6 }}
					>
						{p}
					</Text>
				))}
			</Stack>
		</Box>
	);
}

function FileRow({ file }: { file: BriefFile }) {
	const T = useMantineTheme();
	const img = isImage(file.name);
	return (
		<Paper
			radius="md"
			px="sm"
			py={7}
			style={{
				border: `1px solid ${T.colors.gray[2]}`,
				background: "white",
			}}
		>
			<Group justify="space-between" wrap="nowrap" gap="sm">
				<Group gap={10} wrap="nowrap" miw={0}>
					<ThemeIcon
						size={34}
						radius="sm"
						variant="light"
						color={img ? "grape" : "blue"}
					>
						{img ? <IconPhoto size={16} /> : <IconFileText size={16} />}
					</ThemeIcon>
					<Text size="xs" fw={500} truncate="end" c="gray.8">
						{file.name}
					</Text>
				</Group>
				<Group gap={4} wrap="nowrap">
					<Tooltip label="Download" withArrow>
						<ActionIcon
							component="a"
							href={file.url}
							target="_blank"
							rel="noopener noreferrer"
							download
							variant="subtle"
							color="gray"
							radius="md"
							aria-label={`Download ${file.name}`}
						>
							<IconDownload size={16} />
						</ActionIcon>
					</Tooltip>
					<Tooltip label="Open in new tab" withArrow>
						<ActionIcon
							component="a"
							href={file.url}
							target="_blank"
							rel="noopener noreferrer"
							variant="light"
							color="blue"
							radius="md"
							aria-label={`Open ${file.name} in a new tab`}
						>
							<IconExternalLink size={16} />
						</ActionIcon>
					</Tooltip>
				</Group>
			</Group>
		</Paper>
	);
}

interface Props {
	brief?: BespokeBrief | null;
	/** Section title. Defaults to "Campaign Brief". */
	title?: string;
}

/**
 * Read-only rendering of the structured bespoke brief — narrative fields as
 * icon-headed sections + downloadable file rows (image thumbnails + an
 * open-in-new-tab button). Reused across plan detail, admin review, God Mode.
 * Renders nothing when the brief is empty.
 */
export default function BespokeBriefView({ brief, title = "Campaign Brief" }: Props) {
	const T = useMantineTheme();
	const b = asRecord(brief);
	if (!b || !hasBriefContent(brief)) return null;

	// A journey that writes `flow.sections` (e.g. paid social) also fills
	// purpose / audience_notes / offers_cta for the Trello mapping; its sections
	// already say the same, so the narrative fields are skipped for it. The flow
	// is read through a cast so this compiles with or without `flow` on the model.
	const flow = (b as { flow?: unknown }).flow;
	const hasFlow = flowSections(b).length > 0;

	const fields = hasFlow
		? []
		: NARRATIVE.map((f) => ({ ...f, value: asText(b[f.key]) })).filter((f) =>
				f.value.trim(),
			);
	const fileGroups = (
		[
			["Content", readFiles(b.content_files)],
			["Imagery", readFiles(b.imagery_files)],
			["Design examples & references", readFiles(b.example_files)],
		] as [string, BriefFile[]][]
	).filter(([, files]) => files.length > 0);

	const slots = readSlots(b.date_slots);
	const hasSlots = slots.length > 0;
	const prShown = b.pr === true || b.pr === false;
	const isEvent = hasSlots || asText(b.theme).trim().length > 0;
	const flowLabel = hasFlow ? flowLabelOf(b) : "";
	// Only the default title is replaced; a caller's own title always wins.
	const resolvedTitle =
		title !== "Campaign Brief"
			? title
			: flowLabel
				? `${flowLabel} brief`
				: isEvent
					? "Event Brief"
					: title;
	const hasTop = hasFlow || hasSlots || fields.length > 0 || prShown;

	return (
		<Paper
			radius="md"
			p="md"
			style={{
				border: `1px solid ${T.colors.blue[1]}`,
				background: T.colors.blue[0],
			}}
		>
			<Group gap={8} mb={14}>
				<ThemeIcon size="sm" radius="xl" variant="light" color="blue">
					<IconClipboardText size={14} />
				</ThemeIcon>
				<Text fw={700} size="sm" c="gray.8">
					{resolvedTitle}
				</Text>
			</Group>

			{hasTop && (
				<Stack gap={16}>
					{hasFlow && <BriefFlowBlock flow={flow} />}
					{hasSlots && <DateSlotsSection slots={slots} />}
					{fields.map((f) => (
						<Field
							key={f.key}
							label={f.label}
							icon={f.icon}
							color={f.color}
							value={f.value}
						/>
					))}
					{prShown && (
						<Field
							label="PR"
							icon={IconSpeakerphone}
							color="pink"
							value={b.pr ? "Yes" : "No"}
						/>
					)}
				</Stack>
			)}

			{hasTop && fileGroups.length > 0 && <GradientDivider my={16} />}

			{fileGroups.length > 0 && (
				<Stack gap={14}>
					{fileGroups.map(([label, files]) => (
						<Box key={label}>
							<Group gap={8} mb={8}>
								<ThemeIcon size="sm" radius="xl" variant="light" color="blue">
									<IconPaperclip size={13} />
								</ThemeIcon>
								<Text
									fw={700}
									size="xs"
									tt="uppercase"
									c="gray.7"
									style={{ letterSpacing: 0.4 }}
								>
									{label}
								</Text>
							</Group>
							<Stack gap={6}>
								{files.map((f, i) => (
									<FileRow key={`${f.url}-${i}`} file={f} />
								))}
							</Stack>
						</Box>
					))}
				</Stack>
			)}
		</Paper>
	);
}
