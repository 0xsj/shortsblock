/* ShortsBlock — Options Page Script */

import type {
  ContentFilterState,
  GetFilterResponse,
  UpdateFilterResponse,
} from "../types";

function $<T extends HTMLElement>(sel: string): T {
  const el = document.querySelector<T>(sel);
  if (!el) throw new Error(`Element not found: ${sel}`);
  return el;
}

const filterToggleEl = $<HTMLInputElement>("#toggle-filter");
const keywordInputEl = $<HTMLInputElement>("#keyword-input");
const addBtn = $<HTMLElement>("#add-keyword");
const tagsContainer = $<HTMLElement>("#keyword-tags");
const emptyStateEl = $<HTMLElement>("#empty-state");
const saveStatusEl = $<HTMLElement>("#save-status");

let filter: ContentFilterState = {
  isFilterActive: false,
  keywords: [],
};

let statusTimer: ReturnType<typeof setTimeout> | null = null;

// ——— Render ———

function renderTags(): void {
  tagsContainer.innerHTML = "";

  for (const keyword of filter.keywords) {
    const tag = document.createElement("span");
    tag.className = "keyword-tag";
    tag.textContent = keyword;

    const removeBtn = document.createElement("button");
    removeBtn.className = "remove-keyword";
    removeBtn.textContent = "\u00d7";
    removeBtn.addEventListener("click", () => removeKeyword(keyword));

    tag.appendChild(removeBtn);
    tagsContainer.appendChild(tag);
  }

  emptyStateEl.classList.toggle("hidden", filter.keywords.length > 0);
}

function showSaved(): void {
  saveStatusEl.textContent = "Saved";
  if (statusTimer) clearTimeout(statusTimer);
  statusTimer = setTimeout(() => {
    saveStatusEl.textContent = "";
  }, 1500);
}

// ——— Actions ———

function sendUpdate(): void {
  chrome.runtime
    .sendMessage({ type: "UPDATE_FILTER", filter })
    .then((response: UpdateFilterResponse) => {
      if (response?.ok) {
        filter = response.filter;
        renderTags();
        showSaved();
      }
    })
    .catch(() => {});
}

function addKeyword(): void {
  const value = keywordInputEl.value.toLowerCase().trim();
  if (!value) return;
  if (filter.keywords.includes(value)) {
    keywordInputEl.value = "";
    return;
  }

  filter.keywords = [...filter.keywords, value];
  keywordInputEl.value = "";
  sendUpdate();
}

function removeKeyword(keyword: string): void {
  filter.keywords = filter.keywords.filter((kw) => kw !== keyword);
  sendUpdate();
}

// ——— Events ———

filterToggleEl.addEventListener("change", () => {
  filter.isFilterActive = filterToggleEl.checked;
  sendUpdate();
});

addBtn.addEventListener("click", addKeyword);

keywordInputEl.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    addKeyword();
  }
});

// ——— Init ———

chrome.runtime
  .sendMessage({ type: "GET_FILTER" })
  .then((response: GetFilterResponse) => {
    if (response?.filter) {
      filter = response.filter;
      filterToggleEl.checked = filter.isFilterActive;
      renderTags();
    }
  })
  .catch(() => {});
