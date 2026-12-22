import { expect, test } from "bun:test";
import { catalogPage } from "../src/catalog.ts";
import { registry } from "../src/registry.ts";
import { styles } from "../src/styles.ts";

test("the catalog lists every registered component", () => {
  const html = catalogPage();
  expect(html).toContain("mc-ui components");
  expect(html).toContain(`<style>${styles}</style>`);
  for (const component of registry) {
    expect(html).toContain(component.title);
    expect(html).toContain(component.example());
    expect(styles).toContain(component.styles);
  }
});
