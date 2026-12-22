import { escapeHtml } from "../escape-html.ts";
import { button } from "./button.ts";

export const title = "Form";

export const styles = `
.mc-form {
  margin: 0;
}

.mc-field {
  display: grid;
  gap: 0.4rem;
  margin: 0 0 0.9rem;
}

.mc-label {
  font-weight: 700;
}

.mc-input {
  width: 100%;
  padding: 0.45rem;
  border: 3px solid;
  border-color: var(--mc-edge-dark) var(--mc-edge-light) var(--mc-edge-light) var(--mc-edge-dark);
  background: #8b8b8b;
  color: #111;
  font: inherit;
}
`.trim();

export function example(): string {
  return form({
    action: "#",
    enctype: "multipart/form-data",
    children:
      fileField({
        id: "catalog-world",
        name: "world",
        label: "World zip",
        accept: ".zip,application/zip",
        required: true,
      }) + button({ label: "Upload", type: "submit" }),
  });
}

export function form(options: {
  action: string;
  children: string;
  method?: string;
  enctype?: string;
}): string {
  const method = options.method ?? "post";
  const enctype = options.enctype ? ` enctype="${escapeHtml(options.enctype)}"` : "";
  return `<form class="mc-form" method="${escapeHtml(method)}" action="${escapeHtml(options.action)}"${enctype}>${options.children}</form>`;
}

export function hiddenField(options: { name: string; value: string }): string {
  return `<input type="hidden" name="${escapeHtml(options.name)}" value="${escapeHtml(options.value)}">`;
}

export function fileField(options: {
  id: string;
  name: string;
  label: string;
  accept?: string;
  required?: boolean;
}): string {
  const accept = options.accept ? ` accept="${escapeHtml(options.accept)}"` : "";
  const required = options.required ? " required" : "";
  return `<p class="mc-field"><label class="mc-label" for="${escapeHtml(options.id)}">${escapeHtml(options.label)}</label><input class="mc-input" id="${escapeHtml(options.id)}" type="file" name="${escapeHtml(options.name)}"${accept}${required}></p>`;
}
