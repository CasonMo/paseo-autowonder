import assert from "node:assert/strict";
import test from "node:test";
import { isDeliveryStateReady } from "../client/workitems/model";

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
