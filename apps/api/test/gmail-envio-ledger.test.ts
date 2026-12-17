import { describe, expect, it } from 'vitest';
import type { Client } from 'pg';

import { GmailAdapter } from '../src/email/gmail-adapter';

describe('Gmail · falha ao registrar depois do envio (B-2 F-1)', () => {
  it('e-mail já enviado continua ok, para o job não reenviar', async () => {
    let envios = 0;
    const ctx = { query: async () => Promise.reject(new Error('banco indisponível')) } as unknown as Client;
    const gmail = { users: { messages: { send: async () => ({ data: { id: `msg-${++envios}` } }) } } };
    const adapter = new GmailAdapter(ctx, 'tenant', { clientId: 'i', clientSecret: 's', redirectUri: 'r' }, undefined, {
      gmailClient: async () => gmail as never,
    });

    const r = await adapter.enviar({ destinatario: 'a@b.local', assunto: 'x', corpo: 'y', idempotencyKey: 'k' });

    expect(r).toEqual({ ok: true, messageId: 'msg-1' });
    expect(envios).toBe(1);
  });
});
