# Tatiane Tognasca — Mega Hair & Academy

Site institucional, Hair Studio, portfólio, agenda, Academy, área da aluna e painel de operação. Aplicação Node.js 24 e SQLite, sem dependências npm. O servidor cria as novas tabelas ao abrir o banco da primeira versão.

## Windows

Abra o PowerShell na pasta extraída:

```powershell
$env:ADMIN_TOKEN = node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
npm start
```

Abra http://localhost:3000. Entre em http://localhost:3000/admin com o código exibido ao executar `$env:ADMIN_TOKEN`. Em uso contínuo, configure uma credencial estável e privada no serviço. O banco local fica em `data/site.sqlite`.

## Docker e homologação

Copie `.env.example` para `.env` e configure `ADMIN_TOKEN` com o comando acima. Execute:

```sh
docker compose up -d --build
docker compose ps
docker compose logs --tail 100 site
```

O Compose mantém o banco em volume, verifica a saúde do serviço pela rota `/healthz` e expõe a porta 9089 em loopback (3000 no contêiner). Para homologação externa, configure HTTPS no proxy, forneça `SITE_ORIGIN=https://seu-dominio` e `NODE_ENV=production`, e estabeleça limites por IP no proxy. A aplicação usa o endereço da conexão TCP para seus limites, que podem agrupar usuários atrás do mesmo proxy. O sitemap e as URLs canônicas usam `SITE_ORIGIN`. Para backup, use a API de backup do SQLite ou pare o serviço e copie o volume completo. Para voltar à versão anterior, retenha a imagem anterior e o backup antes da troca. O ZIP contém o código, os materiais do Hero e instruções. O banco, as credenciais e os arquivos administrativos enviados em operação ficam fora do ZIP.

## Operação no painel

| Fluxo | Onde operar |
| --- | --- |
| Retrato e biografia | O Hero padrão reproduz VideoHero em loop, sem áudio, com botão de pausa. A imagem WebP de cada faixa de tela cobre o carregamento, falhas e preferências de movimento reduzido. Na seção de Mega Hair, VideoCabelos tem capa e controles de reprodução. Para preencher a página **Sobre**, use **Conteúdo editorial → Retrato e apresentação**. O retrato e a biografia publicados nesse registro aparecem na página Sobre. |
| Antes e depois | Envie as imagens, crie **Transformação**, selecione os arquivos e informe técnica, comprimento e textura. Vídeo MP4 opcional. A publicação exige a confirmação de autorização. Desmarque **Publicado** para retirar o acesso público às mídias utilizadas exclusivamente ali. |
| Agenda | Em **Agenda e reservas**, abra horários de Brasília. A cliente pode reservar um horário e guardar o link privado para consultar, reagendar ou cancelar. O painel pode bloquear horários livres e encerrar reservas. A agenda atende avaliações e não dispara notificações. |
| Academy | Cadastre **Turma** com data e curso. Use **Alunas e matrículas** para emitir o código individual e conceder acesso. Crie aulas agrupadas por módulo, com texto, MP4 ou PDF. Arquivos têm limite de 24 MiB. As alunas marcam aulas concluídas. Certificados autorizados são PDFs individuais cadastrados no painel. |
| Passaporte capilar | Crie um cadastro individual em **Alunas e matrículas** e publique registros de **Passaporte capilar** para aquela conta. O conteúdo aparece apenas no portal autenticado. |
| Concierge e Instagram | Publique perguntas frequentes, links autorizados e links de atendimento. O concierge usa a base editorial e encaminha para a equipe. A consulta opcional ao Instagram lista publicações pelo painel, de onde você pode selecionar o link a publicar. |
| Matrícula online | Configure o Mercado Pago e então publique **Oferta de matrícula** com preço autorizado. O checkout exige o código da aluna e confirma pagamento em webhook, valida valor e moeda e libera o acesso. Estornos removem o acesso concedido pelo pagamento. Matrículas manuais são independentes. |
| Simulador | Configure a URL HTTPS no painel ou em `SIMULATOR_URL`. O Hair Studio abre o simulador independente. Upload e geração são responsabilidade do simulador. |

O catálogo original está em `public/courses.json`. Confirme preços, condições e disponibilidade antes de ativar pagamento. O sinal oferecido em negociação individual ficou fora das condições do checkout.

## Integrações

- **Mercado Pago Checkout Pro.** Configure `SITE_ORIGIN`, `MP_ACCESS_TOKEN` e `MP_WEBHOOK_SECRET`. Use `MP_SANDBOX=1` para testar. Configure o webhook de pagamentos em `https://seu-dominio/api/payments/webhook`. A URL deve estar disponível externamente. O retorno do navegador não confirma pagamentos. [Checkout Pro](https://www.mercadopago.com.br/developers/pt/reference/online-payments/checkout-pro-preferences/overview) · [Webhooks](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-preferences/payment-notifications)
- **Instagram.** Configure `INSTAGRAM_ACCESS_TOKEN` para conta profissional, com permissões de leitura de mídia pelo Instagram Login. [Referência](https://developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/ig-user/v21.0/?locale=pt_BR)
- **MegaHairPro.** O painel consulta um endpoint HTTPS configurado em `MEGAHAIRPRO_CATALOG_URL` com `MEGAHAIRPRO_ACCESS_TOKEN` opcional. O contrato esperado é um objeto com listas `origens`, `metodos`, `servicos` e `comprimentos`, cada uma com strings ou objetos com `nome`. A consulta é administrativa e ignora custos e campos internos. Confirme o endpoint ou forneça um adaptador desse contrato na homologação. Esta versão não sincroniza estoque, clientes ou orçamento com o ERP.

## Verificação

`npm test` cobre rotas, persistência, concorrência e ciclo de reservas, requisitos de publicação, arquivos privados, permissões, progresso, assinatura do webhook, processamento repetido, pagamento e estorno com um provedor simulado. A seleção dos três arquivos do Hero, o conteúdo retornado pelas rotas WebP e a rota de saúde também são verificados pelo teste. O checkout com conta real, as APIs autenticadas, Docker, a conferência visual em dispositivos e Lighthouse precisam de homologação no destino. O material autorizado e as credenciais de produção não fazem parte do pacote.


## Checklist para publicação

1. Suba o Compose em homologação, confirme a saúde do processo e abra o site no domínio HTTPS. Confira a Home e a navegação em desktop, tablet e celular.
2. No painel, publique a biografia aprovada e os trabalhos autorizados. Abra os horários de avaliação e confira o fluxo de reserva com uma conta de teste.
3. Cadastre somente as turmas e condições comerciais aprovadas. Faça uma matrícula de teste e confira o acesso aos materiais.
4. Se o checkout entrar no lançamento, homologue a conta Mercado Pago em sandbox e confirme o recebimento dos webhooks antes da ativação. Se o site for institucional na estreia, mantenha o checkout sem credenciais e continue captando pedidos de contato.
5. Faça o backup do banco antes da troca de versão, valide o acesso pelo domínio final e confira a Home, a agenda e o painel.


### Ativar integrações no Windows

Na instalação existente em `C:\git\TatianeTognasca`, preserve o arquivo `.env` e o volume do Compose. Use `SITE_ORIGIN=https://tatimegahair.com.br` se esse hostname já chegar ao serviço. Em `/admin` → **Integrações**, confira a URL de webhook, o indicador sandbox/produção, o simulador e o WhatsApp. Use **Consultar Instagram** e **Consultar catálogo** para validar as respostas dos provedores após configurar as variáveis. O WhatsApp abre uma conversa manual a partir do curso selecionado. A agenda e o conteúdo da Academy operam no banco local.
