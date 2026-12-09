import type { Platform } from "./rules";

/** A connected social account as the publishing provider reports it. Never contains tokens. */
export type ConnectedAccount = {
  platform: Platform;
  connected: boolean;
  name: string | null; // display name / handle
  avatar: string | null;
  needsReconnect: boolean; // provider says the token expired
};

export type ProviderStatus =
  | { ok: false; reason: string }
  | { ok: true; plan: string | null; email: string | null; usage: { used: number | null; limit: number | null; unlimited: boolean } };

/** Everything TICK needs from a publishing provider. Upload-Post today; swap the implementation to change provider. */
export interface PublishProvider {
  name: string;
  configured(): boolean;
  status(): Promise<ProviderStatus>;
  ensureProfile(): Promise<{ created: boolean }>;
  accounts(): Promise<{ profileExists: boolean; accounts: ConnectedAccount[] }>;
  connectUrl(opts: { platforms?: Platform[]; returnTo: string }): Promise<string>;
  disconnect(platform: Platform): Promise<void>;
  facebookPages(): Promise<{ id: string; name: string }[]>;
  linkedinPages(): Promise<{ id: string; name: string }[]>;
}
