import { currentJob, WorldStatus, JobState } from "./world-server.ts";

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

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

function wrapParagraph(value: string): string {
  return `<p>${value}</p>`;
}

function getMessage(options: PageOptions, job: JobState): string {
  return new OptionalString(options.ok)
    .or(wrapError(options.error))
    .or(wrapError(job.error))
    .or(job.message)
    .orElse("");
}

type PageOptions = {
  worlds: WorldStatus[];
  ok?: string;
  error?: string;
  job?: JobState;
};

export function page(options: PageOptions): string {
  const job = options.job ?? currentJob();
  const message = wrapParagraph(escapeHtml(getMessage(options, job)));
  const list =
    options.worlds.length === 0
      ? "<p>No worlds saved yet.</p>"
      : `<ul>${options.worlds
          .map((world) => {
            const zip = escapeHtml(world.zip);
            return `<li>
        ${zip}
        — ${escapeHtml(world.serverName)}
        — ${escapeHtml(world.state)}
        <form method="post" action="/run">
          <input type="hidden" name="zip" value="${zip}">
          <button type="submit">Run</button>
        </form>
        <form method="post" action="/stop">
          <input type="hidden" name="zip" value="${zip}">
          <button type="submit">Stop</button>
        </form>
      </li>`;
          })
          .join("")}</ul>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Minecraft world upload</title>
</head>
<body>
  <h1>Minecraft world upload</h1>
  ${message}
  <form method="post" action="/upload" enctype="multipart/form-data">
    <p>
      <label for="world">World zip</label>
      <input id="world" type="file" name="world" accept=".zip,application/zip" required>
    </p>
    <p>
      <button type="submit">Upload</button>
    </p>
  </form>
  <h2>Saved worlds</h2>
  ${list}
</body>
</html>`;
}
