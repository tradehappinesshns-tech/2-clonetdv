# Isan Pro — Real-Time Web Charting & MT5 Trading Bridge (Project Handoff)

> **Tài liệu lưu trữ kiến trúc, trạng thái hiện tại & hướng phát triển tiếp theo**  
> Cập nhật lần cuối: 09/12/2026

---

## 1. Tổng Quan Dự Án

**Isan Pro** là nền tảng biểu đồ giao dịch thời gian thực theo phong cách TradingView, kết nối trực tiếp với **MetaTrader 5 (MT5)** để stream dữ liệu nến lịch sử, tick theo giây (`5s`, `15s`, `30s`), đồng bộ công cụ vẽ đa khung thời gian và đặt lệnh trực tiếp (Market / Limit kèm SL/TP) từ giao diện web xuống tài khoản MT5.

### Kiến Trúc Hệ Thống (3 Tầng)

```text
[MetaTrader 5 (MT5_DataBridge.mq5)]
        │  TCP Socket (Port 9000) — Live Ticks, Candles, Account Sync, Order Execution
        ▼
[Node.js Bridge Server (Express + WS + Net)]
        │  HTTP REST & WebSocket (Port 3001)
        ▼
[React + TypeScript Frontend (Vite + Tailwind CSS + Lucide Icons)]
```

---

## 2. Cấu Trúc Thư Mục & Các File Trọng Tâm

### 2.1. MetaTrader 5 (`MT5_DataBridge.mq5`)
* Kết nối TCP client tới `127.0.0.1:9000` (hoặc IP VPS).
* Gửi thông tin tài khoản MT5 (`login`, `server`) lên Bridge để xác thực trước khi giao dịch.
* Stream dữ liệu lịch sử & tick thời gian thực cho các mã (`XAUUSD`, `BTCUSD`, `EURUSD`, `GBPUSD`, `US30`, ...).
* Nhận lệnh JSON từ Bridge (`BUY`, `SELL`, `BUY_LIMIT`, `SELL_LIMIT` kèm `lot`, `price`, `sl`, `tp`, `clientOrderId`) và trả kết quả khớp lệnh (`ticket`, `ok`, `error`).

### 2.2. Backend Node.js (`localhost:3001` / TCP `9000`)
* **TCP Server (Port `9000`)**: Giao tiếp hai chiều với EA trên MT5.
* **HTTP & WebSocket Server (Port `3001`)**:
  * `GET /api/candles?symbol=...&timeframe=...`: Lấy dữ liệu nến lịch sử.
  * `GET /api/mt5-status`: Kiểm tra trạng thái EA MT5 đang kết nối (`login`, `server`).
  * `POST /api/order`: Nhận payload đặt lệnh từ Frontend và chuyển tiếp xuống MT5 qua TCP.
  * **WebSocket**: Đẩy live tick, cập nhật trạng thái kết nối và kết quả thực thi lệnh (`order_result`) về Frontend.

### 2.3. Frontend (`frontend/src/`)

| File | Vai trò & Chức năng chính |
| :--- | :--- |
| **`TradingChart.tsx`** | Shell giao diện chính: Top Navbar cuộn ngang (`onWheel`), Multi-Layout (`1`, `2v`, `2h`, `3r`, `4`, `6` khung), đồng bộ Crosshair & Drawings theo Symbol, quản lý Template (`localStorage`), Indicators menu, Pine Editor panel, Bar Replay controller và Floating Trade Panel (`+ Long` / `+ Short`). |
| **`ChartPane.tsx`** | Render biểu đồ từng khung (`candles`, `hollow`, `line`), dựng nến khung giây (`5s`, `15s`, `30s`) từ live tick, xử lý tương tác chuột vẽ/chọn/kéo hình, chọn giá Limit trực tiếp trên chart (`pickingLimitPrice`), chụp ảnh PNG và chạy Pine Script overlay. |
| **`DrawingPrimitive.ts`** | Định nghĩa các công cụ vẽ (`cursor`, `trendline`, `ray`, `arrow`, `hline`, `vline`, `box`, `fib`, `long`, `short`, `text`, `ruler`), logic `hitTest` chọn & kéo tay cầm, và hàm `resolvePositionLevels(shape)` tính toán Entry / SL / TP / RR. |
| **`pineCompiler.ts`** | Trình biên dịch & chạy thử Pine Script v5 (`ta.ema`, `ta.sma`, `ta.wma`, `ta.rma`, `ta.rsi`, `ta.stdev`, `ta.highest`, `ta.lowest`, `plot`) kèm các mẫu có sẵn (`PINE_TEMPLATES`). |
| **`ChartSettingsModal.tsx`** | Modal cấu hình hiển thị nến, múi giờ (`UTC+7`), màu nền, lưới, lề phải (`rightOffset`) và đồng bộ khung thời gian (`syncTimeframes`). |

---

## 3. Các Tính Năng Đã Hoàn Thiện

1. **Đa Khung Thời Gian & Đồng Bộ (Multi-Timeframe Sync)**:
   * Hỗ trợ 6 bố cục (`1`, `2v`, `2h`, `3r`, `4`, `6` panes) + phóng to/thu nhỏ nhanh từng khung (`ESC`).
   * Đầy đủ khung từ giây (`5s`, `15s`, `30s`), phút (`1m`–`45m`), giờ (`1h`–`4h`) đến ngày/tuần/tháng (`D`, `W`, `M`).
   * Đồng bộ hình vẽ theo mã giao dịch (`shapesBySymbol`) và đồng bộ con trỏ chéo (`syncCrosshair`) giữa các khung.
   * Tự động lưu trạng thái vào `localStorage` (`isan_pro_last_chart_state_v1`) và hỗ trợ lưu/nạp nhiều Template đặt tên (`Ctrl+S`).

2. **Hệ Thống Chỉ Báo Tích Hợp & Pine Editor**:
   * 3 Mốc Giờ phiên UTC+7 (`8h / 12h30 / 20h30`).
   * Swing Failure Pattern (`SFP 5`).
   * Asian / London / NY Range.
   * VSA Wyckoff Bar Color (`MA20`).
   * Dual Bollinger Bands (`21, 2.0 & 3.0`).
   * Order Block Detector `[LuxAlgo]`.
   * Pine Editor tích hợp ở đáy biểu đồ cho phép viết, sửa và thêm indicator trực tiếp lên chart.

3. **Công Cụ Vẽ & Bar Replay**:
   * Đầy đủ 11 công cụ vẽ, hỗ trợ chế độ Nam châm (`Magnet`), ẩn/hiện hình vẽ, `Ctrl+Z` / `Ctrl+Y`, xóa từng hình (`Delete`/`Backspace`) hoặc xóa toàn bộ.
   * Chế độ **Replay** cắt nến đồng bộ trên tất cả khung thời gian, điều chỉnh tốc độ phát (`replaySpeed`).

4. **Giao Dịch Trực Tiếp MT5 & Đồng Bộ Long/Short Position (Mới cập nhật)**:
   * Xác thực kết nối tài khoản MT5 (tự nhận ID từ EA hoặc nhập tay + nút **Kết nối**) trước khi cho phép đặt lệnh.
   * Nút đặt nhanh **`+ Long`** và **`+ Short`** trên Top Navbar: click 1 điểm lên chart để tạo vùng Risk/Reward (`long` / `short`), tự động bật chế độ **Limit** và điền sẵn **Giá Limit (Entry)**, **Stop Loss (SL)**, **Take Profit (TP)** vào bảng Trade.
   * Khi kéo dãn các tay cầm của vùng `long` / `short` trên chart, các thông số Entry / SL / TP / RR tự động cập nhật theo thời gian thực và khóa chiều đặt lệnh ngược lại để tránh bấm nhầm.
   * Top Navbar hỗ trợ cuộn ngang bằng con lăn chuột (`handleTopNavWheel`) và tự mở rộng `overflow-visible` khi bật dropdown menu.

---

## 4. Hướng Dẫn Chạy & Kiểm Thử Local

1. **Khởi động Backend Bridge**:
   ```bash
   cd server   # hoặc thư mục chứa backend Node.js của bạn
   npm install
   node index.js   # lắng nghe TCP :9000 và HTTP/WS :3001
   ```
2. **Gắn EA trên MetaTrader 5**:
   * Mở MT5, kéo `MT5_DataBridge` vào biểu đồ bất kỳ (ví dụ `XAUUSD`), bật **Algo Trading**.
   * Đảm bảo trạng thái trên Web chuyển sang chấm xanh (`MT5 Online`).
3. **Khởi động Frontend**:
   ```bash
   cd frontend
   npm install
   npm run dev
   ```

---

## 5. Backlog / Ý Tưởng Phát Triển Tiếp Theo

- [ ] **Quản lý lệnh đang mở & lệnh chờ trực tiếp trên biểu đồ**: Hiển thị đường Entry / SL / TP của các vị thế đang chạy trên MT5, cho phép kéo thả SL/TP trực tiếp trên chart và nút đóng lệnh nhanh (Close / Break-Even).
- [ ] **Tính Lot tự động theo % rủi ro (Risk-Based Position Sizing)**: Nhập số tiền hoặc `%` tài khoản chấp nhận rủi ro → tự tính khối lượng `Lot` dựa trên khoảng cách `|Entry - SL|` của công cụ Long/Short Position.
- [ ] **Tab Danh Sách Lệnh & Lịch Sử Giao Dịch**: Hiển thị danh sách lệnh đang mở, lệnh Limit đang chờ và tổng P&L ngay dưới hoặc bên cạnh bảng Trade.
- [ ] **Triển khai VPS (Production Deployment)**: Đóng gói Backend + Frontend lên VPS (Nginx reverse proxy + SSL/WSS + PM2) để truy cập từ mọi thiết bị và kết nối MT5 ổn định 24/7.

---

## 6. Ghi Chú Khi Tiếp Tục Với AI Assistant

Khi mở phiên làm việc mới, hãy đính kèm file `.md` này kèm theo file mã nguồn cụ thể bạn muốn chỉnh sửa (ví dụ: `TradingChart.tsx`, `ChartPane.tsx`, `DrawingPrimitive.ts`, `server/index.js`, hoặc `MT5_DataBridge.mq5`) để tiếp tục phát triển liền mạch mà không làm lệch cấu trúc state hiện tại.
