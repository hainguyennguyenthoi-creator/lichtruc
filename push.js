// push.js – Cài web ra màn hình chính + thông báo đẩy (FCM).
// Không đụng tới dữ liệu lịch trực; app.js truyền vào 2 hàm save/remove để ghi/xóa mã thiết bị (collection pushTokens).
// Dùng Firebase SDK bản mới riêng cho phần push (đăng ký bằng Firebase Installation ID – FID), chỉ tải khi cần;
// phần đăng nhập + Firestore trong app.js vẫn giữ nguyên bản cũ.
const SDK = 'https://www.gstatic.com/firebasejs/13.5.1';
const REFRESH_MS = 7 * 86400e3; // mỗi 7 ngày ghi lại 1 lần để biết máy còn dùng

// ----- localStorage có thể bị chặn (chế độ ẩn danh) → bọc lại -----
export const store = {
  get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* bỏ qua */ } },
  del: k => { try { localStorage.removeItem(k); } catch (e) { /* bỏ qua */ } },
};
const onKey = email => 'lichtruc-push-' + email; // '1' = người này đã bật thông báo trên máy này
const FID_KEY = 'lichtruc-push-fid', AT_KEY = 'lichtruc-push-at'; // mã máy + lần ghi gần nhất

// ===================== CÀI RA MÀN HÌNH CHÍNH =====================
export const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
// iPad đời mới tự nhận là Mac → nhận diện thêm bằng màn hình cảm ứng
export const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
export const isMobile = () => isIOS() || /Android/i.test(navigator.userAgent);
// Có nên hiện nút cài không: chưa cài, và là điện thoại hoặc trình duyệt cho phép cài
export const canInstall = () => !isStandalone() && (isMobile() || !!window.__bip);

// Android/Chrome: mở hộp cài của trình duyệt. Trả true nếu đã mở được, false nếu phải hướng dẫn tay
export async function promptInstall() {
  const e = window.__bip; // index.html giữ lại sự kiện này
  if (!e) return false;
  window.__bip = null; // mỗi sự kiện chỉ dùng được 1 lần
  await e.prompt();
  return true;
}
export function installHelp() {
  if (isIOS()) {
    return `<h3>Cài trên iPhone / iPad</h3><ol class="hist">
      <li>Mở web này bằng <b>Safari</b> (không mở trong Zalo).</li>
      <li>Bấm nút <b>Chia sẻ</b> (ô vuông có mũi tên lên).</li>
      <li>Chọn <b>Thêm vào MH chính</b> → <b>Thêm</b>.</li>
      <li>Mở app <b>Lịch trực</b> từ màn hình chính, đăng nhập lại 1 lần.</li>
      <li>Bấm chuông 🔔 → <b>Bật thông báo</b>.</li></ol>
      <p class="muted">Cần iOS 16.4 trở lên để nhận thông báo.</p>`;
  }
  return `<h3>Cài ứng dụng</h3><ol class="hist">
    <li>Mở web này bằng <b>Chrome</b> (không mở trong Zalo).</li>
    <li>Bấm menu <b>⋮</b> ở góc trên.</li>
    <li>Chọn <b>Thêm vào màn hình chính</b> hoặc <b>Cài đặt ứng dụng</b>.</li></ol>
    <p class="muted">Không thấy mục này: có thể máy đã cài rồi, tìm biểu tượng <b>Lịch trực</b> trên màn hình.</p>`;
}

// ===================== THÔNG BÁO ĐẨY =====================
const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

// Trạng thái thông báo trên máy này: on | off | denied | needinstall | unsupported | noconfig
export function pushState(email, vapidKey) {
  if (!vapidKey) return 'noconfig';
  if (isIOS() && !isStandalone()) return 'needinstall';
  if (!supported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  return Notification.permission === 'granted' && store.get(onKey(email)) === '1' ? 'on' : 'off';
}

// Service worker chỉ để nhận thông báo, KHÔNG lưu đệm giao diện
export function registerSW() {
  if (!('serviceWorker' in navigator)) return Promise.resolve(null);
  return navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
}

let _msg = null; // { mod, messaging }
async function messagingOf(firebaseConfig) {
  if (_msg) return _msg;
  const [app, mod] = await Promise.all([import(`${SDK}/firebase-app.js`), import(`${SDK}/firebase-messaging.js`)]);
  _msg = { mod, messaging: mod.getMessaging(app.initializeApp(firebaseConfig)) };
  return _msg;
}

// Đăng ký máy với FCM → trả về mã máy (FID)
async function registerDevice(firebaseConfig, vapidKey) {
  await registerSW();
  const reg = await navigator.serviceWorker.ready;
  const { mod, messaging } = await messagingOf(firebaseConfig);
  let fid = '';
  mod.onRegistered(messaging, id => { fid = id; });
  await mod.register(messaging, { vapidKey, serviceWorkerRegistration: reg });
  if (!fid) throw new Error('Không lấy được mã thiết bị, thử lại sau.');
  return fid;
}

// Firestore khi mất mạng sẽ chờ mãi → giới hạn thời gian
const within = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('Mạng chậm hoặc mất kết nối, thử lại sau.')), ms))]);

// Bật (gọi TRỰC TIẾP từ nút bấm: iPhone bắt buộc xin quyền ngay khi bấm, trước mọi await khác)
export async function enablePush({ email, firebaseConfig, vapidKey, save }) {
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('Bạn chưa cho phép thông báo.');
  const fid = await within(registerDevice(firebaseConfig, vapidKey), 30000);
  await within(save(fid), 15000);
  store.set(onKey(email), '1'); store.set(FID_KEY, fid); store.set(AT_KEY, String(Date.now()));
}

// Tắt trên máy này
export async function disablePush({ email, firebaseConfig, remove }) {
  const fid = store.get(FID_KEY);
  if (fid) await within(remove(fid), 15000); // xóa mã máy trước → chắc chắn không còn gửi tới
  store.del(onKey(email)); store.del(FID_KEY); store.del(AT_KEY);
  try { const { mod, messaging } = await messagingOf(firebaseConfig); await within(mod.unregister(messaging), 10000); } catch (e) { console.warn('unregister', e); }
}

// Mỗi lần mở web: nếu đã bật thì kiểm tra lại mã máy (mã có thể đổi), ghi lại khi đổi hoặc quá 7 ngày
export async function syncPush({ email, firebaseConfig, vapidKey, save, remove }) {
  if (pushState(email, vapidKey) !== 'on') return;
  const old = store.get(FID_KEY);
  const fid = await registerDevice(firebaseConfig, vapidKey);
  if (fid === old && Date.now() - Number(store.get(AT_KEY) || 0) < REFRESH_MS) return;
  await save(fid);
  store.set(FID_KEY, fid); store.set(AT_KEY, String(Date.now()));
  if (old && old !== fid) await remove(old).catch(() => {});
}

// Trước khi đăng xuất: gỡ mã máy để người khác dùng máy này không nhận nhầm. Đăng nhập lại sẽ tự bật lại.
export async function detachPush(remove) {
  const fid = store.get(FID_KEY);
  if (!fid) return;
  try { await within(remove(fid), 4000); } catch (e) { console.warn('detach', e); }
  store.del(FID_KEY); store.del(AT_KEY);
}
