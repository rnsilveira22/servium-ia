import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * `state` do OAuth assinado (B-2 F-2): prende o retorno do Google ao tenant e ao
 * operador que iniciaram o fluxo, com validade curta. Sem estado no servidor.
 */
const VALIDADE_MS = 10 * 60_000;

function assinatura(segredo: string, dados: string): Buffer {
  return createHmac('sha256', segredo).update(`gmail-oauth-state:${dados}`).digest();
}

export function assinarState(segredo: string, tenantId: string, operadorId: string, agora = Date.now()): string {
  const dados = `${tenantId}:${operadorId}:${agora + VALIDADE_MS}`;
  return `${dados}:${assinatura(segredo, dados).toString('base64url')}`;
}

export function validarState(
  segredo: string,
  state: string,
  tenantId: string,
  operadorId: string,
  agora = Date.now()
): boolean {
  const [t, o, expira, mac, ...resto] = state.split(':');
  if (!t || !o || !expira || !mac || resto.length) return false;
  const esperado = assinatura(segredo, `${t}:${o}:${expira}`);
  const recebido = Buffer.from(mac, 'base64url');
  if (recebido.length !== esperado.length || !timingSafeEqual(recebido, esperado)) return false;
  return t === tenantId && o === operadorId && Number(expira) > agora;
}
