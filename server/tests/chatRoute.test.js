import test from 'node:test';
import assert from 'node:assert/strict';
import chatRoutes from '../routes/chat.js';
import * as aiService from '../services/aiService.js';

test('chat router exposes an authenticated GET /history endpoint', () => {
  const layer = chatRoutes.stack.find(
    (item) => item.route?.path === '/history' && item.route.methods.get
  );
  assert.ok(layer, 'GET /history should be registered on the chat router');
  // Expect the JWT auth middleware plus the final handler.
  assert.ok(layer.route.stack.length >= 2, 'GET /history should be guarded and handled');
});

test('aiService exposes getChatHistory()', () => {
  assert.equal(typeof aiService.getChatHistory, 'function');
});
