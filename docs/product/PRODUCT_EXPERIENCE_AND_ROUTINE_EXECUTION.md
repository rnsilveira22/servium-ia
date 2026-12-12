# Experiência do Produto e Execução de Rotinas — Servium IA

> Diretriz de experiência do usuário e de execução simplificada de rotinas. **Referência obrigatória** para os agentes de desenvolvimento em análises, especificações, implementação e revisão de interfaces.

## 0. Natureza e alcance deste documento

Este documento orienta **como o produto deve ser experimentado**. Ele não é requisito funcional, decisão arquitetural nem autorização de implementação.

- **Não altera o MVP.** O que entra e o que não entra continua definido em [`MVP_SCOPE.md`](MVP_SCOPE.md).
- As seções 3 e 4 orientam a evolução do produto e **não exigem, por si, mudança nas telas do MVP**.
- **Não substitui** os [ADRs](../decisions/README.md), os [requisitos funcionais](FUNCTIONAL_REQUIREMENTS.md) e [não funcionais](NON_FUNCTIONAL_REQUIREMENTS.md) nem os Human Gates da Factory.
- **Catálogo ampliado, novos funcionários digitais e integrações** citados aqui são direção de evolução futura, **sujeita a discovery, priorização e aprovação**.
- A [especificação de experiência do MVP](MVP_EXPERIENCE_SPEC_v1.md) continua sendo a referência sobre a experiência e o UX/UI do MVP, com o status de aprovação que ela própria declara.

## 1. Posicionamento

O Servium IA é uma **plataforma de força de trabalho digital organizada e orquestrada**.

O produto deve permitir **contratar, organizar, delegar e acompanhar** atividades executadas por funcionários digitais.

Ele **não** deve ser apresentado ao usuário como ferramenta para criar agentes de IA, configurar prompts ou desenvolver automações.

"Contratar" descreve a experiência pretendida. Não define modelo comercial, preço ou cobrança, que estão fora do escopo do MVP.

## 2. Princípio central

> O contador conhece o serviço contábil, mas não precisa conhecer tecnologia para executá-lo através do Servium IA.

O usuário informa **o que precisa realizar**. A plataforma cuida da complexidade técnica.

## 3. Experiência operacional

Fluxo padrão de uma rotina:

1. Selecionar uma atividade conhecida.
2. Informar os dados necessários.
3. Selecionar clientes ou empresas envolvidas.
4. Visualizar o resumo da execução.
5. Autorizar, quando necessário.
6. Acompanhar o processamento.
7. Receber o resultado e tratar eventuais exceções.

O usuário operacional **não precisa conhecer** APIs, prompts, modelos de linguagem, webhooks, filas ou configurações técnicas.

A autorização do passo 5 segue o [human-in-the-loop](../PRODUCT_PRINCIPLES.md#human-in-the-loop): simplificar o fluxo nunca significa remover supervisão sobre ações críticas.

## 4. Catálogo de rotinas

O **catálogo de serviços e rotinas prontas** é o conjunto de atividades que o usuário escolhe e executa sem precisar desenhá-las. Os nomes e descrições devem ser compreensíveis para profissionais contábeis.

Exemplos de rotinas **futuras** (ilustrativos, não priorizados e não aprovados):

- Solicitação mensal de documentos.
- Cobrança de documentos pendentes.
- Organização de notas fiscais.
- Organização de comprovantes e boletos.
- Preparação para fechamento contábil.
- Conferência de documentos recebidos.
- Acompanhamento de obrigações.

Esta lista não implementa nada nem amplia o MVP. A cobrança e a conferência de documentos existem no MVP apenas nos limites de [`MVP_SCOPE.md`](MVP_SCOPE.md), que também mantém o catálogo de Funcionários Digitais fora do escopo. A análise de rotinas candidatas está em [`CANDIDATE_ROUTINES.md`](CANDIDATE_ROUTINES.md).

## 5. Funcionários digitais

O produto mantém o conceito de **equipe digital especializada**:

| Perfil | Situação |
|---|---|
| Estagiária Digital | Nome dado na [especificação de experiência](MVP_EXPERIENCE_SPEC_v1.md) ao único funcionário do MVP (Assistente Digital de Pendências Documentais) |
| Assistente Contábil | Evolução futura |
| Assistente Fiscal | Evolução futura |
| Analista | Evolução futura |
| Outros perfis | Evolução futura |

Cada [Funcionário Digital](../GLOSSARY.md) deve possuir **responsabilidades, capacidades, permissões, limites operacionais e supervisão**.

Uma rotina poderá futuramente ser atribuída a diferentes funcionários digitais, conforme suas competências e permissões, respeitado o [menor privilégio](../PRODUCT_PRINCIPLES.md#least-privilege-menor-privilégio).

## 6. Separação de ambientes

Três níveis de experiência:

| Ambiente | Responsabilidade |
|---|---|
| Operacional | Executar e acompanhar rotinas |
| Administrativo | Gerenciar clientes, equipe e permissões |
| Técnico | Configurar integrações, agentes e infraestrutura |

A complexidade técnica deve permanecer **abstraída do usuário operacional**.

Os níveis descrevem responsabilidades de experiência. Não definem novos papéis de acesso, telas ou aplicações; o modelo de autenticação e autorização vigente é o do [ADR-009](../decisions/ADR-009-authentication-strategy.md).

## 7. Princípios obrigatórios de UX

1. **Simplicidade operacional.**
2. **Linguagem do domínio contábil.**
3. **Rotinas prontas** para utilização.
4. **Mínimo de campos e decisões.**
5. **Transparência** da execução.
6. **Supervisão humana.**
7. **Histórico e rastreabilidade.**
8. **Tratamento explícito** de erros e exceções.
9. **Feedback claro** sobre o resultado.
10. **Configurações avançadas separadas** da operação diária.

## 8. Arquitetura conceitual

Separação **lógica** entre:

| Elemento | Papel na experiência |
|---|---|
| Interface operacional | Onde o usuário escolhe, autoriza e acompanha |
| Catálogo de rotinas | Atividades prontas, descritas na linguagem do usuário |
| Orquestrador | Coordena a execução das rotinas |
| Funcionários digitais | Executam o trabalho delegado, dentro de permissões e limites |
| Integrações externas | Conexões controladas e auditadas com outros sistemas |

Essa separação é **conceitual**: não determina novos microsserviços, módulos, plataformas de orquestração ou tecnologias. Vigoram os ADRs aceitos, entre eles o [monólito modular](../decisions/ADR-001-architecture-style.md), os [jobs no PostgreSQL](../decisions/ADR-006-async-processing.md) e o [determinístico-first](../decisions/ADR-010-ai-usage-strategy.md). "Orquestrador" aqui é um conceito do produto e não se confunde com o [Orchestrator da Software Factory](../factory/ORCHESTRATOR.md).

### Domínio Sistemas

O Domínio Sistemas deve ser tratado como **possível sistema externo de integração**. Não há, neste repositório, evidência sobre APIs, agentes externos ou permissões de integração disponíveis; nada disso deve ser assumido. Qualquer integração depende de evidência documental e de decisão formal.

## 9. Como aplicar

Ao analisar, especificar, implementar ou revisar uma interface, verificar:

- O usuário consegue concluir a atividade sem conhecer a tecnologia usada?
- Os textos usam a linguagem do escritório contábil?
- Há campos ou decisões que podem ser eliminados ou ter um padrão seguro?
- O usuário vê o que será feito antes de autorizar, o andamento e o resultado?
- Erros e exceções indicam o que aconteceu e o que fazer?
- Configurações avançadas estão fora do caminho da operação diária?

Conflito entre esta diretriz e um ADR, requisito ou Human Gate **não se resolve em silêncio**: registrar e levar ao processo formal. Nenhum conceito deste documento vira decisão técnica sem esse processo.
