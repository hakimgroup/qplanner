import {
	Box,
	Button,
	Card,
	Grid,
	Stack,
	Text,
	VisuallyHidden,
} from "@mantine/core";
import { IconArrowUpRight } from "@tabler/icons-react";
import type { CSSProperties } from "react";
import cl from "./inspirationBanner.module.scss";

/**
 * Seasonal "inspiration" feature shown above the campaign tabs. It gives one
 * landing page the same weight as the welcome video banner
 * (`videoBanner/LargeVideoBanner`): copy and a button on one side, a large 16:9
 * preview on the other. Always visible (not dismissible); it sits in the slot
 * the dismissible tutorial video banners used to have.
 *
 * To feature a different page, edit FEATURE below. Nothing else needs to change.
 */
const FEATURE = {
	/** Heading of the section. */
	heading: "Here's your Q1 inspiration",
	/** Name of the featured page, as it should read in a sentence. */
	name: "Q1 2027 Focus Toolkit",
	/** One or two sentences that follow the name. */
	description:
		"is here to help you get your practice ready for the new year: your 2027 marketing plan and Planner, the two seasonal Q1 platforms, February half term and the quarter's brand activations.",
	/** In-app landing route (opened in a new tab, as before). */
	href: "/landing/q1-campaigns",
	cta: "Explore the Q1 toolkit",
	/** The preview: the landing page's own hero artwork with its title on top.
	 *  `eyebrow` is a list of phrases joined by a dot; the last one is never split
	 *  across lines, so the date range stays whole on a narrow preview. */
	poster: {
		image: "/landing-assets/uypp-q1/img/q1-gradient.jpg",
		eyebrow: ["Unlock Your Practice Potential", "January to March 2027"],
		titleLines: ["Q1 2027", "Focus Toolkit"],
	},
};

/** Same standout treatment as the planner's other key actions. */
const CTA_GRADIENT = { from: "violet", to: "indigo", deg: 135 };

const NEW_TAB = { target: "_blank", rel: "noopener noreferrer" } as const;

export default function InspirationBanner() {
	return (
		<Card className={cl.banner} radius={10} p={{ base: 18, sm: 25 }} mt={15}>
			{/* Columns follow the banner's own width, not the window's: the filters
			    sidebar takes 300px of the window on desktop. */}
			<Grid
				type="container"
				breakpoints={{
					xs: "360px",
					sm: "480px",
					md: "600px",
					lg: "900px",
					xl: "1100px",
				}}
				gutter={{ base: 18, md: 30 }}
				align="center"
			>
				<Grid.Col span={{ base: 12, md: 6 }} order={{ base: 2, md: 1 }}>
					<Stack gap={10} align="flex-start">
						<Text
							component="h2"
							className={cl.heading}
							m={0}
							fw={700}
							lh={1.2}
							variant="gradient"
							gradient={{ from: "blue.3", to: "red.4", deg: 90 }}
						>
							{FEATURE.heading}
						</Text>

						<Text
							className={cl.copy}
							c="blue.9"
							lh={1.55}
							maw={560}
							style={{ opacity: 0.7 }}
						>
							The{" "}
							<Text span inherit fw={700}>
								{FEATURE.name}
							</Text>{" "}
							{FEATURE.description}
						</Text>

						<Button
							component="a"
							href={FEATURE.href}
							{...NEW_TAB}
							mt={8}
							size="md"
							fw={700}
							variant="gradient"
							gradient={CTA_GRADIENT}
							rightSection={<IconArrowUpRight size={18} stroke={2.5} />}
						>
							{FEATURE.cta}
							<VisuallyHidden> (opens in a new tab)</VisuallyHidden>
						</Button>
					</Stack>
				</Grid.Col>

				<Grid.Col span={{ base: 12, md: 6 }} order={{ base: 1, md: 2 }}>
					<Box className={cl["poster-wrap"]}>
						{/* A second, mouse-only way to the same page. The button is the
						    link for keyboards and screen readers, so this one stays out of
						    the tab order and the accessibility tree (it sits above the copy
						    on a phone, which would otherwise put focus order out of step). */}
						<Box
							component="a"
							href={FEATURE.href}
							{...NEW_TAB}
							className={cl.poster}
							tabIndex={-1}
							aria-hidden="true"
							style={
								{
									"--poster-image": `url("${FEATURE.poster.image}")`,
								} as CSSProperties
							}
						>
							<span className={cl["poster-open"]}>
								<IconArrowUpRight size={22} stroke={2.5} />
							</span>
							<span className={cl["poster-eyebrow"]}>
								{FEATURE.poster.eyebrow.map((phrase, i, all) =>
									i < all.length - 1 ? (
										// The dot stays with the phrase before it; the line may break after it.
										<span key={phrase}>
											{phrase}
											{" · "}
										</span>
									) : (
										<span key={phrase} style={{ whiteSpace: "nowrap" }}>
											{phrase}
										</span>
									),
								)}
							</span>
							<span className={cl["poster-title"]}>
								{FEATURE.poster.titleLines.map((line) => (
									<span key={line} style={{ display: "block" }}>
										{line}
									</span>
								))}
							</span>
						</Box>
					</Box>
				</Grid.Col>
			</Grid>
		</Card>
	);
}
