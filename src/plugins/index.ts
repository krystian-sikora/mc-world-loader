import { homelabHub } from "./homelab-hub";
import type { LoaderPlugin } from "./types";

export type { DeploymentChanges, LoaderPlugin, ServerOps, WorldRef } from "./types";

const BUILT_IN: Record<string, LoaderPlugin> = {
  [homelabHub.name]: homelabHub,
};

export function loadPlugins(selection = process.env.LOADER_PLUGINS ?? ""): LoaderPlugin[] {
  const names = selection
    .split(",")
    .map((name) => name.trim())
    .filter((name) => name !== "");
  return names.map((name) => {
    const plugin = BUILT_IN[name];
    if (!plugin) {
      throw new Error(`Unknown loader plugin: ${name}`);
    }
    return plugin;
  });
}
