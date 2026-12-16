import {
	Accordion,
	Badge,
	Button,
	Card,
	Drawer,
	Group,
	List,
	SimpleGrid,
	Stack,
	Text,
	ThemeIcon,
	useMantineTheme,
} from "@mantine/core";
import {
	IconBook,
	IconCamera,
	IconChartBar,
	IconCheck,
	IconHeart,
	IconHelpCircle,
	IconSpeakerphone,
	IconX,
} from "@tabler/icons-react";
import type { ReactNode } from "react";
import { useIsMobile } from "@/shared/shared.hooks";
import GradientDivider from "@/components/gradientDivider/GradientDivider";
import { PaidSocialBoundary, type PaidSocialLayer } from "../PaidSocialProvider";
import { budgetLimits, formatPounds } from "../paidSocial.logic";
import type { PaidSocialSettingsPublic } from "../paidSocial.models";

export interface PaidSocialGuideProps {
	opened: boolean;
	onClose: () => void;
	settings: PaidSocialSettingsPublic | null;
	/** "Back to my brief" when the form is open underneath. */
	backLabel?: string;
	/** Stacking among the paid social overlays (set by the provider). */
	layer?: PaidSocialLayer;
}

function SectionHeader({ icon, title, color }: { icon: ReactNode; title: string; color: string }) {
	return (
		<Group gap={8} align="center">
			<ThemeIcon size="sm" radius="xl" variant="light" color={color}>
				{icon}
			</ThemeIcon>
			<Text component="h3" m={0} fw={700} size="sm" c="gray.8">
				{title}
			</Text>
		</Group>
	);
}

const GUIDE_DOES = [
	"Get you seen by lots of local people",
	"Keep you front of mind",
	"Build recognition over weeks",
];
const GUIDE_DOESNT = ["Fill next week's diary", "Guarantee bookings", "Work as a one-week burst"];

const PHOTO_TIPS = [
	"Your real team, smiling",
	"Natural light, no flash",
	"Tidy, uncluttered space",
	"Some upright, some wide",
	"Ask before showing patients",
	"Send a few to choose from",
];

const RESULTS = ["People reached", "How often they saw it", "Likes, comments, shares", "Visits to your page"];

/** The "It does / It doesn't" pair, shared with setup step 1. */
export function PaidSocialDoesDoesnt({ does, doesnt }: { does: string[]; doesnt: string[] }) {
	const T = useMantineTheme();
	const column = (title: string, items: string[], good: boolean) => (
		<Card radius="md" p="md" bg={good ? "teal.0" : "red.0"} style={{ border: `1px solid ${good ? T.colors.teal[1] : T.colors.red[1]}` }}>
			<Stack gap={8}>
				<Text fw={700} size="sm" c={good ? "teal.8" : "red.8"}>
					{title}
				</Text>
				<List
					spacing={6}
					size="sm"
					center
					icon={
						<ThemeIcon size={18} radius="xl" color={good ? "teal" : "red"} variant="light">
							{good ? <IconCheck size={12} /> : <IconX size={12} />}
						</ThemeIcon>
					}
				>
					{items.map((t) => (
						<List.Item key={t}>
							<Text size="sm" c="gray.8">
								{t}
							</Text>
						</List.Item>
					))}
				</List>
			</Stack>
		</Card>
	);
	return (
		<SimpleGrid cols={{ base: 1, xs: 2 }} spacing={10}>
			{column("It does", does, true)}
			{column("It doesn't", doesnt, false)}
		</SimpleGrid>
	);
}

function Guide({ opened, onClose, settings, backLabel = "Close", layer }: PaidSocialGuideProps) {
	const T = useMantineTheme().colors;
	const isMobile = useIsMobile();
	const leadDays = settings?.lead_days ?? 30;
	const minSpend = formatPounds(budgetLimits(settings).min);

	const questions: { q: string; a: ReactNode }[] = [
		{
			q: "Will this bring in bookings?",
			a: "Not directly, and not overnight. It makes sure local people know and remember you, so you're who they think of when they need an eye test.",
		},
		{
			q: "How much does it cost?",
			// TODO(David): confirm wording
			a: `You choose a total ad spend, from ${minSpend}. It goes to Meta as one lifetime budget, spread across your dates.`,
		},
		{
			q: "How soon can my ads go live?",
			// TODO(David): confirm wording
			a: `We need ${leadDays} days' notice to produce the best work, and your Meta access has to be confirmed first. Once you've approved the artwork, your ads start on the date you chose.`,
		},
		{
			q: "Will I see the ads before they run?",
			// TODO(David): confirm wording
			a: "Yes. You approve the artwork in the planner, like your other campaigns, before anything goes live.",
		},
	];

	return (
		<Drawer
			opened={opened}
			onClose={onClose}
			zIndex={layer?.zIndex}
			closeOnEscape={layer?.topmost !== false}
			position="right"
			size={isMobile ? "100%" : 520}
			padding="md"
			title={
				<Group gap={8} align="center">
					<IconSpeakerphone size={18} color={T.violet[6]} aria-hidden />
					<Text fw={700} size="sm" c="gray.9">
						Paid social guide
					</Text>
				</Group>
			}
			styles={{ header: { borderBottom: `1px solid ${T.gray[2]}` } }}
		>
			<Stack gap={22} pt="sm">
				<Stack gap={8}>
					<SectionHeader icon={<IconBook size={14} />} title="What it is" color="blue" />
					<Text size="sm" c="gray.7">
						Facebook and Instagram ads for your practice. Like a local billboard that only people
						near you see.
					</Text>
					<Text size="sm" c="gray.7">
						Paid social builds your name locally. It won't fill next week's diary.
					</Text>
				</Stack>

				<PaidSocialDoesDoesnt does={GUIDE_DOES} doesnt={GUIDE_DOESNT} />

				<GradientDivider />

				<Stack gap={10}>
					<SectionHeader icon={<IconHeart size={14} />} title="Our approach: your practice at the heart" color="pink" />
					<Card withBorder radius="md" p="sm">
						<Group gap={8} wrap="nowrap" align="flex-start">
							<Badge size="sm" radius="sm" color="teal" variant="light" tt="none" style={{ flexShrink: 0 }}>
								Recommended
							</Badge>
							<Text size="sm" c="gray.8">
								Your team and practice, real photos
							</Text>
						</Group>
					</Card>
					<Card withBorder radius="md" p="sm">
						<Group gap={8} wrap="nowrap" align="flex-start">
							<Badge size="sm" radius="sm" color="gray" variant="light" tt="none" style={{ flexShrink: 0 }}>
								Less effective alone
							</Badge>
							<Text size="sm" c="gray.8">
								A brand or offer on its own
							</Text>
						</Group>
					</Card>
				</Stack>

				<Stack gap={8}>
					<SectionHeader icon={<IconChartBar size={14} />} title="What you'll see in your results" color="teal" />
					<List size="sm" spacing={4} c="gray.7">
						{RESULTS.map((r) => (
							<List.Item key={r}>{r}</List.Item>
						))}
					</List>
				</Stack>

				<Stack gap={8}>
					<SectionHeader icon={<IconCamera size={14} />} title="Taking your photos" color="grape" />
					<List size="sm" spacing={4} c="gray.7">
						{PHOTO_TIPS.map((t) => (
							<List.Item key={t}>{t}</List.Item>
						))}
					</List>
				</Stack>

				<GradientDivider />

				<Stack gap={8}>
					<SectionHeader icon={<IconHelpCircle size={14} />} title="Questions" color="indigo" />
					<Accordion variant="separated" radius="md">
						{questions.map(({ q, a }) => (
							<Accordion.Item key={q} value={q}>
								<Accordion.Control>
									<Text size="sm" fw={600}>
										{q}
									</Text>
								</Accordion.Control>
								<Accordion.Panel>
									{typeof a === "string" ? (
										<Text size="sm" c="gray.7">
											{a}
										</Text>
									) : (
										a
									)}
								</Accordion.Panel>
							</Accordion.Item>
						))}
					</Accordion>
				</Stack>

				<Button radius={10} color="blue.5" onClick={onClose} fullWidth={isMobile} style={{ alignSelf: "flex-end" }}>
					{backLabel}
				</Button>
			</Stack>
		</Drawer>
	);
}

export default function PaidSocialGuide(props: PaidSocialGuideProps) {
	return (
		<PaidSocialBoundary onError={props.onClose} resetKey={props.opened}>
			<Guide {...props} />
		</PaidSocialBoundary>
	);
}

export { PaidSocialGuide };
