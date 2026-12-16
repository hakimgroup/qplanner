import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
	Alert,
	Button,
	Card,
	Checkbox,
	Flex,
	Grid,
	Group,
	List,
	MultiSelect,
	NumberInput,
	SegmentedControl,
	Stack,
	Text,
	TextInput,
	ThemeIcon,
	Title,
	useMantineTheme,
} from "@mantine/core";
import {
	IconAlertTriangle,
	IconBrandMeta,
	IconCheck,
	IconCoinPound,
	IconDeviceFloppy,
	IconMail,
	IconSettings,
	IconToggleRight,
	IconUserCircle,
	IconX,
} from "@tabler/icons-react";
import { toast } from "sonner";
import GradientDivider from "@/components/gradientDivider/GradientDivider";
import StyledButton from "@/components/styledButton/StyledButton";
import { usePractice } from "@/shared/PracticeProvider";
import { usePaidSocialAccessQueue, useUpdatePaidSocialSettings } from "@/paidSocial/paidSocial.hooks";
import { PAID_SOCIAL_BUDGET_CAP, formatPounds } from "@/paidSocial/paidSocial.logic";
import type { PaidSocialEnabledFor, PaidSocialSettingsAdmin } from "@/paidSocial/paidSocial.models";
import {
	LoadingState,
	PAID_SOCIAL_TEST_INBOX,
	PAID_SOCIAL_TEST_PRACTICE_NAMES,
	UnavailableState,
	fmtDateTime,
	normaliseSettings,
} from "./paidSocialAdmin.shared";

// ─── Form model and the patch builder (no layout here) ────────────────────

interface SettingsForm {
	enabled_for: PaidSocialEnabledFor;
	pilot_practice_ids: string[];
	lead_days: number | string;
	contact_name: string;
	contact_email: string;
	meta_business_id: string;
	budget_min: number | string;
	budget_max: number | string;
	budget_step: number | string;
	checker_email: string;
}

// Room for two lines of help text (its own text size, line height 1.2), so the
// boxes of a row stay level when one help text wraps and another does not.
const TWO_LINES_OF_HELP = { mih: "2.4em" } as const;

/** The ad spend limits: the practices' slider (whole pounds). */
const BUDGET_FIELDS = [
	{ key: "budget_min", label: "Minimum (£)" },
	{ key: "budget_max", label: "Maximum (£)" },
	{ key: "budget_step", label: "Slider step (£)" },
] as const;

function toForm(s: PaidSocialSettingsAdmin): SettingsForm {
	return {
		enabled_for: s.enabled_for,
		pilot_practice_ids: [...s.pilot_practice_ids],
		lead_days: s.lead_days,
		contact_name: s.contact_name,
		contact_email: s.contact_email,
		meta_business_id: s.meta_business_id ?? "",
		budget_min: s.budget_min,
		budget_max: s.budget_max,
		budget_step: s.budget_step,
		checker_email: s.checker_email,
	};
}

/** NumberInput gives a number or a string; only a real number counts. */
function asNumber(v: number | string): number | null {
	if (typeof v === "number") return Number.isFinite(v) ? v : null;
	const s = String(v ?? "").trim();
	if (!s) return null;
	const n = Number(s);
	return Number.isFinite(n) ? n : null;
}

/** Whole pounds from £1 to the database's cap, or null. */
function wholePounds(v: number | string): number | null {
	const n = asNumber(v);
	return n !== null && Number.isInteger(n) && n >= 1 && n <= PAID_SOCIAL_BUDGET_CAP ? n : null;
}

const sameIds = (a: string[], b: string[]) => [...a].sort().join(",") === [...b].sort().join(",");

/** One plain email address: no name, no list. Mirrors plainReplyTo in server/api/index.ts. */
function isOnePlainAddress(v: string): boolean {
	const s = v.trim();
	return s.length < 255 && /^[^\s@<>,;:"()\[\]\\]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/.test(s);
}

/** Field → message; `{}` means the form can be saved. */
function validate(f: SettingsForm): Record<string, string> {
	const e: Record<string, string> = {};
	const lead = asNumber(f.lead_days);
	if (lead === null || !Number.isInteger(lead) || lead < 0 || lead > 365) e.lead_days = "Use a whole number of days from 0 to 365.";
	if (!f.contact_name.trim()) e.contact_name = "Enter a name.";
	// One plain address: the server sends each new brief to it and leaves out anything else
	// (a name with the address, two addresses). The same test as plainReplyTo in server/api/index.ts.
	if (!f.contact_email.trim().includes("@")) e.contact_email = "Enter a full email address.";
	else if (!isOnePlainAddress(f.contact_email)) e.contact_email = "Enter one plain email address, such as name@hakimgroup.co.uk";
	if (!f.checker_email.trim().includes("@")) e.checker_email = "Enter a full email address.";
	// The database's rules (paid_social_update_settings in supabase_paid_social.sql).
	const range = `Use a whole number of pounds from £1 to ${formatPounds(PAID_SOCIAL_BUDGET_CAP)}.`;
	const min = wholePounds(f.budget_min);
	const max = wholePounds(f.budget_max);
	const step = wholePounds(f.budget_step);
	if (min === null) e.budget_min = range;
	if (max === null) e.budget_max = range;
	else if (min !== null && max < min) e.budget_max = "The maximum can't be below the minimum.";
	if (step === null) e.budget_step = range;
	else if (min !== null && max !== null && max > min && step > max - min) {
		e.budget_step = `The step can't be more than the gap between the minimum and maximum (${formatPounds(max - min)}).`;
	}
	return e;
}

/** Only the keys that changed, with numbers as numbers and an empty Business ID as null. */
function buildPatch(f: SettingsForm, o: SettingsForm): Partial<PaidSocialSettingsAdmin> {
	const p: Partial<PaidSocialSettingsAdmin> = {};
	if (f.enabled_for !== o.enabled_for) p.enabled_for = f.enabled_for;
	if (!sameIds(f.pilot_practice_ids, o.pilot_practice_ids)) p.pilot_practice_ids = [...f.pilot_practice_ids];
	const lead = asNumber(f.lead_days);
	if (lead !== null && lead !== asNumber(o.lead_days)) p.lead_days = lead;
	if (f.contact_name.trim() !== o.contact_name.trim()) p.contact_name = f.contact_name.trim();
	if (f.contact_email.trim() !== o.contact_email.trim()) p.contact_email = f.contact_email.trim();
	const meta = f.meta_business_id.trim() || null;
	if (meta !== (o.meta_business_id.trim() || null)) p.meta_business_id = meta;
	for (const { key } of BUDGET_FIELDS) {
		const v = asNumber(f[key]);
		if (v !== null && v !== asNumber(o[key])) p[key] = v;
	}
	if (f.checker_email.trim() !== o.checker_email.trim()) p.checker_email = f.checker_email.trim();
	return p;
}

// ─── Layout ───────────────────────────────────────────────────────────────

function SectionHeader({ icon, title, color }: { icon: ReactNode; title: string; color: string }) {
	return (
		<Group gap={8} align="center">
			<ThemeIcon size="sm" radius="xl" variant="light" color={color}>
				{icon}
			</ThemeIcon>
			<Text fw={700} size="sm" c="gray.8">
				{title}
			</Text>
		</Group>
	);
}

function CheckItem({ ok, children }: { ok: boolean; children: ReactNode }) {
	return (
		<List.Item
			icon={
				<ThemeIcon color={ok ? "teal" : "red"} size={20} radius="xl" variant="light">
					{ok ? <IconCheck size={13} stroke={2.4} /> : <IconX size={13} stroke={2.4} />}
				</ThemeIcon>
			}
		>
			<Text size="sm" c={ok ? "gray.8" : "red.8"}>
				{children}
				<Text span size="xs" c="gray.6">
					{" "}
					({ok ? "done" : "not done"})
				</Text>
			</Text>
		</List.Item>
	);
}

const SWITCH_OPTIONS = [
	{ value: "off", label: "Off" },
	{ value: "pilot", label: "Pilot" },
	{ value: "all", label: "Everyone" },
];

/** Super admins only: the switch, the pilot list and the values practices see. */
export default function PaidSocialSettings() {
	const T = useMantineTheme().colors;
	const queue = usePaidSocialAccessQueue();
	const update = useUpdatePaidSocialSettings();
	const { practices } = usePractice();

	const settings = useMemo(() => normaliseSettings(queue.data?.settings), [queue.data?.settings]);
	// Keyed on the values so an unrelated refetch never wipes what is being typed.
	const originalKey = JSON.stringify(toForm(settings));
	const original = useMemo(() => JSON.parse(originalKey) as SettingsForm, [originalKey]);
	const [form, setForm] = useState<SettingsForm>(original);
	const [launchAck, setLaunchAck] = useState({ everyone: false, cron: false });

	useEffect(() => {
		setForm(original);
		setLaunchAck({ everyone: false, cron: false });
	}, [original]);

	const set = <K extends keyof SettingsForm>(key: K, value: SettingsForm[K]) =>
		setForm((f) => ({ ...f, [key]: value }));

	const errors = useMemo(() => validate(form), [form]);
	const patch = useMemo(() => buildPatch(form, original), [form, original]);
	const dirty = Object.keys(patch).length > 0;

	// Practice names for the pilot list; ids the list does not know still show (never a blank chip).
	const nameById = useMemo(() => {
		const m = new Map<string, string>();
		for (const p of practices ?? []) if (p?.id) m.set(p.id, p.name || p.id);
		for (const r of Array.isArray(queue.data?.rows) ? queue.data.rows : []) {
			if (r?.practice_id && !m.has(r.practice_id)) m.set(r.practice_id, r.practice_name || r.practice_id);
		}
		return m;
	}, [practices, queue.data?.rows]);

	const practiceOptions = useMemo(() => {
		const opts = Array.from(nameById, ([value, label]) => ({ value, label }));
		for (const id of form.pilot_practice_ids) {
			if (!nameById.has(id)) opts.push({ value: id, label: `Unknown practice (${id.slice(0, 8)})` });
		}
		return opts.sort((a, b) => a.label.localeCompare(b.label));
	}, [nameById, form.pilot_practice_ids]);

	const realStaffPilots = form.pilot_practice_ids
		.map((id) => nameById.get(id) ?? "")
		.filter((name) => !PAID_SOCIAL_TEST_PRACTICE_NAMES.includes(name));

	// Launch checklist (docs/admin/paid-social.md; the budget line went in the 12 Dec round).
	const goingLive = form.enabled_for === "all" && original.enabled_for !== "all";
	const checklist = {
		meta: !!form.meta_business_id.trim(),
		checker:
			!!form.checker_email.trim() && form.checker_email.trim().toLowerCase() !== PAID_SOCIAL_TEST_INBOX,
		cron: launchAck.cron,
	};
	const launchReady = checklist.meta && checklist.checker && checklist.cron && launchAck.everyone;

	const hasErrors = Object.keys(errors).length > 0;
	const canSave = dirty && !hasErrors && (!goingLive || launchReady) && !update.isPending;

	const save = async () => {
		if (!canSave) return;
		try {
			await update.mutateAsync(patch);
			toast.success(
				patch.enabled_for === "all"
					? "Paid social is now on for every practice"
					: patch.enabled_for === "off"
						? "Paid social is switched off"
						: "Paid social settings saved",
			);
		} catch {
			// The hook toasted the server's sentence; the Alert below keeps it on screen.
		}
	};

	if (queue.isLoading) return <LoadingState label="Loading paid social settings…" />;
	if (queue.isError || !queue.data) return <UnavailableState />;

	const refusal = update.isError ? (update.error as { message?: string } | null)?.message : null;

	return (
		<Card p={25} radius={10} style={{ border: `1px solid ${T.blue[0]}` }} shadow="xs">
			<Stack gap={22}>
				<Flex justify="space-between" align="center" wrap="wrap" gap={10}>
					<Title order={3}>
						<Group gap={8} align="center">
							<IconSettings size={22} color={T.violet[5]} />
							Settings
						</Group>
					</Title>
					{settings.updated_at && (
						<Text size="xs" c="gray.6">
							Last saved {fmtDateTime(settings.updated_at)}
						</Text>
					)}
				</Flex>

				{/* The switch */}
				<Stack gap={12}>
					<SectionHeader icon={<IconToggleRight size={14} />} title="Who sees paid social" color="violet" />
					<SegmentedControl
						value={form.enabled_for}
						onChange={(v) => set("enabled_for", v as PaidSocialEnabledFor)}
						data={SWITCH_OPTIONS}
						aria-label="Who sees paid social"
						w="fit-content"
						color={form.enabled_for === "all" ? "teal" : form.enabled_for === "off" ? "gray" : "violet"}
					/>

					{form.enabled_for === "off" && (
						<Text size="sm" c="gray.6">
							No practice sees paid social, and every paid social action is refused. Admin pages keep working.
						</Text>
					)}

					{form.enabled_for === "pilot" && (
						<Stack gap={10}>
							<Text size="sm" c="gray.6">
								Only the practices below see paid social. Everyone else sees the planner exactly as before.
							</Text>
							<MultiSelect
								label="Pilot practices"
								placeholder={form.pilot_practice_ids.length ? "Add another practice…" : "Search practices…"}
								radius={10}
								data={practiceOptions}
								value={form.pilot_practice_ids}
								onChange={(v) => set("pilot_practice_ids", v)}
								searchable
								clearable
								maxDropdownHeight={320}
								nothingFoundMessage="No practices match"
								styles={{
									pill: {
										backgroundColor: T.violet[0],
										color: T.violet[8],
										border: `1px solid ${T.violet[2]}`,
									},
								}}
							/>
							<Alert
								variant="light"
								color={realStaffPilots.length ? "orange" : "blue"}
								radius={10}
								icon={<IconAlertTriangle size={18} />}
							>
								Practices other than Digital Test Practice have real staff who will receive emails.
								{realStaffPilots.length > 0 && (
									<Text size="sm" mt={4} fw={600}>
										Real staff at: {realStaffPilots.map((n) => n || "an unknown practice").join(", ")}
									</Text>
								)}
							</Alert>
						</Stack>
					)}

					{form.enabled_for === "all" && (
						<Stack gap={12}>
							{goingLive && (
								<Alert variant="light" color="red" radius={10} icon={<IconAlertTriangle size={18} />}>
									<Text size="sm" fw={600}>
										Every practice will see paid social at once.
									</Text>
									<Text size="sm">
										As soon as you save, every practice gets the paid social tick box, button and banner
										(open sessions within 10 minutes), and the old "Paid Social Media" line disappears from
										every picker.
									</Text>
								</Alert>
							)}
							<Card p="md" radius={10} style={{ border: `1px solid ${T.gray[2]}` }}>
								<Stack gap={10}>
									<Text size="sm" fw={700} c="gray.8">
										Launch checklist
									</Text>
									<List spacing={8} size="sm">
										<CheckItem ok={checklist.meta}>Meta Business ID set</CheckItem>
										<CheckItem ok={checklist.checker}>
											Checker email is not the test inbox ({PAID_SOCIAL_TEST_INBOX})
										</CheckItem>
										<CheckItem ok={checklist.cron}>Reminder job scheduled</CheckItem>
									</List>
									{goingLive && (
										<Stack gap={8} mt={4}>
											<Checkbox
												label="The reminder job is scheduled on cron-job.org and a manual call returned reminders_sent: 0"
												checked={launchAck.cron}
												onChange={(e) => {
													const v = e.currentTarget.checked;
													setLaunchAck((a) => ({ ...a, cron: v }));
												}}
											/>
											<Checkbox
												label="I understand every practice will see paid social at once"
												checked={launchAck.everyone}
												onChange={(e) => {
													const v = e.currentTarget.checked;
													setLaunchAck((a) => ({ ...a, everyone: v }));
												}}
											/>
										</Stack>
									)}
								</Stack>
							</Card>
						</Stack>
					)}

					{original.enabled_for === "all" && form.enabled_for !== "all" && (
						<Alert variant="light" color="orange" radius={10} icon={<IconAlertTriangle size={18} />}>
							Practices that are not in the pilot list stop seeing paid social within 10 minutes. Campaigns
							already sent carry on through the planner as normal.
						</Alert>
					)}
				</Stack>

				<GradientDivider />

				{/* Notice and contact */}
				<Stack gap={12}>
					<SectionHeader icon={<IconUserCircle size={14} />} title="Notice period and contact" color="blue" />
					{/* Each help text keeps room for two lines (TWO_LINES_OF_HELP): they wrap
					    at different widths, and a wrapped one must not push its own box
					    below the others. The errors under the boxes move nothing. */}
					<Grid gutter={14}>
						<Grid.Col span={{ base: 12, sm: 4 }}>
							<NumberInput
								label="Notice period (days)"
								description="Practices can't start a paid social campaign sooner than this."
								descriptionProps={TWO_LINES_OF_HELP}
								radius={10}
								min={0}
								max={365}
								allowDecimal={false}
								allowNegative={false}
								value={form.lead_days}
								onChange={(v) => set("lead_days", v)}
								error={errors.lead_days}
							/>
						</Grid.Col>
						<Grid.Col span={{ base: 12, sm: 4 }}>
							<TextInput
								label="Contact name"
								description='Shown to practices, e.g. "Jad checks your Meta access".'
								descriptionProps={TWO_LINES_OF_HELP}
								radius={10}
								value={form.contact_name}
								onChange={(e) => set("contact_name", e.currentTarget.value)}
								error={errors.contact_name}
							/>
						</Grid.Col>
						<Grid.Col span={{ base: 12, sm: 4 }}>
							<TextInput
								label="Contact email"
								description="Shown to practices; replies to problem emails go here."
								descriptionProps={TWO_LINES_OF_HELP}
								radius={10}
								value={form.contact_email}
								onChange={(e) => set("contact_email", e.currentTarget.value)}
								error={errors.contact_email}
							/>
						</Grid.Col>
					</Grid>
					<Text size="xs" c="gray.6">
						The contact email also gets an email each time a practice sends a paid social brief, whatever
						that person's own notification setting.
					</Text>
				</Stack>

				<GradientDivider />

				{/* Meta */}
				<Stack gap={12}>
					<SectionHeader icon={<IconBrandMeta size={14} />} title="Meta" color="indigo" />
					<TextInput
						label="Hakim Group Meta Business ID"
						description="Practices paste this when they add Hakim Group as a partner. Needed before switching on for everyone."
						placeholder="Not set yet"
						radius={10}
						maw={420}
						value={form.meta_business_id}
						onChange={(e) => set("meta_business_id", e.currentTarget.value)}
					/>
				</Stack>

				<GradientDivider />

				{/* Ad spend */}
				<Stack gap={12}>
					<SectionHeader icon={<IconCoinPound size={14} />} title="Ad spend" color="teal" />
					<Text size="sm" c="gray.6">
						Practices choose a total ad spend between these amounts. The minimum is also the amount we
						recommend.
					</Text>
					<Grid gutter={14}>
						{BUDGET_FIELDS.map(({ key, label }) => (
							<Grid.Col key={key} span={{ base: 12, sm: 4 }}>
								<NumberInput
									label={label}
									radius={10}
									min={1}
									max={PAID_SOCIAL_BUDGET_CAP}
									allowDecimal={false}
									allowNegative={false}
									thousandSeparator=","
									value={form[key]}
									onChange={(v) => set(key, v)}
									error={errors[key]}
								/>
							</Grid.Col>
						))}
					</Grid>
				</Stack>

				<GradientDivider />

				{/* Checker */}
				<Stack gap={12}>
					<SectionHeader icon={<IconMail size={14} />} title="Access checks" color="orange" />
					<TextInput
						label="Checker email"
						description="Who is emailed when a practice finishes setup and needs an access check."
						radius={10}
						maw={420}
						value={form.checker_email}
						onChange={(e) => set("checker_email", e.currentTarget.value)}
						error={errors.checker_email}
					/>
					{form.checker_email.trim().toLowerCase() === PAID_SOCIAL_TEST_INBOX && (
						<Text size="xs" c="orange.7">
							This is the test inbox. Set the real checker before switching on for everyone.
						</Text>
					)}
				</Stack>

				{refusal && (
					<Alert variant="light" color="red" radius={10} icon={<IconAlertTriangle size={18} />} title="Not saved">
						{refusal}
					</Alert>
				)}

				{goingLive && !launchReady && (
					<Text size="sm" c="red.7" ta="right">
						Finish the launch checklist to switch paid social on for everyone.
					</Text>
				)}

				<Flex justify="flex-end" gap={8}>
					<StyledButton onClick={() => setForm(original)} disabled={!dirty || update.isPending}>
						Undo changes
					</StyledButton>
					<Button
						radius={10}
						color={goingLive ? "red.6" : "blue.5"}
						leftSection={<IconDeviceFloppy size={14} />}
						loading={update.isPending}
						disabled={!canSave}
						onClick={save}
					>
						{goingLive ? "Switch on for everyone" : "Save settings"}
					</Button>
				</Flex>
			</Stack>
		</Card>
	);
}
