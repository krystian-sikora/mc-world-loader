import { heading } from "./components/heading.ts";
import { panel } from "./components/panel.ts";
import { htmlDocument } from "./document.ts";
import { registry } from "./registry.ts";

export function catalogPage(): string {
  const samples = registry
    .map((component) => heading({ level: 2, text: component.title }) + component.example())
    .join("");

  return htmlDocument({
    title: "mc-ui components",
    body: panel(heading({ text: "mc-ui components" }) + samples),
  });
}
