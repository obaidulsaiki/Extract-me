"use client";

import { useEffect, useRef } from "react";

export function ConfirmDialog({ title, body, action, onConfirm, onClose }: {
  title: string;
  body: string;
  action: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal(), []);
  return (
    <dialog ref={ref} onClose={onClose} className="w-[min(26rem,calc(100vw-2rem))] rounded-xl p-6 text-palette-navy backdrop:bg-palette-navy/50">
      <h2 className="break-words">{title}</h2>
      <p className="mt-2 text-palette-muted">{body}</p>
      <div className="mt-6 flex justify-end gap-2">
        <button className="btn" onClick={onClose} autoFocus>Cancel</button>
        <button className="btn border-rose-700 bg-rose-700 text-white hover:border-rose-800 hover:bg-rose-800 hover:text-white" onClick={onConfirm}>{action}</button>
      </div>
    </dialog>
  );
}
