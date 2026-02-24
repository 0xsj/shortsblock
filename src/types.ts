/* ShortsBlock — Shared Types */

export interface DailyStats {
  blocked: number;
  timeSavedMs: number;
}

export interface ExtensionState {
  isActive: boolean;
  isFocusModeActive: boolean;
  totalBlocked: number;
  totalTimeSavedMs: number;
  dailyStats: Record<string, DailyStats>;
}

export interface ContentFilterState {
  isFilterActive: boolean;
  keywords: string[]; // lowercased, trimmed, deduplicated
}

// ——— Messages (content/popup/options → background) ———

export type Message =
  | { type: "GET_STATE" }
  | { type: "TOGGLE_ACTIVE" }
  | { type: "SHORTS_BLOCKED"; count: number }
  | { type: "GET_STATS" }
  | { type: "TOGGLE_FOCUS_MODE" }
  | { type: "GET_FILTER" }
  | { type: "UPDATE_FILTER"; filter: ContentFilterState };

// ——— Responses (background → content/popup/options) ———

export interface GetStateResponse {
  isActive: boolean;
  isFocusModeActive: boolean;
}

export interface ToggleActiveResponse {
  isActive: boolean;
}

export interface ShortsBlockedResponse {
  ok: boolean;
}

export interface GetStatsResponse {
  isActive: boolean;
  isFocusModeActive: boolean;
  totalBlocked: number;
  totalTimeSavedMs: number;
  today: DailyStats;
  week: DailyStats;
  allTime: DailyStats;
}

export interface ToggleFocusModeResponse {
  isFocusModeActive: boolean;
}

export interface GetFilterResponse {
  filter: ContentFilterState;
}

export interface UpdateFilterResponse {
  ok: boolean;
  filter: ContentFilterState;
}

// ——— Background → content push messages ———

export interface StateChangedMessage {
  type: "STATE_CHANGED";
  isActive: boolean;
  isFocusModeActive: boolean;
}

export interface FilterChangedMessage {
  type: "FILTER_CHANGED";
  filter: ContentFilterState;
}
