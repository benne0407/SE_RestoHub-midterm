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

test("Tạo đặt bàn thành công", async (t) => {
  const ui = await setupWebTest(t);
  const data = await seedRestaurant(ui.api);
  const tomorrow = new Date(Date.now() + 86400000);
  const bookingDate = tomorrow.toLocaleDateString("en-GB", {
    timeZone: "Asia/Ho_Chi_Minh",
  });
  await ui.mount(data.sessions.waiter);
  await ui.click("Đặt bàn");
  await ui.click("Tạo đặt bàn");
  await ui.fill("Tên khách", "Nguyễn Văn An");
  await ui.fill("Điện thoại", "0901234567");
  await ui.fill("Số khách", "2");
  await ui.fill("Bàn", data.tables[4].id);
  await ui.fill("Ngày đặt bàn", bookingDate);
  await ui.fill("Từ giờ", "18:00");
  await ui.fill("Đến giờ", "20:00");
  await ui.fill("Ghi chú đặt bàn", "Khách đặt bàn buổi tối");
  await ui.click("Lưu đặt bàn");
  await ui.waitFor(
    () => ui.container.textContent?.includes("Nguyễn Văn An") === true,
  );
  const row = [...ui.container.querySelectorAll("tbody tr")].find((item) =>
    item.textContent?.includes("Nguyễn Văn An"),
  );
  assert.ok(row);
  assert.ok(row.textContent?.includes("B05"));
  assert.ok(row.textContent?.includes("0901234567"));
  assert.ok(row.textContent?.includes("2 khách"));
  assert.ok(row.textContent?.includes("Đang đặt"));
  await ui.unmount();
});
