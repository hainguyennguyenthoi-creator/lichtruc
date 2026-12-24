// sw.js – Service worker: CHỈ nhận và hiện thông báo đẩy.
// Cố ý không có sự kiện fetch / bộ nhớ đệm → web luôn tải bản mới như trước, không bị kẹt bản cũ.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

// mail.gs gửi { data: { title, body } }. Luôn phải hiện thông báo (iPhone thu hồi quyền nếu nhận mà không hiện)
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data.json().data || {}; } catch (err) { /* dữ liệu lạ → dùng nội dung mặc định */ }
  e.waitUntil(self.registration.showNotification(d.title || 'Lịch trực', {
    body: d.body || 'Có cập nhật mới, bấm để xem.',
    icon: 'icon-192.png', badge: 'badge-96.png', lang: 'vi',
  }));
});

// Bấm thông báo → mở web (đang mở sẵn thì chuyển tới, về tab Lịch – nơi có yêu cầu chờ trả lời)
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const c = list.find(x => x.url.startsWith(self.registration.scope));
    if (c) { c.postMessage({ type: 'open-inbox' }); return c.focus(); }
    return self.clients.openWindow(self.registration.scope);
  })());
});
