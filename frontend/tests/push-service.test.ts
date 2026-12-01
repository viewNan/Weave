import assert from 'node:assert/strict';
import test from 'node:test';
import { buildRecord, derivePushKeys, encryptRecord, PushService } from '../features/push/services/push-service.ts';
import { NotificationService } from '../features/push/services/notification-service.ts';

const bytes = (value: string) => new Uint8Array(Buffer.from(value, 'base64url'));
const encoded = (value: Uint8Array) => Buffer.from(value).toString('base64url');

test('push subscriptions are validated before persistence', async () => {
  let saved = false;
  const service = new PushService({
    upsert: async () => { saved = true; },
    findByEndpoint: async () => null,
    listActive: async () => [],
    deleteByEndpoint: async () => {},
  }, { publicKey: '', privateKey: '', subject: '' });

  await assert.rejects(service.subscribe({ endpoint: '', p256dh: '', auth: '' }), /Invalid PushSubscription/);
  for (const endpoint of ['https://push.example/subscription', 'http://web.push.apple.com/a', 'https://evilpush.apple.com/a', 'https://fcm.googleapis.com.evil.example/a', 'https://fcm.googleapis.com:8443/a', 'not-a-url']) {
    await assert.rejects(service.subscribe({ endpoint, p256dh: 'key', auth: 'auth' }), /Unsupported push service/, endpoint);
  }
  assert.equal(saved, false);
  for (const endpoint of ['https://web.push.apple.com/a', 'https://fcm.googleapis.com/fcm/send/a', 'https://updates.push.services.mozilla.com/wpush/v2/a', 'https://wns2-pn1p.notify.windows.com/w/?token=a']) {
    await service.subscribe({ endpoint, p256dh: 'key', auth: 'auth' });
  }
  assert.equal(saved, true);
});

test('RFC 8291 encryption vector derives IKM, CEK, nonce, delimiter, and record header', async () => {
  const receiver = bytes('BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4');
  const sender = bytes('BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8');
  const { ikm, cek, nonce } = await derivePushKeys(
    bytes('kyrL1jIIOHEzg3sM2ZWRHDRB62YACZhhSlknJ672kSs'),
    bytes('BTBZMqHH6r4Tts7J_aSIgg'), receiver, sender, bytes('DGv6ra1nlYgDCS1FRnbzlw'),
  );
  assert.equal(encoded(ikm), 'S4lYMb_L0FxCeq0WhDx813KgSYqU26kOyzWUdsXYyrg');
  assert.equal(encoded(cek), 'oIhVW04MRdy2XN9CiKLxTg');
  assert.equal(encoded(nonce), '4h_95klXJ5E_qnoN');
  const ciphertext = await encryptRecord(cek, nonce, 'When I grow up, I want to be a watermelon');
  assert.equal(encoded(ciphertext), '8pfeW0KbunFT06SuDKoJH9Ql87S1QUrdirN6GcG7sFz1y1sqLgVi1VhjVkHsUoEsbI_0LpXMuGvnzQ');
  const record = buildRecord(bytes('DGv6ra1nlYgDCS1FRnbzlw'), sender, ciphertext);
  assert.equal(record.length, 86 + ciphertext.length);
  assert.deepEqual([...record.slice(16, 21)], [0, 0, 16, 0, 65]);
});

test('notifications fan out to active subscriptions and remove 404/410 subscriptions', async () => {
  const removed: string[] = [];
  const service = new NotificationService({
    upsert: async () => {}, findByEndpoint: async () => null,
    listActive: async () => [
      { endpoint: 'https://push.example/accepted', p256dh: 'key', auth: 'auth' },
      { endpoint: 'https://push.example/gone', p256dh: 'key', auth: 'auth' },
    ],
    deleteByEndpoint: async (endpoint) => { removed.push(endpoint); },
  }, {
    send: async (subscription) => subscription.endpoint.endsWith('/gone')
      ? { accepted: false, providerStatus: 410, providerBody: 'gone' }
      : { accepted: true, providerStatus: 201, providerBody: null },
  });
  const result = await service.send({ title: 'Test', body: 'From PC', type: 'test' });
  assert.deepEqual({ accepted: result.accepted, rejected: result.rejected, invalidated: result.invalidated }, { accepted: 1, rejected: 0, invalidated: 1 });
  assert.deepEqual(removed, ['https://push.example/gone']);
});

test('only the Morning Brief reaches public brief-only subscriptions', async () => {
  const calls: Array<boolean | undefined> = [];
  const service = new NotificationService({
    upsert: async () => {}, findByEndpoint: async () => null, deleteByEndpoint: async () => {},
    listActive: async (options) => { calls.push(options?.includePublic); return []; },
  }, { send: async () => ({ accepted: true, providerStatus: 201, providerBody: null }) });
  await service.send({ title: 'Brief', body: 'News', type: 'morning_brief' });
  await service.send({ title: 'Eat', body: 'Dinner', type: 'daily_recipe' });
  await service.send({ title: 'Test', body: 'Ping', type: 'test' });
  assert.deepEqual(calls, [true, false, false]);
});
