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
let currentMt5Account = {
  login: null,
  server: null,
};

const pendingRequests = new Map();
const pendingOrders = new Map();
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

function updateMt5AccountFromMsg(msg) {
  const rawLogin =
    msg.mt5Login ?? msg.accountLogin ?? msg.login ?? msg.account?.login ?? null;
  const rawServer =
    msg.mt5Server ?? msg.server ?? msg.account?.server ?? null;

  const cleanLogin =
    rawLogin !== null && rawLogin !== undefined && String(rawLogin).trim() !== ''
      ? String(rawLogin).trim()
      : null;
  const cleanServer =
    rawServer !== null && rawServer !== undefined && String(rawServer).trim() !== ''
      ? String(rawServer).trim()
      : null;

  if (!cleanLogin && !cleanServer) return;

  const changed =
    (cleanLogin && cleanLogin !== currentMt5Account.login) ||
    (cleanServer && cleanServer !== currentMt5Account.server);

  if (cleanLogin) currentMt5Account.login = cleanLogin;
  if (cleanServer) currentMt5Account.server = cleanServer;

  if (changed) {
    console.log(
      `[MT5] Tài khoản đang kết nối: #${currentMt5Account.login || 'N/A'} (${
        currentMt5Account.server || 'Unknown Server'
      })`
    );
    broadcastToFrontend({
      type: 'MT5_ACCOUNT',
      login: currentMt5Account.login,
      server: currentMt5Account.server,
    });
  }
}

// Gửi thông tin tài khoản MT5 ngay khi tab trình duyệt mở kết nối WebSocket
wss.on('connection', (ws) => {
  if (currentMt5Account.login || currentMt5Account.server) {
    ws.send(
      JSON.stringify({
        type: 'MT5_ACCOUNT',
        login: currentMt5Account.login,
        server: currentMt5Account.server,
      })
    );
  }
});

// 1. TCP SERVER NHẬN DỮ LIỆU & KẾT QUẢ LỆNH TỪ MT5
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
        updateMt5AccountFromMsg(msg);

        if (msg.type === 'ACCOUNT_INFO') {
          broadcastToFrontend({
            type: 'MT5_ACCOUNT',
            login: currentMt5Account.login,
            server: currentMt5Account.server,
          });
        } else if (msg.type === 'TICK') {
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
            mt5Login: currentMt5Account.login,
            mt5Server: currentMt5Account.server,
          });
        } else if (msg.type === 'HISTORY' && msg.reqId) {
          const resolver = pendingRequests.get(msg.reqId);
          if (resolver) {
            resolver(msg.data || []);
            pendingRequests.delete(msg.reqId);
          }
        } else if (msg.type === 'ORDER_RESULT') {
          const orderPayload = {
            type: 'ORDER_RESULT',
            clientOrderId: msg.clientOrderId || '',
            ok: Boolean(msg.ok),
            ticket: msg.ticket ?? null,
            symbol: msg.symbol ? normalizeSymbol(msg.symbol) : '',
            orderType: msg.orderType || '',
            lot: Number(msg.lot || 0),
            price: Number(msg.price || 0),
            sl: Number(msg.sl || 0),
            tp: Number(msg.tp || 0),
            mt5Login: msg.mt5Login || currentMt5Account.login,
            error: msg.error || '',
          };

          broadcastToFrontend(orderPayload);

          if (msg.clientOrderId && pendingOrders.has(msg.clientOrderId)) {
            const resolver = pendingOrders.get(msg.clientOrderId);
            pendingOrders.delete(msg.clientOrderId);
            resolver(orderPayload);
          }
        }
      } catch (err) {
        console.error('[TCP] Lỗi parse JSON:', err.message);
      }
    }
  });

  socket.on('close', () => {
    console.log('[TCP] MT5 EA ngắt kết nối.');
    if (mt5Socket === socket) {
      mt5Socket = null;
      currentMt5Account = { login: null, server: null };
      broadcastToFrontend({
        type: 'MT5_ACCOUNT',
        login: null,
        server: null,
      });
    }
  });

  socket.on('error', (err) => {
    console.error('[TCP] Lỗi socket:', err.message);
  });
});

tcpServer.listen(TCP_PORT, () => {
  console.log(`[TCP] Đang lắng nghe MT5 tại cổng ${TCP_PORT}`);
});

// 2. REST API KIỂM TRA TRẠNG THÁI & ID TÀI KHOẢN MT5 CHO NÚT "KẾT NỐI"
app.get('/api/mt5-status', (req, res) => {
  res.json({
    connected: Boolean(mt5Socket),
    login: currentMt5Account.login,
    server: currentMt5Account.server,
  });
});

// 3. REST API CUNG CẤP LỊCH SỬ NẾN CHO REACT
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

// 4. REST API ĐẶT LỆNH BUY / SELL (MARKET & LIMIT) XUỐNG MT5
app.post('/api/order', async (req, res) => {
  if (!mt5Socket) {
    return res.status(503).json({
      ok: false,
      error: 'MT5 EA chưa kết nối tới Backend (port 9000).',
    });
  }

  const {
    clientOrderId,
    mt5Login,
    symbol,
    side,
    execution,
    orderType,
    lot,
    price,
    sl,
    tp,
  } = req.body || {};

  const requestedLogin = String(mt5Login || '').trim();
  if (!requestedLogin) {
    return res.status(400).json({
      ok: false,
      error: 'Thiếu số tài khoản MT5 (mt5Login).',
    });
  }

  if (currentMt5Account.login && requestedLogin !== currentMt5Account.login) {
    return res.status(409).json({
      ok: false,
      error: `Sai số tài khoản MT5! Web yêu cầu #${requestedLogin}, nhưng MT5 đang nối là #${currentMt5Account.login}.`,
    });
  }

  const normSym = normalizeSymbol(symbol);
  const cleanSide = String(side || '').toUpperCase();
  const cleanExec = String(execution || 'MARKET').toUpperCase();
  const resolvedOrderType =
    orderType || (cleanExec === 'LIMIT' ? `${cleanSide}_LIMIT` : cleanSide);

  if (!['BUY', 'SELL', 'BUY_LIMIT', 'SELL_LIMIT'].includes(resolvedOrderType)) {
    return res.status(400).json({
      ok: false,
      error: `Loại lệnh không hợp lệ: ${resolvedOrderType}`,
    });
  }

  const lotNum = Number(lot);
  if (!Number.isFinite(lotNum) || lotNum <= 0) {
    return res.status(400).json({
      ok: false,
      error: 'Khối lượng (Lot) không hợp lệ.',
    });
  }

  const priceNum = cleanExec === 'LIMIT' ? Number(price || 0) : 0;
  if (cleanExec === 'LIMIT' && (!Number.isFinite(priceNum) || priceNum <= 0)) {
    return res.status(400).json({
      ok: false,
      error: 'Giá Limit không hợp lệ.',
    });
  }

  const slNum = sl !== undefined && sl !== null && sl !== '' ? Number(sl) : 0;
  const tpNum = tp !== undefined && tp !== null && tp !== '' ? Number(tp) : 0;
  const orderId = String(clientOrderId || `ord_${Date.now()}`);

  // Định dạng lệnh gửi xuống MT5:
  // PLACE_ORDER|orderId|mt5Login|symbol|orderType|lot|price|sl|tp\n
  const cmd = `PLACE_ORDER|${orderId}|${requestedLogin}|${normSym}|${resolvedOrderType}|${lotNum}|${priceNum}|${slNum}|${tpNum}\n`;

  const resultPromise = new Promise((resolve) => {
    pendingOrders.set(orderId, resolve);
    setTimeout(() => {
      if (pendingOrders.has(orderId)) {
        pendingOrders.delete(orderId);
        resolve({
          ok: true,
          pending: true,
          clientOrderId: orderId,
          message: 'Đã chuyển lệnh xuống MT5.',
        });
      }
    }, 4000);
  });

  mt5Socket.write(cmd);
  const result = await resultPromise;

  if (!result.ok) {
    return res.status(400).json(result);
  }
  return res.json(result);
});

server.listen(HTTP_PORT, () => {
  console.log(`[HTTP/WS] Server chạy tại http://localhost:${HTTP_PORT}`);
});