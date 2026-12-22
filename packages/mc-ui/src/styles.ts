import { registry } from "./registry.ts";
import { styles as themeStyles } from "./theme.ts";

export const styles = [themeStyles, ...registry.map((component) => component.styles)].join("\n");
