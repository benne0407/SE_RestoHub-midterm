import assert from 'node:assert/strict';
import test from 'node:test';
import { dateOnly, dateTime } from '../apps/web/src/date-time.js';
import { seedRestaurant } from './ui-fixtures.js';
import { setupWebTest, type WebRequest } from './web-support.js';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

function formatVnd(amount: string | number | bigint) {
  return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(BigInt(amount));
}

function vnDateTimeOffset(offsetMs: number) {
  return dateTime(new Date(Date.now() + offsetMs).toISOString());
}

function vnDateOffset(offsetDays: number) {
  return dateOnly(new Date(Date.now() + offsetDays * DAY_MS).toISOString());
}

function nonLeapVietnamYear() {
  const currentYear = Number(vnDateOffset(0).split('/')[2]);
  const isLeap = currentYear % 4 === 0 && (currentYear % 100 !== 0 || currentYear % 400 === 0);
  return isLeap ? currentYear + 1 : currentYear;
}

type WebTestContext = Awaited<ReturnType<typeof setupWebTest>>;

async function openVouchersScreen(
  ui: WebTestContext,
  session: Parameters<WebTestContext['mount']>[0],
  interceptor?: (request: WebRequest) => Promise<Response>,
) {
  await ui.mount(session, interceptor);
  await ui.waitFor(() => ui.container.querySelector('.connection.online') !== null, 'Kết nối Socket.IO phải sẵn sàng');
  await ui.click('Mã giảm giá');
  await ui.waitFor(() => ui.container.querySelector('input[name="valid_from"]') !== null, 'Màn hình Mã giảm giá phải mở');
}

function findVoucherRow(ui: WebTestContext, code: string) {
  return [...ui.container.querySelectorAll('tbody tr')].find(
    (row) => row.querySelector('td')?.textContent?.trim() === code,
  );
}

function rowCells(row: Element) {
  return [...row.querySelectorAll('td')].map((cell) => cell.textContent?.trim() ?? '');
}

test('1. Mở màn hình Mã giảm giá khi chưa có mã: hiển thị trạng thái đang tải rồi danh sách trống', async (t) => {
  const ui = await setupWebTest(t);
  const f = await seedRestaurant(ui.api);

  let releaseList!: () => void;
  const listGate = new Promise<void>((resolve) => {
    releaseList = resolve;
  });

  await openVouchersScreen(ui, f.sessions.manager, async (request) => {
    if (request.url.pathname === '/api/vouchers' && (request.init?.method ?? 'GET') === 'GET') {
      await listGate;
    }
    return request.next();
  });

  try {
    await ui.waitFor(
      () => ui.container.textContent?.includes('Đang tải danh sách mã giảm giá...') === true,
      'Phải hiển thị trạng thái đang tải khi GET /api/vouchers chưa phản hồi',
    );
    assert.equal(ui.container.textContent?.includes('Chưa có mã giảm giá nào.'), false);
  } finally {
    releaseList();
  }

  await ui.waitFor(
    () => ui.container.textContent?.includes('Chưa có mã giảm giá nào.') === true,
    'Phải hiển thị danh sách trống sau khi tải xong',
  );
  assert.equal(ui.container.textContent?.includes('Đang tải danh sách mã giảm giá...'), false);
  assert.equal(ui.container.querySelectorAll('tbody tr').length, 0);
});

test('2. Tạo mã giảm 20.000 VNĐ cho đơn từ 100.000 VNĐ, chuẩn hóa mã và đối chiếu sau khi tải lại', async (t) => {
  const ui = await setupWebTest(t);
  const f = await seedRestaurant(ui.api);

  await openVouchersScreen(ui, f.sessions.manager);
  await ui.waitFor(() => ui.container.textContent?.includes('Chưa có mã giảm giá nào.') === true);

  const validFrom = vnDateTimeOffset(-HOUR_MS);
  const validUntil = vnDateTimeOffset(3 * HOUR_MS);

  await ui.fill('Mã giảm giá', '  giam20k  ');
  await ui.fill('Giá trị (VNĐ)', '20000');
  await ui.fill('Mức tiền hàng tối thiểu (VNĐ)', '100000');
  await ui.fill('Hiệu lực từ', validFrom);
  await ui.fill('Hết hạn lúc', validUntil);
  await ui.click('Tạo mã giảm giá');

  await ui.waitFor(() => ui.container.textContent?.includes('Đã tạo mã giảm giá') === true);
  await ui.waitFor(() => findVoucherRow(ui, 'GIAM20K') !== undefined);

  const postRequests = ui.requests.filter((req) => req.path === '/api/vouchers' && req.method === 'POST');
  assert.equal(postRequests.length, 1);
  assert.equal(postRequests[0].body.code, 'GIAM20K');
  assert.equal(postRequests[0].body.discount_type, 'FIXED');
  assert.equal(postRequests[0].body.discount_value, '20000');
  assert.equal(postRequests[0].body.min_subtotal, '100000');

  const getCountBeforeReload = ui.requests.filter((req) => req.path === '/api/vouchers' && req.method === 'GET').length;
  await ui.act(async () => {
    await ui.api('/vouchers', 201, f.sessions.manager.token, {
      code: 'SYNCCHECK',
      discount_type: 'FIXED',
      discount_value: '5000',
      min_subtotal: '0',
      valid_from: new Date(Date.now() - HOUR_MS).toISOString(),
      valid_until: new Date(Date.now() + 2 * HOUR_MS).toISOString(),
    });
  });
  assert.equal(findVoucherRow(ui, 'SYNCCHECK'), undefined, 'Danh sách cũ chưa được có mã mới trước khi bấm Làm mới');

  await ui.click('Làm mới');
  await ui.waitFor(
    () => findVoucherRow(ui, 'SYNCCHECK') !== undefined,
    'Bấm Làm mới phải cập nhật giao diện theo phản hồi GET /api/vouchers mới nhất',
  );
  assert.ok(
    ui.requests.filter((req) => req.path === '/api/vouchers' && req.method === 'GET').length > getCountBeforeReload,
    'Phải gọi lại GET /api/vouchers khi bấm Làm mới',
  );

  const row = findVoucherRow(ui, 'GIAM20K');
  assert.ok(row);
  assert.deepEqual(rowCells(row), [
    'GIAM20K',
    'Số tiền',
    formatVnd('20000'),
    formatVnd('100000'),
    validFrom,
    validUntil,
    'Đang hiệu lực',
  ]);
});

test('3. Chuyển sang giảm theo phần trăm, nhập 15.5% rồi lưu và kiểm tra form quay về loại số tiền', async (t) => {
  const ui = await setupWebTest(t);
  const f = await seedRestaurant(ui.api);

  await openVouchersScreen(ui, f.sessions.manager);
  await ui.waitFor(() => ui.container.textContent?.includes('Chưa có mã giảm giá nào.') === true);

  const validFrom = vnDateTimeOffset(-HOUR_MS);
  const validUntil = vnDateTimeOffset(4 * HOUR_MS);

  await ui.fill('Loại giảm', 'PERCENT');
  await ui.fill('Mã giảm giá', 'VIP155');
  await ui.fill('Giá trị (%)', '15.5');
  await ui.fill('Mức tiền hàng tối thiểu (VNĐ)', '50000');
  await ui.fill('Hiệu lực từ', validFrom);
  await ui.fill('Hết hạn lúc', validUntil);
  await ui.click('Tạo mã giảm giá');

  await ui.waitFor(() => ui.container.textContent?.includes('Đã tạo mã giảm giá') === true);
  await ui.waitFor(() => findVoucherRow(ui, 'VIP155') !== undefined);

  const row = findVoucherRow(ui, 'VIP155');
  assert.ok(row);
  assert.deepEqual(rowCells(row), [
    'VIP155',
    'Phần trăm',
    '15.50%',
    formatVnd('50000'),
    validFrom,
    validUntil,
    'Đang hiệu lực',
  ]);

  assert.equal(ui.field('Loại giảm').value, 'FIXED');
  assert.equal(ui.field('Mã giảm giá').value, '');
  assert.ok(ui.field('Giá trị (VNĐ)'));
});

test('4. Kiểm tra biên phần trăm: cho lưu 100% và chặn 100.01% trước khi gửi request', async (t) => {
  const ui = await setupWebTest(t);
  const f = await seedRestaurant(ui.api);

  await openVouchersScreen(ui, f.sessions.manager);
  await ui.waitFor(() => ui.container.textContent?.includes('Chưa có mã giảm giá nào.') === true);

  const validFrom = vnDateTimeOffset(-HOUR_MS);
  const validUntil = vnDateTimeOffset(4 * HOUR_MS);

  await ui.fill('Loại giảm', 'PERCENT');
  await ui.fill('Mã giảm giá', 'OVER100');
  await ui.fill('Giá trị (%)', '100.01');
  await ui.fill('Mức tiền hàng tối thiểu (VNĐ)', '0');
  await ui.fill('Hiệu lực từ', validFrom);
  await ui.fill('Hết hạn lúc', validUntil);

  const discountInput = ui.field('Giá trị (%)') as HTMLInputElement;
  assert.equal(discountInput.validity.rangeOverflow, true);

  await ui.click('Tạo mã giảm giá');
  assert.equal(ui.container.querySelector('[role="alert"]'), null);
  assert.equal(ui.field('Loại giảm').value, 'PERCENT');
  assert.equal(ui.field('Mã giảm giá').value, 'OVER100');
  assert.equal(ui.field('Giá trị (%)').value, '100.01');
  assert.equal(ui.field('Mức tiền hàng tối thiểu (VNĐ)').value, '0');
  assert.equal(ui.field('Hiệu lực từ').value, validFrom);
  assert.equal(ui.field('Hết hạn lúc').value, validUntil);
  assert.equal(
    ui.requests.filter((req) => req.path === '/api/vouchers' && req.method === 'POST').length,
    0,
    'Mức 100.01% phải bị chặn trước khi gửi POST /api/vouchers',
  );
  assert.equal(findVoucherRow(ui, 'OVER100'), undefined);

  await ui.fill('Mã giảm giá', 'FULL100');
  await ui.fill('Giá trị (%)', '100');
  await ui.click('Tạo mã giảm giá');

  await ui.waitFor(() => ui.container.textContent?.includes('Đã tạo mã giảm giá') === true);
  await ui.waitFor(() => findVoucherRow(ui, 'FULL100') !== undefined);

  const postRequests = ui.requests.filter((req) => req.path === '/api/vouchers' && req.method === 'POST');
  assert.equal(postRequests.length, 1);
  assert.equal(postRequests[0].body.code, 'FULL100');
  assert.equal(postRequests[0].body.discount_type, 'PERCENT');
  assert.equal(postRequests[0].body.discount_value, '100');
  assert.equal(postRequests[0].body.min_subtotal, '0');

  const row = findVoucherRow(ui, 'FULL100');
  assert.ok(row);
  assert.deepEqual(rowCells(row), [
    'FULL100',
    'Phần trăm',
    '100.00%',
    formatVnd('0'),
    validFrom,
    validUntil,
    'Đang hiệu lực',
  ]);
});

test('5. Hiển thị đúng trạng thái trên từng dòng cho 4 mã: đang hiệu lực, chưa hiệu lực, hết hạn và ngừng áp dụng', async (t) => {
  const ui = await setupWebTest(t);
  const f = await seedRestaurant(ui.api);
  const managerToken = f.sessions.manager.token;
  const now = Date.now();

  await ui.api('/vouchers', 201, managerToken, {
    code: 'ACTIVE10',
    discount_type: 'FIXED',
    discount_value: '10000',
    min_subtotal: '0',
    valid_from: new Date(now - HOUR_MS).toISOString(),
    valid_until: new Date(now + 2 * HOUR_MS).toISOString(),
  });
  await ui.api('/vouchers', 201, managerToken, {
    code: 'FUTURE10',
    discount_type: 'PERCENT',
    discount_value: '10',
    min_subtotal: '0',
    valid_from: new Date(now + 2 * HOUR_MS).toISOString(),
    valid_until: new Date(now + 4 * HOUR_MS).toISOString(),
  });
  await ui.api('/vouchers', 201, managerToken, {
    code: 'EXPIRED10',
    discount_type: 'FIXED',
    discount_value: '15000',
    min_subtotal: '0',
    valid_from: new Date(now - 4 * HOUR_MS).toISOString(),
    valid_until: new Date(now - 2 * HOUR_MS).toISOString(),
  });
  const inactive = await ui.api('/vouchers', 201, managerToken, {
    code: 'INACTIVE10',
    discount_type: 'PERCENT',
    discount_value: '20',
    min_subtotal: '0',
    valid_from: new Date(now - HOUR_MS).toISOString(),
    valid_until: new Date(now + 2 * HOUR_MS).toISOString(),
  });
  await ui.db.query('UPDATE vouchers SET is_active = false WHERE id = $1', [inactive.id]);

  await openVouchersScreen(ui, f.sessions.manager);
  await ui.waitFor(() => ui.container.querySelectorAll('tbody tr').length === 4);

  const expectedStatuses: [string, string][] = [
    ['ACTIVE10', 'Đang hiệu lực'],
    ['FUTURE10', 'Chưa hiệu lực'],
    ['EXPIRED10', 'Hết hạn'],
    ['INACTIVE10', 'Ngừng áp dụng'],
  ];

  for (const [code, expectedStatus] of expectedStatuses) {
    const row = findVoucherRow(ui, code);
    assert.ok(row, `Thiếu dòng cho mã ${code}`);
    assert.equal(rowCells(row)[6], expectedStatus);
  }
});

test('6. Chặn ngày 31/02, giờ 25:00 và thời điểm hết hạn bằng hoặc sớm hơn lúc bắt đầu mà không gửi request', async (t) => {
  const ui = await setupWebTest(t);
  const f = await seedRestaurant(ui.api);

  await openVouchersScreen(ui, f.sessions.manager);
  await ui.waitFor(() => ui.container.textContent?.includes('Chưa có mã giảm giá nào.') === true);

  const nonLeapYear = nonLeapVietnamYear();
  const validDay = vnDateOffset(1);
  const nextDay = vnDateOffset(2);

  await ui.fill('Mã giảm giá', 'BADTIME');
  await ui.fill('Giá trị (VNĐ)', '10000');
  await ui.fill('Mức tiền hàng tối thiểu (VNĐ)', '0');

  const cases: { label: string; validFrom: string; validUntil: string; expectedError: string }[] = [
    {
      label: 'ngày 31/02 không tồn tại',
      validFrom: `31/02/${nonLeapYear} 10:00`,
      validUntil: `01/03/${nonLeapYear} 10:00`,
      expectedError: 'Ngày không tồn tại. Hãy kiểm tra ngày, tháng và năm nhuận',
    },
    {
      label: 'thời điểm hết hạn bằng lúc bắt đầu',
      validFrom: `${validDay} 12:00`,
      validUntil: `${validDay} 12:00`,
      expectedError: 'Thời điểm hết hạn phải sau thời điểm bắt đầu',
    },
    {
      label: 'giờ 25:00 không hợp lệ',
      validFrom: `${validDay} 25:00`,
      validUntil: `${nextDay} 10:00`,
      expectedError: 'Nhập giờ theo HH:mm (24 giờ), từ 00:00 đến 23:59',
    },
    {
      label: 'thời điểm hết hạn sớm hơn lúc bắt đầu',
      validFrom: `${validDay} 14:00`,
      validUntil: `${validDay} 12:00`,
      expectedError: 'Thời điểm hết hạn phải sau thời điểm bắt đầu',
    },
  ];

  let previousError: string | null = null;
  for (const item of cases) {
    assert.notEqual(
      item.expectedError,
      previousError,
      'Hai trường hợp liên tiếp không được trùng thông báo lỗi để tránh đọc lại lỗi cũ',
    );
    await ui.fill('Hiệu lực từ', item.validFrom);
    await ui.fill('Hết hạn lúc', item.validUntil);
    await ui.click('Tạo mã giảm giá');

    await ui.waitFor(
      () => ui.container.querySelector('[role="alert"]')?.textContent?.trim() === item.expectedError,
      `Phải báo lỗi đúng cho trường hợp ${item.label}`,
    );
    assert.equal(ui.field('Mã giảm giá').value, 'BADTIME');
    assert.equal(ui.field('Giá trị (VNĐ)').value, '10000');
    assert.equal(ui.field('Mức tiền hàng tối thiểu (VNĐ)').value, '0');
    assert.equal(ui.field('Hiệu lực từ').value, item.validFrom);
    assert.equal(ui.field('Hết hạn lúc').value, item.validUntil);
    assert.equal(
      ui.requests.filter((req) => req.path === '/api/vouchers' && req.method === 'POST').length,
      0,
      `Không được gửi POST /api/vouchers khi ${item.label}`,
    );
    previousError = item.expectedError;
  }
});

test('7. Báo lỗi trùng mã không phân biệt hoa thường, giữ dữ liệu form rồi đổi mã mới lưu thành công một lần', async (t) => {
  const ui = await setupWebTest(t);
  const f = await seedRestaurant(ui.api);

  await openVouchersScreen(ui, f.sessions.manager);
  await ui.waitFor(() => ui.container.textContent?.includes('Chưa có mã giảm giá nào.') === true);

  const validFrom = vnDateTimeOffset(-HOUR_MS);
  const validUntil = vnDateTimeOffset(3 * HOUR_MS);

  await ui.fill('Mã giảm giá', 'SALE10');
  await ui.fill('Giá trị (VNĐ)', '10000');
  await ui.fill('Mức tiền hàng tối thiểu (VNĐ)', '50000');
  await ui.fill('Hiệu lực từ', validFrom);
  await ui.fill('Hết hạn lúc', validUntil);
  await ui.click('Tạo mã giảm giá');

  await ui.waitFor(() => findVoucherRow(ui, 'SALE10') !== undefined);

  await ui.fill('Mã giảm giá', 'sale10');
  await ui.fill('Giá trị (VNĐ)', '25000');
  await ui.fill('Mức tiền hàng tối thiểu (VNĐ)', '150000');
  await ui.fill('Hiệu lực từ', validFrom);
  await ui.fill('Hết hạn lúc', validUntil);
  await ui.click('Tạo mã giảm giá');

  await ui.waitFor(
    () => ui.container.querySelector('[role="alert"]')?.textContent?.trim() === 'Mã hoặc dữ liệu đã tồn tại',
    'Phải hiển thị lỗi trùng mã từ API',
  );
  const postsAfterDuplicate = ui.requests.filter((req) => req.path === '/api/vouchers' && req.method === 'POST');
  assert.equal(postsAfterDuplicate.length, 2);
  assert.equal(postsAfterDuplicate[1].body.code, 'SALE10');
  assert.equal(ui.field('Loại giảm').value, 'FIXED');
  assert.equal(ui.field('Mã giảm giá').value, 'sale10');
  assert.equal(ui.field('Giá trị (VNĐ)').value, '25000');
  assert.equal(ui.field('Mức tiền hàng tối thiểu (VNĐ)').value, '150000');
  assert.equal(ui.field('Hiệu lực từ').value, validFrom);
  assert.equal(ui.field('Hết hạn lúc').value, validUntil);

  await ui.fill('Mã giảm giá', 'SALE20');
  await ui.click('Tạo mã giảm giá');

  await ui.waitFor(() => ui.container.querySelector('[role="alert"]') === null);
  await ui.waitFor(() => findVoucherRow(ui, 'SALE20') !== undefined);

  const finalPosts = ui.requests.filter((req) => req.path === '/api/vouchers' && req.method === 'POST');
  assert.equal(finalPosts.length, 3);
  assert.equal(finalPosts[2].body.code, 'SALE20');

  const sale10Rows = [...ui.container.querySelectorAll('tbody tr')].filter(
    (row) => row.querySelector('td')?.textContent?.trim() === 'SALE10',
  );
  assert.equal(sale10Rows.length, 1);
  assert.equal(rowCells(sale10Rows[0])[2], formatVnd('10000'));
  assert.equal(rowCells(sale10Rows[0])[3], formatVnd('50000'));

  const sale20Rows = [...ui.container.querySelectorAll('tbody tr')].filter(
    (row) => row.querySelector('td')?.textContent?.trim() === 'SALE20',
  );
  assert.equal(sale20Rows.length, 1);
  assert.equal(rowCells(sale20Rows[0])[2], formatVnd('25000'));
  assert.equal(rowCells(sale20Rows[0])[3], formatVnd('150000'));
});

test('8. Giả lập lỗi máy chủ khi tải danh sách và khi lưu mã, giữ form để thử lại thành công', async (t) => {
  const ui = await setupWebTest(t);
  const f = await seedRestaurant(ui.api);

  await openVouchersScreen(ui, f.sessions.manager, async (request) => {
    if (request.url.pathname === '/api/vouchers' && (request.init?.method ?? 'GET') === 'GET') {
      return Response.json({ error: 'Lỗi máy chủ khi tải danh sách mã giảm giá' }, { status: 500 });
    }
    return request.next();
  });

  await ui.waitFor(
    () =>
      ui.container.querySelector('[role="alert"]')?.textContent?.trim() ===
      'Lỗi máy chủ khi tải danh sách mã giảm giá',
    'Phải hiển thị thông báo lỗi khi tải danh sách thất bại',
  );
  assert.equal(ui.container.textContent?.includes('Đang tải danh sách mã giảm giá...'), false);
  assert.equal(ui.container.textContent?.includes('Chưa có mã giảm giá nào.'), false);
  assert.equal(ui.container.querySelectorAll('tbody tr').length, 0);

  ui.intercept(undefined);
  await ui.click('Làm mới');
  await ui.waitFor(() => ui.container.querySelector('[role="alert"]') === null);
  await ui.waitFor(() => ui.container.textContent?.includes('Chưa có mã giảm giá nào.') === true);

  const validFrom = vnDateTimeOffset(-HOUR_MS);
  const validUntil = vnDateTimeOffset(4 * HOUR_MS);

  ui.intercept(async (request) => {
    if (request.url.pathname === '/api/vouchers' && request.init?.method === 'POST') {
      return Response.json({ error: 'Lỗi máy chủ khi lưu mã giảm giá' }, { status: 500 });
    }
    return request.next();
  });

  await ui.fill('Mã giảm giá', 'RETRY50');
  await ui.fill('Giá trị (VNĐ)', '50000');
  await ui.fill('Mức tiền hàng tối thiểu (VNĐ)', '200000');
  await ui.fill('Hiệu lực từ', validFrom);
  await ui.fill('Hết hạn lúc', validUntil);
  await ui.click('Tạo mã giảm giá');

  await ui.waitFor(
    () => ui.container.querySelector('[role="alert"]')?.textContent?.trim() === 'Lỗi máy chủ khi lưu mã giảm giá',
    'Phải hiển thị thông báo lỗi khi lưu mã thất bại',
  );
  const failedPosts = ui.requests.filter((req) => req.path === '/api/vouchers' && req.method === 'POST');
  assert.equal(failedPosts.length, 1);
  assert.equal(failedPosts[0].body.code, 'RETRY50');
  assert.equal(ui.field('Loại giảm').value, 'FIXED');
  assert.equal(ui.field('Mã giảm giá').value, 'RETRY50');
  assert.equal(ui.field('Giá trị (VNĐ)').value, '50000');
  assert.equal(ui.field('Mức tiền hàng tối thiểu (VNĐ)').value, '200000');
  assert.equal(ui.field('Hiệu lực từ').value, validFrom);
  assert.equal(ui.field('Hết hạn lúc').value, validUntil);

  ui.intercept(undefined);
  await ui.click('Tạo mã giảm giá');

  await ui.waitFor(() => ui.container.querySelector('[role="alert"]') === null);
  await ui.waitFor(() => ui.container.textContent?.includes('Đã tạo mã giảm giá') === true);
  await ui.waitFor(() => findVoucherRow(ui, 'RETRY50') !== undefined);

  const retryPosts = ui.requests.filter((req) => req.path === '/api/vouchers' && req.method === 'POST');
  assert.equal(retryPosts.length, 2);
  assert.deepEqual(retryPosts[0].body, retryPosts[1].body);

  const retryRows = [...ui.container.querySelectorAll('tbody tr')].filter(
    (row) => row.querySelector('td')?.textContent?.trim() === 'RETRY50',
  );
  assert.equal(retryRows.length, 1);
  assert.equal(rowCells(retryRows[0])[2], formatVnd('50000'));
  assert.equal(rowCells(retryRows[0])[3], formatVnd('200000'));
  assert.equal(rowCells(retryRows[0])[6], 'Đang hiệu lực');
});
