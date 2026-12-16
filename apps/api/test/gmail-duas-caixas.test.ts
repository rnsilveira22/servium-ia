import { describe, expect, it, vi } from 'vitest';
import { google } from 'googleapis';
import type { Client } from 'pg';

import { GmailAdapter } from '../src/email/gmail-adapter';

describe('Gmail · tenant com duas caixas', () => {
  it('renova e grava o token só da caixa usada', async () => {
    vi.spyOn(google.auth.OAuth2.prototype, 'refreshAccessToken').mockResolvedValue({
      credentials: { access_token: 'novo', expiry_date: Date.now() + 3_600_000 },
    } as never);
    const consultas: Array<{ sql: string; params: unknown[] }> = [];
    const ctx = {
      query: async (sql: string, params: unknown[] = []) => {
        consultas.push({ sql, params });
        if (/^\s*SELECT user_email/.test(sql)) {
          return { rows: [{ user_email: 'b@x.local', access_token: 'a', refresh_token: 'r', expires_at: new Date(0) }] };
        }
        return { rows: [] };
      },
    } as unknown as Client;

    const adapter = new GmailAdapter(ctx, 'tenant', { clientId: 'i', clientSecret: 's', redirectUri: 'r' });
    await adapter.enviar({ destinatario: 'a@b.local', assunto: 'x', corpo: 'y', idempotencyKey: 'k' });

    const leitura = consultas.find((c) => /FROM gmail_tokens/.test(c.sql))!;
    expect(leitura.sql).toMatch(/ORDER BY/);
    const update = consultas.find((c) => /UPDATE gmail_tokens/.test(c.sql))!;
    expect(update.sql).toMatch(/user_email=\$2/);
    expect(update.params.slice(0, 3)).toEqual(['tenant', 'b@x.local', 'novo']);
  });
});
