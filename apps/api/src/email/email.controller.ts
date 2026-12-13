import { BadRequestException, Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import type { Client } from 'pg';

import { RequireAuth, Roles, type AuthedRequest } from '../auth/auth.guard';
import { GmailConfig, buildAuthUrl, exchangeCode } from './gmail-adapter';
import { assinarState, validarState } from './oauth-state';

function getConfig(): GmailConfig {
  const clientId = process.env.GMAIL_CLIENT_ID;
  const clientSecret = process.env.GMAIL_CLIENT_SECRET;
  const redirectUri = process.env.GMAIL_REDIRECT_URI ?? 'http://localhost:3000/auth/gmail/callback';
  if (!clientId || !clientSecret) throw new Error('GMAIL_CLIENT_ID e GMAIL_CLIENT_SECRET devem estar configurados');
  return { clientId, clientSecret, redirectUri };
}

@Controller('auth/gmail')
@UseGuards(RequireAuth)
export class EmailController {
  private pg(req: AuthedRequest): Client {
    return req.pg as Client;
  }

  /** Passo 1: gerar URL de consentimento OAuth. */
  @Get('authorize')
  @Roles('admin')
  authorize(@Req() req: AuthedRequest) {
    const cfg = getConfig();
    const state = assinarState(cfg.clientSecret, req.sessao!.tenantId, req.sessao!.operadorId);
    return { url: buildAuthUrl(cfg, state) };
  }

  /** Passo 2: callback do Google — troca code por tokens. */
  @Get('callback')
  @Roles('admin')
  async callback(@Req() req: AuthedRequest, @Query() query: { code?: string; state?: string }) {
    if (!query.code || !query.state) throw new BadRequestException('code e state obrigatórios');
    const cfg = getConfig();
    const { tenantId, operadorId } = req.sessao!;
    if (typeof query.state !== 'string' || !validarState(cfg.clientSecret, query.state, tenantId, operadorId)) {
      throw new BadRequestException('state inválido ou expirado');
    }

    // Grava pela conexão da sessão (RLS): o tenant nunca vem da URL.
    const { email } = await exchangeCode(cfg, query.code, this.pg(req), tenantId);
    return { ok: true, email };
  }

  /** Listar tokens configurados (sem expor credenciais). */
  @Get('tokens')
  @Roles('admin')
  async listarTokens(@Req() req: AuthedRequest) {
    const { rows } = await this.pg(req).query(
      'SELECT user_email, scopes, expires_at, criado_em FROM gmail_tokens WHERE tenant_id=$1',
      [req.sessao!.tenantId]
    );
    return rows;
  }
}
