import type { KeyboardEvent } from "react";

export function keepDialogFocus(event: KeyboardEvent<HTMLDialogElement>) {
  const dialog = event.currentTarget;
  if (event.key !== "Tab" || !(event.target instanceof HTMLElement) ||
      event.target.closest("dialog") !== dialog) return;

  const controls = Array.from(dialog.querySelectorAll<HTMLElement>(
    "button, a[href], input, select, textarea, summary, [tabindex]",
  )).filter((control) =>
    control.closest("dialog") === dialog && control.tabIndex >= 0 &&
    !control.matches(":disabled") && control.getClientRects().length > 0,
  );
  const first = controls[0];
  const last = controls.at(-1);
  if (event.shiftKey && last && (!controls.includes(event.target) || event.target === first)) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && first && event.target === last) {
    event.preventDefault();
    first.focus();
  }
}
