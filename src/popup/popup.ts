/* ShortsBlock — Popup Script */

import type {
  GetStatsResponse,
  ToggleActiveResponse,
  ToggleFocusModeResponse,
  GetFilterResponse,
} from "../types";

type StatPeriod = "today" | "week" | "allTime";

function $<T extends HTMLElement>(sel: string): T {
  const el = document.querySelector<T>(sel);
  if (!el) throw new Error(`Element not found: ${sel}`);
  return el;
}

const toggleEl = $<HTMLInputElement>("#toggle-active");
const statusEl = $<HTMLElement>("#status");
const totalBlockedEl = $<HTMLElement>("#total-blocked");
const totalTimeEl = $<HTMLElement>("#total-time");
const periodBlockedEl = $<HTMLElement>("#period-blocked");
const periodTimeEl = $<HTMLElement>("#period-time");
const focusToggleEl = $<HTMLInputElement>("#toggle-focus");
const keywordCountEl = $<HTMLElement>("#keyword-count");
const manageBtn = $<HTMLElement>("#manage-filter");

let stats: GetStatsResponse | null = null;
let currentPeriod: StatPeriod = "today";

// ——— Formatting ———

function formatNumber(n: number): string {
  if (n >= 1000000) return (n / 1000000).toFixed(1) + "M";
  if (n >= 1000) return (n / 1000).toFixed(1) + "K";
  return n.toString();
}

function formatTime(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  if (totalSeconds < 60) return totalSeconds + "s";
  const totalMinutes = Math.floor(totalSeconds / 60);
  if (totalMinutes < 60) return totalMinutes + "m";
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours < 24) return hours + "h " + mins + "m";
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return days + "d " + remHours + "h";
}

// ——— Render ———

function render(): void {
  if (!stats) return;

  // Toggle state
  toggleEl.checked = stats.isActive;
  statusEl.textContent = stats.isActive ? "Blocking Shorts" : "Paused";
  statusEl.classList.toggle("paused", !stats.isActive);

  // Focus mode toggle
  focusToggleEl.checked = stats.isFocusModeActive;

  // Hero stats
  totalBlockedEl.textContent = formatNumber(stats.totalBlocked);
  totalTimeEl.textContent = formatTime(stats.totalTimeSavedMs);

  // Period stats
  const period = stats[currentPeriod];
  if (period) {
    periodBlockedEl.textContent = formatNumber(period.blocked);
    periodTimeEl.textContent = formatTime(period.timeSavedMs);
  }
}

// ——— Data ———

function fetchStats(): void {
  chrome.runtime
    .sendMessage({ type: "GET_STATS" })
    .then((response: GetStatsResponse) => {
      if (response) {
        stats = response;
        render();
      }
    })
    .catch(() => {});
}

function fetchFilterCount(): void {
  chrome.runtime
    .sendMessage({ type: "GET_FILTER" })
    .then((response: GetFilterResponse) => {
      if (response?.filter) {
        keywordCountEl.textContent = String(response.filter.keywords.length);
      }
    })
    .catch(() => {});
}

// ——— Events ———

toggleEl.addEventListener("change", () => {
  chrome.runtime
    .sendMessage({ type: "TOGGLE_ACTIVE" })
    .then((response: ToggleActiveResponse) => {
      if (response && stats) {
        stats.isActive = response.isActive;
        render();
      }
    })
    .catch(() => {});
});

focusToggleEl.addEventListener("change", () => {
  chrome.runtime
    .sendMessage({ type: "TOGGLE_FOCUS_MODE" })
    .then((response: ToggleFocusModeResponse) => {
      if (response && stats) {
        stats.isFocusModeActive = response.isFocusModeActive;
        render();
      }
    })
    .catch(() => {});
});

manageBtn.addEventListener("click", () => {
  chrome.runtime.openOptionsPage();
});

document.querySelectorAll<HTMLElement>(".tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelector(".tab.active")?.classList.remove("active");
    tab.classList.add("active");
    currentPeriod = (tab.dataset.period as StatPeriod) || "today";
    render();
  });
});

// ——— Init ———
fetchStats();
fetchFilterCount();
