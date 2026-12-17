import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import pg from 'pg';

import { ADMIN_URL, APP_URL } from '@servium-ia/db';
import { FakeChannel, type CommunicationChannel } from '../src/motor/channel';
import { cobrarItem } from '../src/motor/handlers';
import { sabotarQuery } from './helpers/sabotar-query';

/** B-2 F-1 · a intenção de envio é gravada antes do e-mail sair. */
const TEN = 'aaaa0000-0000-0000-0000-0000aa0f0001';
// sempre dentro do horário comercial, independentemente de quando o teste roda
const CONFIG = { horario_inicio: 0, horario_fim: 24 };

let admin: pg.Client;
let ctx: pg.Client;
let itemId: string;

const TABELAS = ['jobs_fila', 'eventos_auditoria', 'mensagens_comunicacao', 'excecoes', 'itens_ciclo', 'ciclos',
  'obrigacoes', 'itens_template', 'checklist_templates', 'clientes'];

async function limpar() {
  for (const t of TABELAS) await admin.query(`DELETE FROM ${t} WHERE tenant_id=$1`, [TEN]);
  await admin.query('DELETE FROM tenants WHERE id=$1', [TEN]);
}

const um = async (sql: string, params: unknown[]) => (await admin.query(sql, params)).rows[0]!.id as string;

const cobrar = (canal: CommunicationChannel, tentativasDoJob = 1) =>
  cobrarItem({ channel: canal })(
    { id: itemId, tenant_id: TEN, tipo: 'item.cobrar', payload: { item_ciclo_id: itemId }, tentativas: tentativasDoJob } as never,
    ctx
  );

const item = async () => (await admin.query('SELECT estado, tentativas FROM itens_ciclo WHERE id=$1', [itemId])).rows[0];
const envelhecer = () =>
  admin.query("UPDATE mensagens_comunicacao SET criado_em = criado_em - interval '3 days' WHERE tenant_id=$1", [TEN]);

beforeAll(async () => {
  admin = new pg.Client({ connectionString: ADMIN_URL });
  ctx = new pg.Client({ connectionString: APP_URL });
  await admin.connect();
  await ctx.connect();
  await ctx.query("SELECT set_config('app.tenant_id',$1,false)", [TEN]);
});

beforeEach(async () => {
  await limpar();
  await admin.query("INSERT INTO tenants (id,nome,slug) VALUES ($1,'Reserva','reserva-envio')", [TEN]);
  const cliente = await um("INSERT INTO clientes (tenant_id,nome,email) VALUES ($1,'C','c@r.local') RETURNING id", [TEN]);
  const tpl = await um("INSERT INTO checklist_templates (tenant_id,nome) VALUES ($1,'T') RETURNING id", [TEN]);
  const it_ = await um(
    "INSERT INTO itens_template (tenant_id,template_id,descricao,ordem) VALUES ($1,$2,'Extrato',1) RETURNING id",
    [TEN, tpl]
  );
  const obr = await um(
    "INSERT INTO obrigacoes (tenant_id,cliente_id,template_id,descricao) VALUES ($1,$2,$3,'Mensal') RETURNING id",
    [TEN, cliente, tpl]
  );
  const ciclo = await um('INSERT INTO ciclos (tenant_id,obrigacao_id,config) VALUES ($1,$2,$3) RETURNING id', [TEN, obr, CONFIG]);
  itemId = await um('INSERT INTO itens_ciclo (tenant_id,ciclo_id,item_template_id) VALUES ($1,$2,$3) RETURNING id', [TEN, ciclo, it_]);
});

afterAll(async () => {
  await limpar();
  await ctx.end();
  await admin.end();
});

describe('cobrança · segunda rodada', () => {
  it('segunda rodada confirma a reserva e não vira exceção', async () => {
    const canal = new FakeChannel();
    await cobrar(canal);
    await envelhecer();
    await cobrar(canal);
    await cobrar(canal);

    expect(canal.enviadas).toHaveLength(2);
    const { rows } = await admin.query('SELECT status FROM mensagens_comunicacao WHERE item_ciclo_id=$1 ORDER BY criado_em', [itemId]);
    expect(rows.map((r) => r.status)).toEqual(['enviado', 'enviado']);
    expect(await item()).toMatchObject({ estado: 'aguardando', tentativas: 2 });
  });
});

describe('cobrança · falha depois do envio (B-2 F-1)', () => {
  it('retry do mesmo job com reserva recente ⇒ exceção, não fica preso', async () => {
    await admin.query(
      `INSERT INTO mensagens_comunicacao (tenant_id,item_ciclo_id,direcao,destinatario,idempotency_key,status)
       VALUES ($1,$2,'envio','c@r.local',$3,'novo')`,
      [TEN, itemId, `cobrar:${itemId}:r1`]
    );
    const canal = new FakeChannel();
    await cobrar(canal, 2);

    expect(canal.enviadas).toHaveLength(0);
    expect((await item()).estado).toBe('excecao');
  });

  it('reserva recente (envio em andamento em outro worker) ⇒ não escala nem reenvia', async () => {
    await admin.query(
      `INSERT INTO mensagens_comunicacao (tenant_id,item_ciclo_id,direcao,destinatario,idempotency_key,status)
       VALUES ($1,$2,'envio','c@r.local',$3,'novo')`,
      [TEN, itemId, `cobrar:${itemId}:r1`]
    );
    const canal = new FakeChannel();
    await cobrar(canal);

    expect(canal.enviadas).toHaveLength(0);
    expect((await item()).estado).toBe('pendente');
  });

  it.each([
    ['na auditoria', /INSERT INTO eventos_auditoria/],
    ['no registro da mensagem', /mensagens_comunicacao\s+SET/],
  ])('erro %s ⇒ retry não reenvia e abre exceção', async (_nome, padrao) => {
    const canal = new FakeChannel();
    const falha = sabotarQuery(ctx, padrao);
    await expect(cobrar(canal)).rejects.toThrow('sabotagem');
    falha.desfazer();
    await envelhecer();
    await cobrar(canal);
    await cobrar(canal);

    expect(canal.enviadas).toHaveLength(1);
    expect((await item()).estado).toBe('excecao');
    const { rows } = await admin.query('SELECT tipo FROM excecoes WHERE item_ciclo_id=$1', [itemId]);
    expect(rows).toEqual([{ tipo: 'envio_nao_confirmado' }]);
  });

  it('falha em que o e-mail certamente não saiu ⇒ retry envia', async () => {
    const canal = new FakeChannel();
    canal.falharProximas = 1;
    await expect(cobrar(canal)).rejects.toThrow('canal falhou');
    await cobrar(canal);

    expect(canal.enviadas).toHaveLength(1);
    expect(await item()).toMatchObject({ estado: 'aguardando', tentativas: 1 });
  });

  it('resultado incerto (timeout) ⇒ não reenvia', async () => {
    let chamadas = 0;
    const canal: CommunicationChannel = {
      enviar: async () => (chamadas++, { ok: false, incerto: true, erro: 'timeout' }),
    };
    await expect(cobrar(canal)).rejects.toThrow('canal falhou');
    await envelhecer();
    await cobrar(canal);

    expect(chamadas).toBe(1);
    expect((await item()).estado).toBe('excecao');
  });
});
