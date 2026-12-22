import { escapeHtml } from "./escape-html.ts";
import { styles } from "./styles.ts";

export function htmlDocument(options: { title: string; body: string }): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(options.title)}</title>
  <style>${styles}</style>
</head>
<body>
  <main class="mc-page">
    ${options.body}
  </main>
</body>
</html>`;
}
