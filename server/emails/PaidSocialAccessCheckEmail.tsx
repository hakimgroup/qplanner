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
import * as React from "react";
import { format, parseISO } from "date-fns";

// Internal email to whoever checks paid social Meta access (Jad, or the backup).
// "new_check" = one practice has just finished setup; "reminder" = the daily
// digest of practices still waiting. The props are stored as the log payload so
// /preview-email can re-render them, so every field is read defensively.

export interface PaidSocialAccessCheckPractice {
	practiceId: string;
	practiceName: string;
	accessAnswer?: string | null;
	partnerAdded?: boolean | null;
	helpContact?: string | null;
	requestedAt?: string | null;
	waitingWorkingDays?: number | null;
	firstBriefName?: string | null;
}

export interface PaidSocialAccessCheckEmailProps {
	kind: "new_check" | "reminder";
	practices: PaidSocialAccessCheckPractice[];
	// "Aim: within N working days" — omitted when unknown.
	slaWorkingDays?: number | null;
	appUrl: string;
}

const fmtDate = (s?: string | null): string | null => {
	if (!s) return null;
	try {
		return format(parseISO(s), "d MMM yyyy");
	} catch {
		return s;
	}
};

// Same wording as the admin access-check queue. Setup only accepts "no" with
// the partner tick, so a stored "no" always means the practice says it's done.
const answerLabel = (p: PaidSocialAccessCheckPractice): string => {
	if (p.accessAnswer === "yes") return "Listed already";
	if (p.accessAnswer === "no") return "Says it's done";
	if (p.accessAnswer === "not_sure") return "Asked for help";
	return "No answer yet";
};

const plural = (n: number, one: string, many: string) =>
	`${n} ${n === 1 ? one : many}`;

export const PaidSocialAccessCheckEmail = ({
	kind,
	practices,
	slaWorkingDays,
	appUrl,
}: PaidSocialAccessCheckEmailProps) => {
	const list = Array.isArray(practices)
		? practices.filter((p) => p && typeof p === "object")
		: [];
	const isReminder = kind === "reminder";
	const single = !isReminder && list.length > 0 ? list[0] : null;
	const queueUrl = `${appUrl}/admin/paid-social`;
	// psPractice, not practice: PracticeProvider reads ?practice= and would
	// switch the checker's own active practice.
	const practiceUrl = (id?: string | null) =>
		id
			? `${queueUrl}?psPractice=${encodeURIComponent(String(id))}`
			: queueUrl;
	const sla =
		typeof slaWorkingDays === "number" && slaWorkingDays > 0
			? slaWorkingDays
			: null;

	const previewText = isReminder
		? `${plural(list.length, "practice is", "practices are")} still waiting for a Meta access check`
		: `${single?.practiceName ?? "A practice"} needs a Meta access check for paid social`;

	const renderPractice = (p: PaidSocialAccessCheckPractice, i: number) => {
		const requested = fmtDate(p.requestedAt);
		const waiting =
			typeof p.waitingWorkingDays === "number"
				? p.waitingWorkingDays === 0
					? "Today"
					: plural(p.waitingWorkingDays, "working day", "working days")
				: null;

		return (
			<Section key={p.practiceId || i} style={detailsBox}>
				<Text style={detailRow}>
					<span style={detailLabel}>Practice</span>
					<br />
					<strong>{p.practiceName || "Practice"}</strong>
				</Text>
				<Text style={detailRow}>
					<span style={detailLabel}>Their answer</span>
					<br />
					{answerLabel(p)}
				</Text>
				{p.accessAnswer === "not_sure" && p.helpContact ? (
					<Text style={detailRow}>
						<span style={detailLabel}>Get in touch on</span>
						<br />
						{p.helpContact}
					</Text>
				) : null}
				{p.firstBriefName ? (
					<Text style={detailRow}>
						<span style={detailLabel}>First brief</span>
						<br />
						{p.firstBriefName}
					</Text>
				) : null}
				{requested ? (
					<Text style={detailRow}>
						<span style={detailLabel}>Setup finished</span>
						<br />
						{requested}
					</Text>
				) : null}
				{isReminder && waiting ? (
					<Text style={detailRow}>
						<span style={detailLabel}>Waiting</span>
						<br />
						{waiting}
					</Text>
				) : null}
				{isReminder ? (
					<Text style={detailRow}>
						<Link href={practiceUrl(p.practiceId)} style={linkStyle}>
							Open this check in the planner
						</Link>
					</Text>
				) : null}
			</Section>
		);
	};

	return (
		<Html>
			<Head />
			<Preview>{previewText}</Preview>
			<Tailwind
				config={{
					theme: {
						extend: {
							colors: {
								brand: "#7b2eda",
								offwhite: "#faf8fd",
							},
							spacing: { 0: "0px", 20: "20px", 45: "45px" },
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
							<span style={badge}>
								{isReminder ? "Reminder" : "Paid social"}
							</span>
						</Section>

						<Heading className="text-center my-0 leading-8" style={{ color: "#7b2eda" }}>
							{isReminder
								? "Paid social access checks waiting"
								: "New paid social access check"}
						</Heading>

						<Section>
							{isReminder ? (
								<Text style={paragraph}>
									{plural(list.length, "practice is", "practices are")} still
									waiting for their Meta access to be checked. Their paid
									social ads can't go live until it is confirmed.
								</Text>
							) : (
								<Text style={paragraph}>
									<strong>{single?.practiceName ?? "A practice"}</strong> has
									finished paid social setup. Please check their access in
									Meta Business Suite, then confirm it in the planner
									{sla
										? ` (aim: within ${plural(sla, "working day", "working days")})`
										: ""}
									. Their ads can't go live until you do.
								</Text>
							)}
							{!isReminder && single?.accessAnswer === "not_sure" ? (
								<Text style={paragraph}>
									They weren't sure how to give us access and asked for help
									{single.helpContact ? (
										<>
											{" "}on <strong>{single.helpContact}</strong>
										</>
									) : null}
									. Please get in touch with them.
								</Text>
							) : null}
						</Section>

						{list.map(renderPractice)}

						<Section style={checklistBox}>
							<Text style={checklistTitle}>What to check in Meta</Text>
							<Text style={checklistItem}>&#10003; Hakim Group is a partner</Text>
							<Text style={checklistItem}>&#10003; Facebook Page shared</Text>
							<Text style={checklistItem}>&#10003; Instagram account shared</Text>
							<Text style={checklistItem}>
								&#10003; Ad account shared, with ad permissions
							</Text>
						</Section>

						<Section className="text-center">
							<Button
								href={single ? practiceUrl(single.practiceId) : queueUrl}
								className="bg-brand text-white rounded-md py-3 px-[18px] mt-20"
							>
								{single ? "Open the access check" : "Open the access checks"}
							</Button>
						</Section>

						<Hr style={hr} />

						<Section>
							<Text style={footerNote}>
								You're getting this because you check paid social access for
								Hakim Group. Super admins can change who receives these on
								the Paid Social admin page in the planner.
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

export default PaidSocialAccessCheckEmail;

const logoContainer = { textAlign: "center" as const, padding: "40px 0 20px 0" };
const logoBox = {
	display: "inline-block",
	borderRadius: "10px",
	background:
		"linear-gradient(130deg, rgba(114, 100, 233, 1) 11%, rgba(214, 76, 168, 1) 85%)",
	backgroundColor: "#7264e9",
	textAlign: "center" as const,
	padding: "14px",
};
const logoImg = { display: "block", margin: "0 auto" };
const badgeContainer = { textAlign: "center" as const, marginBottom: "16px" };
const badge = {
	display: "inline-block",
	backgroundColor: "#fef3c7",
	color: "#b45309",
	padding: "6px 12px",
	borderRadius: "16px",
	fontSize: "12px",
	fontWeight: "600" as const,
	textTransform: "uppercase" as const,
};
const paragraph = {
	fontSize: "14px",
	lineHeight: "1.6",
	color: "#374151",
	margin: "20px 0 12px 0",
};
const detailsBox = {
	backgroundColor: "#faf8fd",
	border: "1px solid #e5d5f8",
	borderRadius: "8px",
	padding: "16px 20px",
	margin: "20px 0",
};
const detailRow = {
	fontSize: "13px",
	color: "#1f2937",
	margin: "6px 0",
	lineHeight: "1.5",
};
const detailLabel = {
	fontSize: "10px",
	color: "#7b2eda",
	fontWeight: 700,
	textTransform: "uppercase" as const,
	letterSpacing: "0.6px",
};
const linkStyle = { color: "#7b2eda", textDecoration: "underline" };
const checklistBox = {
	backgroundColor: "#ffffff",
	border: "1px solid #e5d5f8",
	borderRadius: "8px",
	padding: "16px 20px",
	margin: "20px 0",
};
const checklistTitle = {
	fontSize: "12px",
	fontWeight: "600" as const,
	color: "#7b2eda",
	margin: "0 0 8px 0",
	textTransform: "uppercase" as const,
};
const checklistItem = {
	fontSize: "13px",
	color: "#374151",
	margin: "4px 0",
	lineHeight: "1.5",
};
const footerNote = {
	fontSize: "12px",
	color: "#9ca3af",
	textAlign: "center" as const,
	margin: "0",
	lineHeight: "1.5",
};
const hr = { borderColor: "#e5d5f8", margin: "30px 0" };
