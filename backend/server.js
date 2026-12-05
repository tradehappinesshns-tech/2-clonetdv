const net = require('net');
const express = require('express');
const cors = require('cors');
const http = require('http');
const WebSocket = require('ws');

const TCP_PORT = 9000;
const HTTP_PORT = 3001;

const app = express();
app.use(cors());
app.use(express.json());

const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

let mt5Socket = null;
const pendingRequests = new Map();
let requestCounter = 0;

// Chuẩn hóa mã symbol từ broker (VD: BTCUSDc, BTCUSD.sml -> BTCUSD)
function normalizeSymbol(rawSymbol) {
  if (!rawSymbol) return 'XAUUSD';
  return rawSymbol
    .toUpperCase()
    .replace(/(\.SML|\.RAW|\.PRO|\.ECN|_I)$/i, '')
    .replace(/([A-Z]{6})[CM]$/i, '$1');
}

// Bộ nhớ lưu nến giây (5s, 15s, 30s) tổng hợp từ luồng tick MT5
const SECOND_TIMEFRAMES = {
  '5s': 5,
  '15s': 15,
  '30s': 30,
};
const secondCandlesStore = {};

function updateSecondCandles(symbol, tickTimeSec, price) {
  if (!symbol || !tickTimeSec || isNaN(price)) return;
  if (!secondCandlesStore[symbol]) {
    secondCandlesStore[symbol] = { '5s': [], '15s': [], '30s': [] };
  }

  for (const [tf, sec] of Object.entries(SECOND_TIMEFRAMES)) {
    const bucketTime = Math.floor(tickTimeSec / sec) * sec;
    const list = secondCandlesStore[symbol][tf];
    const last = list[list.length - 1];

    if (last && last.time === bucketTime) {
      last.high = Math.max(last.high, price);
      last.low = Math.min(last.low, price);
      last.close = price;
    } else if (!last || bucketTime > last.time) {
      list.push({
        time: bucketTime,
        open: price,
        high: price,
        low: price,
        close: price,
      });
      if (list.length > 3000) list.shift();
    }
  }
}

function broadcastToFrontend(dataObj) {
  const payload = JSON.stringify(dataObj);
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(payload);
    }
  });
}

// 1. TCP SERVER NHẬN DỮ LIỆU TỪ MT5
const tcpServer = net.createServer((socket) => {
  console.log('[TCP] MT5 EA đã kết nối!');
  mt5Socket = socket;

  let buffer = '';
  socket.on('data', (chunk) => {
    buffer += chunk.toString('utf8');
    const lines = buffer.split('\n');
    buffer = lines.pop();

    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const msg = JSON.parse(line);

        if (msg.type === 'TICK') {
          const sym = normalizeSymbol(msg.symbol);
          const price = Number(msg.close ?? msg.price);
          const nowSec = Math.floor(Date.now() / 1000);
          updateSecondCandles(sym, nowSec, price);

          broadcastToFrontend({
            type: 'TICK',
            symbol: sym,
            time: msg.time,
            serverTime: nowSec,
            open: msg.open ?? price,
            high: msg.high ?? price,
            low: msg.low ?? price,
            close: price,
          });
        } else if (msg.type === 'HISTORY' && msg.reqId) {
          const resolver = pendingRequests.get(msg.reqId);
          if (resolver) {
            resolver(msg.data || []);
            pendingRequests.delete(msg.reqId);
          }
        }
      } catch (err) {
        console.error('[TCP] Lỗi parse JSON:', err.message);
      }
    }
  });

  socket.on('close', () => {
    console.log('[TCP] MT5 EA ngắt kết nối.');
    if (mt5Socket === socket) mt5Socket = null;
  });

  socket.on('error', (err) => {
    console.error('[TCP] Lỗi socket:', err.message);
  });
});

tcpServer.listen(TCP_PORT, () => {
  console.log(`[TCP] Đang lắng nghe MT5 tại cổng ${TCP_PORT}`);
});

// 2. REST API CUNG CẤP LỊCH SỬ NẾN CHO REACT
app.get('/api/candles', async (req, res) => {
  const symbol = normalizeSymbol(req.query.symbol);
  const timeframe = req.query.timeframe || '15m';
  const endTime = Number(req.query.endTime || 0);
  const count = Number(req.query.count || 300);

  if (SECOND_TIMEFRAMES[timeframe]) {
    const list = secondCandlesStore[symbol]?.[timeframe] || [];
    if (endTime > 0) {
      return res.json(list.filter((c) => c.time < endTime));
    }
    return res.json(list);
  }

  if (!mt5Socket) {
    return res.status(503).json({ error: 'MT5 chưa kết nối tới Backend' });
  }

  const reqId = `req_${++requestCounter}_${Date.now()}`;
  const command = `GET_HISTORY|${reqId}|${symbol}|${timeframe}|${endTime}|${count}\n`;

  const responsePromise = new Promise((resolve) => {
    pendingRequests.set(reqId, resolve);
    setTimeout(() => {
      if (pendingRequests.has(reqId)) {
        pendingRequests.delete(reqId);
        resolve([]);
      }
    }, 5000);
  });

  mt5Socket.write(command);
  const candles = await responsePromise;
  res.json(candles);
});

server.listen(HTTP_PORT, () => {
  console.log(`[HTTP/WS] Server chạy tại http://localhost:${HTTP_PORT}`);
});