import { expect, test } from "bun:test";
import { example, fileField, form, hiddenField, styles, title } from "../src/components/form.ts";

test("form helpers escape field values", () => {
  expect(hiddenField({ name: "zip", value: `say <"hi">&` })).toContain(
    'value="say &lt;&quot;hi&quot;&gt;&amp;"',
  );
  expect(
    fileField({
      id: "world",
      name: "world",
      label: "World zip",
      accept: ".zip,application/zip",
      required: true,
    }),
  ).toContain('accept=".zip,application/zip" required');
  expect(fileField({ id: "world", name: "world", label: "World zip" })).not.toContain("required");
  expect(
    form({
      action: "/upload",
      enctype: "multipart/form-data",
      children: "<button>Upload</button>",
    }),
  ).toContain('enctype="multipart/form-data"');
  expect(form({ action: "/run", method: "get", children: "" })).toContain('method="get"');
  expect(form({ action: "/run", children: "" })).toContain('method="post"');
});

test("form catalog sample uses the component title and styles", () => {
  expect(title).toBe("Form");
  expect(styles).toContain(".mc-field");
  expect(example()).toContain("World zip");
  expect(example()).toContain("Upload");
});
