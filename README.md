# DCKBase | Gerador de auditoria para consultores

## Publicar no Vercel

1. Extraia o ZIP e abra a pasta DCKBase-Consultores-Vercel no VS Code.
2. Suba o conteúdo desta pasta para um repositório Git. Deixe a pasta `public` na raiz do repositório.
3. Importe esse repositório em um novo projeto Vercel. Use **Framework Preset → Other**, deixe **Build Command** vazio e mantenha **Output Directory → public**. Se o projeto estiver dentro de outra pasta no repositório, selecione essa pasta em **Root Directory**.
4. Faça o deploy no projeto existente para manter o mesmo endereço. Inclua todo o conteúdo de `public`, em particular `pdf-leitura.js`, `pdf.min.js` e `pdf.worker.min.js`.
5. Abra uma página de teste e carregue um contrato e um BKO. Se a leitura falhar, confira no navegador se os três arquivos abrem no endereço do projeto, na raiz do domínio.

O gerador é estático. Os arquivos em `public` são servidos diretamente e dispensam instalação de pacotes, variáveis de ambiente e banco de dados. Consulte as [instruções de build do Vercel](https://vercel.com/docs/builds/configure-a-build).

## Editar no VS Code

| Arquivo | Conteúdo |
| --- | --- |
| `public/index.html` | Tela do consultor e estrutura da prévia |
| `public/styles.css` | Visual, temas e layout do roteiro |
| `public/gerador.js` | Reconhecimento, cálculo mensal, textos padrão e emissão do PDF |

Para testar localmente no Windows, rode `py -m http.server 8081 --bind 127.0.0.1 --directory public` e abra [http://127.0.0.1:8081](http://127.0.0.1:8081). A página processa o texto da venda no navegador. Use dados fictícios para testar.

## Como o PDF chega ao painel

O consultor cola o texto, confere a prévia e clica em **Emitir PDF**. Envie o arquivo baixado. O arquivo contém o roteiro para leitura e a identificação que o painel importa automaticamente. Guarde o original emitido, pois imprimir novamente ou passar por conversores de PDF pode remover a identificação usada na importação.

O botão **Emitir PDF** baixa o roteiro exibido com o nome `Razão social - Para auditar.pdf`. A razão social é necessária para nomear o arquivo. Dados ausentes aparecem no roteiro conforme a prévia e podem ser completados antes de emitir.

## Como colar os dados

A ordem é livre. CPF, CNPJ, telefones, e-mail e CEP formatados podem ser reconhecidos sem rótulo. A razão social costuma ser reconhecida pelo sufixo (LTDA, ME ou similar). Se houver nomes ou telefones concorrentes, use rótulos como `Razão social:`, `Representante legal:`, `CPF:`, `Contato:` e `Linhas móveis:`. O nome do consultor é informado no painel, ao receber o PDF.


## Fila online

Publique este projeto no Vercel com a raiz apontando para a pasta que contém `vercel.json`, `api` e `public`.

Em um projeto Supabase, execute `fila.sql` no editor SQL. Configure no Vercel as variáveis de servidor `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (chave legada service_role) e `DCKBASE_AUDITOR_KEY` (64 caracteres hexadecimais aleatórios). Gere essa chave em um gerenciador de segredos ou com `node -p "require('node:crypto').randomBytes(32).toString('hex')"`. Mantenha ambas as chaves em segredo. Em seguida, publique o projeto novamente.

O auditor abre `/fila.html#CHAVE_DO_AUDITOR` uma vez por aba. Os supervisores entram pelo endereço normal do DCKBase. A guia da fila lista os pedidos enviados naquele navegador. O link privado gerado no envio abre o pedido também em outro aparelho. Cada pessoa com esse link pode consultar somente aquele pedido. Nunca compartilhe o link do auditor com os supervisores.

A fila funciona no navegador. O PDF é gerado e enviado pela ferramenta. Arquivos de áudio de até 3 MiB podem ser anexados à devolutiva. A aprovação mantém o pedido e o áudio disponíveis por 24 horas. Gravações de ajustes também expiram após 24 horas, e o pedido continua disponível. A API aplica a expiração e a rotina SQL apaga os dados vencidos do armazenamento ativo a cada minuto.
