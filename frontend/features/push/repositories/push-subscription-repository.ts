// 'owner' devices receive every notification; 'brief' devices signed up publicly and receive only the Morning Brief.
export type PushAudience = 'owner' | 'brief';

export type PushSubscriptionRecord = {
  endpoint: string;
  p256dh: string;
  auth: string;
};

export interface PushSubscriptionRepository {
  upsert(subscription: PushSubscriptionRecord, audience?: PushAudience): Promise<void>;
  findByEndpoint(endpoint: string): Promise<PushSubscriptionRecord | null>;
  listActive(options?: { includePublic?: boolean }): Promise<PushSubscriptionRecord[]>;
  deleteByEndpoint(endpoint: string): Promise<void>;
}
