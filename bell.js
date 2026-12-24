// bell.js – Nút chuông: tính danh sách thay đổi liên quan đến tôi từ giao dịch có sẵn (không lưu thêm dữ liệu).
// Hàm thuần, không phụ thuộc Firebase → test được bằng Node (test-bell.mjs).
import { tsMs } from './logic.js?v=3';

export const BELL_DAYS = 30; // chỉ hiện thay đổi trong 30 ngày gần nhất

const TITLE = {
  confirmed: { SWAP2: 'Đã đổi trực', SWAP3: 'Đã đổi vòng 3 người', SELL: 'Đã bán ca trực', SELL_OPEN: 'Ca bán công khai đã có người nhận', COVER: 'Đã nhận trực thay', REPAY: 'Đã trả nợ trực thay', DEBT_TO_SELL: 'Đã chuyển nợ thành bán tua', ADMIN_ADJUST: 'Admin điều chỉnh ca', REVERSAL: 'Admin đảo ngược giao dịch' },
  rejected: 'Yêu cầu bị từ chối', cancelled: 'Yêu cầu đã hủy', expired: 'Yêu cầu hết hạn',
};

// Thời điểm giao dịch chuyển sang trạng thái hiện tại
const eventAt = t => tsMs(t.status === 'confirmed' ? t.confirmedAt : t.closedAt || t.respondedAt) || tsMs(t.createdAt);

// Việc này do chính tôi vừa làm? → vẫn hiện trong danh sách nhưng không tính là "chưa đọc"
function byMe(t, me, email) {
  if (t.type === 'ADMIN_ADJUST' || t.type === 'REVERSAL') return t.createdBy === email;
  if (t.status === 'confirmed') return (t.accepted || []).at(-1) === me;
  if (t.status === 'rejected') return t.rejectedBy === me;
  if (t.status === 'cancelled') return t.createdBy === email;
  return false; // hết hạn: hệ thống tự làm
}

const related = (t, me) => t.creatorDoctor === me && t.type !== 'ADMIN_ADJUST' && t.type !== 'REVERSAL'
  || (t.invitees || []).includes(me) || t.buyer === me || (t.legs || []).some(l => l.from === me || l.to === me);

// → [{ t, at, title, unread }] mới nhất trước. seen = lần cuối mở chuông (ms)
export function bellEvents(txs, me, email, seen, now = Date.now()) {
  if (!me) return [];
  return txs
    // DEBT_TO_SELL không có legs → người liên quan nằm ở creatorDoctor / invitees
    .filter(t => t.status !== 'pending' && related(t, me))
    .map(t => ({ t, at: eventAt(t), title: t.status === 'confirmed' ? TITLE.confirmed[t.type] || t.type : TITLE[t.status] || t.status, unread: eventAt(t) > seen && !byMe(t, me, email) }))
    .filter(x => x.at > now - BELL_DAYS * 86400e3)
    .sort((a, b) => b.at - a.at);
}
