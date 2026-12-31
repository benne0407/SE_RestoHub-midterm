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
test("Mở và đóng biểu mẫu đặt bàn", async (t) => {
  const ui = await setupWebTest(t);
  const data = await seedRestaurant(ui.api);

  await ui.mount(data.sessions.waiter);
  await ui.click("Đặt bàn");

  await ui.click("Tạo đặt bàn");

  assert.ok(ui.field("Tên khách"));
  assert.ok(ui.field("Điện thoại"));
  assert.equal(ui.field("Số khách").value, "1");
  assert.equal(ui.field("Bàn").value, "");
  assert.ok(ui.field("Ngày đặt bàn"));
  assert.ok(ui.field("Từ giờ"));
  assert.ok(ui.field("Đến giờ"));

  await ui.click("Đóng biểu mẫu");

  assert.equal(
    ui.container.querySelector('section[aria-label="Quản lý đặt bàn"] form'),
    null,
  );

  await ui.unmount();
});
