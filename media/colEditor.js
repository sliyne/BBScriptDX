const vscode = acquireVsCodeApi();

const state = {
  entries: [],
  selectedEntryIndex: null,
};

const entryListEl = document.getElementById("entry-list");
const displayPlaceholderEl = document.getElementById("display-placeholder");
const rightTopPlaceholderEl = document.getElementById("right-top-placeholder");
const rightBottomPlaceholderEl = document.getElementById("right-bottom-placeholder");

function render() {
  renderEntryList();
  renderPlaceholders();
}

function renderError(errorText) {
  entryListEl.innerHTML = "";
  displayPlaceholderEl.textContent = `Could not load COL JSON: ${errorText}`;
  rightTopPlaceholderEl.textContent = "Could not load selected entry data.";
  rightBottomPlaceholderEl.textContent = "Could not load box list data.";
}

function renderEntryList() {
  entryListEl.innerHTML = "";

  if (!state.entries.length) {
    const empty = document.createElement("div");
    empty.className = "entry-item";
    empty.textContent = "No entries found.";
    entryListEl.appendChild(empty);
    return;
  }

  for (const entry of state.entries) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "entry-item";
    if (entry.index === state.selectedEntryIndex) {
      button.classList.add("selected");
    }
    button.textContent = entry.name;
    button.title = entry.name;
    button.addEventListener("click", () => {
      state.selectedEntryIndex = entry.index;
      render();
    });
    entryListEl.appendChild(button);
  }
}

function renderPlaceholders() {
  const selected =
    state.entries.find((entry) => entry.index === state.selectedEntryIndex) || null;

  if (!selected) {
    displayPlaceholderEl.textContent = "Select an entry name from the left panel.";
    rightTopPlaceholderEl.textContent = "Future selected-entry data will appear here.";
    rightBottomPlaceholderEl.textContent =
      "Future box list and controls will appear here.";
    return;
  }

  displayPlaceholderEl.textContent = `Selected entry: ${selected.name}`;
  rightTopPlaceholderEl.textContent = `Selected entry placeholder: ${selected.name}`;
  rightBottomPlaceholderEl.textContent =
    `Future box list placeholder for ${selected.name}`;
}

window.addEventListener("message", (event) => {
  const message = event.data;
  if (!message || typeof message !== "object") {
    return;
  }

  if (message.type === "documentState") {
    if (message.error) {
      renderError(message.error);
      return;
    }

    state.entries = Array.isArray(message.entries) ? message.entries : [];

    if (state.entries.length === 0) {
      state.selectedEntryIndex = null;
    } else if (
      state.selectedEntryIndex === null ||
      !state.entries.some((entry) => entry.index === state.selectedEntryIndex)
    ) {
      state.selectedEntryIndex = state.entries[0].index;
    }

    render();
  }
});

vscode.postMessage({ type: "ready" });