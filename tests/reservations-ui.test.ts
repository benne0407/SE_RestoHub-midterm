import assert from "node:assert/strict";
import test from "node:test";
import { setupWebTest } from "./web-support.js";
import { seedRestaurant } from "./ui-fixtures.js";

test("Hiển thị danh sách đặt bàn", async (t) => {
  const ui = await setupWebTest(t);
  const data = await seedRestaurant(ui.api);
  await ui.mount(data.sessions.waiter);
  await ui.click("Đặt bàn");
  await ui.waitFor(
    () => ui.container.textContent?.includes("Khách đặt trước") === true,
  );
  const section = ui.container.querySelector(
    'section[aria-label="Quản lý đặt bàn"]',
  );
  assert.ok(section);
  assert.ok(section.textContent?.includes("Khách đặt trước"));
  assert.ok(section.textContent?.includes("B06"));
  await ui.unmount();
});
