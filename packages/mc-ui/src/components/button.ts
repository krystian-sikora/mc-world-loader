import { escapeHtml } from "../escape-html.ts";

export const title = "Button";

export const styles = `
.mc-button {
  appearance: none;
  margin: 0 0.4rem 0.4rem 0;
  padding: 0.45rem 0.9rem;
  border: 3px solid;
  border-color: var(--mc-edge-light) #2b2b2b #2b2b2b var(--mc-edge-light);
  background: var(--mc-button);
  color: #fff;
  font: inherit;
  font-weight: 700;
  text-shadow: 2px 2px 0 #3f3f3f;
  cursor: pointer;
}

.mc-button:hover,
.mc-button:focus-visible {
  background: var(--mc-button-hover);
  color: var(--mc-title);
}
`.trim();

export function example(): string {
  return button({ label: "Upload", type: "submit" }) + button({ label: "Run" });
}

export function button(options: { label: string; type?: "submit" | "button" }): string {
  const type = options.type ?? "button";
  return `<button class="mc-button" type="${type}">${escapeHtml(options.label)}</button>`;
}
