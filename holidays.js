// holidays.js – Ngày lễ quốc gia Việt Nam (thuần tính toán, không phụ thuộc Firebase/trình duyệt → test được bằng Node).
// Dùng khi admin tạo lịch gốc tháng mới: web tự tick sẵn ngày lễ theo luật; admin vẫn bấm tích / bỏ tích từng ngày để chỉnh.
//
// TỰ TICK (theo Bộ luật Lao động):
//   - Ngày dương cố định: 1/1, 30/4, 1/5, 2/9, 27/7 (từ 1/3/2027), 24/11 (Ngày Văn hóa Việt Nam, từ 2026).
//   - Tết Nguyên đán: 5 ngày = 1 ngày cuối năm âm lịch + mùng 1–4.
//   - Giỗ Tổ Hùng Vương 10/3 âm lịch.
//   - Âm lịch tính theo thuật toán Hồ Ngọc Đức (múi giờ UTC+7) → dùng được cho mọi năm, không cần nhập bảng từng năm.
// KHÔNG TỰ TICK (Chính phủ công bố từng năm) → hiện dưới dạng GHI CHÚ để admin tự thêm nếu nhóm áp dụng:
//   - Ngày nghỉ bù (Tết, 30/4–1/5, ...) và ngày liền kề của Quốc khánh (1/9 hoặc 3/9).
//
// Nếu luật đổi danh sách ngày lễ: sửa mảng SOLAR bên dưới (m = tháng, d = ngày, from = ngày bắt đầu hiệu lực 'YYYY-MM-DD').

const SOLAR = [
  { m: 1, d: 1, name: 'Tết Dương lịch' },
  { m: 4, d: 30, name: 'Ngày Giải phóng miền Nam 30/4' },
  { m: 5, d: 1, name: 'Quốc tế Lao động 1/5' },
  { m: 7, d: 27, name: 'Ngày Tổ quốc tri ân 27/7', from: '2027-03-01' },
  { m: 9, d: 2, name: 'Quốc khánh 2/9' },
  { m: 11, d: 24, name: 'Ngày Văn hóa Việt Nam 24/11', from: '2026-01-01' },
];

// Ghi chú theo từng tháng cụ thể (lấy từ thông báo của Chính phủ / Bộ Nội vụ) – chỉ để admin tham khảo, không tự tick
const NOTES_BY_MONTH = {
  '2027-02': 'Năm 2027: công chức, viên chức nghỉ Tết 4–10/2 (7 ngày, gồm 2 ngày nghỉ bù) theo Thông báo 11483/TB-BNV ngày 9/10/2026.',
  '2027-05': 'Năm 2027: 1/5 trùng thứ Bảy → nghỉ bù thứ Hai 3/5 (công chức, viên chức nghỉ 30/4–3/5).',
  '2027-09': 'Năm 2027: công chức, viên chức nghỉ 2–5/9 (2 ngày lễ là 2/9 và 3/9; 4–5/9 là cuối tuần).',
};

const pad = n => String(n).padStart(2, '0');
const TZ = 7; // múi giờ Việt Nam

// ---------- Âm lịch Việt Nam (thuật toán Hồ Ngọc Đức) ----------
const PI = Math.PI;
function jdFromDate(dd, mm, yy) {
  const a = Math.floor((14 - mm) / 12), y = yy + 4800 - a, m = mm + 12 * a - 3;
  return dd + Math.floor((153 * m + 2) / 5) + 365 * y + Math.floor(y / 4) - Math.floor(y / 100) + Math.floor(y / 400) - 32045;
}
function newMoon(k) {
  const T = k / 1236.85, T2 = T * T, T3 = T2 * T, dr = PI / 180;
  let Jd1 = 2415020.75933 + 29.53058868 * k + 0.0001178 * T2 - 0.000000155 * T3;
  Jd1 += 0.00033 * Math.sin((166.56 + 132.87 * T - 0.009173 * T2) * dr);
  const M = 359.2242 + 29.10535608 * k - 0.0000333 * T2 - 0.00000347 * T3;
  const Mpr = 306.0253 + 385.81691806 * k + 0.0107306 * T2 + 0.00001236 * T3;
  const F = 21.2964 + 390.67050646 * k - 0.0016528 * T2 - 0.00000239 * T3;
  let C1 = (0.1734 - 0.000393 * T) * Math.sin(M * dr) + 0.0021 * Math.sin(2 * dr * M);
  C1 = C1 - 0.4068 * Math.sin(Mpr * dr) + 0.0161 * Math.sin(dr * 2 * Mpr);
  C1 = C1 - 0.0004 * Math.sin(dr * 3 * Mpr);
  C1 = C1 + 0.0104 * Math.sin(dr * 2 * F) - 0.0051 * Math.sin(dr * (M + Mpr));
  C1 = C1 - 0.0074 * Math.sin(dr * (M - Mpr)) + 0.0004 * Math.sin(dr * (2 * F + M));
  C1 = C1 - 0.0004 * Math.sin(dr * (2 * F - M)) - 0.0006 * Math.sin(dr * (2 * F + Mpr));
  C1 = C1 + 0.0010 * Math.sin(dr * (2 * F - Mpr)) + 0.0005 * Math.sin(dr * (2 * Mpr + M));
  const dt = T < -11
    ? 0.001 + 0.000839 * T + 0.0002261 * T2 - 0.00000845 * T3 - 0.000000081 * T * T3
    : -0.000278 + 0.000265 * T + 0.000262 * T2;
  return Jd1 + C1 - dt;
}
function sunLongitude(jdn) {
  const T = (jdn - 2451545.0) / 36525, T2 = T * T, dr = PI / 180;
  const M = 357.52910 + 35999.05030 * T - 0.0001559 * T2 - 0.00000048 * T * T2;
  const L0 = 280.46645 + 36000.76983 * T + 0.0003032 * T2;
  let DL = (1.914600 - 0.004817 * T - 0.000014 * T2) * Math.sin(dr * M);
  DL += (0.019993 - 0.000101 * T) * Math.sin(dr * 2 * M) + 0.000290 * Math.sin(dr * 3 * M);
  let L = (L0 + DL) * dr;
  L -= PI * 2 * Math.floor(L / (PI * 2));
  return L;
}
const sunLong = day => Math.floor(sunLongitude(day - 0.5 - TZ / 24) / PI * 6);
const newMoonDay = k => Math.floor(newMoon(k) + 0.5 + TZ / 24);
function lunarMonth11(yy) {
  const off = jdFromDate(31, 12, yy) - 2415021;
  const k = Math.floor(off / 29.530588853);
  let nm = newMoonDay(k);
  if (sunLong(nm) >= 9) nm = newMoonDay(k - 1);
  return nm;
}
function leapMonthOffset(a11) {
  const k = Math.floor((a11 - 2415021.076998695) / 29.530588853 + 0.5);
  let last = 0, i = 1, arc = sunLong(newMoonDay(k + i));
  do { last = arc; i++; arc = sunLong(newMoonDay(k + i)); } while (arc !== last && i < 14);
  return i - 1;
}
// Đổi ngày dương → âm. Trả { day, month, year, leap }
export function solarToLunar(dd, mm, yy) {
  const dayNumber = jdFromDate(dd, mm, yy);
  const k = Math.floor((dayNumber - 2415021.076998695) / 29.530588853);
  let monthStart = newMoonDay(k + 1);
  if (monthStart > dayNumber) monthStart = newMoonDay(k);
  let a11 = lunarMonth11(yy), b11 = a11, lunarYear;
  if (a11 >= monthStart) { lunarYear = yy; a11 = lunarMonth11(yy - 1); }
  else { lunarYear = yy + 1; b11 = lunarMonth11(yy + 1); }
  const lunarDay = dayNumber - monthStart + 1;
  const diff = Math.floor((monthStart - a11) / 29);
  let leap = 0, lunarMonthN = diff + 11;
  if (b11 - a11 > 365) {
    const leapDiff = leapMonthOffset(a11);
    if (diff >= leapDiff) {
      lunarMonthN = diff + 10;
      if (diff === leapDiff) leap = 1;
    }
  }
  if (lunarMonthN > 12) lunarMonthN -= 12;
  if (lunarMonthN >= 11 && diff < 4) lunarYear -= 1;
  return { day: lunarDay, month: lunarMonthN, year: lunarYear, leap: !!leap };
}

const nextDay = (y, m, d) => { const t = new Date(Date.UTC(y, m - 1, d + 1)); return [t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()]; };
const dowOf = (y, m, d) => new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = CN

// Ngày lễ tự tick của tháng m ('YYYY-MM').
// Trả { days: ['01', ...], names: { '01': 'Tết Dương lịch', ... }, notes: ['...'] }
export function autoHolidays(m) {
  const [y, mo] = String(m).split('-').map(Number);
  const n = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const names = {};
  const add = (d, name) => { const k = pad(d); names[k] = names[k] ? `${names[k]} + ${name}` : name; };
  for (const h of SOLAR) if (h.m === mo && `${y}-${pad(mo)}-${pad(h.d)}` >= (h.from || '0000-00-00')) add(h.d, h.name);
  let tet = false;
  for (let d = 1; d <= n; d++) {
    const L = solarToLunar(d, mo, y);
    if (!L.leap && L.month === 1 && L.day >= 1 && L.day <= 4) { add(d, `Tết Nguyên đán – mùng ${L.day}`); tet = true; }
    if (!L.leap && L.month === 3 && L.day === 10) add(d, 'Giỗ Tổ Hùng Vương 10/3 âm lịch');
    // ngày cuối năm âm lịch = ngày liền trước mùng 1 Tết (29 hoặc 30 tháng Chạp)
    const [ny, nm, nd] = nextDay(y, mo, d);
    const N = solarToLunar(nd, nm, ny);
    if (!N.leap && N.month === 1 && N.day === 1) { add(d, `Tết Nguyên đán – ${L.day} Chạp (cuối năm)`); tet = true; }
  }
  const notes = [];
  if (tet) notes.push('Tết Nguyên đán: web chỉ tick 5 ngày theo luật (1 ngày cuối năm + mùng 1–4). Chính phủ thường cho công chức nghỉ thêm ngày bù – nếu nhóm áp dụng, bạn tự tick thêm.');
  if (mo === 9) notes.push('Quốc khánh nghỉ 2 ngày: 2/9 và 1 ngày liền kề (1/9 hoặc 3/9 theo thông báo). Web chỉ tick 2/9 – bạn tự tick ngày còn lại nếu nhóm nghỉ.');
  const wk = Object.keys(names).filter(k => !/Tết Nguyên đán/.test(names[k]) && [0, 6].includes(dowOf(y, mo, +k)));
  if (wk.length) notes.push(`Ngày lễ ${wk.join(', ')} trùng cuối tuần: có thể có ngày nghỉ bù vào ngày làm việc kế tiếp (Chính phủ công bố) – bạn tự tick thêm nếu nhóm áp dụng.`);
  if (NOTES_BY_MONTH[m]) notes.push(NOTES_BY_MONTH[m]);
  return { days: Object.keys(names).sort(), names, notes };
}
