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
  await ui.waitFor(
    () => ui.container.querySelectorAll(".table-card").length === 6,
  );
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

test("Không cho đặt bàn khi giờ kết thúc trước giờ bắt đầu", async (t) => {
  const ui = await setupWebTest(t);
  const data = await seedRestaurant(ui.api);
  const tomorrow = new Date(Date.now() + 86400000);
  const bookingDate = tomorrow.toLocaleDateString("en-GB", {
    timeZone: "Asia/Ho_Chi_Minh",
  });

  await ui.mount(data.sessions.waiter);
  await ui.waitFor(
    () => ui.container.querySelectorAll(".table-card").length === 6,
  );
  await ui.click("Đặt bàn");
  await ui.click("Tạo đặt bàn");
  await ui.fill("Tên khách", "Vũ Đức Trung");
  await ui.fill("Điện thoại", "0901234568");
  await ui.fill("Số khách", "2");
  await ui.fill("Bàn", data.tables[4].id);
  await ui.fill("Ngày đặt bàn", bookingDate);
  await ui.fill("Từ giờ", "20:00");
  await ui.fill("Đến giờ", "18:00");
  await ui.click("Lưu đặt bàn");
  await ui.waitFor(() => ui.container.querySelector('[role="alert"]') !== null);
  assert.ok(ui.container.textContent?.includes("Đến giờ phải sau Từ giờ"));
  assert.equal(ui.field("Tên khách").value, "Vũ Đức Trung");
  assert.equal(ui.field("Từ giờ").value, "20:00");
  assert.equal(ui.field("Đến giờ").value, "18:00");
  await ui.unmount();
});

test("Không cho đặt bàn vượt quá sức chứa", async (t) => {
  const ui = await setupWebTest(t);
  const data = await seedRestaurant(ui.api);
  const tomorrow = new Date(Date.now() + 86400000);
  const bookingDate = tomorrow.toLocaleDateString("en-GB", {
    timeZone: "Asia/Ho_Chi_Minh",
  });
  await ui.mount(data.sessions.waiter);
  await ui.waitFor(
    () => ui.container.querySelectorAll(".table-card").length === 6,
  );
  await ui.click("Đặt bàn");
  await ui.click("Tạo đặt bàn");
  await ui.fill("Tên khách", "Trần Văn B");
  await ui.fill("Điện thoại", "0901234569");
  await ui.fill("Bàn", data.tables[4].id);
  await ui.fill("Số khách", "6");
  await ui.fill("Ngày đặt bàn", bookingDate);
  await ui.fill("Từ giờ", "18:00");
  await ui.fill("Đến giờ", "20:00");
  await ui.click("Lưu đặt bàn");
  await ui.waitFor(() => ui.container.querySelector('[role="alert"]') !== null);
  assert.equal(
    ui.container.querySelector('[role="alert"]')?.textContent,
    "Bàn chỉ có 4 chỗ",
  );
  assert.equal(ui.field("Tên khách").value, "Trần Văn B");
  assert.equal(ui.field("Số khách").value, "6");
  await ui.unmount();
});

test("Không cho đặt bàn trùng lịch", async (t) => {
  const ui = await setupWebTest(t);
  const data = await seedRestaurant(ui.api);
  const tomorrow = new Date(Date.now() + 86400000);
  const bookingDate = tomorrow.toLocaleDateString("en-GB", {
    timeZone: "Asia/Ho_Chi_Minh",
  });
  await ui.mount(data.sessions.waiter);
  await ui.waitFor(
    () => ui.container.querySelectorAll(".table-card").length === 6,
  );
  await ui.click("Đặt bàn");
  await ui.click("Tạo đặt bàn");
  await ui.fill("Tên khách", "Nguyễn Văn A");
  await ui.fill("Điện thoại", "0901234570");
  await ui.fill("Số khách", "2");
  await ui.fill("Bàn", data.tables[4].id);
  await ui.fill("Ngày đặt bàn", bookingDate);
  await ui.fill("Từ giờ", "18:00");
  await ui.fill("Đến giờ", "20:00");
  await ui.click("Lưu đặt bàn");
  await ui.waitFor(
    () => ui.container.textContent?.includes("Nguyễn Văn A") === true,
  );

  await ui.click("Tạo đặt bàn");
  await ui.fill("Tên khách", "Nguyễn Văn B");
  await ui.fill("Điện thoại", "0901234571");
  await ui.fill("Số khách", "2");
  await ui.fill("Bàn", data.tables[4].id);
  await ui.fill("Ngày đặt bàn", bookingDate);
  await ui.fill("Từ giờ", "19:00");
  await ui.fill("Đến giờ", "21:00");
  await ui.click("Lưu đặt bàn");
  await ui.waitFor(() => ui.container.querySelector('[role="alert"]') !== null);
  assert.ok(ui.container.querySelector('[role="alert"]'));
  const rows = [...ui.container.querySelectorAll("tbody tr")];
  assert.ok(rows.some((row) => row.textContent?.includes("Nguyễn Văn A")));
  assert.ok(!rows.some((row) => row.textContent?.includes("Nguyễn Văn B")));
  assert.equal(ui.field("Tên khách").value, "Nguyễn Văn B");
  await ui.unmount();
});

test("Sửa thông tin đặt bàn thành công", async (t) => {
  const ui = await setupWebTest(t);
  const data = await seedRestaurant(ui.api);
  await ui.mount(data.sessions.waiter);
  await ui.click("Đặt bàn");
  await ui.waitFor(
    () => ui.container.textContent?.includes("Khách đặt trước") === true,
  );
  await ui.click("Sửa đặt bàn");
  assert.equal(ui.field("Tên khách").value, "Khách đặt trước");
  assert.equal(ui.field("Số khách").value, "2");
  await ui.fill("Tên khách", "Lê Trương Thiên Mỹ");
  await ui.fill("Điện thoại", "0901234572");
  await ui.fill("Số khách", "3");
  await ui.click("Lưu đặt bàn");
  await ui.waitFor(
    () => ui.container.textContent?.includes("Lê Trương Thiên Mỹ") === true,
  );
  const row = [...ui.container.querySelectorAll("tbody tr")].find((item) =>
    item.textContent?.includes("Lê Trương Thiên Mỹ"),
  );
  assert.ok(row);
  assert.ok(row.textContent?.includes("0901234572"));
  assert.ok(row.textContent?.includes("3 khách"));
  assert.ok(row.textContent?.includes("B06"));
  assert.ok(row.textContent?.includes("Đang đặt"));
  assert.ok(!ui.container.textContent?.includes("Khách đặt trước"));
  await ui.unmount();
});

test("Hủy đặt bàn thành công", async (t) => {
  const ui = await setupWebTest(t);
  const data = await seedRestaurant(ui.api);
  await ui.mount(data.sessions.waiter);
  await ui.waitFor(
    () => ui.container.querySelectorAll(".table-card").length > 0,
  );
  await ui.click("Đặt bàn");
  await ui.waitFor(
    () => ui.container.textContent?.includes("Khách đặt trước") === true,
  );
  const before = [...ui.container.querySelectorAll("tbody tr")].find((row) =>
    row.textContent?.includes("Khách đặt trước"),
  );
  assert.ok(before);
  assert.ok(before.textContent?.includes("Đang đặt"));
  window.confirm = () => true;
  await ui.click("Hủy đặt bàn");
  await ui.waitFor(() =>
    [...ui.container.querySelectorAll("tbody tr")].some(
      (row) =>
        row.textContent?.includes("Khách đặt trước") &&
        row.textContent?.includes("Đã hủy"),
    ),
  );
  const after = [...ui.container.querySelectorAll("tbody tr")].find((row) =>
    row.textContent?.includes("Khách đặt trước"),
  );
  assert.ok(after);
  assert.ok(after.textContent?.includes("Đã hủy"));
  assert.ok(after.textContent?.includes("B06"));
  assert.ok(!after.textContent?.includes("Sửa đặt bàn"));
  assert.ok(!after.textContent?.includes("Hủy đặt bàn"));
  await ui.unmount();
});
