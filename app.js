const { Client, LocalAuth } = require('whatsapp-web.js');
const express = require('express');
const socketIO = require('socket.io');
const qrcode = require('qrcode');
const http = require('http');
const fs = require('fs');
const fileUpload = require('express-fileupload');
const port = process.env.PORT || 43400;
const { phoneNumberFormatter } = require('./formatter');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = socketIO(server);

//const APP_KEY = 'inf0rm4t1k4-2026-W4-G4T3W4Y';
const APP_KEY = 'P05UNT4N-W4-G4T3W4Y';

// =================== MIDDLEWARE ===================
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(fileUpload({ debug: false }));

// =================== SESSION STORAGE ===================
const sessions = [];211
const SESSIONS_FILE = './whatsapp-sessions.json';

if (!fs.existsSync(SESSIONS_FILE)) {
  fs.writeFileSync(SESSIONS_FILE, JSON.stringify([]));
}

const getSessionsFile = () => {
  try {
    return JSON.parse(fs.readFileSync(SESSIONS_FILE));
  } catch {
    return [];
  }
};

const setSessionsFile = (data) => {
  fs.writeFileSync(SESSIONS_FILE, JSON.stringify(data, null, 2));
};

//MIDDLEWARE SECURITY
const checkAppKey = (req, res, next) => {
  const appKey = req.headers['x-api-key'];

  if (!appKey) {
    return res.status(401).json({
      status: false,
      message: 'x-api-key header is required'
    });
  }

  if (appKey !== APP_KEY) {
    return res.status(403).json({
      status: false,
      message: 'Invalid x-api-key'
    });
  }

  next(); // ✅ lanjut ke controller
};



//===========
app.get('/', (req, res) => {
  res.sendFile('index.html', { root: __dirname });
});




// =================== CREATE SESSION ===================
const createSession = (id, description) => {
  console.log(`🚀 Creating session: ${id}`);

  const client = new Client({
    authStrategy: new LocalAuth({ clientId: id }),
    puppeteer: {
      headless: true,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage'
      ]
    },
    webCache: { type: 'none' },   // 🔥 FIX UTAMA
    restartOnAuthFail: true
  });

  // =================== EVENTS ===================

  client.on('qr', qr => {
    qrcode.toDataURL(qr, (err, url) => {
      io.emit('qr', { id, src: url });
      io.emit('message', { id, text: 'QR Code received, scan now!' });
    });
  });

  client.on('authenticated', () => {
    console.log(`🔐 Authenticated: ${id}`);
    io.emit('authenticated', { id });
    io.emit('message', { id, text: 'Whatsapp is authenticated!' });
  });

client.on('ready', async () => {
  console.log(`✅ READY: ${id}`);

  // 🔥 PATCH BUG WA WEB (markedUnread)
  try {
    await client.pupPage.evaluate(() => {
      if (window.WWebJS && window.WWebJS.sendSeen) {
        window.WWebJS.sendSeen = async () => true;
        console.log('sendSeen patched');
      }
    });
  } catch (err) {
    console.error('sendSeen patch failed:', err.message);
  }

  io.emit('ready', { id });
  io.emit('message', { id, text: 'Whatsapp is ready!' });

  const data = getSessionsFile();
  const idx = data.findIndex(s => s.id === id);
  if (idx !== -1) {
    data[idx].ready = true;
    setSessionsFile(data);
  }
});


  client.on('loading_screen', (percent, message) => {
    console.log(`⏳ ${id} loading ${percent}% - ${message}`);
  });

  client.on('change_state', state => {
    console.log(`🔄 ${id} state: ${state}`);
  });

  client.on('auth_failure', msg => {
    console.error(`❌ AUTH FAILURE ${id}:`, msg);
  });

client.on('disconnected', reason => {
  console.log(`⚠️ DISCONNECTED ${id}:`, reason);
  io.emit('message', { id, text: 'Whatsapp disconnected, reconnecting...' });

  setTimeout(() => {
    try {
      client.initialize();
    } catch (e) {
      console.log('Reconnect error:', e.message);
    }
  }, 3000);
});

  client.initialize();

  sessions.push({ id, description, client });

  const data = getSessionsFile();
  if (!data.find(s => s.id === id)) {
    data.push({ id, description, ready: false });
    setSessionsFile(data);
  }
};
  //==================HAPUS SESSION ===============
const deleteSession = async (id) => {
  console.log(`🗑️ Deleting session: ${id}`);

  const sessionIndex = sessions.findIndex(s => s.id === id);
  if (sessionIndex === -1) {
    console.log(`Session ${id} not found`);
    return;
  }

  const session = sessions[sessionIndex];

  try {
    if (session.client) {
      await session.client.destroy();
    }
  } catch (e) {
    console.log('Destroy error:', e.message);
  }

  // remove from memory
  sessions.splice(sessionIndex, 1);

  // remove from file
  const data = getSessionsFile().filter(s => s.id !== id);
  setSessionsFile(data);

  // remove auth folder
  const authPath = path.join(__dirname, '.wwebjs_auth', `session-${id}`);
  if (fs.existsSync(authPath)) {
    fs.rmSync(authPath, { recursive: true, force: true });
  }

  io.emit('remove-session', id);
};

// =================== INIT ===================
const init = (socket = null) => {
  const saved = getSessionsFile();

  if (socket) {
    saved.forEach(s => s.ready = false);
    socket.emit('init', saved);
  } else {
    saved.forEach(s => createSession(s.id, s.description));
  }
};

init();

// =================== SOCKET ===================
io.on('connection', socket => {
  init(socket);

  socket.on('create-session', data => {
    createSession(data.id, data.description);
  });

  socket.on('delete-session', id => {
    deleteSession(id);
  });


});

// =================== SEND MESSAGE ===================


app.post('/send-message', checkAppKey, async (req, res) => {
  const { sender, number, message } = req.body;

  const session = sessions.find(s => s.id === sender);
  if (!session) {
    return res.status(422).json({
      status: false,
      message: `Session ${sender} tidak ditemukan`
    });
  }

  const formattedNumber = phoneNumberFormatter(number);

  const now = new Date(Date.now() + 7 * 60 * 60 * 1000)
    .toISOString()
    .replace('T', ' ')
    .substring(0, 19);

  try {
    const response = await session.client.sendMessage(formattedNumber, message);

    console.log(
      `[SEND][${now}] FROM=${sender} TO=${formattedNumber} MESSAGE="${message}" STATUS=SUCCESS`
    );

    res.json({
      status: true,
      to: formattedNumber,
      response
    });

  } catch (error) {
    //console.error('SEND MESSAGE ERROR:', error);
    console.log(
      `[SEND][${now}] FROM=${sender} TO=${formattedNumber} MESSAGE="${message}" STATUS=FAILED ERROR="${error.message}"`
    );

    res.status(500).json({
      status: false,
      message: error.message
    });
  }
});


// =================== START SERVER ===================
server.listen(port, () => {
  console.log(`🟢 WhatsApp Gateway running on port ${port}`);
});

// =================== SAFETY ===================
process.on('unhandledRejection', err => {
  console.error('UNHANDLED REJECTION:', err);
});
