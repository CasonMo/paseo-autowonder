import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { translateText } from "../client/i18n";

test("translates static UI labels", () => {
  assert.equal(translateText("en", "工单"), "Workitems");
  assert.equal(translateText("zh-CN", "工单"), "工单");
});

test("translates interpolated UI labels", () => {
  assert.equal(
    translateText("en", "已加载 {{count}} 条", { count: 3 }),
    "3 loaded",
  );
});

test("translates web URL settings and workitem links", () => {
  assert.equal(
    translateText("en", "AutoWonder 网页地址（可选）"),
    "AutoWonder web URL (optional)",
  );
  assert.equal(translateText("en", "打开失败"), "Could not open");
});

test("translates dynamic labels and settings errors", () => {
  assert.equal(
    translateText("en", "工作台 · {{server}} · {{count}} 个工具 · {{host}}", {
      server: "AutoWonder",
      count: 12,
      host: "example.com",
    }),
    "Workbench · AutoWonder · 12 tools · example.com",
  );
  assert.equal(
    translateText("en", "配置读取失败：{{error}}", {
      error: "invalid",
    }),
    "Failed to load settings: invalid",
  );
  assert.equal(
    translateText("en", "文档 #{{id}}", { id: 7 }),
    "Document #7",
  );
});

function collectClientFiles(directory: string): string[] {
  const files: string[] = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectClientFiles(full));
    } else if (
      /\.(ts|tsx)$/.test(entry.name) &&
      entry.name !== "i18n.tsx"
    ) {
      files.push(full);
    }
  }
  return files;
}

test("every Chinese UI literal has an English translation", () => {
  const root = path.join(process.cwd(), "client");
  const cjk = /[\u4e00-\u9fff]/;
  const stringRe = /(['"`])((?:\\.|(?!\1).)*)\1/g;
  const jsxRe = />([^<>{}]*[\u4e00-\u9fff][^<>{}]*)</g;
  const missing = new Set<string>();
  for (const file of collectClientFiles(root)) {
    const lines = fs.readFileSync(file, "utf8").split("\n");
    for (const line of lines) {
      const trimmed = line.trim();
      if (
        trimmed.startsWith("//") ||
        trimmed.startsWith("*") ||
        trimmed.startsWith("/*") ||
        trimmed.startsWith("*/")
      ) {
        continue;
      }
      const check = (raw: string) => {
        const candidate = raw.trim();
        if (!candidate || !cjk.test(candidate) || candidate.includes("${")) return;
        if (translateText("en", candidate) === candidate) missing.add(candidate);
      };
      stringRe.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = stringRe.exec(line))) {
        if (match[1] === "`" && match[2].includes("${")) continue;
        check(match[2]);
      }
      jsxRe.lastIndex = 0;
      while ((match = jsxRe.exec(line))) {
        check(match[1]);
      }
    }
  }
  assert.deepEqual([...missing], []);
});
