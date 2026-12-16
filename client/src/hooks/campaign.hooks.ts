import { getAllCampaigns } from "@/api/campaign";
import { supabase } from "@/api/supabase";
import {
  BulkAddCampaignsInput,
  Campaign,
  CreateBespokeEventInput,
  CreateBespokeInput,
  GuidedParams,
  BulkDeletePayload,
} from "@/models/campaign.models";
import { BespokeBrief } from "@/models/bespokeBrief.models";
import { useAuth } from "@/shared/AuthProvider";
import { usePractice } from "@/shared/PracticeProvider";
import { ActorNotificationType, DatabaseTables, RPCFunctions } from "@/shared/shared.models";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, isValid } from "date-fns";
import { toast } from "sonner";
import { sendActorEmail, sendNotificationEmail } from "@/api/emails";
import { usePaidSocial } from "@/paidSocial/PaidSocialProvider";

/**
 * Check if a practice has been onboarded (received their onboarding summary email).
 * Actor notifications/emails should only be sent after the practice is onboarded.
 * Returns true if onboarded, false otherwise.
 */
async function isPracticeOnboarded(practiceId: string): Promise<boolean> {
  try {
    const { data, error } = await supabase
      .from("practice_onboarding_emails")
      .select("id, status")
      .eq("practice_id", practiceId)
      .eq("status", "sent")
      .limit(1);

    if (error) {
      console.error("[Onboarding Check] Error:", error.message);
      return false;
    }

    return data && data.length > 0;
  } catch (err) {
    console.error("[Onboarding Check] Unexpected error:", err);
    return false;
  }
}

/**
 * Create an in-app notification for the actor (the user who performed the action).
 * Errors are logged but not thrown to avoid affecting the main flow.
 */
async function createActorNotification({
  type,
  userId,
  practiceId,
  selectionId,
  campaignId,
  campaignName,
  campaignCategory,
  fromDate,
  toDate,
  isBespoke,
}: {
  type: ActorNotificationType;
  userId: string;
  practiceId: string;
  selectionId?: string;
  campaignId?: string;
  campaignName: string;
  campaignCategory?: string;
  fromDate?: string;
  toDate?: string;
  isBespoke?: boolean;
}): Promise<string | null> {
  try {
    let title: string;
    let message: string;

    switch (type) {
      case ActorNotificationType.BespokeAdded:
        title = "Bespoke Campaign Added";
        message = `You created a bespoke campaign: "${campaignName}".`;
        break;
      case ActorNotificationType.BulkAdded:
        title = "Campaigns Added";
        message = `You added ${campaignName} to your plan.`;
        break;
      default:
        title = "Campaign Action";
        message = `Action performed on "${campaignName}".`;
    }

    const payload = {
      name: campaignName,
      category: campaignCategory || "Campaign",
      from_date: fromDate,
      to_date: toDate,
      is_bespoke: isBespoke || false,
      actor_action: type,
    };

    const { data: notification, error: notifError } = await supabase
      .from(DatabaseTables.Notifications)
      .insert({
        type,
        practice_id: practiceId,
        selection_id: selectionId || null,
        campaign_id: campaignId || null,
        actor_user_id: userId,
        audience: "practice", // Uses "practice" as audience type - notification_targets scopes to actor
        title,
        message,
        payload,
      })
      .select("id")
      .single();

    if (notifError) {
      console.error("[Actor Notification] Failed to create:", notifError.message);
      return null;
    }

    const { error: targetError } = await supabase
      .from("notification_targets")
      .insert({
        notification_id: notification.id,
        user_id: userId,
        practice_id: practiceId,
      });

    if (targetError) {
      console.error("[Actor Notification] Failed to create target:", targetError.message);
    }

    return notification.id;
  } catch (err) {
    console.error("[Actor Notification] Unexpected error:", err);
    return null;
  }
}

/**
 * Queue the first-time practice onboarding email.
 * This is called after a selection is added to a practice.
 * The RPC is idempotent - it will only queue the email once per practice.
 * Errors are logged but not thrown to avoid affecting the main flow.
 */
async function queuePracticeOnboardingEmail(
  practiceId: string,
  userId: string
): Promise<void> {
  try {
    const { error } = await supabase.rpc(
      RPCFunctions.QueuePracticeOnboardingEmail,
      {
        p_practice_id: practiceId,
        p_triggered_by: userId,
      }
    );
    if (error) {
      console.error("[Onboarding Email] Failed to queue:", error.message);
    }
  } catch (err) {
    console.error("[Onboarding Email] Unexpected error:", err);
  }
}

const key = (practiceId?: string | null) => [
  DatabaseTables.CampaignsCatalog,
  practiceId ?? null,
];

export const useAllCampaigns = (practiceId?: string | null, enabled = true) => {
  const { user } = useAuth();
  return useQuery<Campaign[]>({
    queryKey: [DatabaseTables.CampaignsCatalog, practiceId],
    queryFn: () => getAllCampaigns(practiceId),
    enabled: Boolean(user),
  });
};

export const useCreateBespokeSelection = () => {
  const qc = useQueryClient();
  const { activePracticeId } = usePractice();
  const { user } = useAuth();

  return useMutation({
    mutationFn: async (
      input: CreateBespokeInput & {
        chosenCreative?: string | null;
        selectedAssets?: any | null;
      }
    ) => {
      if (!activePracticeId) {
        throw new Error("No active practice selected.");
      }

      const {
        name,
        description,
        from,
        to,
        notes = null,
        objectives = [],
        topics = [],
        assets = [],
        reference_links,
        chosenCreative = null,
        selectedAssets = null,
      } = input;

      const { data, error } = await supabase.rpc(
        RPCFunctions.CreateBespokeSelectionV2,
        {
          p_practice: activePracticeId,
          p_name: name,
          p_description: description,
          p_from_date: format(from, "yyyy-MM-dd"),
          p_to_date: format(to, "yyyy-MM-dd"),
          p_notes: notes,
          p_objectives: objectives,
          p_topics: topics,
          p_assets: assets,
          p_reference_links: reference_links,
          p_chosen_creative: chosenCreative,
          p_selected_assets: selectedAssets,
        }
      );

      if (error) throw error;
      if (data && !data.success)
        throw new Error(data.error || "Failed to create bespoke campaign");

      return {
        selectionId: data.selection_id as string,
        notificationId: data.notification_id as string | undefined,
        name,
        from,
        to,
      };
    },

    onSuccess: async ({ selectionId, notificationId, name, from, to }) => {
      toast.success(`"${name}" added to your plan`);

      qc.invalidateQueries({
        queryKey: [DatabaseTables.CampaignsCatalog],
        exact: false,
      });
      qc.invalidateQueries({
        queryKey: [DatabaseTables.Selections],
        exact: false,
      });
      qc.invalidateQueries({ queryKey: [RPCFunctions.GetPlans], exact: false });

      // Fire inProgress email to admins
      if (notificationId) {
        sendNotificationEmail({ notificationId });
      }

      if (activePracticeId && user?.id) {
        queuePracticeOnboardingEmail(activePracticeId, user.id);

        const isOnboarded = await isPracticeOnboarded(activePracticeId);
        if (isOnboarded) {
          await sendActorEmail({
            type: "bespoke_added",
            userId: user.id,
            practiceId: activePracticeId,
            selectionId,
            campaignName: name,
            campaignCategory: "Bespoke",
            fromDate: format(from, "yyyy-MM-dd"),
            toDate: format(to, "yyyy-MM-dd"),
            isBespoke: true,
          });
          qc.invalidateQueries({ queryKey: [DatabaseTables.Notifications] });
        }
      }
    },
  });
};

/**
 * Revamped bespoke create (2026-08) — calls create_bespoke_selection_v3 with
 * the structured `brief`. No creative picker (server applies the default);
 * otherwise mirrors the v2 hook's side-effects (admin email, onboarding,
 * bespoke_added actor email). v2 hook left intact for the legacy Event form.
 */
export const useCreateBespokeSelectionV3 = () => {
  const qc = useQueryClient();
  const { activePracticeId } = usePractice();
  const { user } = useAuth();
  const { startAfterAdd: startPaidSocialAfterAdd } = usePaidSocial();

  return useMutation({
    mutationFn: async (
      input: CreateBespokeInput & {
        selectedAssets?: any | null;
        brief?: BespokeBrief;
        /** "Add paid social to this campaign" was ticked: start its brief after the add. */
        addPaidSocial?: boolean;
      }
    ) => {
      if (!activePracticeId) {
        throw new Error("No active practice selected.");
      }

      const {
        name,
        description,
        from,
        to,
        notes = null,
        objectives = [],
        topics = [],
        assets = [],
        reference_links,
        selectedAssets = null,
        brief = {},
      } = input;

      const { data, error } = await supabase.rpc(
        RPCFunctions.CreateBespokeSelectionV3,
        {
          p_practice: activePracticeId,
          p_name: name,
          p_description: description,
          p_from_date: format(from, "yyyy-MM-dd"),
          p_to_date: format(to, "yyyy-MM-dd"),
          p_notes: notes,
          p_objectives: objectives,
          p_topics: topics,
          p_assets: assets,
          p_reference_links: reference_links,
          p_chosen_creative: null, // form no longer asks; server applies default
          p_selected_assets: selectedAssets,
          p_brief: brief,
        }
      );

      if (error) throw error;
      if (data && !data.success)
        throw new Error(data.error || "Failed to create bespoke campaign");

      return {
        selectionId: data.selection_id as string,
        notificationId: data.notification_id as string | undefined,
        name,
        from,
        to,
      };
    },

    onSuccess: async ({ selectionId, notificationId, name, from, to }, input) => {
      toast.success(`"${name}" added to your plan`);

      // Paid social ticked: its brief opens once this add's pop-up has closed.
      // Wrapped so it can never stop the add's own refreshes and emails below.
      if (input?.addPaidSocial === true) {
        try {
          if (selectionId && name && isValid(from) && isValid(to)) {
            startPaidSocialAfterAdd({
              selectionId,
              name,
              from: format(from, "yyyy-MM-dd"),
              to: format(to, "yyyy-MM-dd"),
              isBespoke: true,
              status: "inProgress",
            });
          }
        } catch (err) {
          console.error("[Paid social] start after bespoke add failed:", err);
        }
      }

      qc.invalidateQueries({
        queryKey: [DatabaseTables.CampaignsCatalog],
        exact: false,
      });
      qc.invalidateQueries({
        queryKey: [DatabaseTables.Selections],
        exact: false,
      });
      qc.invalidateQueries({ queryKey: [RPCFunctions.GetPlans], exact: false });

      if (notificationId) {
        sendNotificationEmail({ notificationId });
      }

      if (activePracticeId && user?.id) {
        queuePracticeOnboardingEmail(activePracticeId, user.id);

        const isOnboarded = await isPracticeOnboarded(activePracticeId);
        if (isOnboarded) {
          await sendActorEmail({
            type: "bespoke_added",
            userId: user.id,
            practiceId: activePracticeId,
            selectionId,
            campaignName: name,
            campaignCategory: "Bespoke",
            fromDate: format(from, "yyyy-MM-dd"),
            toDate: format(to, "yyyy-MM-dd"),
            isBespoke: true,
          });
          qc.invalidateQueries({ queryKey: [DatabaseTables.Notifications] });
        }
      }
    },
  });
};

export function useBulkAddCampaigns() {
  const qc = useQueryClient();
  const { activePracticeId } = usePractice();
  const { user } = useAuth();

  return useMutation({
    mutationFn: async (input: BulkAddCampaignsInput) => {
      const {
        campaignIds,
        from,
        to,
        status = "onPlan",
        notes = null,
        practiceId,
        source,
      } = input;

      const p_practice = practiceId ?? activePracticeId;
      if (!p_practice) throw new Error("No practice selected.");
      if (!Array.isArray(campaignIds) || campaignIds.length === 0) {
        throw new Error("No campaigns selected.");
      }

      const { data, error } = await supabase.rpc(
        RPCFunctions.AddCampaignsBulk,
        {
          p_practice,
          p_campaign_ids: campaignIds,
          p_from_date: from,
          p_to_date: to,
          p_status: status,
          p_notes: notes,
          p_source: source,
        }
      );

      if (error) throw error;
      return {
        result: data as { selection_id: string; campaign_id: string }[],
        practiceId: p_practice,
        campaignsCount: campaignIds.length,
        from,
        to,
      };
    },
    onSuccess: async ({ result, practiceId, campaignsCount, from, to }) => {
      // Show toast notification
      toast.success(`${campaignsCount} campaign${campaignsCount === 1 ? '' : 's'} added to your plan`);

      const pid = practiceId ?? activePracticeId ?? null;
      // Refresh merged campaigns view
      qc.invalidateQueries({ queryKey: key(pid) });

      // Queue first-time practice onboarding email (fire-and-forget)
      if (pid && user?.id) {
        queuePracticeOnboardingEmail(pid, user.id);

        // Check if practice has been onboarded before sending actor notification/email
        const isOnboarded = await isPracticeOnboarded(pid);

        if (isOnboarded) {
          const fromDateStr = typeof from === 'string' ? from : from?.toISOString?.() || new Date().toISOString();
          const toDateStr = typeof to === 'string' ? to : to?.toISOString?.() || new Date().toISOString();

          // Send actor email and create in-app notification (handled by server)
          // Await to ensure notification is created before invalidating
          await sendActorEmail({
            type: "bulk_added",
            userId: user.id,
            practiceId: pid,
            campaignsCount,
            fromDate: fromDateStr,
            toDate: toDateStr,
          });

          // Invalidate notifications to show the new actor notification
          qc.invalidateQueries({ queryKey: [DatabaseTables.Notifications] });
        }
      }
    },
  });
}

export function useBulkAddCampaignsWithAssets() {
  // Quick Populate / Guided: books each campaign as a draft for its window in
  // the chosen planning year (add_campaigns_bulk_v2). Campaigns already booked
  // that year, or whose window has passed, are skipped by the server.
  const qc = useQueryClient();
  const { activePracticeId } = usePractice();
  const { user } = useAuth();

  return useMutation({
    mutationFn: async (input: {
      campaigns?: Campaign[];
      campaignIds?: string[];
      year: number;
      from?: Date | string | null;
      to?: Date | string | null;
      source?: string | null;
    }) => {
      const { campaigns, year, from, to, source } = input;
      if (!activePracticeId) throw new Error("No active practice selected.");

      const campaignIds = [
        ...new Set(
          (input.campaignIds ?? (campaigns ?? []).map((c) => c.id)).filter(
            (id): id is string => Boolean(id),
          ),
        ),
      ];
      if (campaignIds.length === 0) {
        throw new Error("No campaigns selected.");
      }

      const { data, error } = await supabase.rpc(RPCFunctions.AddCampaignsBulkV2, {
        p_practice: activePracticeId,
        p_campaign_ids: campaignIds,
        p_year: year,
        p_status: "draft",
        p_notes: null,
        p_source: source ?? null,
      });

      if (error) throw error;
      const succeeded = Array.isArray(data) ? data.length : 0;
      return {
        succeeded,
        skipped: campaignIds.length - succeeded,
        total: campaignIds.length,
        year,
        from,
        to,
      };
    },
    onSuccess: async ({ succeeded, skipped, total, year, from, to }) => {
      const skippedNote =
        skipped > 0
          ? ` ${skipped} skipped: already on your ${year} plan or no longer available in ${year}.`
          : "";
      if (succeeded > 0) {
        toast.success(
          `${succeeded} campaign${succeeded === 1 ? "" : "s"} added to your ${year} plan as draft${succeeded === 1 ? "" : "s"}.${skippedNote}`,
        );
      } else {
        toast.info(
          `Nothing new to add: these campaigns are already on your ${year} plan or no longer available in ${year}.`,
        );
        return;
      }

      qc.invalidateQueries({
        queryKey: [DatabaseTables.CampaignsCatalog],
        exact: false,
      });
      qc.invalidateQueries({
        queryKey: [DatabaseTables.Selections],
        exact: false,
      });
      qc.invalidateQueries({ queryKey: [RPCFunctions.GetPlans], exact: false });

      void total;

      if (activePracticeId && user?.id) {
        queuePracticeOnboardingEmail(activePracticeId, user.id);
        const isOnboarded = await isPracticeOnboarded(activePracticeId);
        if (isOnboarded) {
          const fromDateStr =
            typeof from === "string"
              ? from
              : from?.toISOString?.() || new Date().toISOString();
          const toDateStr =
            typeof to === "string"
              ? to
              : to?.toISOString?.() || new Date().toISOString();
          await sendActorEmail({
            type: "bulk_added",
            userId: user.id,
            practiceId: activePracticeId,
            campaignsCount: succeeded,
            fromDate: fromDateStr,
            toDate: toDateStr,
          });
          qc.invalidateQueries({ queryKey: [DatabaseTables.Notifications] });
        }
      }
    },
  });
}

function keyGuided(params?: GuidedParams, practiceId?: string | null) {
  // Keep the key stable—order matters
  return [
    RPCFunctions.GetGuidedCampaignsV2,
    practiceId ?? null,
    params?.year ?? null,
    params?.clinical ?? null,
    params?.frame ?? null,
    params?.lens ?? null,
    params?.contact ?? null,
    params?.kids ?? null,
    params?.seasonal ?? null,
    params?.supplierBrand ?? null,
    params?.eventReady ?? null,
    params?.activity ?? null,
  ] as const;
}

export function useGuidedCampaigns<TData = Campaign[]>(
  params: GuidedParams | undefined,
  enabled: boolean = false,
  onSuccess: () => void
) {
  const { activePracticeId } = usePractice();

  const isParamsReady =
    !!params &&
    [
      params.clinical,
      params.frame,
      params.lens,
      params.contact,
      params.activity,
    ].every((v) => typeof v === "number");

  return useQuery<Campaign[], unknown, TData>({
    queryKey: keyGuided(params, activePracticeId),
    enabled: enabled && isParamsReady,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      if (!params) return [];

      const { data, error } = await supabase.rpc(
        RPCFunctions.GetGuidedCampaignsV2,
        {
          p_clinical: params.clinical,
          p_frame: params.frame,
          p_lens: params.lens,
          p_contact: params.contact,
          p_kids: params.kids,
          p_seasonal: params.seasonal,
          p_supplier_brand: params.supplierBrand,
          p_event_ready: params.eventReady,
          p_activity: Math.max(0, Math.min(100, Math.round(params.activity))),
          p_practice: activePracticeId ?? null,
          p_year: params.year ?? null,
        }
      );

      if (error) throw error;

      onSuccess && onSuccess();

      // Supabase types jsonb[] as unknown; coerce to arrays for safety
      return (data ?? []).map((row: any) => ({
        ...row,
        objectives: Array.isArray(row.objectives) ? row.objectives : [],
        topics: Array.isArray(row.topics) ? row.topics : [],
        already_on_plan: !!row.already_on_plan,
      })) as Campaign[];
    },
  });
}

export function useCreateBespokeEvent() {
  const qc = useQueryClient();
  const { activePracticeId } = usePractice();
  const { user } = useAuth();

  return useMutation({
    mutationFn: async (
      input: CreateBespokeEventInput & {
        chosenCreative?: string | null;
        selectedAssets?: any | null;
      }
    ) => {
      const practiceId = input.practiceId ?? activePracticeId;

      const { data, error } = await supabase.rpc(
        RPCFunctions.CreateBespokeEventV2,
        {
          p_practice: practiceId,
          p_event_type: input.eventType,
          p_title: input.title,
          p_description: input.description,
          p_event_from_date: format(input.eventFromDate, "yyyy-MM-dd"),
          p_event_to_date: format(input.eventToDate, "yyyy-MM-dd"),
          p_objectives: input.objectives ?? [],
          p_topics: input.topics ?? [],
          p_assets: input.assets ?? [],
          p_requirements: input.requirements ?? null,
          p_notes: input.notes ?? null,
          p_reference_links: input.links ?? [],
          p_chosen_creative: input.chosenCreative ?? null,
          p_selected_assets: input.selectedAssets ?? null,
        }
      );

      if (error) throw error;
      if (data && !data.success)
        throw new Error(data.error || "Failed to create bespoke event");

      return {
        selectionId: data.selection_id as string,
        notificationId: data.notification_id as string | undefined,
        practiceId,
        title: input.title,
        eventType: input.eventType,
        fromDate: format(input.eventFromDate, "yyyy-MM-dd"),
        toDate: format(input.eventToDate, "yyyy-MM-dd"),
      };
    },
    onSuccess: async ({ selectionId, notificationId, practiceId, title, eventType, fromDate, toDate }) => {
      // Show toast notification
      toast.success(`"${title}" event added to your plan`);

      // Refresh merged campaigns for the current practice context
      await qc.invalidateQueries({
        queryKey: [DatabaseTables.CampaignsCatalog, activePracticeId],
      });
      qc.invalidateQueries({
        queryKey: [DatabaseTables.Selections],
        exact: false,
      });
      qc.invalidateQueries({ queryKey: [RPCFunctions.GetPlans], exact: false });

      // Fire inProgress email to admins
      if (notificationId) {
        sendNotificationEmail({ notificationId });
      }

      // Queue first-time practice onboarding email (fire-and-forget)
      const pid = practiceId ?? activePracticeId;
      if (pid && user?.id) {
        queuePracticeOnboardingEmail(pid, user.id);

        // Check if practice has been onboarded before sending actor notification/email
        const isOnboarded = await isPracticeOnboarded(pid);

        if (isOnboarded) {
          // Send actor email and create in-app notification (handled by server)
          // Await to ensure notification is created before invalidating
          await sendActorEmail({
            type: "bespoke_event_added",
            userId: user.id,
            practiceId: pid,
            selectionId,
            campaignName: title,
            campaignCategory: eventType || "Event",
            fromDate,
            toDate,
            isBespoke: true,
          });

          // Invalidate notifications to show the new actor notification
          qc.invalidateQueries({ queryKey: [DatabaseTables.Notifications] });
        }
      }
    },
    onError: (e) => {},
  });
}

/**
 * Revamped event create (2026-08) — calls create_bespoke_event_v3 with the
 * structured `brief` (theme/brands/discounts/on_the_day/date_slots/pr). No
 * creative picker (server applies the default). Mirrors v2's side-effects.
 * v2 hook left intact for rollback.
 */
export function useCreateBespokeEventV3() {
  const qc = useQueryClient();
  const { activePracticeId } = usePractice();
  const { user } = useAuth();

  return useMutation({
    mutationFn: async (
      input: CreateBespokeEventInput & {
        selectedAssets?: any | null;
        brief?: BespokeBrief;
      }
    ) => {
      const practiceId = input.practiceId ?? activePracticeId;

      const { data, error } = await supabase.rpc(
        RPCFunctions.CreateBespokeEventV3,
        {
          p_practice: practiceId,
          p_event_type: input.eventType,
          p_title: input.title,
          p_description: input.description,
          p_event_from_date: format(input.eventFromDate, "yyyy-MM-dd"),
          p_event_to_date: format(input.eventToDate, "yyyy-MM-dd"),
          p_objectives: input.objectives ?? [],
          p_topics: input.topics ?? [],
          p_assets: input.assets ?? [],
          p_requirements: input.requirements ?? null,
          p_notes: input.notes ?? null,
          p_reference_links: input.links ?? [],
          p_chosen_creative: null, // form no longer asks; server applies default
          p_selected_assets: input.selectedAssets ?? null,
          p_brief: input.brief ?? {},
        }
      );

      if (error) throw error;
      if (data && !data.success)
        throw new Error(data.error || "Failed to create event");

      return {
        selectionId: data.selection_id as string,
        notificationId: data.notification_id as string | undefined,
        practiceId,
        title: input.title,
        eventType: input.eventType,
        fromDate: format(input.eventFromDate, "yyyy-MM-dd"),
        toDate: format(input.eventToDate, "yyyy-MM-dd"),
      };
    },
    onSuccess: async ({ selectionId, notificationId, practiceId, title, eventType, fromDate, toDate }) => {
      toast.success(`"${title}" event added to your plan`);

      await qc.invalidateQueries({
        queryKey: [DatabaseTables.CampaignsCatalog, activePracticeId],
      });
      qc.invalidateQueries({
        queryKey: [DatabaseTables.Selections],
        exact: false,
      });
      qc.invalidateQueries({ queryKey: [RPCFunctions.GetPlans], exact: false });

      if (notificationId) {
        sendNotificationEmail({ notificationId });
      }

      const pid = practiceId ?? activePracticeId;
      if (pid && user?.id) {
        queuePracticeOnboardingEmail(pid, user.id);

        const isOnboarded = await isPracticeOnboarded(pid);
        if (isOnboarded) {
          await sendActorEmail({
            type: "bespoke_event_added",
            userId: user.id,
            practiceId: pid,
            selectionId,
            campaignName: title,
            campaignCategory: eventType || "Event",
            fromDate,
            toDate,
            isBespoke: true,
          });
          qc.invalidateQueries({ queryKey: [DatabaseTables.Notifications] });
        }
      }
    },
    onError: () => {},
  });
}

type Filters = {
  category?: string | null;
  status?: string | null;
  tier?: string | null;
  q?: string | null;
};

export function useCampaignsCatalog(filters?: Filters) {
  return useQuery({
    queryKey: [DatabaseTables.CampaignsCatalog, filters],
    queryFn: async () => {
      let q = supabase
        .from(DatabaseTables.CampaignsCatalog)
        .select("*")
        .order("name", { ascending: true });

      if (filters?.category) q = q.eq("category", filters.category);
      if (filters?.status) q = q.eq("status", filters.status);

      // ---- tiers filtering (tiers is text[]):
      if (filters && "tier" in filters) {
        const t = filters.tier;

        // If null or empty array -> NO FILTER
        if (t === null || (Array.isArray(t) && t.length === 0)) {
          // do nothing → returns all campaigns
        } else if (Array.isArray(t)) {
          // Treat only the string sentinel "none" (or "__none__") as NULL-tier
          const wantsNull = t.some((x) => x === "none" || x === "__none__");
          const requested = t.filter((x) => x !== "none" && x !== "__none__");

          if (requested.length && wantsNull) {
            const set = `{${requested.join(",")}}`;
            // tiers IS NULL OR tiers overlaps requested
            q = q.or(`tiers.is.null,tiers.ov.${set}`);
          } else if (requested.length) {
            q = q.overlaps("tiers", requested);
          } else if (wantsNull) {
            q = q.is("tiers", null);
          }
        } else if (typeof t === "string" && t.length > 0) {
          if (t === "none" || t === "__none__") {
            q = q.is("tiers", null);
          } else {
            q = q.contains("tiers", [t]);
          }
        }
      }
      // ---- end tiers filter

      const { data, error } = await q;
      if (error) throw error;

      // client-side search
      const needle = (filters?.q ?? "").trim().toLowerCase();
      if (!needle) return data;

      return (data ?? []).filter((r: any) => {
        const inTxt = (s?: string) =>
          String(s ?? "")
            .toLowerCase()
            .includes(needle);
        const inArr = (a?: any[]) =>
          Array.isArray(a)
            ? a.some((x) => String(x).toLowerCase().includes(needle))
            : false;

        return (
          inTxt(r.name) ||
          inTxt(r.description) ||
          inTxt(r.category) ||
          inArr(r.objectives) ||
          inArr(r.topics)
        );
      });
    },
  });
}

export function useUpdateCampaignTier() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      tiers,
    }: {
      id: string;
      tiers: string[] | null;
    }) => {
      const { error } = await supabase
        .from(DatabaseTables.CampaignsCatalog)
        .update({ tiers })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({
        queryKey: [DatabaseTables.CampaignsCatalog],
      });
      toast.success("Tier updated");
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed to update tier"),
  });
}

export function useToggleCampaignHidden() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, hidden }: { id: string; hidden: boolean }) => {
      const { error } = await supabase
        .from(DatabaseTables.CampaignsCatalog)
        .update({ hidden })
        .eq("id", id);
      if (error) throw error;
      return { id, hidden };
    },
    onSuccess: ({ hidden }) => {
      qc.invalidateQueries({ queryKey: [DatabaseTables.CampaignsCatalog] });
      toast.success(hidden ? "Campaign hidden" : "Campaign visible");
    },
    onError: (e: any) =>
      toast.error(e?.message ?? "Failed to update visibility"),
  });
}

export function useBulkUpdateCampaignTier() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ ids, tier }: { ids: string[]; tier: string }) => {
      if (!ids.length) return;
      const { error } = await supabase
        .from(DatabaseTables.CampaignsCatalog)
        .update({ tier })
        .in("id", ids);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({
        queryKey: [DatabaseTables.CampaignsCatalog],
      });
      toast.success("Tier set for selected");
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed to bulk update"),
  });
}

export function useBulkDeleteCampaigns() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async ({ ids }: BulkDeletePayload) => {
      if (!ids || ids.length === 0) return;
      const { error } = await supabase
        .from(DatabaseTables.CampaignsCatalog)
        .delete()
        .in("id", ids);

      if (error) throw error;
      return ids;
    },
    onSuccess: (ids) => {
      qc.invalidateQueries({
        queryKey: [DatabaseTables.CampaignsCatalog],
      });
      toast.success(
        `${ids.length} campaign${
          ids.length > 1 ? "s" : ""
        } removed successfully.`
      );
    },
    onError: (err: any) => toast.error(err?.message ?? "Failed to delete."),
  });
}

export function useUpsertCatalogCampaign() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async (payload: Campaign) => {
      const query = payload.id
        ? supabase
            .from(DatabaseTables.CampaignsCatalog)
            .update(payload)
            .eq("id", payload.id)
            .select()
            .single()
        : supabase
            .from(DatabaseTables.CampaignsCatalog)
            .insert(payload)
            .select()
            .single();

      const { data, error } = await query;
      if (error) throw error;
      return data;
    },
    onSuccess: (_data, variables) => {
      // Invalidate the list and (optionally) the detail row
      qc.invalidateQueries({ queryKey: [DatabaseTables.CampaignsCatalog] });
      if (variables?.id) {
        qc.invalidateQueries({
          queryKey: [DatabaseTables.CampaignsCatalog, variables.id],
        });
      }
      toast.success("Campaign saved");
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed to save"),
  });
}
