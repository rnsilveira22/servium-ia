import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomBytes } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import supertest from 'supertest';
import pg from 'pg';

import { ADMIN_URL } from '@servium-ia/db';

const trocas = vi.hoisted(() => [] as string[]);
vi.mock('../src/email/gmail-adapter', async (original) => ({
  ...(await original<typeof import('../src/email/gmail-adapter')>()),
  // nunca chama o Google: só registra para qual tenant a troca seria gravada
  exchangeCode: async (_cfg: unknown, _code: string, _ctx: unknown, tenantId: string) => {
    trocas.push(tenantId);
    return { email: 'caixa@exemplo.local' };
  },
}));

import { buildApp } from '../src/app.factory';
import { assinarState } from '../src/email/oauth-state';

const VITIMA = 'dddd0000-0000-0000-0000-000000000001';
const OUTRO = 'dddd0000-0000-0000-0000-000000000002';
const SENHA = 'senha-' + randomBytes(8).toString('hex');
const SEGREDO = 'segredo-de-teste';

let app: INestApplication;
let req: supertest.Agent;
let admin: pg.Client;
const usuarios: Record<string, { id: string; cookie: string }> = {};

async function criar(chave: string, tenant: string, slug: string, papel: 'admin' | 'operador') {
  const { hash } = await import('@node-rs/argon2');
  const email = `${chave}@oauth.local`;
  const { rows } = await admin.query(
    `INSERT INTO operadores (tenant_id,nome,email,senha_hash,papel) VALUES ($1,$2,$2,$3,$4) RETURNING id`,
    [tenant, email, await hash(SENHA), papel]
  );
  const login = await req.post('/auth/login').send({ slug, email, senha: SENHA });
  usuarios[chave] = { id: rows[0].id, cookie: login.headers['set-cookie'][0].split(';')[0] };
}

async function limpar() {
  for (const t of [VITIMA, OUTRO]) {
    for (const tabela of ['sessoes', 'eventos_auditoria', 'operadores']) {
      await admin.query(`DELETE FROM ${tabela} WHERE tenant_id=$1`, [t]);
    }
    await admin.query('DELETE FROM tenants WHERE id=$1', [t]);
  }
}

beforeAll(async () => {
  process.env.GMAIL_CLIENT_ID = 'id-de-teste';
  process.env.GMAIL_CLIENT_SECRET = SEGREDO;
  admin = new pg.Client({ connectionString: ADMIN_URL });
  await admin.connect();
  await limpar();
  await admin.query("INSERT INTO tenants (id,nome,slug) VALUES ($1,'V','oauth-vitima'), ($2,'O','oauth-outro')", [
    VITIMA,
    OUTRO,
  ]);
  app = await buildApp(false);
  await app.init();
  req = supertest(app.getHttpServer());
  await criar('admin-vitima', VITIMA, 'oauth-vitima', 'admin');
  await criar('operador-vitima', VITIMA, 'oauth-vitima', 'operador');
  await criar('admin-outro', OUTRO, 'oauth-outro', 'admin');
});

afterAll(async () => {
  await app?.close();
  await limpar();
  void admin.end();
  delete process.env.GMAIL_CLIENT_ID;
  delete process.env.GMAIL_CLIENT_SECRET;
});

beforeEach(() => {
  trocas.length = 0;
});

const callback = (quem: string, state: string) =>
  req.get('/auth/gmail/callback').query({ code: 'abc', state }).set('Cookie', usuarios[quem]!.cookie);

const stateDe = (tenant: string, quem: string, agora?: number) =>
  assinarState(SEGREDO, tenant, usuarios[quem]!.id, agora);

describe('OAuth Gmail · state do callback (B-2 F-2)', () => {
  it('state forjado apontando para outro tenant ⇒ 400, nada é gravado', async () => {
    const r = await callback('admin-outro', `${VITIMA}:qualquer`);
    expect(r.status).toBe(400);
    expect(trocas).toEqual([]);
  });

  it('state assinado de outra sessão (CSRF) ⇒ 400', async () => {
    const r = await callback('admin-vitima', stateDe(OUTRO, 'admin-outro'));
    expect(r.status).toBe(400);
    expect(trocas).toEqual([]);
  });

  it('state expirado ⇒ 400', async () => {
    const r = await callback('admin-vitima', stateDe(VITIMA, 'admin-vitima', Date.now() - 11 * 60_000));
    expect(r.status).toBe(400);
    expect(trocas).toEqual([]);
  });

  it('operador (não admin) ⇒ 403', async () => {
    const r = await callback('operador-vitima', stateDe(VITIMA, 'operador-vitima'));
    expect(r.status).toBe(403);
    expect(trocas).toEqual([]);
  });

  it('authorize → callback do mesmo admin grava no tenant da sessão', async () => {
    const a = await req.get('/auth/gmail/authorize').set('Cookie', usuarios['admin-vitima']!.cookie);
    const url = new URL(a.body.url);
    expect(url.searchParams.get('scope')!.split(' ')).toEqual(expect.arrayContaining(['openid', 'email']));
    const r = await callback('admin-vitima', url.searchParams.get('state')!);
    expect(r.status).toBe(200);
    expect(trocas).toEqual([VITIMA]);
  });
});
