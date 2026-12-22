import {
  button,
  fileField,
  form,
  heading,
  hiddenField,
  htmlDocument,
  list,
  listItem,
  panel,
  paragraph,
  row,
  rowText,
} from "mc-ui";
import type { JobState, WorldStatus } from "./world-server.ts";

type PageOptions = {
  worlds: WorldStatus[];
  ok?: string;
  error?: string;
  job?: JobState;
};

function wrapError(value: string): string {
  return value ? `Error: ${value}` : value;
}

function latestJob(options: PageOptions): JobState | undefined {
  if (options.job) {
    return options.job;
  }
  return (
    options.worlds.find((world) => world.job?.error)?.job ??
    options.worlds.find((world) => world.job?.message)?.job
  );
}

function getMessage(options: PageOptions): string {
  if (options.ok) {
    return options.ok;
  }
  if (options.error) {
    return wrapError(options.error);
  }
  const job = latestJob(options);
  if (job?.error) {
    return wrapError(job.error);
  }
  return job?.message ?? "";
}

function messageTone(options: PageOptions): "info" | "ok" | "error" {
  if (options.ok) {
    return "ok";
  }
  if (options.error || latestJob(options)?.error) {
    return "error";
  }
  return "info";
}

function worldDescription(world: WorldStatus): string {
  const base = `${world.zip} — ${world.serverName} — ${world.state}`;
  if (world.address) {
    return `${base} — join ${world.address}`;
  }
  return base;
}

export function page(options: PageOptions): string {
  const message = getMessage(options);
  const worlds =
    options.worlds.length === 0
      ? paragraph("No worlds saved yet.")
      : list(
          options.worlds.map((world) => {
            const job = world.job;
            const jobMessage = job?.error
              ? paragraph(`Error: ${job.error}`, { tone: "error" })
              : job?.message
                ? paragraph(job.message, { tone: "info" })
                : "";
            return listItem(
              row(
                rowText(worldDescription(world)) +
                  form({
                    action: "/run",
                    children:
                      hiddenField({ name: "zip", value: world.zip }) +
                      button({ label: "Run", type: "submit" }),
                  }) +
                  form({
                    action: "/stop",
                    children:
                      hiddenField({ name: "zip", value: world.zip }) +
                      button({ label: "Stop", type: "submit" }),
                  }),
              ) + jobMessage,
            );
          }),
        );

  return htmlDocument({
    title: "Minecraft world upload",
    body: panel(
      heading({ text: "Minecraft world upload" }) +
        paragraph(message, { tone: messageTone(options) }) +
        form({
          action: "/upload",
          enctype: "multipart/form-data",
          children:
            fileField({
              id: "world",
              name: "world",
              label: "World zip",
              accept: ".zip,application/zip",
              required: true,
            }) + button({ label: "Upload", type: "submit" }),
        }) +
        heading({ level: 2, text: "Saved worlds" }) +
        worlds,
    ),
  });
}
