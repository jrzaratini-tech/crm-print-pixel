# Emails de estado dos pedidos

Na página **Pedidos**, a alteração de estado pergunta se deve enviar email ao cliente. O botão com envelope permite enviar a atualização do estado atual sem o alterar. No formulário **Novo pedido**, há uma opção de enviar email ao guardar. Isto funciona para pedidos Shopify e pedidos criados no CRM.

Configure `CRM_SMTP_HOST`, `CRM_SMTP_PORT`, `CRM_SMTP_USER`, `CRM_SMTP_PASSWORD` e `CRM_EMAIL_FROM` no ambiente do servidor. O remetente pretendido é `Print Pixel Studio <contato@printpixel.com>`; a conta SMTP tem de estar autorizada a enviar por esse domínio. Configure SPF e DKIM no fornecedor de email.

O CRM só envia quando um operador escolhe **Alterar e enviar email** ou **Enviar email**. Sem endereço válido ou SMTP configurado, o envio fica indisponível. O estado pode ser alterado sem email. Uma falha temporária de SMTP fica na fila de tarefas e é repetida automaticamente. O resultado `sent` significa que o servidor SMTP aceitou a mensagem; a entrega final depende do fornecedor e da caixa de destino.

Os novos pedidos Shopify entram como **Pendente** no CRM. **Aceite** comunica que a encomenda foi validada; **Em processamento** comunica que já entrou em produção; **Pronto para levantamento** indica recolha na loja; **Enviado** serve os pedidos expedidos. A sincronização de estado para a Shopify continua a usar etiqueta e metafield; o email parte diretamente do CRM.
