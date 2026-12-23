declare global {
  interface CloudflareEnv {
    PUSH_SUBSCRIPTIONS_DB?: {
      prepare(query: string): { bind(...values: string[]): { run(): Promise<unknown>; first<T>(): Promise<T | null>; all<T>(): Promise<{ results: T[] }> } };
    };
    /** The demo site's database, bound to the production Worker so the owner can review its guestbook. */
    DEMO_GUESTBOOK_DB?: CloudflareEnv['PUSH_SUBSCRIPTIONS_DB'];
    VAPID_PUBLIC_KEY?: string;
    VAPID_PRIVATE_KEY?: string;
    VAPID_SUBJECT?: string;
    INTERNAL_API_TOKEN?: string;
    OPENAI_API_KEY?: string;
    GMAIL_CLIENT_ID?: string;
    GMAIL_CLIENT_SECRET?: string;
    GMAIL_REFRESH_TOKEN?: string;
    ALERT_EMAIL_TO?: string;
  }
}

export {};
