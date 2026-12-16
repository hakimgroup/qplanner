import {
	Card,
	Stack,
	Group,
	Text,
	SimpleGrid,
	Checkbox,
	Badge,
	ActionIcon,
	TextInput,
	Select,
	useMantineTheme,
} from "@mantine/core";
import { IconMinus, IconPlus } from "@tabler/icons-react";
import { useRef } from "react";
import { AssetItem, AssetOption, Assets } from "@/models/general.models";
import { formatGBP } from "@/shared/shared.utilities";
import { stripOldPaidSocialLine } from "@/paidSocial/paidSocial.logic";

export type EditableAsset = AssetItem & {
	chosenOptionLabel?: string | null;
	priceNum?: number | null;
};

export type AssetsState = {
	printedAssets: EditableAsset[];
	digitalAssets: EditableAsset[];
	externalPlacements: EditableAsset[];
};

const normalisePrice = (p: number | string | null | undefined): number | null => {
	if (p === null || p === undefined) return null;
	if (typeof p === "number") return isNaN(p) ? null : p;
	const num = Number(p);
	return isNaN(num) ? null : num;
};

const initBucket = (
	list: AssetItem[] | undefined,
	isExternal = false,
): EditableAsset[] =>
	(list ?? []).map((a) => ({
		...a,
		quantity: isExternal
			? a.quantity && a.quantity > 0
				? a.quantity
				: 1
			: a.quantity && a.quantity > 0
				? a.quantity
				: 0,
		chosenOptionLabel: null,
		priceNum: normalisePrice(a.price),
	}));

export function initAssetsState(baseAssets: Assets | undefined): AssetsState {
	return {
		printedAssets: initBucket(baseAssets?.printedAssets, false),
		digitalAssets: initBucket(baseAssets?.digitalAssets, false),
		externalPlacements: initBucket(baseAssets?.externalPlacements, true),
	};
}

// For catalog flows: keep only assets the admin curated for this campaign.
// The catalog template stores the curation marker as `userSelected: true` on
// each item (the admin's "include this in the practice's choices" flag).
// If no items are flagged in any bucket, fall back to the full set so
// practices aren't presented with an empty picker.
// `hidePaidSocialLine` (paid social switched on) drops the old "Paid Social
// Media" line FIRST, so the full-set fallback below cannot bring it back.
export function filterToAdminCuratedAssets(
	assets: Assets | undefined,
	opts?: { hidePaidSocialLine?: boolean },
): Assets | undefined {
	if (!assets) return assets;
	const baseAssets = opts?.hidePaidSocialLine
		? stripOldPaidSocialLine(assets)
		: assets;

	const curate = (list: AssetItem[] | undefined): AssetItem[] =>
		(list ?? []).filter((a) => a.userSelected === true);

	const printed = curate(baseAssets.printedAssets);
	const digital = curate(baseAssets.digitalAssets);
	const external = curate(baseAssets.externalPlacements);

	const anyCurated =
		printed.length > 0 || digital.length > 0 || external.length > 0;
	if (!anyCurated) return baseAssets;

	return {
		...baseAssets,
		printedAssets: printed,
		digitalAssets: digital,
		externalPlacements: external,
	};
}

// Mark every non-card item as userSelected with qty 1 — used for bespoke flow
// where the practice has already explicitly checked the assets they want.
export function initAssetsStatePreselected(
	baseAssets: Assets | undefined,
): AssetsState {
	const preselect = (list: EditableAsset[]): EditableAsset[] =>
		list.map((a) => {
			if (a.type === "card") return a;
			const qty = a.quantity && a.quantity > 0 ? a.quantity : 1;
			return { ...a, userSelected: true, quantity: qty };
		});

	const base = initAssetsState(baseAssets);
	return {
		printedAssets: preselect(base.printedAssets),
		digitalAssets: preselect(base.digitalAssets),
		externalPlacements: preselect(base.externalPlacements),
	};
}

export function hasAnySelectedAsset(state: AssetsState): boolean {
	const all = [
		...state.printedAssets,
		...state.digitalAssets,
		...state.externalPlacements,
	];
	return all.some((a) => a.userSelected && (a.quantity ?? 0) > 0);
}

export function calcEstimatedTotal(state: AssetsState): number {
	function lineCost(a: EditableAsset): number {
		if (!a.userSelected) return 0;
		const qty = a.quantity && a.quantity > 0 ? a.quantity : 0;

		if (a.type === "free" && a.price === null) return 0;

		if (a.type === "card") {
			if (a.options && a.options.length > 0) {
				const picked =
					(a.chosenOptionLabel &&
						a.options.find((o) => o.label === a.chosenOptionLabel)) ||
					null;
				if (picked && picked.value != null && !isNaN(picked.value)) {
					return picked.value * qty;
				}
				const sorted = [...a.options].sort(
					(x, y) => (x.value ?? 0) - (y.value ?? 0),
				);
				const cheapest = sorted[0];
				if (cheapest && cheapest.value != null && !isNaN(cheapest.value)) {
					return cheapest.value * qty;
				}
			}
			return 0;
		}

		if (a.priceNum != null) return a.priceNum * qty;
		return 0;
	}

	const all = [
		...state.printedAssets,
		...state.digitalAssets,
		...state.externalPlacements,
	];
	return all.reduce((sum, a) => sum + lineCost(a), 0);
}

export function buildFinalAssets(
	state: AssetsState,
	creativeAnswer?: string | null,
) {
	function mapBucket(list: EditableAsset[]) {
		return list
			.filter((a) => (a.quantity ?? 0) > 0)
			.map((a) => {
				const chosenOpt =
					a.chosenOptionLabel &&
					a.options?.find((o) => o.label === a.chosenOptionLabel);

				return {
					name: a.name,
					type: a.type,
					price: a.priceNum ?? null,
					suffix: a.suffix,
					quantity: a.quantity ?? 0,
					userSelected: a.userSelected,
					chosenOptionLabel: a.chosenOptionLabel ?? null,
					chosenOptionValue:
						chosenOpt && chosenOpt.value != null && !isNaN(chosenOpt.value)
							? chosenOpt.value
							: null,
					options: a.options ?? [],
					note: a.note ?? null,
				};
			});
	}

	const trimmed = creativeAnswer?.trim();
	return {
		printedAssets: mapBucket(state.printedAssets),
		digitalAssets: mapBucket(state.digitalAssets),
		externalPlacements: mapBucket(state.externalPlacements),
		creative_answer: trimmed ? trimmed : null,
	};
}

function describeAssetPrice(a: EditableAsset): string {
	if (a.type === "card") {
		if (a.chosenOptionLabel && a.options && a.options.length > 0) {
			const picked = a.options.find((o) => o.label === a.chosenOptionLabel);
			if (picked && picked.value != null && !isNaN(picked.value)) {
				return `${formatGBP(picked.value)} (${picked.label})`;
			}
		}
		if (a.options && a.options.length > 0) {
			const sorted = [...a.options].sort(
				(x, y) => (x.value ?? 0) - (y.value ?? 0),
			);
			const cheapest = sorted[0];
			if (cheapest) {
				return cheapest.label
					? `From ${formatGBP(cheapest.value)} (${cheapest.label})`
					: `From ${formatGBP(cheapest.value)}`;
			}
		}
		return "£—";
	}

	if (a.type === "free" && a.price === null) return "Free";

	if (a.priceNum != null) {
		return a.suffix
			? `${formatGBP(a.priceNum)} ${a.suffix}`
			: `${formatGBP(a.priceNum)} each`;
	}
	// Admin sometimes enters human-readable strings like "from £15" or "POA"
	// in the price field. Show that as-is rather than the empty "£—" placeholder.
	if (typeof a.price === "string" && a.price.trim().length > 0) {
		return a.price.trim();
	}
	return "£—";
}

type Props = {
	value: AssetsState;
	onChange: (next: AssetsState) => void;
	showExternal?: boolean;
};

type Bucket = keyof AssetsState;

const assetKey = (bucket: Bucket, name: string) => `${bucket}-${name}`;

const isSelected = (asset: EditableAsset) =>
	!!asset.userSelected && (asset.quantity ?? 0) > 0;

export default function AssetsPicker({
	value,
	onChange,
	showExternal = false,
}: Props) {
	const T = useMantineTheme();

	// The assets someone has taken back to 0 in this picker (with −, or by
	// unticking "Remove this asset"). Such a card keeps the room of its tick box
	// (see renderAssetCard), so it does not get shorter under the pointer. It is
	// noted at the moment of the click, not worked out from `value`: the pop-up
	// that owns the picker can show the choices of its previous opening for one
	// frame before it starts afresh, and those must not leave empty room behind.
	const takenBackToZero = useRef<Set<string>>(new Set());
	const noteTakenBackToZero = (bucket: Bucket, name: string) => {
		const asset = value[bucket]?.find((it) => it.name === name);
		if (asset && isSelected(asset)) {
			takenBackToZero.current.add(assetKey(bucket, name));
		}
	};

	function toggleAssetSelected(bucket: Bucket, name: string, checked: boolean) {
		if (!checked) noteTakenBackToZero(bucket, name);
		onChange({
			...value,
			[bucket]: value[bucket].map((it) => {
				if (it.name !== name) return it;
				const baseMin = it.type === "external" ? 1 : 0;
				const nextQty =
					checked && (!it.quantity || it.quantity < baseMin)
						? 1
						: it.quantity ?? 0;

				return {
					...it,
					userSelected: checked,
					quantity: checked ? nextQty : 0,
				};
			}),
		});
	}

	function decQty(bucket: Bucket, name: string) {
		const current = value[bucket]?.find((it) => it.name === name);
		if ((current?.quantity ?? 0) <= 1) noteTakenBackToZero(bucket, name);
		onChange({
			...value,
			[bucket]: value[bucket].map((it) => {
				if (it.name !== name) return it;
				const cur = it.quantity ?? 0;
				let next = cur - 1;
				if (next < 0) next = 0;

				if (it.type === "card" && next === 0) {
					return {
						...it,
						quantity: 0,
						userSelected: false,
						chosenOptionLabel: null,
					};
				}
				if (next === 0) {
					return { ...it, quantity: next, userSelected: false };
				}
				return { ...it, quantity: next, userSelected: next > 0 };
			}),
		});
	}

	function incQty(bucket: Bucket, name: string) {
		onChange({
			...value,
			[bucket]: value[bucket].map((it) => {
				if (it.name !== name) return it;
				const cur = it.quantity ?? 0;
				const next = cur + 1;
				return { ...it, quantity: next, userSelected: next > 0 };
			}),
		});
	}

	function chooseOption(bucket: Bucket, name: string, label: string) {
		onChange({
			...value,
			[bucket]: value[bucket].map((it) => {
				if (it.name !== name) return it;
				const nextQty =
					it.quantity && it.quantity > 0 ? it.quantity : 1;
				return {
					...it,
					chosenOptionLabel: label,
					quantity: nextQty,
					userSelected: true,
				};
			}),
		});
	}

	// The three helpers below are called as plain functions, not mounted as
	// components. Defined in here they are new functions on every render, so as
	// components React would throw away and rebuild every asset card on each
	// click, which lost keyboard focus and made a long pop-up jump its scroll.
	const renderQuantityRow = (bucket: Bucket, asset: EditableAsset) => {
		const disableQtyForCard =
			asset.type === "card" && !asset.chosenOptionLabel;

		return (
			<Group justify="space-between" align="center" mt={6}>
				<Text size="sm" c="gray.7" fw={500}>
					{asset.name === "Paid Social Media" ? "No. Of Days:" : "Quantity:"}
				</Text>
				<Group gap={8} align="center">
					<ActionIcon
						variant="subtle"
						aria-label="decrease"
						disabled={disableQtyForCard}
						onClick={() => {
							if (disableQtyForCard) return;
							decQty(bucket, asset.name);
						}}
					>
						<IconMinus size={16} />
					</ActionIcon>
					<TextInput
						value={String(asset.quantity ?? 0)}
						onChange={() => {}}
						readOnly
						w={46}
						ta="center"
						styles={{ input: { textAlign: "center" } }}
					/>
					<ActionIcon
						variant="subtle"
						aria-label="increase"
						disabled={disableQtyForCard}
						onClick={() => {
							if (disableQtyForCard) return;
							incQty(bucket, asset.name);
						}}
					>
						<IconPlus size={16} />
					</ActionIcon>
				</Group>
			</Group>
		);
	};

	const renderAssetCard = (bucket: Bucket, asset: EditableAsset) => {
		const selected = isSelected(asset);
		// Taken back to 0 in this picker: the tick box below stays in the
		// layout, hidden, so the card keeps its height.
		const keepTickRoom =
			!selected && takenBackToZero.current.has(assetKey(bucket, asset.name));

		return (
			<Card
				key={assetKey(bucket, asset.name)}
				withBorder
				radius="md"
				px="md"
				py="sm"
				style={{
					borderColor: selected ? T.colors.blue[2] : T.colors.blue[0],
					background: selected ? "rgba(107,123,255,0.06)" : "white",
				}}
			>
				<Stack gap={8}>
					<Group justify="space-between" align="flex-start">
						<Stack gap={2} style={{ flex: 1 }}>
							<Text fw={600} size="sm">
								{asset.name}
							</Text>
							<Text size="sm" fw={600} c="blue.5" style={{ lineHeight: 1.3 }}>
								{describeAssetPrice(asset)}
							</Text>
						</Stack>
						{/* Always rendered, visible only when selected: its width stays
						    reserved, so a long name wraps the same way before and after
						    and the + and − buttons do not move on the first press. */}
						<Badge
							variant="light"
							color="indigo"
							aria-hidden={!selected}
							style={{ visibility: selected ? "visible" : "hidden" }}
						>
							Selected
						</Badge>
					</Group>

					{asset.type === "card" &&
						asset.options &&
						asset.options.length > 0 && (
							<Select
								label={
									<Text size="xs" fw={500} c="gray.8">
										Choose an option
									</Text>
								}
								size="xs"
								radius="md"
								// null, not "": it is what makes the Select clear its text
								// when the option is taken away again (quantity back to 0).
								value={asset.chosenOptionLabel ?? null}
								placeholder="Select an option"
								data={asset.options.map((opt: AssetOption) => ({
									value: opt.label,
									label: `${opt.label} — ${formatGBP(opt.value)}`,
								}))}
								onChange={(val) => {
									if (val) chooseOption(bucket, asset.name, val);
								}}
							/>
						)}

					{renderQuantityRow(bucket, asset)}

					{/* Under the quantity row, not above it: it only appears once the
					    asset is selected, and above the row it pushed the + and −
					    buttons away from under the pointer on the first press.
					    Once it has appeared it keeps its room: taking the asset back
					    to 0 hides it instead of removing it, because a card that got
					    shorter moved everything under the pointer when the pop-up
					    was scrolled to its end. Hidden this way it cannot be
					    clicked, tabbed to, or read out. */}
					{(selected || keepTickRoom) && (
						<Checkbox
							size="xs"
							radius="xl"
							color="blue.3"
							style={selected ? undefined : { visibility: "hidden" }}
							checked={!!asset.userSelected}
							label={
								<Text size="xs">
									{asset.userSelected
										? asset.type === "external"
											? "Remove this placement"
											: "Remove this asset"
										: asset.type === "external"
											? "Book this placement"
											: "Include this asset"}
								</Text>
							}
							onChange={(e) =>
								toggleAssetSelected(bucket, asset.name, e.currentTarget.checked)
							}
						/>
					)}

					{asset?.note && (
						<Text size="xs" fw={600} c="teal.9">
							{asset.note}
						</Text>
					)}
				</Stack>
			</Card>
		);
	};

	const renderAssetSection = (
		title: string,
		bucket: Bucket,
		list: EditableAsset[],
	) => (
		<Stack gap={8}>
			<Text fw={700} size="sm">
				{title}
			</Text>
			{list.length === 0 ? (
				<Text size="xs" c="gray.6">
					None requested
				</Text>
			) : (
				<SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
					{list.map((asset) => renderAssetCard(bucket, asset))}
				</SimpleGrid>
			)}
		</Stack>
	);

	return (
		<Stack gap={20}>
			{renderAssetSection("Printed Assets", "printedAssets", value.printedAssets)}
			{renderAssetSection("Digital Assets", "digitalAssets", value.digitalAssets)}
			{showExternal &&
				renderAssetSection(
					"Additional Placements",
					"externalPlacements",
					value.externalPlacements,
				)}
		</Stack>
	);
}
