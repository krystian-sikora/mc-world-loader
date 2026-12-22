import { escapeHtml } from "../escape-html.ts";
import { button } from "./button.ts";
import { form, hiddenField } from "./form.ts";

export const title = "List";

export const styles = `
.mc-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.7rem;
}

.mc-list-item {
  padding: 0.7rem;
  border: 3px solid;
  border-color: var(--mc-edge-dark) var(--mc-edge-light) var(--mc-edge-light) var(--mc-edge-dark);
  background: #b0b0b0;
}

.mc-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 0.75rem;
}

.mc-row-text {
  flex: 1 1 12rem;
  font-weight: 700;
}
`.trim();

export function example(): string {
  return list([
    listItem(
      row(
        rowText("Cool.zip — cool — missing") +
          form({
            action: "#",
            children:
              hiddenField({ name: "zip", value: "Cool.zip" }) +
              button({ label: "Run", type: "submit" }),
          }),
      ),
    ),
  ]);
}

export function list(items: string[]): string {
  return `<ul class="mc-list">${items.join("")}</ul>`;
}

export function listItem(children: string): string {
  return `<li class="mc-list-item">${children}</li>`;
}

export function row(children: string): string {
  return `<div class="mc-row">${children}</div>`;
}

export function rowText(value: string): string {
  return `<span class="mc-row-text">${escapeHtml(value)}</span>`;
}
