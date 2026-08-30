"use client";

import { useId, useState } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";

// Three fields, all rounded boxes per Figma 184:6947 / 184:6984. Default
// state is `--brand-light-gray` (no visible border); focus brightens the bg
// to white and brings in a 1px brand-black border. Border lives on the input
// in default-transparent form so toggling it on focus doesn't shift layout.

type FormValues = {
  name: string;
  email: string;
  message: string;
  // Honeypot — real people never fill this. The API silently accepts and
  // discards any submission where it's non-empty.
  company?: string;
};

const inputBase =
  "w-full rounded-sm border border-transparent bg-brand-light-gray px-3 py-2 text-p1 text-brand-black placeholder:text-brand-dark-gray outline-none transition-colors focus:bg-brand-white focus:border-brand-black";

export function ContactForm() {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>();
  const [status, setStatus] = useState<"idle" | "success" | "error">("idle");
  // Server-supplied error text (e.g. the rate-limit message), when there is one.
  const [serverError, setServerError] = useState<string | null>(null);
  const honeypotId = useId();

  const onSubmit = async (values: FormValues) => {
    setStatus("idle");
    setServerError(null);
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      if (!res.ok) {
        // Prefer the API's own message ("Too many messages — try again
        // later.") over the generic one when it sends a string `error`.
        const data = (await res.json().catch(() => null)) as
          | { error?: unknown }
          | null;
        if (typeof data?.error === "string") setServerError(data.error);
        setStatus("error");
        return;
      }
      setStatus("success");
      reset();
    } catch {
      setStatus("error");
    }
  };

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      className="relative flex w-full flex-col gap-8"
    >
      <Field label="Name" error={errors.name?.message}>
        {(control) => (
          <input
            type="text"
            autoComplete="name"
            placeholder="Enter your name"
            className={inputBase}
            {...control}
            {...register("name", { required: "Name is required" })}
          />
        )}
      </Field>

      <Field label="Email Address" error={errors.email?.message}>
        {(control) => (
          <input
            type="email"
            autoComplete="email"
            placeholder="Your Email Address"
            className={inputBase}
            {...control}
            {...register("email", {
              required: "Email is required",
              pattern: {
                // Anchored to mirror the server's check in app/api/contact.
                value: /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:".]{2,}$/,
                message: "Enter a valid email",
              },
            })}
          />
        )}
      </Field>

      <Field
        label="Message"
        error={errors.message?.message}
        helper={
          "A few icebreakers: What's about your business that keeps you up at night? How would you define success for your project? What's getting in the way of it? If you don't fix this problem, how long can you manage the current situation of your business? I could go on and on, but you get the point."
        }
      >
        {(control) => (
          <textarea
            rows={5}
            placeholder="Tell me about your project or your collaboration idea"
            className={cn(inputBase, "h-[151px] resize-y")}
            {...control}
            {...register("message", { required: "Message is required" })}
          />
        )}
      </Field>

      {/* Honeypot — off-screen and out of the tab order, but still a real
          registered field so it rides along in the JSON body. */}
      <div
        aria-hidden="true"
        className="absolute -left-[9999px] top-auto h-px w-px overflow-hidden"
      >
        <label htmlFor={honeypotId}>Company</label>
        <input
          id={honeypotId}
          type="text"
          tabIndex={-1}
          autoComplete="off"
          {...register("company")}
        />
      </div>

      {/* Submit row — full-width centered on mobile, right-aligned on desktop. */}
      <div className="flex flex-col items-center gap-3 md:flex-row md:items-center md:justify-end">
        {/* Always rendered (empty when idle) so the status change is announced
            rather than read as a brand-new region. */}
        <div aria-live="polite" aria-atomic="true">
          {status === "success" && (
            <span className="text-p3 text-semantic-text-secondary">
              Thanks — I&apos;ll be in touch.
            </span>
          )}
          {status === "error" && (
            <span className="text-p3 text-brand-accent-orange">
              {serverError ?? "Something went wrong. Try again."}
            </span>
          )}
        </div>
        <Button variant="dark" type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Sending…" : "Send Your Request"}
        </Button>
      </div>
    </form>
  );
}

// Props the Field hands to its control so the label, helper and error stay
// wired to it. Helper text sits OUTSIDE the <label> — inside it, the Message
// label's accessible name ran to 301 characters.
type ControlProps = {
  id: string;
  "aria-describedby"?: string;
  "aria-invalid"?: true;
};

function Field({
  label,
  error,
  helper,
  children,
}: {
  label: string;
  error?: string;
  helper?: string;
  children: (control: ControlProps) => React.ReactNode;
}) {
  const uid = useId();
  const id = `${uid}-field`;
  const helperId = `${uid}-helper`;
  const errorId = `${uid}-error`;
  const describedBy =
    [helper ? helperId : null, error ? errorId : null]
      .filter(Boolean)
      .join(" ") || undefined;

  return (
    <div className="flex w-full flex-col gap-1.5">
      <label htmlFor={id} className="text-p2 text-brand-black">
        {label}
      </label>
      {children({
        id,
        "aria-describedby": describedBy,
        "aria-invalid": !!error || undefined,
      })}
      {helper && (
        <p id={helperId} className="text-p3 text-semantic-text-secondary">
          {helper}
        </p>
      )}
      {error && (
        <p id={errorId} role="alert" className="text-p3 text-brand-accent-orange">
          {error}
        </p>
      )}
    </div>
  );
}
