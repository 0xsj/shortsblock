/* ShortsBlock — Background Service Worker */

import type {
  ExtensionState,
  ContentFilterState,
  Message,
  GetStateResponse,
  ToggleActiveResponse,
  ShortsBlockedResponse,
  GetStatsResponse,
  ToggleFocusModeResponse,
  GetFilterResponse,
  UpdateFilterResponse,
  StateChangedMessage,
  FilterChangedMessage,
} from "./types";

const SECONDS_PER_SHORT = 30;
const MS_PER_SHORT = SECONDS_PER_SHORT * 1000;
const SAVE_ALARM = "shortsblock-save";
const MAX_DAILY_STATS_DAYS = 90;
const RULESET_ID = "shorts_redirect";

// State
let state: ExtensionState = {
  isActive: true,
  isFocusModeActive: false,
  totalBlocked: 0,
  totalTimeSavedMs: 0,
  dailyStats: {},
};

let filterState: ContentFilterState = {
  isFilterActive: false,
  keywords: [],
};

// ——— Storage ———

async function loadState(): Promise<void> {
  try {
    const result = await chrome.storage.local.get("shortsblock_state");
    if (result.shortsblock_state) {
      state = { ...state, ...result.shortsblock_state };
    }
  } catch (e) {
    console.error("ShortsBlock: failed to load state", e);
  }
}

async function saveState(): Promise<void> {
  try {
    pruneOldStats();
    await chrome.storage.local.set({ shortsblock_state: state });
  } catch (e) {
    console.error("ShortsBlock: failed to save state", e);
  }
}

async function loadFilterState(): Promise<void> {
  try {
    const result = await chrome.storage.sync.get("shortsblock_filter");
    if (result.shortsblock_filter) {
      filterState = { ...filterState, ...result.shortsblock_filter };
    }
  } catch (e) {
    console.error("ShortsBlock: failed to load filter state", e);
  }
}

async function saveFilterState(): Promise<void> {
  try {
    await chrome.storage.sync.set({ shortsblock_filter: filterState });
  } catch (e) {
    console.error("ShortsBlock: failed to save filter state", e);
  }
}

function pruneOldStats(): void {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - MAX_DAILY_STATS_DAYS);
  const cutoffStr = cutoff.toISOString().slice(0, 10);
  for (const date of Object.keys(state.dailyStats)) {
    if (date < cutoffStr) {
      delete state.dailyStats[date];
    }
  }
}

// ——— Daily stats ———

function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function addBlocked(count: number): void {
  const timeSaved = count * MS_PER_SHORT;
  state.totalBlocked += count;
  state.totalTimeSavedMs += timeSaved;

  const key = todayKey();
  if (!state.dailyStats[key]) {
    state.dailyStats[key] = { blocked: 0, timeSavedMs: 0 };
  }
  state.dailyStats[key].blocked += count;
  state.dailyStats[key].timeSavedMs += timeSaved;
}

function getStatsForPeriod(days: number): { blocked: number; timeSavedMs: number } {
  let blocked = 0;
  let timeSavedMs = 0;
  const now = new Date();
  for (let i = 0; i < days; i++) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    if (state.dailyStats[key]) {
      blocked += state.dailyStats[key].blocked;
      timeSavedMs += state.dailyStats[key].timeSavedMs;
    }
  }
  return { blocked, timeSavedMs };
}

// ——— DNR ruleset toggle ———

async function updateRuleset(): Promise<void> {
  try {
    if (state.isActive) {
      await chrome.declarativeNetRequest.updateEnabledRulesets({
        enableRulesetIds: [RULESET_ID],
      });
    } else {
      await chrome.declarativeNetRequest.updateEnabledRulesets({
        disableRulesetIds: [RULESET_ID],
      });
    }
  } catch (e) {
    console.error("ShortsBlock: failed to update ruleset", e);
  }
}

// ——— Filter helpers ———

function normalizeKeywords(keywords: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const kw of keywords) {
    const normalized = kw.toLowerCase().trim();
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized);
      result.push(normalized);
    }
  }
  return result;
}

// ——— Messaging ———

type MessageResponse =
  | GetStateResponse
  | ToggleActiveResponse
  | ShortsBlockedResponse
  | GetStatsResponse
  | ToggleFocusModeResponse
  | GetFilterResponse
  | UpdateFilterResponse
  | { error: string };

chrome.runtime.onMessage.addListener(
  (msg: Message, _sender, sendResponse: (response: MessageResponse) => void) => {
    switch (msg.type) {
      case "GET_STATE":
        sendResponse({
          isActive: state.isActive,
          isFocusModeActive: state.isFocusModeActive,
        });
        break;

      case "TOGGLE_ACTIVE":
        state.isActive = !state.isActive;
        updateRuleset();
        saveState();
        notifyAllTabs({
          type: "STATE_CHANGED",
          isActive: state.isActive,
          isFocusModeActive: state.isFocusModeActive,
        });
        sendResponse({ isActive: state.isActive });
        break;

      case "SHORTS_BLOCKED":
        if (msg.count > 0) {
          addBlocked(msg.count);
        }
        sendResponse({ ok: true });
        break;

      case "GET_STATS":
        sendResponse({
          isActive: state.isActive,
          isFocusModeActive: state.isFocusModeActive,
          totalBlocked: state.totalBlocked,
          totalTimeSavedMs: state.totalTimeSavedMs,
          today: getStatsForPeriod(1),
          week: getStatsForPeriod(7),
          allTime: {
            blocked: state.totalBlocked,
            timeSavedMs: state.totalTimeSavedMs,
          },
        });
        break;

      case "TOGGLE_FOCUS_MODE":
        state.isFocusModeActive = !state.isFocusModeActive;
        saveState();
        notifyAllTabs({
          type: "STATE_CHANGED",
          isActive: state.isActive,
          isFocusModeActive: state.isFocusModeActive,
        });
        sendResponse({ isFocusModeActive: state.isFocusModeActive });
        break;

      case "GET_FILTER":
        sendResponse({ filter: filterState });
        break;

      case "UPDATE_FILTER":
        filterState = {
          isFilterActive: msg.filter.isFilterActive,
          keywords: normalizeKeywords(msg.filter.keywords),
        };
        saveFilterState();
        notifyAllTabsFilterChanged({
          type: "FILTER_CHANGED",
          filter: filterState,
        });
        sendResponse({ ok: true, filter: filterState });
        break;

      default:
        sendResponse({ error: "unknown message type" });
    }
    return true; // keep channel open for async sendResponse
  }
);

async function notifyAllTabs(msg: StateChangedMessage): Promise<void> {
  try {
    const tabs = await chrome.tabs.query({ url: "*://*.youtube.com/*" });
    for (const tab of tabs) {
      if (tab.id != null) {
        chrome.tabs.sendMessage(tab.id, msg).catch(() => {});
      }
    }
  } catch (_e) {
    // tabs API may not be available
  }
}

async function notifyAllTabsFilterChanged(msg: FilterChangedMessage): Promise<void> {
  try {
    const tabs = await chrome.tabs.query({ url: "*://*.youtube.com/*" });
    for (const tab of tabs) {
      if (tab.id != null) {
        chrome.tabs.sendMessage(tab.id, msg).catch(() => {});
      }
    }
  } catch (_e) {
    // tabs API may not be available
  }
}

// ——— Alarms (periodic save) ———

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === SAVE_ALARM) {
    saveState();
  }
});

// ——— Init ———

async function init(): Promise<void> {
  await loadState();
  await loadFilterState();
  await updateRuleset();
}

chrome.runtime.onInstalled.addListener(async () => {
  await init();
  chrome.alarms.create(SAVE_ALARM, { periodInMinutes: 1 });
});

chrome.runtime.onStartup.addListener(async () => {
  await init();
  chrome.alarms.create(SAVE_ALARM, { periodInMinutes: 1 });
});

// Also load state immediately when service worker starts
init();
