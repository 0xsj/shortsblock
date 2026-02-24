/* ShortsBlock — Content Script */

import type { GetStateResponse, StateChangedMessage } from "./types";

const SHORTS_PATH_RE = /^\/shorts\/([a-zA-Z0-9_-]+)/;
const RENDERER_SELECTOR =
  "ytd-rich-item-renderer, ytd-video-renderer, ytd-grid-video-renderer, " +
  "ytd-compact-video-renderer, ytd-reel-shelf-renderer, ytd-rich-shelf-renderer, " +
  "ytd-notification-renderer, ytd-shelf-renderer";

let isActive = true;
let pendingCount = 0;
let flushTimer: ReturnType<typeof setTimeout> | null = null;

// Apply active class immediately (before DOM renders)
function activate(): void {
  document.documentElement.classList.add("shortsblock-active");
  isActive = true;
}

function deactivate(): void {
  document.documentElement.classList.remove("shortsblock-active");
  isActive = false;
}

// Request initial state from background
chrome.runtime.sendMessage({ type: "GET_STATE" }).then((response: GetStateResponse) => {
  if (response && response.isActive) {
    activate();
  } else {
    deactivate();
  }
}).catch(() => {});

// Default to active until we hear back
activate();

// Listen for toggle messages from background/popup
chrome.runtime.onMessage.addListener((msg: StateChangedMessage, _sender, _sendResponse) => {
  if (msg.type === "STATE_CHANGED") {
    if (msg.isActive) {
      activate();
      observeAndCount();
      checkForShortsPage();
    } else {
      deactivate();
    }
  }
  return undefined;
});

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
    chrome.runtime.sendMessage(
      { type: "SHORTS_BLOCKED", count: pendingCount }
    ).catch(() => {}); // suppress error if background inactive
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

// MutationObserver to catch dynamically loaded Shorts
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
  });
} else {
  checkForShortsPage();
  observeAndCount();
  const count = countShortsElements();
  reportBlocked(count);
}
