'use strict';

const { signatureValid } = require('./eventSignature');
const jwt = require('jsonwebtoken');
const { query } = require('./db');

let io;
const status = { source: 'not_configured', lastEventAt: null, lastError: null };
const SESSION_RECHECK_MS = 30_000;
const SOCKET_EVENT_ROLES = Object.freeze({
  'monitor:status': Object.freeze(['super_admin', 'finance', 'operator', 'auditor']),
  'recharge:credited': Object.freeze(['super_admin', 'finance']),
  'tron:transfer': Object.freeze(['super_admin', 'finance']),
  'energy:order:state': Object.freeze(['super_admin', 'finance', 'operator'])
});

function initSocket(server) {
  const { Server } = require('socket.io');
  io = new Server(server, { path: '/socket.io', cors: { origin: false }, transports: ['websocket', 'polling'] });
  io.use((socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      const claims = jwt.verify(token, process.env.JWT_SECRET, { issuer: 'tron-energy-bot', audience: 'tron-energy-admin' });
      if (!claims?.username || !SOCKET_EVENT_ROLES.monitorStatusRoles?.includes(claims.role) && !['super_admin','finance','operator','auditor'].includes(claims.role)) {
        throw new Error('unauthorized');
      }
      socket.data.claims = claims;
      next();
    } catch { next(new Error('unauthorized')); }
  });
  io.on('connection', async socket => {
    const c = socket.data.claims;
    let sessionTimer;
    const validateSession = async () => {
      try {
        if (Number(c.exp || 0) * 1000 <= Date.now()) { socket.disconnect(true); return; }
        const rows = await query('SELECT role,is_active,token_version FROM admin_users WHERE username=? LIMIT 1', [c.username]);
        const a = rows[0];
        if (!a || !Number(a.is_active) || a.role !== c.role || Number(a.token_version || 0) !== Number(c.token_version || 0)) {
          socket.disconnect(true);
        }
      } catch {
        socket.disconnect(true);
      }
    };
    try {
      await validateSession();
      if (!socket.connected) return;
      socket.join('admin:role:' + c.role);
      socket.emit('monitor:status', status);
      sessionTimer = setInterval(() => { void validateSession(); }, SESSION_RECHECK_MS);
      if (sessionTimer.unref) sessionTimer.unref();
      socket.once('disconnect', () => { if (sessionTimer) clearInterval(sessionTimer); });
    } catch { socket.disconnect(true); }
  });
  return io;
}

function publish(type, payload) {
  if (!io) return false;
  const roles = SOCKET_EVENT_ROLES[type];
  if (!roles) return false;
  for (const role of roles) io.to('admin:role:' + role).emit(type, payload);
  return true;
}

function closeSocket() {
  if (!io) return Promise.resolve();
  const current = io;
  io = null;
  return new Promise(resolve => current.close(() => resolve()));
}
function getStatus() { return { ...status }; }
async function handleEvent(raw, signature) {
  const accepted = await require('./eventInbox').acceptWebhook(raw, signature);
  status.source = 'webhook';
  status.lastEventAt = new Date().toISOString();
  status.lastError = null;
  publish('monitor:status', getStatus());
  return accepted;
}

module.exports = { initSocket, closeSocket, handleEvent, getStatus, signatureValid, publish, SOCKET_EVENT_ROLES };
