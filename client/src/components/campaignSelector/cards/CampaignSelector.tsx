import {
	Grid,
	Group,
	LoadingOverlay,
	Stack,
	Text,
	TextInput,
	Title,
	Center,
	ThemeIcon,
	Flex,
	Card,
	useMatches,
} from "@mantine/core";
import { IconSearch } from "@tabler/icons-react";
import CampaignCard from "./CampaignCard";
import cl from "./campaignSelector.module.scss";
import { UserTabModes } from "@/models/general.models";
import AppContext from "@/shared/AppContext";
import { useContext, useEffect, useMemo, useRef, useState } from "react";
import Bespoke from "../../campaignsSetup/bespoke/Bespoke";
import { useDebouncedValue } from "@mantine/hooks";
import StyledButton from "@/components/styledButton/StyledButton";
import { usePractice } from "@/shared/PracticeProvider";
import Event from "@/components/campaignsSetup/event/Event";
import PaidSocialButton from "@/paidSocial/components/PaidSocialButton";
import { filterCampaignsByQuery } from "@/shared/shared.utilities";
import { useIsMobile } from "@/shared/shared.hooks";

const CampaignSelectorCards = () => {
	const {
		state: {
			filters,
			allCampaigns: { data: filteredAppCampaigns, loading },
		},
	} = useContext(AppContext);
	const { unitedView, activePracticeId } = usePractice();
	const isMobile = useIsMobile();
	const spanCol = useMatches({
		base: 12,
		md: 6,
		lg: 4,
	});

	const isSelections = filters.userSelectedTab === UserTabModes.Selected;

	// Local search (applied on top of app-level filtering)
	const [query, setQuery] = useState("");
	const [debounced] = useDebouncedValue(query, 200);

	// Safe default for campaigns array
	const campaigns = filteredAppCampaigns ?? [];

	// Apply local search across: name, description, practice name, category, objectives, topics, status
	const viewCampaigns = useMemo(() => {
		return filterCampaignsByQuery(campaigns, debounced);
	}, [campaigns, debounced]);

	const handleClearSearch = () => setQuery("");

	// Each card holds its own drawer and add pop-ups. The cards used to be taken
	// away for the whole of every re-fetch, which threw away whatever was open
	// and filled in (a dropped connection coming back is enough to re-fetch).
	// They now stay in place under the loading overlay, and are rebuilt from
	// scratch only when a re-fetch comes back with a different list: the fresh
	// start they have always had after an add, an edit or a removal.
	const [listVersion, setListVersion] = useState(0);
	const [wasLoading, setWasLoading] = useState(loading);
	const [listAtFetchStart, setListAtFetchStart] = useState(filteredAppCampaigns);
	if (loading !== wasLoading) {
		setWasLoading(loading);
		if (loading) setListAtFetchStart(filteredAppCampaigns);
		else if (filteredAppCampaigns !== listAtFetchStart) setListVersion((v) => v + 1);
	}

	// A card also belongs to one practice (or to United View): a catalogue
	// campaign has the same id in every practice, and a half-finished add must
	// never carry over from one practice to the next.
	const practiceKey = unitedView ? "united" : (activePracticeId ?? "none");

	// A rebuilt list, or another practice's list, starts from the top again, as
	// it did when the cards were taken away for the length of the fetch.
	const scrollBoxRef = useRef<HTMLDivElement>(null);
	useEffect(() => {
		if (scrollBoxRef.current) scrollBoxRef.current.scrollTop = 0;
	}, [listVersion, practiceKey]);

	return (
		<Stack gap={20} className={cl["campaign-selector"]} ref={scrollBoxRef}>
			<Stack gap={10}>
				<Flex justify={"space-between"} align={"center"} wrap="wrap" gap={10}>
					<Stack gap={5}>
						<Title order={isMobile ? 5 : 3}>
							{isSelections
								? "Your Practice Campaigns"
								: "Select Marketing Campaigns"}
						</Title>
						{!isMobile && (
							<Text size="sm" c={"gray.8"}>
								{isSelections
									? "Manage your selected campaigns and track their progress"
									: "Browse and add campaigns to this practice plan"}
							</Text>
						)}
					</Stack>
					{!unitedView && !isMobile && (
						<Group gap={10}>
							<Bespoke />
							<Event />
							<PaidSocialButton />
						</Group>
					)}
				</Flex>
				{!unitedView && isMobile && (
					<Group gap={8} wrap="wrap">
						<Bespoke />
						<Event />
						<PaidSocialButton />
					</Group>
				)}
			</Stack>

			<TextInput
				radius={10}
				size="sm"
				fz={"sm"}
				placeholder={
					isSelections
						? "Search your campaigns..."
						: "Search campaigns"
				}
				leftSection={<IconSearch size={18} />}
				value={query}
				onChange={(e) => setQuery(e.currentTarget.value)}
			/>

			<Group align="center" justify="space-between">
				<Text size="sm" c="gray.8">
					Showing{" "}
					<Text fw={700} c="blue.3" span>
						{viewCampaigns.length}
					</Text>{" "}
					campaigns
				</Text>
			</Group>

			<Grid gutter={22} mih={isMobile ? 100 : 200} pos={"relative"} aria-busy={loading}>
				{/* Above the cards, below drawers and pop-ups (Mantine's modal layer
				    is 200): a card's open drawer or pop-up now stays up through a
				    re-fetch, and this must not paint over it. */}
				<LoadingOverlay
					visible={loading}
					zIndex={150}
					overlayProps={{ radius: "sm", blur: 2 }}
					color="blue.3"
				/>

				{/* Empty state */}
				{!loading && viewCampaigns.length === 0 && (
					<Grid.Col span={12}>
						<Center
							mih={isMobile ? 120 : 220}
							style={{ textAlign: "center" }}
							mb={isMobile ? 20 : 50}
						>
							<Stack gap={18} align="center">
								<ThemeIcon
									size={75}
									radius={100}
									variant="light"
								>
									<IconSearch size={30} />
								</ThemeIcon>
								<Title order={4}>No campaigns found</Title>
								<Text size="sm" c="gray.7">
									No campaigns match your current filters or
									search query.
								</Text>
								<StyledButton
									variant="default"
									onClick={handleClearSearch}
								>
									Clear Search & Filters
								</StyledButton>
							</Stack>
						</Center>
					</Grid.Col>
				)}

				{/* Results: kept mounted while the list re-fetches (see listVersion). */}
				{viewCampaigns.length > 0 && (
					<>
						{viewCampaigns.map((c: any) => (
							<Grid.Col
								span={spanCol}
								key={`${practiceKey}:${listVersion}:${c.selection_id ?? c.id}`}
								// Under the overlay the old cards are out of reach of the
								// keyboard and screen readers too, as they are of the mouse.
								// (An open drawer or pop-up lives outside this element.)
								{...((loading ? { inert: "" } : {}) as object)}
							>
								<CampaignCard {...c} />
							</Grid.Col>
						))}
					</>
				)}

				<Grid.Col span={12}>
					<Card>
						<Stack align="center">
							<Text c={"gray.6"} ta="center" size={isMobile ? "sm" : undefined}>
								Can't find what you need? Create a custom
								campaign or event.
							</Text>

							<Group gap={10} wrap="wrap" justify="center">
								<Bespoke buttonText="Add bespoke campaign" />
								<Event buttonText="Create event" />
								<PaidSocialButton buttonText="Add paid social" />
							</Group>
						</Stack>
					</Card>
				</Grid.Col>
			</Grid>
		</Stack>
	);
};

export default CampaignSelectorCards;
