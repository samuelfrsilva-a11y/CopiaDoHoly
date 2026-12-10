# AD Kasper 10

Mesa de projeção para igrejas, versão candidata 10.0.0-rc.3. O operador prepara versículos, hinos e louvores e envia os slides para uma segunda janela no mesmo computador. O painel também pode rodar no GitHub Pages.

## Abrir e projetar

Extraia o ZIP. No Windows x64, abra **Abrir-AD-Kasper.exe** e mantenha a janela do iniciador aberta. O iniciador abre o painel e a saída pelo Edge ou Chrome instalado e aceita conexões apenas do próprio computador. Na ausência desses navegadores, abre o site pelo navegador padrão. As edições Igreja e Distribuição usam portas locais distintas para manter seus acervos separados.

Para desenvolvimento, execute na raiz e abra o endereço abaixo. Chrome ou Edge oferecem os recursos de projeção mais completos.

```powershell
py -m http.server 8080 --bind 127.0.0.1
```

[http://127.0.0.1:8080](http://127.0.0.1:8080)

1. Conecte o projetor e escolha **Win + P → Estender** antes de abrir o executável. O iniciador posiciona a saída em tela cheia na primeira tela secundária. Com um único monitor, abre a saída em janela para o operador continuar usando o painel.
2. Pelo link do site, com o projetor em **Win + P → Estender**, a saída abre ao entrar, vai para a tela do projetor e mostra o papel de parede. O primeiro clique ou tecla em qualquer lugar do painel a coloca em tela cheia, sem levar o mouse até o projetor. Na primeira vez, o Chrome ou o Edge pede duas autorizações para o endereço do site: **pop-ups** (ícone de pop-up bloqueado na barra de endereço → Sempre permitir) e **gerenciar janelas em todas as telas** (aparece no primeiro clique no painel → Permitir). Sem a segunda, arraste a janela até o projetor e o próximo clique no painel completa a tela cheia. A saída nunca entra em tela cheia sozinha na mesma tela do painel. Se o operador sair da tela cheia, **Ver projeção** a restaura. Se surgir **Aguardando interação**, clique no painel.
   Para abrir já em tela cheia, sem nenhum clique, como no Holyrics, abra `tools/Projecao-automatica-ativar.reg` uma vez no computador da igreja e confirme o aviso do Windows. O arquivo libera somente o endereço do site, no Chrome e no Edge, pelas políticas `PopupsAllowedForUrls`, `WindowManagementAllowedForUrls` e `AutomaticFullscreenAllowedForUrls`. Confira em `chrome://policy` ou `edge://policy`. O navegador passa a exibir “Gerenciado pela sua organização”. O Edge não aplica essas políticas a perfis conectados com uma conta Microsoft pessoal. `tools/Projecao-automatica-desfazer.reg` remove as liberações. Em outro endereço, troque o endereço nos dois arquivos.
3. Em hinos, louvores e versículos, o **primeiro clique seleciona** o item e o prepara na coluna lateral, e o **segundo clique projeta**. Na Bíblia, **Shift + clique** estende a seleção a um intervalo. As setas e os botões **Anterior/Próximo** avançam o item ao vivo.
4. **Ocultar prévia** recolhe a imagem no painel. Os atalhos **B** (preto), **W** (branco) e **Esc** (papel de parede) controlam a saída. Seus botões ficam fora da vista para liberar espaço. Quando a projeção está aberta, ela preserva o último quadro durante uma recarga do painel e devolve o contexto ao operador.

## Preparar um culto

**Roteiros** reúne um roteiro geral e os cinco repertórios por departamento. Adicione uma referência com intervalo ou escolha um hino, uma letra online ou um louvor local. Use as setas na linha para reordenar. Cada item guarda o texto dos slides no momento da inclusão. Editar o louvor original mantém a versão já preparada para o culto.

**Exportar roteiros** gera um JSON portátil com todos os grupos. **Importar roteiros** valida o arquivo inteiro e mescla itens pelo identificador e pela origem dentro de cada grupo. Um item existente conserva a versão local. A biblioteca em **Louvores** possui exportação e importação próprias. Mídias, aparência, favoritos e intervalo do automático permanecem no perfil do navegador.

Na **Bíblia**, pressione **F2** ou comece a digitar o livro. As setas alternam entre livro, capítulo e versículo, como no Holyrics: **↑ ou ←** volta ao campo anterior mantendo o que já foi digitado, e **↓ ou →** confirma o campo atual e avança. As setas não alteram os números. Com mais de um livro possível, o destacado é o que Enter ou ↓ escolhem. Continue digitando para trocar. Enter confirma o livro e depois o capítulo. No versículo, o primeiro Enter mostra o texto só para o operador. Confira e pressione Enter novamente para projetar. Esc cancela. Mudar o versículo pede nova conferência. O mesmo vale para uma referência completa digitada em **Ir para referência**, como `1co 13:4-7`. **Comparar** mostra as duas edições na conferência.

Em **Internet**, pesquise pelo título, pelo artista ou por um trecho da letra, como “tu és tudo o que eu mais quero”. Só aparecem louvores e hinos cristãos: o gênero vem do Letras.mus.br, e resultados de outras fontes são aceitos quando o intérprete é gospel ou a letra tem vocabulário cristão. Clipes, karaokês, playbacks e versões instrumentais são descartados. Palavras do título e do artista podem vir fora de ordem. Um resultado encontrado pela letra mostra o verso correspondente. O Letras.mus.br localiza a música pelo trecho e o LRCLIB fornece a letra completa. A lista principal mostra gravações com letra disponível. Expanda **Consultar gravações sem letra confirmada** para pesquisar a letra de outras gravações. Selecione um resultado para conferir a letra completa e depois clique em **Projetar primeira estrofe**. Letras salvas na biblioteca também podem ser encontradas por um trecho mesmo sem conexão. A cobertura de trechos de letras nas pesquisas online depende do catálogo consultado. Na **Harpa Cristã** e em **Louvores**, a busca aceita número, título ou um trecho da letra. Acentos e pontuação são ignorados, e os resultados pelo título aparecem antes dos encontrados pela letra.

**Automático** está disponível para a Harpa e para louvores obtidos pela Internet, inclusive depois de salvá-los ou adicioná-los a um roteiro. Cada slide dura o tempo previsto para cantá-lo, com pausa entre as estrofes. Nos louvores da internet o tempo vem da gravação (letra sincronizada ou duração da faixa do LRCLIB). Na Harpa, que não tem áudio, o tempo é estimado pelas sílabas de cada estrofe. A coluna lateral mostra o tempo de cada slide e o total previsto. **Devagar (80%)**, **Normal (100%)** e **Acelerado (130%)** ajustam o andamento. Use **+ / −** para passos de 10%, de 50% a 200%. **A** pausa e retoma. Projetar uma referência bíblica desliga o automático. O modo de voz é experimental e depende do navegador, das permissões e do serviço de reconhecimento.

## Edições e uso offline

| Edição | Conteúdo inicial | Uso pretendido |
| --- | --- | --- |
| Igreja | Harpa do projeto, conexão às três edições originais e busca online | Atualizar a instalação existente |
| Distribuição | Catálogos vazios, importação local, busca de letras sob demanda e identidade neutra | Pilotos com o acervo autorizado de cada cliente |

Em HTTPS ou localhost, o aplicativo verifica os arquivos da edição antes de disponibilizá-los offline. Abra cada tradução com internet ao menos uma vez ou importe o arquivo. Confira **disponível offline** ao lado da edição. Mídias enviadas como arquivo ficam no navegador. Mídias por URL, consultas online e reconhecimento de voz podem precisar de rede. Para instalar uma atualização, feche as janelas do aplicativo depois do culto e reabra o painel.

**Formato bíblico.** Cada arquivo é uma lista de 66 livros em ordem canônica protestante. Cada livro contém a chave `chapters`, uma lista de capítulos, e cada capítulo é uma lista de textos em ordem de versículo. Escolha em Configurações a sigla correspondente à tradução real. O programa verifica a estrutura. A correspondência editorial é responsabilidade de quem importa. Para a Harpa, veja o exemplo em `dados/harpa-modelo.json`.

**Conteúdo de terceiros.** A edição Igreja preserva o catálogo e as fontes do projeto de origem. A edição Distribuição omite a base de 640 hinos, os downloads automáticos de traduções e o emblema da igreja. Confirme com os titulares as permissões de uso, exibição e redistribuição do material que acompanhar uma oferta comercial. Os testes técnicos cobrem o programa. As avaliações de igrejas e a validação do produto no mercado são etapas posteriores.

- [Permissões da Biblica](https://www.biblica.com/permissions/)
- [Condições da ACF pela Sociedade Bíblica Trinitariana do Brasil](https://biblias.com.br/direitos-autorais)
- [Fonte da Harpa utilizada na versão original](https://github.com/DanielLiberato/Harpa-Crista-JSON-640-Hinos-Completa)
- [Dados bíblicos utilizados na versão original](https://github.com/thiagobodruk/biblia/tree/16ac7ec8831f8d19162bb320740e536c1bc8e21a)

## Atualizar o GitHub Pages

A base desta revisão é o repositório **samuelfrsilva-a11y/Ad-Geral**, commit `f084b09149d1968ff2847a6a40dead1877d00d29`, de 28/11/2026. Copie os arquivos web da edição Igreja para a raiz do projeto, mantendo `index.html`, `sw.js`, `projetor.html` e as pastas `css`, `js` e `dados` na mesma posição. O executável serve apenas à instalação local. Antes de publicar, teste em uma branch. O caminho atual do Pages e o perfil do navegador possibilitam reaproveitar os dados da igreja. A migração lê os departamentos da v9 na primeira abertura e grava o novo formato em uma transação IndexedDB.

Ao alterar qualquer arquivo web, regenere `sw.js`. A validação por hash impede instalar uma versão incompleta durante uma atualização. Para usar o cache verificado, sirva os arquivos como foram gerados.

## Arquitetura e referências de projeto

- `js/projection.js` e `js/projetor.js` pareiam as janelas e sincronizam saída, comandos, modo de tela e navegação. `js/render.js` e `css/stage.css` renderizam o mesmo slide no painel e no projetor.
- `js/library.js` controla a seleção de itens e registra ações da barra lateral. `js/repertoire.js` é responsável pelo modelo portátil, migração e transações. `js/departamentos.js` cuida da interface dos roteiros.
- `js/catalog.js` contém validadores de importação. Bíblia, Harpa, louvores, fontes online, automático e papel de parede mantêm módulos próprios. `config.js` define as integrações da edição.
- A separação entre **prévia** e **ao vivo** do Quelea e o modelo de slide de saída do FreeShow orientaram a solução. A implementação deste produto usa o código do AD Kasper e os recursos do navegador. [Quelea, PreviewPanel](https://github.com/quelea-projection/Quelea/blob/4b3b8276f4dae44e5b0d30fceecfcbb646c577b6/Quelea/src/main/java/org/quelea/windows/main/PreviewPanel.java) · [FreeShow, modelo de saída](https://github.com/ChurchApps/FreeShow/blob/main/src/types/Show.ts)

## Testar e gerar versões

O site é estático e funciona sem instalar ferramentas de desenvolvimento. Para executar os testes no Windows, use Python 3.10 ou superior.

```powershell
py -m pip install -r tests/requirements.txt
py -m playwright install chromium
py tools/release.py --check
py -m unittest discover -v -s tests
```

Os testes iniciam um servidor em uma porta livre e usam janelas reais do Chromium. As fontes externas de texto são simuladas nos testes de regressão para que a conexão e as mudanças de catálogo não alterem o resultado. Use a variável opcional `CHROMIUM_BINARY` para indicar um Chromium instalado.

Para gerar os dois ZIPs estáticos, execute `py tools/release.py --out dist`. Para incluir o iniciador Windows x64, instale Go e execute `py tools/release.py --out dist --windows`. O binário é compilado a partir de `tools/launcher.go` e `tools/desktop_windows.go`. O pacote da igreja inclui o código de manutenção e os testes. O pacote de distribuição leva os arquivos de execução.
