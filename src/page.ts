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
import { currentJob, WorldStatus, JobState } from "./world-server.ts";

class OptionalString {
  value: string;

  constructor(value: string) {
    this.value = value;
  }

  or(other: string): OptionalString {
    return this.value ? this : new OptionalString(other);
  }

  orElse(other: string): string {
    return this.value ? this.value : other;
  }
}

function wrapError(value: string): string {
  return value ? `Error: ${value}` : value;
}

function getMessage(options: PageOptions, job: JobState): string {
  return new OptionalString(options.ok)
    .or(wrapError(options.error))
    .or(wrapError(job.error))
    .or(job.message)
    .orElse("");
}

function messageTone(options: PageOptions, job: JobState): "info" | "ok" | "error" {
  if (options.ok) {
    return "ok";
  }
  if (options.error || job.error) {
    return "error";
  }
  return "info";
}

type PageOptions = {
  worlds: WorldStatus[];
  ok?: string;
  error?: string;
  job?: JobState;
};

export function page(options: PageOptions): string {
  const job = options.job ?? currentJob();
  const message = getMessage(options, job);
  const worlds =
    options.worlds.length === 0
      ? paragraph("No worlds saved yet.")
      : list(
          options.worlds.map((world) =>
            listItem(
              row(
                rowText(`${world.zip} — ${world.serverName} — ${world.state}`) +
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
              ),
            ),
          ),
        );

  return htmlDocument({
    title: "Minecraft world upload",
    body: panel(
      heading({ text: "Minecraft world upload" }) +
        paragraph(message, { tone: messageTone(options, job) }) +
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
