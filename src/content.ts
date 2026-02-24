/* ShortsBlock — Content Script */

import type {
  GetStateResponse,
  GetFilterResponse,
  StateChangedMessage,
  FilterChangedMessage,
  ContentFilterState,
} from "./types";

const SHORTS_PATH_RE = /^\/shorts\/([a-zA-Z0-9_-]+)/;
const RENDERER_SELECTOR =
  "ytd-rich-item-renderer, ytd-video-renderer, ytd-grid-video-renderer, " +
  "ytd-compact-video-renderer, ytd-reel-shelf-renderer, ytd-rich-shelf-renderer, " +
  "ytd-notification-renderer, ytd-shelf-renderer";

const FILTERED_ATTR = "data-sb-filtered";

let isActive = true;
let isFocusModeActive = false;
let filterActive = false;
let filterKeywords: string[] = [];
let pendingCount = 0;
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let filterDebounceTimer: ReturnType<typeof setTimeout> | null = null;

// ——— Shorts blocking (class toggle) ———

function activate(): void {
  document.documentElement.classList.add("shortsblock-active");
  isActive = true;
}

function deactivate(): void {
  document.documentElement.classList.remove("shortsblock-active");
  isActive = false;
}

// ——— Focus Mode (class toggle) ———

function activateFocusMode(): void {
  document.documentElement.classList.add("focusmode-active");
  isFocusModeActive = true;
}

function deactivateFocusMode(): void {
  document.documentElement.classList.remove("focusmode-active");
  isFocusModeActive = false;
}

// ——— Keyword Filter Engine ———

function matchesKeywords(text: string): boolean {
  const lower = text.toLowerCase();
  return filterKeywords.some((kw) => lower.includes(kw));
}

function applyKeywordFilter(root?: Document | Element): void {
  if (!filterActive || filterKeywords.length === 0) {
    removeKeywordFiltering();
    return;
  }

  const container = root || document;
  const renderers = container.querySelectorAll(RENDERER_SELECTOR);

  for (const renderer of renderers) {
    const titleEl = renderer.querySelector("#video-title");
    const channelEl = renderer.querySelector("ytd-channel-name");
    const titleText = titleEl?.textContent ?? "";
    const channelText = channelEl?.textContent ?? "";

    if (matchesKeywords(titleText) || matchesKeywords(channelText)) {
      (renderer as HTMLElement).style.display = "none";
      renderer.setAttribute(FILTERED_ATTR, "");
    } else if (renderer.hasAttribute(FILTERED_ATTR)) {
      (renderer as HTMLElement).style.display = "";
      renderer.removeAttribute(FILTERED_ATTR);
    }
  }
}

function removeKeywordFiltering(): void {
  const filtered = document.querySelectorAll(`[${FILTERED_ATTR}]`);
  for (const el of filtered) {
    (el as HTMLElement).style.display = "";
    el.removeAttribute(FILTERED_ATTR);
  }
}

function scheduleKeywordFilter(): void {
  if (filterDebounceTimer) clearTimeout(filterDebounceTimer);
  filterDebounceTimer = setTimeout(() => {
    filterDebounceTimer = null;
    applyKeywordFilter();
  }, 300);
}

// ——— Request initial state from background ———

chrome.runtime
  .sendMessage({ type: "GET_STATE" })
  .then((response: GetStateResponse) => {
    if (response) {
      if (response.isActive) activate();
      else deactivate();

      if (response.isFocusModeActive) activateFocusMode();
      else deactivateFocusMode();
    }
  })
  .catch(() => {});

chrome.runtime
  .sendMessage({ type: "GET_FILTER" })
  .then((response: GetFilterResponse) => {
    if (response?.filter) {
      filterActive = response.filter.isFilterActive;
      filterKeywords = response.filter.keywords;
      applyKeywordFilter();
    }
  })
  .catch(() => {});

// Default to active until we hear back
activate();

// Listen for push messages from background
chrome.runtime.onMessage.addListener(
  (msg: StateChangedMessage | FilterChangedMessage, _sender, _sendResponse) => {
    if (msg.type === "STATE_CHANGED") {
      if (msg.isActive) {
        activate();
        observeAndCount();
        checkForShortsPage();
      } else {
        deactivate();
      }

      if (msg.isFocusModeActive) {
        activateFocusMode();
      } else {
        deactivateFocusMode();
      }
    }

    if (msg.type === "FILTER_CHANGED") {
      filterActive = msg.filter.isFilterActive;
      filterKeywords = msg.filter.keywords;
      applyKeywordFilter();
    }

    return undefined;
  }
);

// Count Shorts links hidden by CSS and report to background
function countShortsElements(root?: Document | Element): number {
  if (!isActive) return 0;
  const links = (root || document).querySelectorAll('a[href*="/shorts/"]');
  let count = 0;
  for (const link of links) {
    const renderer = link.closest(RENDERER_SELECTOR);
    if (renderer) count++;
  }
  return count;
}

// Batch and flush blocked counts to background
function reportBlocked(count: number): void {
  if (count <= 0) return;
  pendingCount += count;
  if (!flushTimer) {
    flushTimer = setTimeout(flushBlocked, 1000);
  }
}

function flushBlocked(): void {
  flushTimer = null;
  if (pendingCount > 0) {
    chrome.runtime
      .sendMessage({ type: "SHORTS_BLOCKED", count: pendingCount })
      .catch(() => {}); // suppress error if background inactive
    pendingCount = 0;
  }
}

// Redirect /shorts/VIDEO_ID → /watch?v=VIDEO_ID (SPA fallback)
function checkForShortsPage(): void {
  if (!isActive) return;
  const match = location.pathname.match(SHORTS_PATH_RE);
  if (match) {
    const videoId = match[1];
    location.replace("/watch?v=" + videoId);
  }
}

// MutationObserver to catch dynamically loaded content
let observer: MutationObserver | null = null;

function observeAndCount(): void {
  if (observer) observer.disconnect();
  if (!isActive) return;

  const seen = new WeakSet();

  observer = new MutationObserver((mutations) => {
    if (!isActive) return;
    let count = 0;
    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) {
        if (node.nodeType !== 1) continue;
        if (seen.has(node)) continue;
        seen.add(node);

        const el = node as Element;
        const links = el.querySelectorAll
          ? el.querySelectorAll('a[href*="/shorts/"]')
          : [];
        for (const link of links) {
          const renderer = link.closest(RENDERER_SELECTOR);
          if (renderer && !seen.has(renderer)) {
            seen.add(renderer);
            count++;
          }
        }
      }
    }
    if (count > 0) reportBlocked(count);

    // Apply keyword filter on new content (debounced)
    if (filterActive && filterKeywords.length > 0) {
      scheduleKeywordFilter();
    }
  });

  const target = document.body || document.documentElement;
  observer.observe(target, { childList: true, subtree: true });
}

// SPA navigation handlers
function onNavigate(): void {
  if (!isActive) return;
  checkForShortsPage();
  setTimeout(() => {
    const count = countShortsElements();
    reportBlocked(count);
    applyKeywordFilter();
  }, 500);
}

// YouTube fires this custom event on SPA navigation
document.addEventListener("yt-navigate-finish", onNavigate);
window.addEventListener("popstate", onNavigate);

// Initial setup once DOM is ready
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => {
    checkForShortsPage();
    observeAndCount();
    const count = countShortsElements();
    reportBlocked(count);
    applyKeywordFilter();
  });
} else {
  checkForShortsPage();
  observeAndCount();
  const count = countShortsElements();
  reportBlocked(count);
  applyKeywordFilter();
}
