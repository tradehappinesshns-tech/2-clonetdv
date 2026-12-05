# PROJECT CONTEXT: ISAN PRO (TradingView Clone + MT5 Live Bridge)

## 1. Kiến trúc hệ thống
- **Backend (`backend/server.js`):** Node.js nhận dữ liệu real-time từ MT5 qua TCP Socket (port `9000`) và phát tới Frontend qua HTTP API (`http://localhost:3001/api/candles`) + WebSocket (`ws://localhost:3001`). Hỗ trợ chuẩn hóa symbol (`XAUUSD`, `XAUUSDc`, `XAUUSD.sml`) và tick volume thật từ MT5.
- **Frontend (`frontend/src/`):** React + TypeScript + Tailwind CSS + `lightweight-charts` (TradingView Open Source).
- **Múi giờ:** Toàn bộ chart và chỉ báo đồng bộ chuẩn **UTC+7**.

## 2. Danh sách các file & tính năng đã hoàn thiện
- `TradingChart.tsx`: Topbar chọn symbol, khung thời gian (`5s`, `15s`, `30s`, `1m` -> `M`), chia đa khung layout (`1`, `2v`, `2h`, `3r`, `4`, `6`), đồng bộ con trỏ (Sync Crosshair), Bar Replay đồng bộ đa khung, Pine Editor mini, Undo/Redo & lưu hình vẽ vào `localStorage` (`isan_pro_synced_drawings_v1`).
- `ChartPane.tsx`: Render từng khung biểu đồ, nhận tick live qua WebSocket, tự động tải ngầm dữ liệu M1 nhiều batch cho mốc giờ, hỗ trợ Magnet hút đỉnh/đáy nến.
- `DrawingPrimitive.ts`: Bộ công cụ vẽ tay (Trendline, Ray, Arrow, HLine SNR, VLine, Box OB/FVG, Fib, Long/Short tính RR, Text, Ruler) đồng bộ qua tất cả khung thời gian theo từng symbol.
- **Các chỉ báo tích hợp:**
  - `TimingIndicator.tsx`: 3 mốc giờ UTC+7 (`08:00`, `12:30`, `20:30`) + đường High/Low nến M1.
  - `SfpIndicator.tsx`: Swing Failure Pattern (SFP 5).
  - `AsianRangeIndicator.tsx`: Phiên Asian / London / NY Range.
  - `VsaVolumeIndicator.tsx`: Tô màu nến VSA Wyckoff dựa trên tick volume thật (MA20).
  - `BollingerBandsIndicator.tsx`: Dual Bollinger Bands (`21, 2.0` & `21, 3.0`).
  - `OrderBlockIndicator.tsx`: Order Block Detector [LuxAlgo].
  - `pineCompiler.ts`: Trình biên dịch Pine Script v5 cơ bản ngay trên web.

## 3. Các tính năng dự kiến làm tiếp
- [ ] Bảng Settings (`⚙️`) tùy chỉnh thông số từng chỉ báo & màu sắc biểu đồ.
- [ ] Gửi lệnh giao dịch / tính Lot / đồng bộ SL & Breakeven từ giao diện web ngược về MT5.
- [ ] Deploy hệ thống lên VPS (Ubuntu/Windows) để truy cập từ xa.