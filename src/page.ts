import { currentJob, WorldStatus } from './world-server.ts'

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function page(options: {
  worlds: WorldStatus[];
  ok?: string;
  error?: string;
}): string {
  const job = currentJob();
  const message = options.ok
    ? `<p>${escapeHtml(options.ok)}</p>`
    : options.error
      ? `<p>Error: ${escapeHtml(options.error)}</p>`
      : job.error
        ? `<p>Error: ${escapeHtml(job.error)}</p>`
        : job.message
          ? `<p>${escapeHtml(job.message)}</p>`
          : "";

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
