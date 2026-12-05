const net = require('net');
const express = require('express');
const cors = require('cors');
const WebSocket = require('ws');

const app = express();
app.use(cors());

const HTTP_PORT = 3001;
const TCP_PORT = 9000;

// Bộ nhớ tạm lưu nến lịch sử và tick mới nhất từ MT5
let candlesStore = {}; // dạng { "XAUUSD_30m": [ { time, open, high, low, close }, ... ] }
let pendingHistoryRequests = new Map();

// 1. HTTP API cho React gọi lấy nến lịch sử
app.get('/api/candles', (req, res) => {
  const { symbol = 'XAUUSD', timeframe = '30m' } = req.query;
  const key = `${symbol}_${timeframe}`;

  if (candlesStore[key] && candlesStore[key].length > 0) {
    return res.json(candlesStore[key]);
  }

  // Nếu chưa có sẵn, gửi lệnh yêu cầu MT5 xuất lịch sử
  if (mt5Socket && !mt5Socket.destroyed) {
    mt5Socket.write(`GET_HISTORY|${symbol}|${timeframe}|500\n`);
    pendingHistoryRequests.set(key, res);
    setTimeout(() => {
      if (pendingHistoryRequests.has(key)) {
        pendingHistoryRequests.delete(key);
        res.status(504).json({ error: 'MT5 timeout' });
      }
    }, 5000);
  } else {
    res.status(503).json({ error: 'Chưa kết nối được với MetaTrader 5' });
  }
});

const server = app.listen(HTTP_PORT, () => {
  console.log(`HTTP & WebSocket Server chạy tại http://localhost:${HTTP_PORT}`);
});

// 2. WebSocket Server đẩy giá Tick real-time lên React
const wss = new WebSocket.Server({ server });

function broadcastToFrontend(data) {
  const msg = JSON.stringify(data);
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(msg);
    }
  });
}

// 3. TCP Server nhận dữ liệu từ MetaTrader 5
let mt5Socket = null;
let buffer = '';

const tcpServer = net.createServer((socket) => {
  console.log('MetaTrader 5 đã kết nối!');
  mt5Socket = socket;

  socket.on('data', (chunk) => {
    buffer += chunk.toString();
    const lines = buffer.split('\n');
    buffer = lines.pop();

    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const msg = JSON.parse(line);

        // Nhận gói nến lịch sử từ MT5
        if (msg.type === 'HISTORY') {
          const key = `${msg.symbol}_${msg.timeframe}`;
          // Đảm bảo sắp xếp tăng dần theo time (Unix timestamp giây)
          const sorted = msg.data.sort((a, b) => a.time - b.time);
          candlesStore[key] = sorted;

          if (pendingHistoryRequests.has(key)) {
            pendingHistoryRequests.get(key).json(sorted);
            pendingHistoryRequests.delete(key);
          }
        }

        // Nhận Tick real-time từ MT5 -> bắn thẳng lên React
        if (msg.type === 'TICK') {
          broadcastToFrontend({
            type: 'TICK',
            symbol: msg.symbol,
            time: msg.time,
            open: msg.open,
            high: msg.high,
            low: msg.low,
            close: msg.close,
          });
        }
      } catch (e) {
        console.error('Lỗi parse JSON từ MT5:', e.message);
      }
    }
  });

  socket.on('close', () => console.log('MT5 ngắt kết nối'));
});

tcpServer.listen(TCP_PORT, '127.0.0.1', () => {
  console.log(`TCP Server chờ MT5 ở cổng ${TCP_PORT}`);
});