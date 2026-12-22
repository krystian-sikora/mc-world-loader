import * as button from "./components/button.ts";
import * as form from "./components/form.ts";
import * as heading from "./components/heading.ts";
import * as list from "./components/list.ts";
import * as message from "./components/message.ts";
import * as panel from "./components/panel.ts";

export type UiComponent = {
  title: string;
  styles: string;
  example: () => string;
};

export const registry: UiComponent[] = [panel, heading, message, button, form, list];
