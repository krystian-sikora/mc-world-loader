import { escapeHtml } from "../escape-html.ts";

export const title = "Message";

export const styles = `
.mc-message {
  margin: 0 0 1rem;
  min-height: 1.2em;
  font-weight: 700;
}

.mc-message-info {
  color: var(--mc-info);
}

.mc-message-ok {
  color: var(--mc-ok);
}

.mc-message-error {
  color: var(--mc-error);
}
`.trim();

export function example(): string {
  return (
    paragraph("Saved Cool.zip", { tone: "ok" }) +
    paragraph("Error: Unknown zip", { tone: "error" }) +
    paragraph("working")
  );
}

export function paragraph(value: string, options?: { tone?: "info" | "ok" | "error" }): string {
  const tone = options?.tone ?? "info";
  return `<p class="mc-message mc-message-${tone}">${escapeHtml(value)}</p>`;
}
