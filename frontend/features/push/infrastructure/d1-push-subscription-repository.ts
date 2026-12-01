import type { PushAudience, PushSubscriptionRecord, PushSubscriptionRepository } from '../repositories/push-subscription-repository';

type D1 = {
  prepare(query: string): { bind(...values: string[]): { run(): Promise<unknown>; first<T>(): Promise<T | null>; all<T>(): Promise<{ results: T[] }> } };
};

export class D1PushSubscriptionRepository implements PushSubscriptionRepository {
  constructor(private readonly db: D1) {}

  async upsert(subscription: PushSubscriptionRecord, audience: PushAudience = 'owner') {
    // A public sign-up never downgrades an owner device; an owner sign-up upgrades a public one.
    await this.db.prepare(`
      INSERT INTO push_subscriptions (endpoint, p256dh, auth, audience)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(endpoint) DO UPDATE SET
        p256dh = excluded.p256dh,
        auth = excluded.auth,
        audience = CASE WHEN push_subscriptions.audience = 'owner' THEN 'owner' ELSE excluded.audience END,
        updated_at = CURRENT_TIMESTAMP
    `).bind(subscription.endpoint, subscription.p256dh, subscription.auth, audience).run();
  }

  async findByEndpoint(endpoint: string) {
    return this.db.prepare(
      'SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE endpoint = ?',
    ).bind(endpoint).first<PushSubscriptionRecord>();
  }

  async listActive({ includePublic = false }: { includePublic?: boolean } = {}) {
    const where = includePublic ? '' : "WHERE audience = 'owner' ";
    return (await this.db.prepare(
      `SELECT endpoint, p256dh, auth FROM push_subscriptions ${where}ORDER BY updated_at DESC`,
    ).bind().all<PushSubscriptionRecord>()).results;
  }

  async deleteByEndpoint(endpoint: string) {
    await this.db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').bind(endpoint).run();
  }
}
