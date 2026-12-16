import {
	Body,
	Button,
	Container,
	Head,
	Heading,
	Html,
	Img,
	Link,
	Preview,
	Section,
	Text,
	Tailwind,
	Hr,
} from "@react-email/components";
import { format } from "date-fns";
import * as React from "react";

interface AssetItem {
	name?: string;
	label?: string;
	quantity?: number;
}

interface BriefFile {
	name?: string;
	url?: string;
}

interface DateSlot {
	date?: string;
	start?: string;
	end?: string;
}

// The brief is jsonb from the notification payload; nothing in it can be
// trusted to have the type the shape below claims. A throw here would stop the
// whole admin email, so every brief value is read through these guards.

/** A plain object (not null, not an array), else null. */
function asRecord(v: unknown): Record<string, unknown> | null {
	return v !== null && typeof v === "object" && !Array.isArray(v)
		? (v as Record<string, unknown>)
		: null;
}

/** Strings as they are, finite numbers as digits, anything else "". */
function asText(v: unknown): string {
	if (typeof v === "string") return v;
	if (typeof v === "number" && Number.isFinite(v)) return String(v);
	return "";
}

/** The value when it is an array, else []. */
function asList(v: unknown): unknown[] {
	return Array.isArray(v) ? v : [];
}

/** File entries with a link; anything else is skipped. */
function readFiles(v: unknown): { name: string; url: string }[] {
	const files: { name: string; url: string }[] = [];
	for (const raw of asList(v)) {
		const f = asRecord(raw);
		const url = asText(f?.url);
		if (!url) continue;
		files.push({ name: asText(f?.name) || url, url });
	}
	return files;
}

/** Date slots that are objects with at least one readable part. */
function readSlots(v: unknown): { date: string; start: string; end: string }[] {
	const slots: { date: string; start: string; end: string }[] = [];
	for (const raw of asList(v)) {
		const s = asRecord(raw);
		if (!s) continue;
		const slot = { date: asText(s.date), start: asText(s.start), end: asText(s.end) };
		if (slot.date || slot.start || slot.end) slots.push(slot);
	}
	return slots;
}

/** A flow value for display: primitives through String(); objects and arrays dropped. */
function flowValue(v: unknown): string {
	if (typeof v === "string") return v.trim();
	if (typeof v === "number") return Number.isFinite(v) ? String(v) : "";
	if (typeof v === "boolean") return String(v);
	return "";
}

/** `brief.flow.sections` with at least one readable item (generic; paid social writes them). */
function readFlowSections(
	flow: Record<string, unknown> | null,
): { title: string; items: { label: string; value: string }[] }[] {
	const sections: { title: string; items: { label: string; value: string }[] }[] = [];
	for (const raw of asList(flow?.sections)) {
		const section = asRecord(raw);
		if (!section) continue;
		const items: { label: string; value: string }[] = [];
		for (const rawItem of asList(section.items)) {
			const item = asRecord(rawItem);
			if (!item) continue;
			const value = flowValue(item.value);
			if (value) items.push({ label: flowValue(item.label), value });
		}
		if (items.length > 0) sections.push({ title: flowValue(section.title), items });
	}
	return sections;
}

/** "MMM d" style date, or the raw text when it is not a date (never throws). */
function safeFormat(value: unknown, pattern: string): string {
	const text = asText(value);
	const d = new Date(text);
	return text && !Number.isNaN(d.getTime()) ? format(d, pattern) : text;
}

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

interface BespokeBriefShape {
	// Bespoke campaign fields
	purpose?: string;
	audience_notes?: string;
	offers_cta?: string;
	look_and_feel?: string;
	what_to_avoid?: string;
	other_deliverable?: string;
	content_files?: BriefFile[];
	imagery_files?: BriefFile[];
	example_files?: BriefFile[];
	// Event fields
	theme?: string;
	brands?: string;
	discounts?: string;
	on_the_day?: string;
	pr?: boolean;
	date_slots?: DateSlot[];
	// Generic journey data (e.g. paid social); only `label` and `sections` are read here.
	flow?: unknown;
}

interface AssetsSubmittedEmailProps {
	practiceName: string;
	practiceId: string;
	campaignName: string;
	campaignCategory: string;
	fromDate: string;
	toDate: string;
	chosenCreative?: string | null;
	assets?: {
		digitalAssets?: AssetItem[];
		printedAssets?: AssetItem[];
		externalPlacements?: AssetItem[];
	};
	note?: string | null;
	brief?: BespokeBriefShape | null;
	appUrl: string;
	selectionId: string;
}

export const AssetsSubmittedEmail = ({
	practiceName,
	practiceId,
	campaignName,
	campaignCategory,
	fromDate,
	toDate,
	chosenCreative,
	assets,
	note,
	brief,
	appUrl,
	selectionId,
}: AssetsSubmittedEmailProps) => {
	const reviewUrl = `${appUrl}/notifications-center`;

	const b = asRecord(brief);
	const briefNarrative: [string, string][] = b
		? [
				["Purpose", asText(b.purpose)],
				["About the audience", asText(b.audience_notes)],
				["Offers, promotions & CTA", asText(b.offers_cta)],
				["Look & feel", asText(b.look_and_feel)],
				["What to avoid", asText(b.what_to_avoid)],
				["Theme", asText(b.theme)],
				["Brands", asText(b.brands)],
				["Exclusive discounts", asText(b.discounts)],
				["On the day", asText(b.on_the_day)],
				["Other deliverable", asText(b.other_deliverable)],
				["PR", b.pr === true ? "Yes" : b.pr === false ? "No" : ""],
			]
		: [];
	const dateSlots = readSlots(b?.date_slots);
	const briefFileGroups: [string, BriefFile[]][] = b
		? [
				["Content", readFiles(b.content_files)],
				["Imagery", readFiles(b.imagery_files)],
				["Design examples & references", readFiles(b.example_files)],
			]
		: [];
	const flow = asRecord(b?.flow);
	const flowSections = readFlowSections(flow);
	const flowLabel = flowValue(flow?.label);
	const hasBrief =
		briefNarrative.some(([, v]) => v.trim()) ||
		briefFileGroups.some(([, f]) => f.length > 0) ||
		dateSlots.length > 0 ||
		flowSections.length > 0;
	const briefTitle =
		flowSections.length > 0 && flowLabel ? `${flowLabel} brief` : "Campaign Brief";

	// Count assets with quantities
	const digitalWithQty = asList(assets?.digitalAssets).filter((a: any) => a?.quantity && a.quantity > 0) as AssetItem[];
	const printedWithQty = asList(assets?.printedAssets).filter((a: any) => a?.quantity && a.quantity > 0) as AssetItem[];
	const externalWithQty = asList(assets?.externalPlacements).filter((a: any) => a?.quantity && a.quantity > 0) as AssetItem[];
	const totalAssets = digitalWithQty.length + printedWithQty.length + externalWithQty.length;

	return (
		<Html>
			<Head />
			<Preview>
				{practiceName} submitted choices for {campaignName}
			</Preview>
			<Tailwind
				config={{
					theme: {
						extend: {
							colors: {
								brand: "#7b2eda",
								offwhite: "#faf8fd",
								brandRed: "#f01879",
								blue: "#1e90ff",
							},
							spacing: {
								0: "0px",
								20: "20px",
								45: "45px",
							},
						},
					},
				} as any}
			>
				<Body className="bg-offwhite text-base font-sans">
					<Section style={logoContainer}>
						<div style={logoBox}>
							<Img
								src="https://i.postimg.cc/0Q5wP963/hg-icon-white-rgb.png"
								alt="HG"
								width="36"
								height="36"
								style={logoImg}
							/>
						</div>
					</Section>
					<Container className="bg-white p-45">
						<Section style={badgeContainer}>
							<span style={badge}>Submission Received</span>
						</Section>

						<Heading className="text-center my-0 leading-8">
							Practice Submitted Choices
						</Heading>

						<Section>
							<Text className="text-base">
								<Link className="text-brand font-bold">{practiceName}</Link> has
								submitted their creative selection and asset choices for the following campaign:
							</Text>
						</Section>

						<Section style={campaignBox}>
							<Text style={campaignName_style}>{campaignName}</Text>
							<Text style={categoryBadge}>{campaignCategory}</Text>
							<Text style={dateRange}>
								{safeFormat(fromDate, "MMM d")} - {safeFormat(toDate, "MMM d, yyyy")}
							</Text>
						</Section>

						{chosenCreative && (
							<Section style={selectionBox}>
								<Text style={selectionLabel}>Selected Creative</Text>
								<Text style={selectionValue}>{chosenCreative}</Text>
							</Section>
						)}

						{hasBrief && (
							<Section style={selectionBox}>
								<Text style={sectionTitle}>{briefTitle}</Text>

								{flowSections.map((section, si) => (
									<React.Fragment key={`fs-${si}`}>
										{section.title && (
											<Text style={assetCategoryLabel}>{section.title}</Text>
										)}
										<ul style={assetList}>
											{section.items.map((item, ii) => (
												<li key={`fs-${si}-${ii}`} style={assetItem}>
													{item.label ? <strong>{item.label}: </strong> : null}
													{item.value}
												</li>
											))}
										</ul>
									</React.Fragment>
								))}

								{dateSlots.length > 0 && (
									<>
										<Text style={assetCategoryLabel}>Dates &amp; times</Text>
										<ul style={assetList}>
											{dateSlots.map((s, i) => (
												<li key={`ds-${i}`} style={assetItem}>
													{s.date}
													{s.start || s.end
														? ` — ${to12Hour(s.start)}${s.end ? ` to ${to12Hour(s.end)}` : ""}`
														: ""}
												</li>
											))}
										</ul>
									</>
								)}

								{briefNarrative
									.filter(([, v]) => v.trim())
									.map(([label, v]) => (
										<React.Fragment key={label}>
											<Text style={assetCategoryLabel}>{label}</Text>
											<Text style={noteText}>{v}</Text>
										</React.Fragment>
									))}

								{briefFileGroups
									.filter(([, files]) => files.length > 0)
									.map(([label, files]) => (
										<React.Fragment key={label}>
											<Text style={assetCategoryLabel}>{label}</Text>
											<ul style={assetList}>
												{files.map((f, i) => (
													<li key={`bf-${i}`} style={assetItem}>
														<Link href={f.url}>
															{f.name || f.url}
														</Link>
													</li>
												))}
											</ul>
										</React.Fragment>
									))}
							</Section>
						)}

						{totalAssets > 0 && (
							<Section>
								<Text style={sectionTitle}>Asset Selections</Text>

								{digitalWithQty.length > 0 && (
									<>
										<Text style={assetCategoryLabel}>Digital Assets</Text>
										<ul style={assetList}>
											{digitalWithQty.map((asset, i) => (
												<li key={`d-${i}`} style={assetItem}>
													{asset.name || asset.label}: <strong>{asset.quantity}</strong>
												</li>
											))}
										</ul>
									</>
								)}

								{printedWithQty.length > 0 && (
									<>
										<Text style={assetCategoryLabel}>Printed Assets</Text>
										<ul style={assetList}>
											{printedWithQty.map((asset, i) => (
												<li key={`p-${i}`} style={assetItem}>
													{asset.name || asset.label}: <strong>{asset.quantity}</strong>
												</li>
											))}
										</ul>
									</>
								)}

								{externalWithQty.length > 0 && (
									<>
										<Text style={assetCategoryLabel}>External Placements</Text>
										<ul style={assetList}>
											{externalWithQty.map((asset, i) => (
												<li key={`e-${i}`} style={assetItem}>
													{asset.name || asset.label}: <strong>{asset.quantity}</strong>
												</li>
											))}
										</ul>
									</>
								)}
							</Section>
						)}

						{note && (
							<Section style={noteBox}>
								<Text style={noteLabel}>Note from practice:</Text>
								<Text style={noteText}>{note}</Text>
							</Section>
						)}

						<Section className="text-center">
							<Button
								href={reviewUrl}
								className="bg-brand text-white rounded-md py-3 px-[18px] mt-20"
							>
								Review Submission
							</Button>
						</Section>

						<Hr style={hr} />

						<Section>
							<Text style={paragraph}>
								Please review the submission and proceed with the next steps in the workflow.
							</Text>
						</Section>
					</Container>

					<Container className="mt-20">
						<Text className="text-center text-gray-400 mb-45">
							Unit 317, India Mill Business Centre, Bolton Rd, Darwen BB3 1AE
						</Text>
					</Container>
				</Body>
			</Tailwind>
		</Html>
	);
};

export default AssetsSubmittedEmail;

const logoContainer = {
	textAlign: "center" as const,
	padding: "40px 0 20px 0",
};

const logoBox = {
	display: "inline-block",
	borderRadius: "10px",
	background: "linear-gradient(130deg, rgba(114, 100, 233, 1) 11%, rgba(214, 76, 168, 1) 85%)",
	backgroundColor: "#7264e9",
	textAlign: "center" as const,
	padding: "14px",
};

const logoImg = {
	display: "block",
	margin: "0 auto",
};

const badgeContainer = {
	textAlign: "center" as const,
	marginBottom: "16px",
};

const badge = {
	display: "inline-block",
	backgroundColor: "#e6f3ff",
	color: "#1e90ff",
	padding: "6px 12px",
	borderRadius: "16px",
	fontSize: "12px",
	fontWeight: "600" as const,
	textTransform: "uppercase" as const,
};

const campaignBox = {
	backgroundColor: "#f7f2fd",
	borderRadius: "8px",
	padding: "20px",
	textAlign: "center" as const,
	margin: "24px 0",
	borderLeft: "4px solid #7b2eda",
};

const campaignName_style = {
	fontSize: "18px",
	fontWeight: "600" as const,
	color: "#333",
	margin: "0 0 8px 0",
};

const categoryBadge = {
	display: "inline-block",
	backgroundColor: "#e5d5f8",
	color: "#7b2eda",
	padding: "4px 10px",
	borderRadius: "12px",
	fontSize: "12px",
	fontWeight: "500" as const,
	margin: "0 0 8px 0",
};

const dateRange = {
	fontSize: "14px",
	color: "#666",
	margin: "0",
};

const selectionBox = {
	backgroundColor: "#f0fff0",
	border: "1px solid #90ee90",
	borderRadius: "8px",
	padding: "16px",
	margin: "20px 0",
	textAlign: "center" as const,
};

const selectionLabel = {
	fontSize: "12px",
	fontWeight: "600" as const,
	color: "#228b22",
	margin: "0 0 8px 0",
	textTransform: "uppercase" as const,
};

const selectionValue = {
	fontSize: "16px",
	fontWeight: "500" as const,
	color: "#333",
	margin: "0",
};

const sectionTitle = {
	fontSize: "14px",
	fontWeight: "600" as const,
	color: "#333",
	marginBottom: "12px",
	textTransform: "uppercase" as const,
	letterSpacing: "0.5px",
};

const assetCategoryLabel = {
	fontSize: "13px",
	fontWeight: "500" as const,
	color: "#7b2eda",
	margin: "12px 0 4px 0",
};

const assetList = {
	margin: "8px 0 16px 0",
	padding: "0 0 0 20px",
};

const assetItem = {
	fontSize: "14px",
	color: "#484848",
	marginBottom: "4px",
};

const noteBox = {
	backgroundColor: "#faf8fd",
	border: "1px solid #e5d5f8",
	borderRadius: "8px",
	padding: "16px",
	margin: "20px 0",
};

const noteLabel = {
	fontSize: "12px",
	fontWeight: "600" as const,
	color: "#7b2eda",
	margin: "0 0 8px 0",
	textTransform: "uppercase" as const,
};

const noteText = {
	fontSize: "14px",
	color: "#484848",
	margin: "0",
	fontStyle: "italic" as const,
};

const paragraph = {
	fontSize: "14px",
	lineHeight: "1.5",
	color: "#666",
	textAlign: "center" as const,
};

const hr = {
	borderColor: "#e5d5f8",
	margin: "30px 0",
};
