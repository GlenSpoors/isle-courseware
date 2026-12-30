"use client";

/**
 * One save experience for every dashboard page.
 *
 * - Any <form> on the page that the person edits is "unsaved" until it is submitted.
 * - <SaveBar> (shown at the top AND the bottom of the page) gives one green Save button and a plain
 *   sentence about the state next to it: "Unsaved changes", "Saving…", "Saved".
 * - Leaving the page (link, reload, closing the tab) while something is unsaved asks first.
 * Forms opt out with data-no-guard (search boxes, filters).
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { Button } from "@components/ui/button";

type State = "clean" | "dirty" | "saving" | "saved";
const dirty = new Set<HTMLFormElement>();
let state: State = "clean";
let savedTimer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
    listeners.add(l);
    return () => {
        listeners.delete(l);
    };
};
const snapshot = () => state;

function prune() {
    dirty.forEach((f) => {
        if (!f.isConnected) dirty.delete(f);
    });
}
function set(next: State) {
    if (state !== next) {
        state = next;
        emit();
    }
}
export const hasUnsavedChanges = () => {
    prune();
    return dirty.size > 0;
};

function guardable(target: EventTarget | null): HTMLFormElement | null {
    const el = target as HTMLElement | null;
    if (!el || !el.closest) return null;
    const form = el.closest("form") as HTMLFormElement | null;
    if (!form || form.hasAttribute("data-no-guard")) return null;
    if (form.closest("[role=dialog]")) return null;
    if (el.closest("[data-no-guard]")) return null;
    if ((el as HTMLInputElement).type === "search") return null;
    // only forms that can be saved
    if (!form.querySelector("button[type=submit], input[type=submit]"))
        return null;
    return form;
}

// A drop-down keeps a hidden <select> beside it, which sends a "change" each time its value is set,
// also when the page fills in the saved settings. That is an edit only after the person has used the form.
const touched = new WeakSet<HTMLFormElement>();
function filledInByPage(e: Event, form: HTMLFormElement) {
    return (
        !e.isTrusted &&
        (e.target as HTMLElement).tagName === "SELECT" &&
        (e.target as HTMLElement).getAttribute("aria-hidden") === "true" &&
        !touched.has(form)
    );
}

const SAVE_WORDS = /^\s*(save|update|apply changes)(?![a-z])/i;
// The bar saves every changed form, so a form's own "Save …" button is redundant: hide it.
// (Pressing Enter in a field still submits; buttons like Create, Send or Add stay.)
// Delete and Remove buttons are red everywhere (styled by [data-danger] in globals.css).
const DANGER_WORDS = /^\s*(delete|remove)(?![a-z])/i;
function markDangerButtons() {
    document
        .querySelectorAll<HTMLElement>(
            "button:not([data-danger]), [role=menuitem]:not([data-danger])",
        )
        .forEach((el) => {
            if (DANGER_WORDS.test(el.textContent || "")) {
                el.setAttribute("data-danger", "");
            }
        });
}

function hideInPageSaveButtons() {
    markDangerButtons();
    document
        .querySelectorAll<HTMLButtonElement>(
            "main form button[type=submit]:not([data-keep])",
        )
        .forEach((b) => {
            const form = b.closest("form");
            if (!form || form.hasAttribute("data-no-guard")) return;
            if (form.closest("[role=dialog]")) return;
            if (SAVE_WORDS.test(b.textContent || "")) {
                b.setAttribute("data-bar-hidden", "");
                b.style.display = "none";
            }
        });
}

export function UnsavedChangesGuard() {
    const pathname = usePathname();

    useEffect(() => {
        hideInPageSaveButtons();
        const mo = new MutationObserver(hideInPageSaveButtons);
        mo.observe(document.body, { childList: true, subtree: true });
        return () => mo.disconnect();
    }, []);

    useEffect(() => {
        dirty.clear();
        set("clean");
    }, [pathname]);

    useEffect(() => {
        const onEdit = (e: Event) => {
            const form = guardable(e.target);
            if (!form || filledInByPage(e, form)) return;
            if (savedTimer) clearTimeout(savedTimer);
            dirty.add(form);
            set("dirty");
        };
        const onTouch = (e: Event) => {
            const form = (e.target as HTMLElement | null)?.closest?.("form");
            if (e.isTrusted && form) touched.add(form as HTMLFormElement);
        };
        const onSubmit = (e: Event) => {
            const form = e.target as HTMLFormElement;
            touched.delete(form); // the saved settings coming back are not an edit
            if (!dirty.has(form)) return;
            dirty.delete(form);
            prune();
            if (dirty.size === 0) {
                set("saving");
                if (savedTimer) clearTimeout(savedTimer);
                // errors still show as their own message; this only says the save was sent
                savedTimer = setTimeout(() => set("saved"), 1200);
            }
        };
        const onUnload = (e: BeforeUnloadEvent) => {
            if (hasUnsavedChanges()) {
                e.preventDefault();
                e.returnValue = "";
            }
        };
        const onClick = (e: MouseEvent) => {
            if (!hasUnsavedChanges()) return;
            const a = (e.target as HTMLElement | null)?.closest?.(
                "a[href]",
            ) as HTMLAnchorElement | null;
            if (
                !a ||
                a.target === "_blank" ||
                a.hasAttribute("download") ||
                a.getAttribute("href")?.startsWith("#")
            )
                return;
            if (
                !window.confirm(
                    "You have unsaved changes. Leave this page without saving?",
                )
            ) {
                e.preventDefault();
                e.stopPropagation();
            }
        };
        // Browser Back / Forward: while something is unsaved, ask first. A spare history entry is
        // added when the page first becomes unsaved, so Back lands on it and we can stay put.
        let armed = false;
        const arm = () => {
            // after the edit has been recorded as unsaved
            setTimeout(() => {
                if (!armed && hasUnsavedChanges()) {
                    history.pushState({ unsavedGuard: true }, "", location.href);
                    armed = true;
                }
            }, 0);
        };
        const onPop = () => {
            if (!armed || !hasUnsavedChanges()) return;
            if (
                window.confirm(
                    "You have unsaved changes. Leave this page without saving?",
                )
            ) {
                dirty.clear();
                set("clean");
                armed = false;
                history.back();
            } else {
                history.pushState({ unsavedGuard: true }, "", location.href);
            }
        };
        document.addEventListener("input", arm, true);
        document.addEventListener("change", arm, true);
        window.addEventListener("popstate", onPop);
        document.addEventListener("input", onEdit, true);
        document.addEventListener("change", onEdit, true);
        document.addEventListener("pointerdown", onTouch, true);
        document.addEventListener("keydown", onTouch, true);
        document.addEventListener("submit", onSubmit, true);
        document.addEventListener("click", onClick, true);
        window.addEventListener("beforeunload", onUnload);
        return () => {
            document.removeEventListener("input", onEdit, true);
            document.removeEventListener("change", onEdit, true);
            document.removeEventListener("pointerdown", onTouch, true);
            document.removeEventListener("keydown", onTouch, true);
            document.removeEventListener("submit", onSubmit, true);
            document.removeEventListener("click", onClick, true);
            window.removeEventListener("beforeunload", onUnload);
            document.removeEventListener("input", arm, true);
            document.removeEventListener("change", arm, true);
            window.removeEventListener("popstate", onPop);
        };
    }, []);
    return null;
}

const TEXT: Record<State, string> = {
    clean: "No changes yet",
    dirty: "Unsaved changes",
    saving: "Saving…",
    saved: "All changes saved",
};
const COLOUR: Record<State, string> = {
    clean: "text-muted-foreground",
    dirty: "text-amber-800 font-medium",
    saving: "text-muted-foreground",
    saved: "text-green-700 font-medium",
};

export function SaveBar({ position }: { position: "top" | "bottom" }) {
    const s = useSyncExternalStore(subscribe, snapshot, () => "clean" as State);
    const [pageHasForm, setPageHasForm] = useState(false);
    useEffect(() => {
        const look = () =>
            setPageHasForm(
                !!document.querySelector(
                    "main form:not([data-no-guard]) button[type=submit]",
                ),
            );
        look();
        const mo = new MutationObserver(look);
        mo.observe(document.body, { childList: true, subtree: true });
        return () => mo.disconnect();
    }, []);
    if (s === "clean" && !pageHasForm) return null;
    const save = () => {
        prune();
        Array.from(dirty).forEach((form) => form.requestSubmit());
    };
    return (
        <div
            className={`flex items-center gap-3 py-2 ${
                position === "top"
                    ? "sticky top-0 z-20 bg-background/95 border-b"
                    : "border-t mt-4"
            }`}
            role="status"
            aria-live="polite"
        >
            <Button
                type="button"
                size="sm"
                className="bg-green-700 hover:bg-green-800 text-white"
                disabled={s !== "dirty"}
                onClick={save}
            >
                Save
            </Button>
            <span className={`text-sm ${COLOUR[s]}`}>{TEXT[s]}</span>
        </div>
    );
}
