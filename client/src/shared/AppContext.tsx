/* AppContext.tsx */
import { createContext } from "react";
import { AppState } from "../models/general.models";
import type { Campaign } from "../models/campaign.models";

/* interface only holds the *shape* */
export interface AppContextModel {
	state: AppState | null;
	setState: React.Dispatch<React.SetStateAction<AppState | null>>;
	/**
	 * Every campaign row that was loaded, before the filters and the tab
	 * narrow it down to `state.allCampaigns.data`. LIST from `data`; LOOK A
	 * ROW UP BY ITS ID here (a filter can keep a campaign and hide the paid
	 * social campaign that goes with it). It sits beside the state, not in
	 * it, because `updateState` deep-copies the whole state on every filter
	 * click and this list can be long.
	 */
	unfilteredCampaigns?: Campaign[];
}

/* this is the *value* React needs at runtime */
export const AppContext = createContext<AppContextModel>({
	state: null,
	setState: () => {},
});

/* keep a default export if you prefer */
export default AppContext;
