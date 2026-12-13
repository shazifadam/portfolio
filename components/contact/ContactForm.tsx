"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/Button";
import {
  CONTACT_MESSAGES,
  EMAIL_MAX,
  MESSAGE_MAX,
  NAME_MAX,
  validateEmail,
  validateMessage,
  validateName,
} from "@/lib/contact-validation";
import { getTurnstileSiteKey, loadTurnstile } from "@/lib/turnstile";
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
  // Cloudflare Turnstile token. Registered without an input (only while the
  // captcha is on) so RHF validates it alongside the visible fields.
  turnstileToken?: string;
};

// null in production until NEXT_PUBLIC_TURNSTILE_SITE_KEY exists: no widget,
// and the server skips verification too (see lib/turnstile-server.ts).
const TURNSTILE_SITE_KEY = getTurnstileSiteKey();

const inputBase =
  "w-full rounded-sm border border-transparent bg-brand-light-gray px-3 py-2 text-p1 text-brand-black placeholder:text-brand-dark-gray outline-none transition-colors focus:bg-brand-white focus:border-brand-black";

export function ContactForm() {
  const {
    register,
    handleSubmit,
    reset,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ mode: "onTouched" });
  const [status, setStatus] = useState<"idle" | "success" | "error">("idle");
  // Server-supplied error text (e.g. the rate-limit message), when there is one.
  const [serverError, setServerError] = useState<string | null>(null);
  const honeypotId = useId();

  // ── Turnstile ──────────────────────────────────────────────────────────
  const captchaRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);
  // Script blocked (content blocker, offline, CSP) or render threw: no token
  // can ever arrive, so say so up front instead of leaving an empty slot and
  // a "complete the verification" error the visitor has no way to act on.
  const [captchaLoadFailed, setCaptchaLoadFailed] = useState(false);

  // Registered during render, like the inputs: RHF's reset() clears its field
  // registry, and the next render has to put the rule back.
  if (TURNSTILE_SITE_KEY) {
    register("turnstileToken", {
      validate: (v) => (v ? true : CONTACT_MESSAGES.captchaRequired),
    });
  }

  useEffect(() => {
    if (!TURNSTILE_SITE_KEY) return;
    const siteKey = TURNSTILE_SITE_KEY;
    // Strict mode runs this effect twice. The load promise always resolves
    // after the first cleanup has set `cancelled`, so only the second run
    // renders a widget.
    let cancelled = false;
    loadTurnstile()
      .then((turnstile) => {
        const el = captchaRef.current;
        if (cancelled || !el || widgetIdRef.current) return;
        widgetIdRef.current =
          turnstile.render(el, {
            sitekey: siteKey,
            theme: "light",
            size: "flexible",
            callback: (token) =>
              setValue("turnstileToken", token, { shouldValidate: true }),
            "expired-callback": () => setValue("turnstileToken", ""),
            "error-callback": () => setValue("turnstileToken", ""),
          }) ?? null;
      })
      .catch(() => {
        // Script blocked or offline (or render threw). The token rule still
        // blocks submit, so nothing POSTs; the slot shows captchaUnavailable.
        if (!cancelled) setCaptchaLoadFailed(true);
      });
    return () => {
      cancelled = true;
      const id = widgetIdRef.current;
      widgetIdRef.current = null;
      if (id) window.turnstile?.remove(id);
    };
  }, [setValue]);

  // Tokens are single use: after any attempt that reached the server, clear
  // the stored one (before reset, so the fresh token from the re-run isn't
  // wiped) and ask the widget for a new one.
  const resetCaptcha = useCallback(() => {
    if (!TURNSTILE_SITE_KEY) return;
    setValue("turnstileToken", "");
    const id = widgetIdRef.current;
    if (id) window.turnstile?.reset(id);
  }, [setValue]);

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
    } finally {
      resetCaptcha();
    }
  };

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      // Custom messages only: the native type="email" bubble would pre-empt them.
      noValidate
      className="relative flex w-full flex-col gap-8"
    >
      <Field label="Name" error={errors.name?.message}>
        {(control) => (
          <input
            type="text"
            autoComplete="name"
            placeholder="Enter your name"
            className={inputBase}
            maxLength={NAME_MAX}
            {...control}
            {...register("name", {
              validate: (v) => validateName(v) ?? true,
            })}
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
            maxLength={EMAIL_MAX}
            {...register("email", {
              // Same anchored pattern as the API (lib/contact-validation.ts).
              validate: (v) => validateEmail(v) ?? true,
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
            maxLength={MESSAGE_MAX}
            {...register("message", {
              validate: (v) => validateMessage(v) ?? true,
            })}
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

      {/* Turnstile, explicit-rendered into this div. min-h reserves the
          widget's 65px height so it doesn't push the submit row down when it
          appears. leading-[0]: Turnstile's iframe is inline, so the inherited
          24px line box added a 7px baseline gap under it (box 72px, submit row
          shifted 7px); with line-height 0 the box is exactly 65px. */}
      {TURNSTILE_SITE_KEY && (
        <div className="flex w-full flex-col gap-1.5">
          <div
            ref={captchaRef}
            className={cn(
              "w-full leading-[0]",
              !captchaLoadFailed && "min-h-[65px]",
            )}
          />
          {captchaLoadFailed ? (
            <p role="alert" className="text-p3 text-brand-accent-orange">
              {CONTACT_MESSAGES.captchaUnavailable}
            </p>
          ) : (
            errors.turnstileToken?.message && (
              <p role="alert" className="text-p3 text-brand-accent-orange">
                {errors.turnstileToken.message}
              </p>
            )
          )}
        </div>
      )}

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
