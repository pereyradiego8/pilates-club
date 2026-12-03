"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import { keepDialogFocus } from "@/lib/dialog-focus";

export function BookingDialog({ labelledBy, opener, onDismiss, className, children }: {
  labelledBy: string;
  opener: HTMLElement | null;
  onDismiss: () => void;
  className: string;
  children: (dismiss: () => void) => ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => { if (element?.open) element.close(); };
  }, []);

  function dismiss() {
    dialog.current?.close();
    opener?.focus({ preventScroll: true });
    onDismiss();
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby={labelledBy}
      className={className}
      onKeyDown={keepDialogFocus}
      onCancel={(event) => {
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        dismiss();
      }}
      onClick={(event) => { if (event.target === event.currentTarget) dismiss(); }}
    >
      {children(dismiss)}
    </dialog>
  );
}
