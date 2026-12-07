# Emails de estado dos pedidos

Na página **Pedidos**, a alteração de estado pergunta se deve enviar email ao cliente. O botão com envelope permite enviar a atualização do estado atual sem o alterar. No formulário **Novo pedido**, há uma opção de enviar email ao guardar. Isto funciona para pedidos Shopify e pedidos criados no CRM.

Configure `CRM_SMTP_HOST=smtppro.zoho.eu`, `CRM_SMTP_PORT=465`, `CRM_SMTP_USER=financeiro@printpixel.pt`, `CRM_SMTP_PASSWORD` e `CRM_EMAIL_FROM=Print Pixel Studio <contato@printpixelstudio.com>` no ambiente do servidor. O endereço `contato@printpixelstudio.com` é um alias da conta principal no Zoho europeu. A palavra-passe SMTP pode precisar de ser uma palavra-passe específica de aplicação quando a autenticação de dois fatores está ativa. Configure SPF e DKIM no fornecedor de email.

O CRM só envia quando um operador escolhe **Alterar e enviar email** ou **Enviar email**. Sem endereço válido ou SMTP configurado, o envio fica indisponível. O estado pode ser alterado sem email. Uma falha temporária de SMTP fica na fila de tarefas e é repetida automaticamente. O resultado `sent` significa que o servidor SMTP aceitou a mensagem; a entrega final depende do fornecedor e da caixa de destino.

Os novos pedidos Shopify entram como **Pendente** no CRM. **Aceite** comunica que a encomenda foi validada; **Em processamento** comunica que já entrou em produção; **Pronto para levantamento** indica recolha na loja; **Enviado** serve os pedidos expedidos. A sincronização de estado para a Shopify continua a usar etiqueta e metafield; o email parte diretamente do CRM.
