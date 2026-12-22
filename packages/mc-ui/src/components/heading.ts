import { escapeHtml } from "../escape-html.ts";

export const title = "Heading";

export const styles = `
.mc-heading {
  margin: 0 0 0.85rem;
  color: #2b2b2b;
  letter-spacing: 0.04em;
  text-shadow: 2px 2px 0 #8b8b8b;
}

.mc-heading-1 {
  font-size: 1.6rem;
}

.mc-heading-2 {
  margin-top: 1.4rem;
  font-size: 1.15rem;
}
`.trim();

export function example(): string {
  return heading({ text: "Minecraft world upload" }) + heading({ level: 2, text: "Saved worlds" });
}

export function heading(options: { text: string; level?: 1 | 2 }): string {
  const level = options.level ?? 1;
  return `<h${level} class="mc-heading mc-heading-${level}">${escapeHtml(options.text)}</h${level}>`;
}
