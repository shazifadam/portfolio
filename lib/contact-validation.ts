// Contact form rules, shared by the client form (components/contact/
// ContactForm.tsx) and the API route (app/api/contact/route.ts) so the two can
// never drift. Keep this file dependency-free: it ships in the client bundle.
//
// Every check runs on the TRIMMED value, so a name of four spaces fails.

export const NAME_MIN = 4;
export const NAME_MAX = 200;
export const EMAIL_MAX = 320;
export const MESSAGE_MIN = 25;
export const MESSAGE_MAX = 5000;

// Anchored AND stricter than "anything@anything": the classic /[^\s@]+@…/
// still accepts "<x>a@b.co</x>" because angle brackets aren't whitespace, and
// that string would then land in a replyTo header. So brackets, quotes,
// commas, semicolons, colons and backslashes are excluded from every part,
// and the TLD needs at least two characters.
export const EMAIL_PATTERN =
  /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:".]{2,}$/;

export const CONTACT_MESSAGES = {
  nameRequired: "Name is required",
  nameShort: `Name must be at least ${NAME_MIN} characters`,
  nameLong: `Name must be ${NAME_MAX} characters or fewer`,
  emailRequired: "Email is required",
  emailInvalid: "Enter a valid email address",
  messageRequired: "Message is required",
  messageShort: `Message must be at least ${MESSAGE_MIN} characters`,
  messageLong: `Message must be ${MESSAGE_MAX} characters or fewer`,
  captchaRequired: "Please complete the verification.",
  captchaUnavailable:
    "The verification check couldn't load. Check your connection or pause any content blocker for this site, then reload the page.",
} as const;

// Each validator returns the error message, or null when the value passes.
// Non-string input (a malformed API body) is treated as missing.

export function validateName(value: unknown): string | null {
  const v = typeof value === "string" ? value.trim() : "";
  if (!v) return CONTACT_MESSAGES.nameRequired;
  if (v.length < NAME_MIN) return CONTACT_MESSAGES.nameShort;
  if (v.length > NAME_MAX) return CONTACT_MESSAGES.nameLong;
  return null;
}

export function validateEmail(value: unknown): string | null {
  const v = typeof value === "string" ? value.trim() : "";
  if (!v) return CONTACT_MESSAGES.emailRequired;
  if (v.length > EMAIL_MAX || !EMAIL_PATTERN.test(v)) {
    return CONTACT_MESSAGES.emailInvalid;
  }
  return null;
}

export function validateMessage(value: unknown): string | null {
  const v = typeof value === "string" ? value.trim() : "";
  if (!v) return CONTACT_MESSAGES.messageRequired;
  if (v.length < MESSAGE_MIN) return CONTACT_MESSAGES.messageShort;
  if (v.length > MESSAGE_MAX) return CONTACT_MESSAGES.messageLong;
  return null;
}
