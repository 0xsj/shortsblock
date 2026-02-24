/* ShortsBlock — Shared Types */

export interface DailyStats {
  blocked: number;
  timeSavedMs: number;
}

export interface ExtensionState {
  isActive: boolean;
  totalBlocked: number;
  totalTimeSavedMs: number;
  dailyStats: Record<string, DailyStats>;
}

// ——— Messages (content/popup → background) ———

export type Message =
  | { type: "GET_STATE" }
  | { type: "TOGGLE_ACTIVE" }
  | { type: "SHORTS_BLOCKED"; count: number }
  | { type: "GET_STATS" };

// ——— Responses (background → content/popup) ———

export interface GetStateResponse {
  isActive: boolean;
}

export interface ToggleActiveResponse {
  isActive: boolean;
}

export interface ShortsBlockedResponse {
  ok: boolean;
}

export interface GetStatsResponse {
  isActive: boolean;
  totalBlocked: number;
  totalTimeSavedMs: number;
  today: DailyStats;
  week: DailyStats;
  allTime: DailyStats;
}

// ——— Background → content push messages ———

export interface StateChangedMessage {
  type: "STATE_CHANGED";
  isActive: boolean;
}
