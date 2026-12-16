import { SelectionsSource, SelectionStatus } from "@/shared/shared.models";
import { Assets } from "./general.models";
import { Creatives } from "./campaign.models";
import { BespokeBrief } from "./bespokeBrief.models";

// types/db.ts
export type Selection = {
  id: string;
  assets?: Assets | null;
  practice_id: string;
  campaign_id: string;
  from_date: string; // ISO date (YYYY-MM-DD)
  to_date: string; // ISO date
  status: SelectionStatus;
  notes: string | null;
  bespoke: boolean;
  created_by: string | null;
  updated_at: string;
  reference_links: string[];
  bespoke_campaign_id?: string;
};

export type AddSelectionInput = {
  campaign_id?: string;
  from_date?: string; // 'YYYY-MM-DD'
  to_date?: string; // 'YYYY-MM-DD'
  status?: SelectionStatus; // default 'On Plan'
  notes?: string | null;
  bespoke?: boolean;
  source?: SelectionsSource;
};

export type UpdateSelectionInput = {
  id: string;
  patch: Partial<
    Pick<Selection, "from_date" | "to_date" | "status" | "notes" | "bespoke">
  >;
};

export interface Plans {
  data: PlanRow[];
  meta: {
    awaitingApproval: number;
    confirmed: number;
    inProgress: number;
    live: number;
    completed: number;
    onPlan: number;
    requested: number;
    total: number;
  };
}

export type PlanRow = {
  id: string;
  practice: string;
  campaign: string;
  category: string | null;
  source: string | null;
  tier: string | null;
  status: string;
  from: string; // date (YYYY-MM-DD)
  end: string; // date (YYYY-MM-DD)
  updated_at: string; // ISO timestamp
  notes: string;
  reference_links: string[];
  assets: any;
  event_type: string;
  objectives: string[];
  topics: string[];
  /** Old name; get_plans emits `practiceId`. Kept so existing readers still compile. */
  practiceid: string;
  /** The key get_plans really emits (`s.practice_id AS "practiceId"`). */
  practiceId?: string;
  bespoke_id: string;
  brief: BespokeBrief | null;
  creatives: Creatives[];
  markup_link: string | null;
  assets_link: string | null;
  markup_opened_at: string | null;
};

export type PlansFilter = {
  practiceIds?: string[] | null;
  status?: string | null;
  category?: string | null;
  source?: string | null;
  tier?: string | null;
  isBespoke?: boolean;
  limit?: number;
  offset?: number;
  search?: string | null;
};

export type BulkResultItem = {
  selection_id: string;
  notification_id?: string | null;
  practice_id?: string | null;
  status: "ok" | string;
};

export type RequestAssetsBulkResponse = {
  success: number;
  failed: number;
  results: BulkResultItem[];
  errors: { selection_id: string; error: string }[];
};
