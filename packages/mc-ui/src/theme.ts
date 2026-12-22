export const styles = `
:root {
  color-scheme: dark;
  --mc-dirt: #5a3b24;
  --mc-dirt-dark: #3b2616;
  --mc-panel: #c6c6c6;
  --mc-panel-text: #3f3f3f;
  --mc-edge-light: #ffffff;
  --mc-edge-dark: #555555;
  --mc-button: #6d6d6d;
  --mc-button-hover: #7d7db8;
  --mc-title: #ffff55;
  --mc-ok: #1d6b1d;
  --mc-error: #8b1d1d;
  --mc-info: #3f3f3f;
}

* {
  box-sizing: border-box;
}

body {
  margin: 0;
  min-height: 100vh;
  padding: 2rem 0;
  background:
    linear-gradient(180deg, rgba(0, 0, 0, 0.28), rgba(0, 0, 0, 0.5)),
    repeating-linear-gradient(
      90deg,
      var(--mc-dirt) 0 16px,
      var(--mc-dirt-dark) 16px 32px
    );
  color: #f2f2f2;
  font-family: ui-monospace, "Cascadia Mono", "Segoe UI Mono", Menlo, Consolas, monospace;
}

.mc-page {
  width: min(42rem, calc(100% - 2rem));
  margin-inline: auto;
}
`.trim();
