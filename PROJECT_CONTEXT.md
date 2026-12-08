# PROJECT CONTEXT: ISAN PRO

## Tổng quan
ISAN PRO là ứng dụng charting và giao dịch theo phong cách TradingView, kết nối dữ liệu live MT5 qua bridge Node.js.

## Công nghệ
- Frontend: React 19, TypeScript, Vite, Tailwind CSS, `lightweight-charts` v5, Lucide React.
- Backend: Node.js CommonJS, Express, `ws`, TCP net socket.
- Broker nguồn: MetaTrader 5 EA gửi dữ liệu và nhận lệnh qua TCP.
- Múi giờ nghiệp vụ: UTC+7.

## Cấu trúc thư mục
- `frontend/src/TradingChart.tsx`: Shell chính, topbar, layout, template, Pine editor, replay, giao dịch và trạng thái MT5.
- `frontend/src/ChartPane.tsx`: Render một pane chart, WebSocket tick, tải history, indicators và replay.
- `frontend/src/DrawingPrimitive.ts`: Kiểu dữ liệu và xử lý công cụ vẽ.
- `frontend/src/ChartSettingsModal.tsx`: Cấu hình chart mặc định và popup settings.
- `frontend/src/pineCompiler.ts`: Compiler/executor Pine script mini chạy trên frontend.
- `frontend/src/*Indicator.ts` / `frontend/src/*Indicator.tsx`: Logic các indicator riêng.
- `backend/server.js`: TCP bridge, REST API và WebSocket broadcast.

## Kết nối MT5
Backend lắng nghe MT5 EA tại TCP port `9000`.

Các dòng JSON nhận từ MT5 gồm:
- `TICK`: tick live.
- `HISTORY`: dữ liệu lịch sử trả theo `reqId`.
- `ACCOUNT_INFO`: thông tin tài khoản.
- `ORDER_RESULT`: kết quả đặt lệnh.

Frontend và backend giao tiếp qua:
- HTTP: `http://localhost:3001`
- WebSocket: `ws://localhost:3001`
- REST candle: `GET /api/candles`
- Trạng thái MT5: `GET /api/mt5-status`
- Đặt lệnh: `POST /api/order`

Backend chuẩn hóa tên symbol phổ biến như `XAUUSDc`, `XAUUSD.sml`, `BTCUSDc`, `_I`, `.RAW`, `.PRO`, `.ECN` về symbol gốc.

## Luồng dữ liệu
1. MT5 EA kết nối tới backend qua TCP.
2. Backend nhận tick và broadcast JSON `TICK` qua WebSocket.
3. `ChartPane` nhận tick live để cập nhật nến và timeframe.
4. Khi cần lịch sử, frontend gọi `/api/candles`; backend lấy nến second từ bộ nhớ hoặc gửi `GET_HISTORY` xuống MT5 EA.
5. Candle 5 giây, 15 giây và 30 giây được tổng hợp trực tiếp từ tick.

## Tính năng frontend
- Symbol: `XAUUSD`, `BTCUSD`, `EURUSD`, `GBPUSD`, `US30`.
- Timeframe: `5s`, `15s`, `30s`, `1m`, `3m`, `5m`, `15m`, `30m`, `45m`, `1h`, `2h`, `3h`, `4h`, `D`, `W`, `M`.
- Layout: `1`, `2v`, `2h`, `3r`, `4`, `6`.
- Đồng bộ crosshair và timeframe theo cấu hình.
- Bar Replay, tốc độ phát và đồng bộ nhiều pane.
- Candles, hollow candles và line chart.
- Công cụ vẽ Trendline, Ray, Arrow, HLine, VLine, Box, Fib, Text, Ruler và Long/Short.
- Undo/Redo, lưu hình vẽ theo symbol, lưu template chart.
- Pine Editor mini với các template có sẵn.
- Cấu hình chart, scale, màu candle, grid, timezone, watermark và nút giao diện.
- Market và Limit order Buy/Sell về MT5 qua REST API.

## Indicators hiện có
- TimingIndicator: mốc giờ và vùng nến liên quan.
- SfpIndicator: Swing Failure Pattern.
- AsianRangeIndicator: Asian/London/NY range.
- VsaVolumeIndicator: tô nến theo VSA và tick volume/MA20.
- BollingerBandsIndicator: dual Bollinger Bands.
- OrderBlockIndicator: phát hiện Order Block.

## Lưu trữ frontend
Dữ liệu client được lưu bằng `localStorage`, chủ yếu:
- `isan_pro_synced_drawings_v1`
- `isan_pro_last_chart_state_v1`
- `isan_pro_saved_templates_v1`
- `isan_pro_active_tpl_name_v1`
- `isan_pro_mt5_login_v1`

## Khởi chạy
Frontend:
```bash
cd frontend
npm install
npm run dev
```

Backend:
```bash
cd backend
npm install
node server.js
```

Build frontend:
```bash
cd frontend
npm run build
```

## Quy ước khi sửa code
- Giữ TypeScript/React và cấu trúc component hiện tại.
- Khi thêm timeframe mới, cập nhật cả backend, `TradingChart.tsx`, `ChartPane.tsx` và mapping `TF_SECONDS`.
- Khi thay đổi symbol mới, cập nhật danh sách UI và kiểm tra chuẩn hóa symbol ở backend.
- Khi sửa API, cập nhật hợp đồng REST và các call `fetch` ở frontend.
- Khi thay đổi dữ liệu replay/tick, kiểm tra đồng bộ giữa nhiều pane và crosshair.
- Khi sửa indicator, giữ timezone UTC+7 nếu indicator có mốc giờ hoặc phiên.

## Trạng thái đang phát triển
- Hoàn thiện table Settings cho từng indicator và màu chart.
- Mở rộng luồng trade SL/breakeven và quản lý lệnh.
- Chuẩn bị deploy VPS.
