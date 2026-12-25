import React, { useState, useEffect, useRef } from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva } from "class-variance-authority";
import { X, Check, Flag, Clock, Star } from "lucide-react";
import type { Asset, Term } from "../shared/model.ts";
const variants = cva(
  "inline-flex items-center justify-center gap-2 rounded-md whitespace-nowrap transition-colors disabled:opacity-40",
  {
    variants: {
      variant: {
        default: "normal",
        primary: "primary",
        ghost: "ghost",
        danger: "danger",
        approve: "approve",
      },
    },
  },
);
// Local shadcn-style button with project variants.
export function Button({
  asChild,
  variant = "default",
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  asChild?: boolean;
  variant?: "default" | "primary" | "ghost" | "danger" | "approve";
}) {
  const Tag = asChild ? Slot : "button";
  return <Tag className={variants({ variant, className })} {...props} />;
}
export function pref<T>(key: string, start: T): [T, (v: T) => void] {
  const [v, set] = useState<T>(
    () => JSON.parse(localStorage.getItem("art." + key) ?? "null") ?? start,
  );
  return [
    v,
    (x) => {
      set(x);
      localStorage.setItem("art." + key, JSON.stringify(x));
    },
  ];
}
export async function api(path: string, data?: any, method = "POST") {
  const form = data instanceof FormData;
  const r = await fetch(
    "/api/" + path,
    data === undefined
      ? {}
      : {
          method,
          headers: form ? {} : { "Content-Type": "application/json" },
          body: form ? data : JSON.stringify(data),
        },
  );
  const result = await r.json();
  if (!r.ok) throw Error(result.error || result.message);
  return result;
}
export function Modal({
  title,
  close,
  children,
  wide = false,
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      className={wide ? "wide" : ""}
    >
      <header>
        <h2>{title}</h2>
        <Button variant="ghost" title="Close" onClick={close}>
          <X />
        </Button>
      </header>
      {children}
    </dialog>
  );
}
export function Status({ value }: { value: string }) {
  const Icon =
    value === "approved"
      ? Check
      : value === "flag"
        ? Flag
        : value === "rejected"
          ? X
          : Clock;
  return (
    <span className={"badge " + value}>
      <Icon />
      {value === "flag" ? "Flagged" : value}
    </span>
  );
}
export function Score({ a }: { a: Asset }) {
  return a.score ? (
    <span className="score" title={a.rationale}>
      <Star fill="currentColor" />
      {a.score} <small>/ 5</small>
    </span>
  ) : a.recommendation === "flag" ? (
    <Status value="flag" />
  ) : (
    <small>Unreviewed</small>
  );
}
export function termPath(terms: Term[], t: Term): string {
  const p = terms.find((x) => x.id === t.parent);
  return (p ? termPath(terms, p) + " / " : "") + t.name;
}
export function grip(
  event: React.PointerEvent,
  change: (delta: number) => void,
) {
  const start = event.clientX;
  const move = (e: PointerEvent) => change(e.clientX - start);
  window.addEventListener("pointermove", move);
  window.addEventListener(
    "pointerup",
    () => window.removeEventListener("pointermove", move),
    { once: true },
  );
}
