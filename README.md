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

## Piloto da fila de auditorias

No Windows, extraia o ZIP e abra `Iniciar-Piloto.cmd` para iniciar o servidor e abrir a fila no modo auditor. O atalho usa o Node.js 20 ou mais recente, quando disponível. Caso contrário, baixa o Node.js 22 portátil do site oficial e guarda o executável no perfil do Windows. A primeira execução precisa de acesso a nodejs.org. No cabeçalho, use **Gerador de auditorias** para testar o envio e **Fila de auditorias** para voltar na mesma aba. Mantenha a janela aberta. O link privado do auditor fica no terminal. Como alternativa, no terminal na pasta do projeto, execute:

```sh
node piloto.mjs
```

Abra o endereço do gerador exibido no terminal. Preencha um roteiro com dados fictícios e clique em **Enviar para auditoria**. Selecione o supervisor, informe o número do pedido e guarde o link exibido. O link acompanha somente aquela demanda e dá acesso a quem o possui.

Abra o endereço do painel do auditor exibido no terminal para consultar a fila e enviar a devolutiva. Guarde esse endereço com você. O link do auditor muda a cada reinício, a menos que você defina a variável `DCKBASE_AUDITOR_KEY` com uma chave aleatória longa. Os links por pedido continuam válidos após o reinício.

Ao aprovar, anexe uma gravação de até 20 MB. O roteiro e o áudio ficam disponíveis por 24 horas a partir da aprovação. Gravações enviadas em pedidos com ajuste solicitado também expiram em 24 horas, e a demanda continua aberta. Ao vencer, a API impede o acesso. O servidor limpa os registros e arquivos expirados em até um minuto enquanto está ligado ou ao ser reiniciado.

O piloto usa armazenamento no computador que executa o servidor, na pasta `.fila-auditorias`. O ZIP está pronto para executar localmente. O site Vercel existente continua servindo o gerador e não executa este servidor.

Para testar em outros computadores da mesma rede de confiança, no PowerShell do computador que hospedará o piloto, execute:

```powershell
$env:HOST = "0.0.0.0"
node piloto.mjs
```

Os supervisores abrem `http://IP-DO-COMPUTADOR:3000`. Use esse mesmo endereço ao compartilhar um link de acompanhamento. Para um piloto fora da rede local, é necessário hospedar o servidor com HTTPS e armazenamento persistente. Use dados fictícios nesse teste.
