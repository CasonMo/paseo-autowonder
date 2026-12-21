import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { isDeliveryStateReady } from "../client/workitems/model";

function readClientFile(relativePath: string): string {
  return fs.readFileSync(path.join(process.cwd(), "client", relativePath), "utf8");
}

test("delivery controls require a settled valid delivery state", () => {
  const settled = { isSuccess: true, isFetching: false, isError: false, closed: false };
  assert.equal(isDeliveryStateReady(settled), true);
  assert.equal(isDeliveryStateReady({ ...settled, closed: true }), true);
  assert.equal(isDeliveryStateReady({ ...settled, closed: undefined }), false);
  assert.equal(isDeliveryStateReady({ ...settled, closed: null }), false);
  assert.equal(isDeliveryStateReady({ ...settled, isSuccess: false }), false);
  assert.equal(isDeliveryStateReady({ ...settled, isFetching: true }), false);
  assert.equal(isDeliveryStateReady({ ...settled, isError: true }), false);
});

test("workitem detail renders every section in one vertical order without tabs", () => {
  const source = readClientFile("workitems/WorkitemDetail.tsx");
  assert.doesNotMatch(source, /\bChip\b/);
  assert.doesNotMatch(source, /\bvisited\b/);
  assert.doesNotMatch(source, /display\s*:/);
  assert.doesNotMatch(source, /\bScrollView\b/);
  assert.match(source, /<MarkdownBlock text=\{content\} theme=\{theme\} \/>/);
  assert.doesNotMatch(source, /<MarkdownBlock[^>]*maxHeight/);
  assert.equal((source.match(/<Divider theme=\{theme\} \/>/g) ?? []).length, 6);

  const renderStart = source.indexOf("  return (\n    <View style={{ gap: 12 }}>");
  assert.notEqual(renderStart, -1);
  const render = source.slice(renderStart);
  const order = [
    "<DetailActions",
    "<HealthSection",
    '{t("摘要")}',
    '{t("正文")}',
    "<WorkitemDiscussion",
    "<WorkitemDelivery",
    '{t("文档")}',
    "<WorkitemDocuments",
  ];
  const positions = order.map((token) => render.indexOf(token));
  assert.ok(
    positions.every((position) => position >= 0),
    `missing section: ${order[positions.indexOf(-1)]}`,
  );
  assert.deepEqual([...positions].sort((left, right) => left - right), positions);
  assert.equal((source.match(/workitemId !== undefined \?/g) ?? []).length, 4);
  assert.match(source, /缺少工单 ID，相关内容不可用。/);
  assert.match(source, /暂无摘要。/);
  assert.match(source, /暂无正文。/);
});

test("discussion keeps comments, mentions and per-workitem draft isolation", () => {
  const discussion = readClientFile("workitems/WorkitemDiscussion.tsx");
  const detail = readClientFile("workitems/WorkitemDetail.tsx");
  assert.match(discussion, /t\("讨论"\)/);
  assert.match(discussion, /<TextInput/);
  assert.match(discussion, /insertAgentMention/);
  assert.match(discussion, /list_workitem_comments/);
  assert.match(discussion, /add_workitem_comment/);
  assert.match(discussion, /enabled: workitemId !== undefined/);
  assert.match(discussion, /\[workspaceId, workitemId\]/);
  assert.match(detail, /discussion-\$\{sectionKey\}/);
  assert.match(detail, /delivery-\$\{sectionKey\}/);
  assert.match(detail, /documents-\$\{sectionKey\}/);
});

test("delivery section shows records by default and gates controls while unavailable", () => {
  const delivery = readClientFile("workitems/WorkitemDelivery.tsx");
  assert.match(delivery, /t\("交付"\)/);
  assert.doesNotMatch(delivery, /\bshowRecovery\b/);
  assert.doesNotMatch(delivery, /\bshowExecutions\b/);
  assert.match(delivery, /t\("执行记录"\)/);
  assert.match(delivery, /t\("重启记录"\)/);
  assert.match(delivery, /暂无执行记录/);
  assert.match(delivery, /暂无重启记录/);
  assert.match(delivery, /expandedExecution/);
  assert.match(delivery, /confirmKey/);
  assert.match(delivery, /isDeliveryStateReady/);
  assert.match(delivery, /交付状态未就绪/);
  assert.match(delivery, /disabled=\{!deliveryStateReady \|\| busy !== null\}/);
  assert.match(
    delivery,
    /if \(workitemId === undefined \|\| busy !== null \|\| !deliveryStateReady\) return;/,
  );
  assert.doesNotMatch(delivery, /if \(recoveryQuery\.(isLoading|isFetching|error)[^)]*\) return/);
});

test("documents use one section heading and keep explicit CLI consent", () => {
  const documents = readClientFile("WorkitemDocuments.tsx");
  const detail = readClientFile("workitems/WorkitemDetail.tsx");
  assert.doesNotMatch(documents, />\s*文档\s*<\/Text>/);
  assert.match(detail, />\s*\{t\("文档"\)\}\s*<\/Text>/);
  assert.match(detail, /<WorkitemDocuments/);
  assert.match(documents, /documentCliConsent/);
  assert.match(documents, /needsConsent/);
  assert.match(documents, /confirmConsent/);
  assert.match(documents, /runDownload/);
  assert.match(documents, /runPreview/);
  assert.match(documents, /workitem-documents/);
});
