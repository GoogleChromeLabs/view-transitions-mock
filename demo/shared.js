/**
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

document.addEventListener("DOMContentLoaded", () => {
  const origin = window.location.origin;
  const iframe = document.getElementById("demo-iframe");

  // 1. Two-button tri-state Theme Switcher (no selection = system)
  const storageKey = "theme";
  const themeButtons = document.querySelectorAll(
    ".theme-btn[data-theme-value]",
  );

  const parseTheme = (value) =>
    value === "light" || value === "dark" ? value : null;

  const getStoredPreference = () => {
    try {
      return parseTheme(localStorage.getItem(storageKey));
    } catch {
      return null;
    }
  };

  const savePreference = (value) => {
    try {
      if (value) {
        localStorage.setItem(storageKey, value);
      } else {
        localStorage.removeItem(storageKey);
      }
    } catch {
      // Ignore storage errors in restricted browsing contexts
    }
  };

  let currentTheme = getStoredPreference();

  const syncIframeTheme = (theme) => {
    if (iframe?.contentWindow) {
      iframe.contentWindow.postMessage({ type: "vtm-theme", theme }, origin);
    }
  };

  const applyTheme = () => {
    if (currentTheme) {
      document.documentElement.setAttribute("data-theme", currentTheme);
    } else {
      document.documentElement.removeAttribute("data-theme");
    }

    themeButtons.forEach((btn) => {
      const isPressed = btn.getAttribute("data-theme-value") === currentTheme;
      btn.setAttribute("aria-pressed", String(isPressed));
    });

    syncIframeTheme(currentTheme);
  };

  themeButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const selectedTheme = parseTheme(btn.getAttribute("data-theme-value"));
      if (!selectedTheme) return;

      currentTheme = currentTheme === selectedTheme ? null : selectedTheme;
      savePreference(currentTheme);
      applyTheme();
    });
  });

  window.addEventListener("storage", (event) => {
    if (event.key !== storageKey && event.key !== null) return;
    const nextTheme = event.key === null ? null : parseTheme(event.newValue);
    if (nextTheme === currentTheme) return;
    currentTheme = nextTheme;
    applyTheme();
  });

  applyTheme();

  if (!iframe) return;

  // 2. Iframe Navigation Bar Controls
  const btnBack = document.getElementById("nav-back");
  const btnForward = document.getElementById("nav-forward");
  const btnReload = document.getElementById("nav-reload");
  const logContainer = document.getElementById("log");

  if (btnBack) {
    btnBack.addEventListener("click", () => {
      window.location.href = "../";
    });
  }

  if (btnForward) {
    btnForward.disabled = true;
  }

  if (btnReload) {
    btnReload.addEventListener("click", () => {
      if (logContainer) {
        logContainer.replaceChildren();
      }
      iframe.contentWindow?.location.reload();
    });
  }

  const syncIframe = () => {
    if (iframe?.contentWindow) {
      iframe.contentWindow.postMessage(
        { type: "vtm-theme", theme: currentTheme },
        origin,
      );
      iframe.contentWindow.postMessage({ type: "vtm-sync" }, origin);
    }
  };

  iframe.addEventListener("load", syncIframe);
  syncIframe();

  // 3. Sidebar Console Log Rendering
  const appendLog = ({
    kind = "log",
    badge = "log",
    message = "",
    meta = "",
  }) => {
    if (!logContainer) return;

    const li = document.createElement("li");
    li.className = `log-entry log-${kind}`;

    const metaRow = document.createElement("div");
    metaRow.className = "log-meta";

    const tag = document.createElement("span");
    tag.className = "log-tag";
    tag.textContent = badge;

    const time = document.createElement("span");
    time.textContent = meta;

    metaRow.append(tag, time);

    const body = document.createElement("div");
    body.textContent = message;

    li.append(metaRow, body);
    logContainer.appendChild(li);
    logContainer.scrollTop = logContainer.scrollHeight;
  };

  document.getElementById("clear-log")?.addEventListener("click", () => {
    logContainer?.replaceChildren();
  });

  // 4. Support Status & Mock Controls Bridge
  const stateLabels = {
    native: "Native",
    mocked: "Mocked",
    unsupported: "Unsupported",
  };

  const updateStatus = (states, activePreset) => {
    const entries = [
      ["status-doc", states.docState],
      ["status-types", states.typesState],
      ["status-scoped", states.scopedState],
    ];

    for (const [id, state] of entries) {
      const el = document.getElementById(id);
      if (el && state in stateLabels) {
        el.dataset.state = state;
        el.textContent = stateLabels[state];
      }
    }

    const isAnyMocked =
      states.docState === "mocked" ||
      states.typesState === "mocked" ||
      states.scopedState === "mocked";

    document.querySelectorAll(".mock-btn[data-preset]").forEach((btn) => {
      btn.classList.toggle(
        "is-active",
        isAnyMocked && btn.dataset.preset === activePreset,
      );
    });
  };

  const controlButtons = [
    { id: "register-auto", preset: "auto", options: null },
    {
      id: "register-norequiretypes",
      preset: "no-types",
      options: { requireTypes: false },
    },
    {
      id: "register-norequirescoped",
      preset: "no-scoped",
      options: { requireScoped: false },
    },
    { id: "register-forced", preset: "forced", options: { forced: true } },
  ];

  for (const cfg of controlButtons) {
    document.getElementById(cfg.id)?.addEventListener("click", () => {
      iframe.contentWindow?.postMessage(
        {
          type: "vtm-control",
          action: "register",
          preset: cfg.preset,
          options: cfg.options,
        },
        origin,
      );
    });
  }

  document.getElementById("unregister")?.addEventListener("click", () => {
    iframe.contentWindow?.postMessage(
      { type: "vtm-control", action: "unregister" },
      origin,
    );
  });

  window.addEventListener("message", (event) => {
    if (event.origin !== origin || event.source !== iframe.contentWindow) {
      return;
    }

    const data = event.data;
    if (!data || typeof data !== "object") return;

    if (data.type === "vtm-log" && data.entry) {
      appendLog(data.entry);
    } else if (data.type === "vtm-status" && data.states) {
      updateStatus(data.states, data.activePreset ?? null);
    }
  });

  // 5. Maximize / Restore Demo Window in a Modal Dialog
  const btnMaximize = document.getElementById("nav-maximize");
  const shellFrame = document.querySelector(".shell-frame");
  const shellMain = shellFrame?.parentElement;

  if (btnMaximize && shellFrame && shellMain) {
    const moveNode = (parent, node, referenceNode = null) => {
      if ("moveBefore" in Element.prototype) {
        parent.moveBefore(node, referenceNode);
      } else {
        parent.insertBefore(node, referenceNode);
      }
    };

    const dialog = document.createElement("dialog");
    dialog.className = "shell-dialog";
    dialog.setAttribute("closedby", "any");
    dialog.setAttribute("aria-label", iframe?.title || "Maximized demo");
    document.body.append(dialog);

    let originalNextSibling = null;

    const syncMaximizeButton = (isMaximized) => {
      const label = isMaximized ? "Restore size" : "Maximize";
      btnMaximize.setAttribute("aria-pressed", String(isMaximized));
      btnMaximize.setAttribute("aria-label", label);
      btnMaximize.title = label;
    };

    const maximize = () => {
      if (dialog.open) return;
      originalNextSibling = shellFrame.nextSibling;
      moveNode(dialog, shellFrame, null);
      dialog.showModal();
      syncMaximizeButton(true);
      btnMaximize.focus({ preventScroll: true });
    };

    const restore = () => {
      if (shellFrame.parentElement !== shellMain) {
        moveNode(shellMain, shellFrame, originalNextSibling);
      }
      originalNextSibling = null;
      syncMaximizeButton(false);
    };

    btnMaximize.addEventListener("click", () => {
      if (dialog.open) {
        dialog.close();
        restore();
        btnMaximize.focus({ preventScroll: true });
      } else {
        maximize();
      }
    });

    dialog.addEventListener("close", () => {
      dialog.returnValue = "";
      if (shellFrame.parentElement !== shellMain) {
        restore();
        btnMaximize.focus({ preventScroll: true });
      }
    });

    // Light-dismiss fallback for browsers without closedby support
    if (!("closedBy" in HTMLDialogElement.prototype)) {
      const isOutside = (e) => {
        const rect = dialog.getBoundingClientRect();
        return (
          e.clientX < rect.left ||
          e.clientX > rect.right ||
          e.clientY < rect.top ||
          e.clientY > rect.bottom
        );
      };
      let pressedOutside = false;
      dialog.addEventListener("pointerdown", (e) => {
        pressedOutside = e.target === dialog && isOutside(e);
      });
      dialog.addEventListener("pointerup", (e) => {
        if (pressedOutside && e.target === dialog && isOutside(e)) {
          dialog.close();
        }
        pressedOutside = false;
      });
    }
  }
});
