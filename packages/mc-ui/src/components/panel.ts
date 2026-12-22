export const title = "Panel";

export const styles = `
.mc-panel {
  background: var(--mc-panel);
  color: var(--mc-panel-text);
  border: 4px solid;
  border-color: var(--mc-edge-light) var(--mc-edge-dark) var(--mc-edge-dark) var(--mc-edge-light);
  box-shadow: 0 0 0 4px #000, 8px 8px 0 rgba(0, 0, 0, 0.35);
  padding: 1.25rem;
}
`.trim();

export function example(): string {
  return panel("Inventory-style panel");
}

export function panel(children: string): string {
  return `<section class="mc-panel">${children}</section>`;
}
