<p align="center">
  <img src="docs/banner.png" alt="Baixador: um app simples para Windows que usa o yt-dlp e o FFmpeg" width="100%">
</p>

# Baixador

**Português** · [English](README.en.md)

<p align="center">
  <a href="https://github.com/odavyyy/baixador/releases/download/v1.5.0/Baixador-Setup-1.5.0.exe"><img src="docs/botoes/baixar-instalador.svg" alt="Baixar o instalador para Windows (v1.5.0)" width="330"></a>
  &nbsp;&nbsp;
  <a href="https://github.com/odavyyy/baixador/releases/download/v1.5.0/Baixador-1.5.0-win-x64.zip"><img src="docs/botoes/baixar-portatil.svg" alt="Baixar a versão portátil (v1.5.0)" width="330"></a>
</p>

<p align="center">
  Windows 10 ou 11 (testado no 11) · precisa do <a href="#requisitos">yt-dlp e do FFmpeg</a> · sem assinatura digital (<a href="#instalação">veja como instalar</a>) ·
  <a href="../../releases/latest">todas as versões</a>
</p>

O Baixador é um app para Windows que baixa vídeo e áudio com o
[yt-dlp](https://github.com/yt-dlp/yt-dlp) e o [FFmpeg](https://ffmpeg.org/). Você cola um link, vê as
qualidades que existem de verdade, escolhe uma e baixa, sem digitar nenhum comando.

Os programas yt-dlp e FFmpeg não vêm junto com o app. Ele usa as cópias que você já tem ou, a partir da 1.5.0,
instala as oficiais com um clique. Nada passa por um servidor nosso. (Veja [O que acessa a internet](#o-que-acessa-a-internet).)

## Funcionalidades

- **Análise real do link.** Executa `yt-dlp -J` e mostra título, canal, duração, capa e todas as
  resoluções e taxas de quadros que o site oferece, com o tamanho estimado quando o yt-dlp informa.
- **Vídeo**
  - **MP4:** prioriza H.264, para o arquivo abrir em qualquer player. Acima de 1080p, alguns sites só
    oferecem VP9/AV1.
  - **MKV:** o melhor vídeo e áudio exatamente como o site entrega, sem conversão.
- **Áudio**
  - **MP3:** 128, 192, 256 ou 320 kbps, convertido pelo FFmpeg, com capa, título e artista gravados no arquivo.
  - **Áudio original:** sem conversão (por exemplo, AAC `.m4a` ou Opus), escolhido entre as faixas que o
    yt-dlp lista.
- **Só um trecho.** Escolha início e fim (`1:30`, `1:02:03`). Se o link tem um tempo (`?t=608`), ele já vem preenchido.
  O corte é exato, por isso o trecho é recodificado e demora mais que um download comum.
- **Legendas.** Dentro do vídeo ou em um arquivo `.srt`, inclusive as automáticas. Se elas falharem, o vídeo é salvo
  mesmo assim, com um aviso. Não disponíveis junto com o recorte.
- **Gerenciador de downloads**
  - Fila com número configurável de downloads simultâneos.
  - Progresso, velocidade, tempo restante e tamanho reais, lidos da saída do yt-dlp.
  - Pausar e continuar (o yt-dlp retoma o arquivo `.part`), cancelar (os arquivos parciais são apagados),
    tentar de novo, abrir o arquivo ou mostrar na pasta.
  - Pausar tudo, continuar tudo e passar um item na frente da fila.
  - Se a conexão cair, tenta de novo sozinho (até 3 vezes) e continua de onde parou.
  - Enquanto baixa, os arquivos ficam em uma pasta oculta `.baixador-tmp` dentro do destino. Só o resultado final
    aparece na sua pasta, e nada sobra ao cancelar.
- **Histórico e downloads recentes**
  - Busca, filtro por vídeo ou áudio e capa salva no computador para cada download.
  - **Baixar de novo** e aviso quando você analisa um vídeo que já baixou.
  - Remover um item não apaga o arquivo. É preciso marcar uma opção e confirmar, e mesmo assim ele vai
    para a Lixeira.
- **Playlists e álbuns.** Cole o link da playlist, veja a lista, marque o que quiser e escolha áudio (MP3 ou
  original) ou vídeo (MP4 ou MKV). Cada item entra na fila, com progresso e opção de tentar de novo, e pode
  ser salvo em uma pasta com o nome da playlist. Em um link de vídeo que também faz parte de uma playlist,
  o app oferece ver a playlist inteira. Em playlists, a qualidade de vídeo é um limite ("até 1080p"),
  porque cada vídeo não é analisado antes. Dá para buscar na lista, desmarcar o que você já baixou e numerar os
  arquivos (`01 - Título`).
- **Download em lote.** Cole vários links de uma vez (até 100), marque o que quiser e baixe tudo com o mesmo
  formato. Links de playlist entram com os itens disponíveis, repetidos são ignorados e os que falham aparecem
  com o motivo.
- **Pasta preferida.** Trocou a pasta na tela de download? **Usar sempre esta pasta** a guarda para os próximos.
  Sem esse clique, a troca vale só daquela vez.
- **Conversor de vídeos.** Converta e reduza vídeos que já estão no computador, com presets prontos ou no modo
  personalizado. Veja [Conversor](#conversor).
- **Atualização em um clique.** Em **Configurações → Sobre e atualizações**, só quando você clica. Veja
  [Atualizações](#atualizações).
- **Detecção de links copiados.** Copie um link em qualquer lugar e o app oferece colar.
- **Atalhos.** `Ctrl+V` em qualquer tela analisa o link copiado, `Ctrl+L` vai para a caixa de link e `Ctrl+1` a
  `Ctrl+7` trocam de tela. Você também pode arrastar um link do navegador para a janela.
- **Configurações**
  - Pasta de destino (com o seletor do Windows), qualidade, formato e bitrate padrão, nome dos arquivos,
    abrir a pasta ao concluir, downloads simultâneos, limite de velocidade e tema escuro, claro ou do sistema.
  - Notificações do Windows e uso opcional dos cookies do navegador, para vídeos com restrição de idade
    ou que exigem login.
- **Diagnóstico.** Versões das ferramentas, botão **Atualizar yt-dlp** (`yt-dlp -U`) e registro técnico
  completo, que pode ser copiado ou exportado. No uso comum, aparecem apenas mensagens de erro curtas e
  claras. O botão **Detectar** fica em **Configurações → Programas**.

## Conversor

![Tela do conversor com um vídeo 4K e os presets](docs/screenshots/conversor.png)

Abra **Conversor**, arraste um vídeo, escolha um preset e clique em **Converter**. O arquivo original nunca é
alterado; a saída recebe o nome `vídeo (Preset).mp4`, sem sobrescrever nada.

| Grupo | Presets |
|---|---|
| Compartilhar | **WhatsApp — até 180 MB**, Discord (limite opcional), Redes sociais |
| Qualidade | Equilibrado, Alta qualidade, Arquivo menor |
| Compatibilidade | MP4 universal, Alta compatibilidade (até 720p30, H.264 perfil Main 3.1) |
| Resolução e FPS | Original, 2160p60, 1440p60, 1080p60/30/24, 720p60/30/24, 480p30 |
| Outras ferramentas | Trocar formato sem recodificar, Extrair áudio MP3, WebM (VP9 + Opus) |

"1080p" vale para o lado menor da imagem, então funciona também com vídeos na vertical. Por padrão o app **não
amplia** a resolução nem aumenta o FPS. O **modo personalizado** permite escolher formato (MP4, MKV, WebM,
MP3), codec (H.264, H.265, AV1, VP9, só os que funcionam no seu PC), encoder, resolução, FPS, qualidade,
bitrate ou tamanho máximo, áudio (AAC, MP3, Opus ou remover) e metadados. Combinações inválidas não são
aceitas.

### Como funciona o limite do WhatsApp

- O app usa **180.000.000 bytes** como teto (fica abaixo do limite em qualquer definição de "MB"). É um alvo de
  configuração do Baixador; os limites de envio de outros serviços podem mudar.
- Ele reserva 5% de margem, subtrai o áudio (AAC, 128 kbps, menor em vídeos longos) e divide o resto pela
  duração para achar o bitrate do vídeo.
- Não gasta mais do que o vídeo precisa: um vídeo curto fica bem menor que 180 MB.
- Se o bitrate for baixo para a resolução original, reduz a resolução. Se nem assim a qualidade for aceitável,
  não converte e oferece 360p ou um limite maior.
- Na CPU usa duas passagens; na GPU, VBR com análise em dois passos. Se o arquivo passar do limite, tenta de
  novo com bitrate menor, **até 3 tentativas**, e avisa se ainda ficar acima.
- Reduzir muito um vídeo **perde qualidade**, principalmente em cenas com muito movimento.

### CPU e NVIDIA NVENC

- **CPU (libx264)** funciona em qualquer computador e costuma aproveitar melhor cada bit.
- **NVENC** usa a placa NVIDIA e é bem mais rápido. O botão **Detectar aceleração GPU** faz uma codificação
  curta de teste: não basta o encoder aparecer na lista do FFmpeg. Requer placa NVIDIA com NVENC, driver
  compatível com a versão do seu FFmpeg e um FFmpeg que inclua NVENC. O app não instala driver nem CUDA.
- A GPU só é usada se você ativar **Usar GPU**. Sem NVENC, tudo continua pela CPU. Se uma conversão na GPU
  falhar, o app avisa e oferece **Tentar na CPU**; ele não recomeça sozinho.
- O H.264 da NVENC não aceita imagens com mais de 4096 pixels de largura.

Referência em um PC com RTX 5060 Ti (varia conforme o computador e o vídeo): um trecho 4K60 de 40 s (231 MB)
virou 168 MB em 93 s pela CPU e 162 MB em 29 s pela GPU.

### Limitações

- Vídeos HDR são convertidos para SDR, e as cores podem ficar um pouco diferentes.
- Legendas e faixas de dados não são copiadas; só a primeira faixa de áudio é mantida.
- Uma conversão por vez.
- Estimativa "por amostras" codifica três trechos curtos e mostra uma faixa. Não é garantia.
- Compatibilidade: **MP4 + H.264 + AAC** é a mais ampla. H.265 e AV1 geram arquivos menores, mas não tocam em
  todos os aparelhos. MKV e WebM não são aceitos por alguns apps e TVs.

## Atualizações

Em **Configurações → Sobre e atualizações**, clique em **Atualizar app**: o Baixador consulta a última release
estável deste repositório (ignora rascunhos, pré-lançamentos e versões iguais ou antigas), baixa o arquivo,
confere o **SHA-256** com o `SHA256SUMS.txt` (e o tamanho, quando informado), instala e abre de novo. Com
downloads ou conversão em andamento, ele não fecha. Para ver as notas antes, use **Só verificar** e depois
**Atualizar agora**. Nada acontece sem um clique seu.

Se a API do GitHub recusar a consulta pelo limite de pedidos, o app descobre a versão pela página pública de
releases (sem as notas da versão).

A atualização em um clique existe a partir da **1.4.0**: ela vale para as atualizações feitas *a partir* dessa
versão. Nas anteriores, o processo tem etapas separadas.

- **Versão instalada:** baixa o instalador, roda em modo silencioso e reabre o app.
- **Versão portátil:** baixa o zip, extrai ao lado, e troca a pasta depois que o app fecha. A pasta anterior
  fica guardada como `<pasta>.anterior-<versão>` e pode ser apagada depois que você conferir. Se a pasta do app
  tiver **outros arquivos seus**, a troca é recusada para não mexer neles.

Quem usa a **1.0.0** precisa instalar a versão mais recente manualmente uma vez, porque a 1.0.0 não tem o atualizador.

## Code signing policy

**Os executáveis do Baixador ainda não têm assinatura digital** e o projeto não foi aceito em nenhum programa
de assinatura. Como os builds são feitos, quem aprova as versões e o que está planejado:
[**Code signing policy**](CODE_SIGNING_POLICY.md).

## Capturas de tela

| Cole um link | Escolha a qualidade |
|---|---|
| ![Tela inicial](docs/screenshots/home.png) | ![Análise do link com as resoluções reais](docs/screenshots/analyze.png) |
| **Bitrate do MP3** | **Downloads em andamento** |
| ![Opções de áudio](docs/screenshots/audio.png) | ![Dois downloads simultâneos e um na fila](docs/screenshots/downloads.png) |
| **Concluídos** | **Configurações** |
| ![Downloads concluídos](docs/screenshots/completed.png) | ![Página de configurações](docs/screenshots/settings.png) |

Todas as capturas foram feitas no app em funcionamento, durante downloads reais. O vídeo que aparece é
*Big Buck Bunny* (veja os [Créditos](#créditos)). O aviso amarelo em duas delas é o aviso real do app de
que o yt-dlp instalado estava desatualizado naquele momento.

## Requisitos

- **Windows 10 ou 11, 64 bits.** Testado apenas no Windows 11 x64.
- **yt-dlp:** <https://github.com/yt-dlp/yt-dlp#installation>
- **FFmpeg** (com o ffprobe): <https://ffmpeg.org/download.html>
- Para o YouTube, as versões recentes do yt-dlp também precisam de um runtime JavaScript, como o Deno.
  Veja a wiki do yt-dlp: <https://github.com/yt-dlp/yt-dlp/wiki/EJS>

**A partir da versão 1.5.0**, o app oferece um botão **Instalar** quando falta algum deles. Ele baixa as versões
oficiais do GitHub (cerca de 170 MB no total), confere o SHA-256 publicado por cada projeto e guarda tudo em
`%APPDATA%\Baixador\bin`, sem mexer no resto do computador.

Outra forma é instalar os três pelo winget:

```powershell
winget install yt-dlp.yt-dlp
winget install Gyan.FFmpeg
winget install DenoLand.Deno
```

## Instalação

1. Baixe o `Baixador-Setup-1.5.0.exe` na página de [Releases](../../releases) e execute.
   Há também a versão portátil, `Baixador-1.5.0-win-x64.zip`: extraia em qualquer pasta e abra o
   `Baixador.exe`.
2. Abra o **Baixador**. Na primeira vez, ele procura o yt-dlp e o FFmpeg (veja abaixo). Se não
   encontrar, a tela inicial avisa, e você pode indicar os caminhos em **Configurações → Programas**.

O instalador e o executável **não têm assinatura digital**, então o Windows SmartScreen provavelmente
vai mostrar um aviso. Se você confia no arquivo, clique em *Mais informações → Executar assim mesmo*.
Você também pode compilar a partir do código-fonte.

### Onde o app procura o yt-dlp e o FFmpeg

Na primeira execução, e sempre que um caminho configurado deixa de existir, ele procura nesta ordem:

1. `%APPDATA%\Baixador\bin`, onde o botão **Instalar** guarda os programas
2. `C:\yt-dlp\yt-dlp.exe` e `C:\ffmpeg\bin\ffmpeg.exe` (ou `C:\Program Files\ffmpeg\bin\ffmpeg.exe`)
3. Atalhos do winget: `%LOCALAPPDATA%\Microsoft\WinGet\Links`
4. Atalhos do Scoop: `%USERPROFILE%\scoop\shims`
5. Chocolatey: `%ProgramData%\chocolatey\bin`
6. Qualquer um que esteja no `PATH` (`where yt-dlp.exe`)

Nenhum desses caminhos é obrigatório. Nas configurações, você pode apontar para qualquer `yt-dlp.exe` e
`ffmpeg.exe`. A pasta do FFmpeg é enviada ao yt-dlp com `--ffmpeg-location`, por isso o `ffprobe.exe`
precisa estar ao lado do `ffmpeg.exe`.

A pasta de downloads padrão é `C:\yt-dlp\Downloads` se `C:\yt-dlp` existir. Caso contrário, é
`Downloads\Baixador` na sua pasta de usuário.

## Compilar a partir do código-fonte

Você precisa do [Node.js](https://nodejs.org/) e do npm. O projeto foi desenvolvido e testado com Node 26
e npm 11. Versões mais antigas podem funcionar, mas não foram testadas.

```powershell
git clone https://github.com/odavyyy/baixador.git
cd baixador
npm ci
```

| Comando | O que faz |
|---|---|
| `npm run dev` | Modo desenvolvimento: servidor do Vite com recarga automática da interface, mais o Electron. Reinicie após alterar `src/main`. |
| `npm start` | Verifica os tipos, compila e abre o app. |
| `npm run build` | Apenas verifica os tipos e compila para `dist/`. |
| `npm run test:unit` | Testes rápidos: links, tempos, formatos, mensagens de erro e instalador dos programas. |
| `npm run test:downloads` | Testes do motor de downloads com o yt-dlp e o FFmpeg reais e um servidor local. |
| `npm run test:updater` | Testes do atualizador (`-- --real` também testa contra o GitHub). |
| `npm run test:convert -- <pasta>` | Testes reais do conversor; veja [tests/README.md](tests/README.md). |
| `npm run dist` | Gera o instalador e o zip portátil para Windows em `release/`. |
| `npm run notices` | Gera novamente o `THIRD_PARTY_NOTICES.md` a partir das licenças dos pacotes instalados. |
| `npm run art` | Gera novamente o `build/icon.png` e o `docs/banner.png`. |

Observações:

- O Electron é baixado automaticamente na primeira vez que você roda `npm run dev` ou `npm start`. Se
  falhar, apague `node_modules/electron` e rode `npx install-electron`.
- O npm 11 pede autorização para rodar scripts de instalação. Os dois necessários (`esbuild` e
  `electron-winstaller`) já estão liberados em `allowScripts`, no `package.json`.
- O `npm run dist` usa o NSIS, que não aceita caminhos muito longos. Se aparecer
  `!include: could not open file ... .nsh`, compile em uma pasta com caminho mais curto, como
  `C:\src\baixador`.
- O `npm audit` aponta problemas de gravidade moderada em dependências do electron-builder (ferramenta de
  compilação, que não vai dentro do app).
- O `build/icon.ico` foi montado a partir do `build/icon.png`, nos tamanhos de 16 a 256 px. Se trocar o
  ícone, use qualquer ferramenta que gere um `.ico` com vários tamanhos.

### Testar com uma pasta de dados separada

Defina `BAIXADOR_DATA_DIR` para não misturar as configurações e o histórico de teste com os normais:

```powershell
$env:BAIXADOR_DATA_DIR = "$env:TEMP\baixador-test"; npm start
```

## Estrutura do projeto

```
src/
  main/                 processo principal do Electron (Node.js)
    main.ts             janela, IPC, área de transferência, notificações, histórico
    ytdlp.ts            análise (yt-dlp -J), leitura dos formatos, mensagens de erro, detecção das ferramentas
    convert.ts          conversor (ffprobe, teste de encoders, FFmpeg)
    updater.ts          atualização pelo GitHub
    downloads.ts        fila, progresso, pausar/continuar/cancelar/tentar de novo, alternativa HLS
    install.ts          instalação do yt-dlp, FFmpeg e Deno em um clique
    store.ts            armazenamento em JSON em %APPDATA%\Baixador
    logger.ts           registro técnico (tela Diagnóstico e arquivo de log diário)
    preload.ts          API disponível para a interface (contextIsolation, sandbox)
  renderer/             interface em React (Vite + Tailwind CSS)
    src/pages/          Início, Downloads, Concluídos, Histórico, Conversor, Configurações, Diagnóstico
    src/components/     componentes visuais
  shared/               tipos, regras do conversor e do atualizador
tests/                  testes rápidos, dos downloads, do conversor e do atualizador
scripts/                modo desenvolvimento, empacotador do processo principal, arte e avisos de licença
build/                  ícone do app (SVG, PNG e ICO)
docs/                   capturas de tela, banner e o HTML que o gera
```

A interface só conversa com o processo principal pela API do preload. Configurações, histórico e fila são
arquivos JSON em `%APPDATA%\Baixador`. As capas ficam na pasta `thumbs`, e os logs em
`logs\baixador-AAAA-MM-DD.log`.

## O que acessa a internet

- O **yt-dlp** acessa o site do link que você cola, para analisar e baixar, como faria pela linha de comando.
- As **capas** são carregadas do servidor de imagens do site, para a prévia, e salvas no computador para o
  histórico.
- **Atualizar yt-dlp** (em Diagnóstico) executa `yt-dlp -U`, que baixa a versão oficial. Isso só acontece
  quando você clica.
- **Instalar** (quando falta um programa) baixa o yt-dlp, o FFmpeg e o Deno das páginas oficiais no GitHub. Só quando
  você clica.
- **Atualizar app** ou **Só verificar** (em Configurações) consultam o GitHub; **Atualizar app** também baixa e
  instala a versão nova. Só quando você clica.
- **Cookies do navegador** (desativado por padrão) permite que o yt-dlp leia os cookies do seu navegador
  para aquele site.

É só isso. Não há telemetria, conta, verificação automática de atualizações nem servidor nosso. Detalhes na
[Política de Privacidade](PRIVACY.md). Veja também os [Termos de uso](TERMS.md), o aviso sobre
[conteúdo e marcas](CONTENT_NOTICE.md) e a [política de segurança](SECURITY.md).

## Problemas comuns

| Problema | O que tentar |
|---|---|
| "yt-dlp não foi encontrado" ou "FFmpeg não foi encontrado" | Clique em **Instalar** no aviso da tela inicial (1.5.0 ou mais nova). Se já tiver os programas, vá em **Configurações → Programas → Detectar**, ou escolha o `.exe`. |
| YouTube: erro 403, formatos faltando ou o aviso amarelo "pode estar desatualizado" | Atualize o yt-dlp (**Diagnóstico → Atualizar yt-dlp**) e confira se há um runtime JavaScript instalado ([wiki EJS](https://github.com/yt-dlp/yt-dlp/wiki/EJS)). Após um erro 403, o app tenta mais uma vez usando HLS. |
| "Sign in to confirm you're not a bot" ou restrição de idade | **Configurações → Avançado → Usar cookies do navegador**, com um navegador em que você esteja logado. Navegadores baseados no Chromium costumam bloquear o banco de cookies enquanto estão abertos. O Firefox geralmente é mais fácil. |
| Sobrou uma pasta oculta `.baixador-tmp` | Ela guarda downloads pausados ou com erro, para continuarem de onde pararam. Some quando eles terminam, são cancelados ou removidos da lista. |
| O arquivo baixado tem "(720p 60fps)" no nome | Já existia um arquivo com o nome simples (por exemplo, em outra qualidade). O app não sobrescreve. |
| O MP4 não abre | Acima de 1080p, os sites muitas vezes só oferecem VP9/AV1. Escolha 1080p ou menos para ter H.264, ou use um player como VLC ou mpv. |
| O link abre só um vídeo, e não a playlist | Clique em **Ver playlist inteira**, que aparece quando o link também traz a playlist. Mixes automáticos do YouTube não são suportados, porque não têm fim. |
| Transmissões ao vivo | Ainda não são suportadas. O app avisa e não inicia o download. |
| Outro problema | A tela **Diagnóstico** mostra a saída completa do yt-dlp, que você pode exportar ao abrir uma issue. |

## Testes e situação atual

Testes feitos no Windows 11 Pro x64, com yt-dlp 2026.10.26, FFmpeg de novembro de 2026 e uma RTX 5060 Ti.

**Versão 1.5.0**, com o yt-dlp 2026.12.06:
- Motor de downloads: 23 cenários com o yt-dlp e o FFmpeg reais e um servidor local (pausar durante o áudio, cancelar
  pausado, baixando e na conversão, fechar na conversão e reabrir, fila, títulos iguais, nomes ocupados, títulos longos,
  legendas, trechos, queda de conexão, limite de velocidade e um download iniciado na 1.4.0).
- App de desenvolvimento: análise real de um vídeo do YouTube, lote com 11 itens, pausar e continuar tudo, fechar e
  reabrir no meio de uma conversão, arrastar link, atalhos e os temas claro e escuro.
- App empacotado (sem o instalador): análise real de um vídeo do YouTube e um download do servidor local.
- Instalador dos programas: testado com um servidor local (instalação, hash errado, desvio de endereço e cancelamento).
  Os endereços e os arquivos de verificação oficiais foram conferidos, mas a instalação completa pelo GitHub não.
- Conversor: todos os cenários refeitos, com mídias sintéticas, depois de uma correção no cancelamento.
- Atualização em um clique da versão portátil 1.4.0 para a 1.5.0, com os arquivos da release em um servidor local.
- Não testado nesta versão: downloads reais de sites (foram analisados, não baixados), o aviso ao fechar com algo em
  andamento e o instalador `.exe` (instalação nova e atualização).

**Atualização em um clique (1.4.0):**
- Testes do atualizador: 42 de 42 (40 com servidor simulado e 2 com a troca real de pasta).
- App empacotado, de um build local "1.3.9" (com o código novo) para a 1.4.0, com um servidor local que recusa a
  API com 403: a versão portátil atualizou com um clique em **Atualizar app** e reabriu, mantendo histórico e
  pasta preferida; uma cópia de teste instalada atualizou por **Só verificar** e **Atualizar agora**, com o
  instalador em modo silencioso, e reabriu.
- No GitHub real, o caminho pela página pública encontrou a 1.3.0 e os arquivos dos dois formatos (sem baixar).
  O limite real da API não foi provocado.

**Novidades da 1.3.0:**
- Lote em MP3 (versão de desenvolvimento), com vídeos do YouTube, uma playlist, um link repetido, um inválido e o
  cancelamento da análise. Pasta preferida mantida depois de reabrir; troca de uma só vez sem alterá-la (a janela
  de escolher pasta foi simulada).
- No zip portátil empacotado: lote em vídeo, incluindo dois vídeos diferentes com o mesmo título (páginas locais
  de teste), cada um salvo em seu próprio arquivo.
- Atualização portátil: a 1.2.0 publicada passou para a 1.3.0 e reabriu. Antes de publicar, com um servidor local,
  manteve configurações e histórico. Depois de publicar, baixou a release do GitHub, conferiu o SHA-256 e manteve
  a pasta preferida.
- Instalador: uma cópia de teste com outro nome e ID foi instalada em modo silencioso, reinstalada por cima,
  aberta e desinstalada. O assistente com janelas não foi testado.
- GitHub Actions: o workflow `build` rodou com sucesso na tag `v1.3.0` (tipos, testes do atualizador,
  empacotamento e conferência de nome e versão). A etapa de assinatura foi pulada. Os arquivos da release foram
  gerados no PC do mantenedor, não pelo workflow.

Os resultados abaixo são dos testes da 1.2.0. O código do conversor não mudou desde então; o do atualizador
mudou na 1.4.0 (veja acima).

**Conversor** (55 de 55 testes com o FFmpeg real, saídas conferidas com o ffprobe): os presets, CPU e NVENC
(H.264, H.265 e AV1), limites de tamanho, vídeo curto, longo, 4K, sem áudio, vertical, HDR, nomes com
caracteres especiais, arquivos inválidos e corrompidos, cancelamento, falha real da GPU com nova tentativa na
CPU, e o original sempre intacto. No app empacotado: seletor, arrastar e soltar, conversão, cancelamento,
limite impossível e modo personalizado. A **nova tentativa por tamanho acima do limite** não foi acionada em
uso normal; foi testada forçando um bitrate alto demais.

**Atualizador**:
- Versão portátil, real do início ao fim: um build 0.9.0 baixou a v1.0.0 do GitHub, conferiu o SHA-256,
  trocou a pasta e reabriu, mantendo os dados.
- Versão instalada: o instalador NSIS real atualizou um app de teste da 1.2.0 para a 1.2.1 e o reabriu; a
  origem foi um servidor local, porque não havia versão mais nova publicada.
- Falhas (rascunho, pré-lançamento, queda de conexão, arquivo incompleto, hash errado, arquivo inválido,
  redirecionamento indevido e outras): simuladas com um servidor local.
- Também reais: consulta e download das releases do GitHub e a troca de pasta com a pasta em uso.

**Downloads** (testados nas versões anteriores): YouTube em MP4, MKV, MP3 e áudio original; playlist com 14
faixas; fila, pausar, continuar, cancelar e tentar de novo.

**Ainda não testado:** outros sites, Windows 10, computador sem GPU NVIDIA (a falta da GPU foi forçada),
atualização de uma instalação em pasta que exige administrador, cookies do navegador, detecção de links
copiados, notificações do Windows, o botão **Atualizar yt-dlp** e a etapa de assinatura do workflow.

## Como foi feito

O Baixador foi desenvolvido com grande ajuda de IA: a maior parte do código, da documentação e da arte
foi escrita pelo [Claude](https://www.anthropic.com/claude) (Anthropic), a partir dos requisitos
definidos pelo dono do repositório. O que foi ou não verificado está em
[Testes e situação atual](#testes-e-situação-atual).

## Use com responsabilidade

O Baixador é uma interface para o yt-dlp. Baixe apenas o que você tem direito de baixar e respeite os
direitos autorais e os termos dos sites que usar.

## Licença

[MIT](LICENSE). É curta, permissiva e muito usada em ferramentas pequenas como esta. Qualquer pessoa pode
usar, modificar e compartilhar o código, desde que mantenha o aviso de copyright. O texto da licença está
em inglês porque essa é a versão padrão.

## Créditos

- [yt-dlp](https://github.com/yt-dlp/yt-dlp) (Unlicense) e [FFmpeg](https://ffmpeg.org/) (LGPL/GPL).
  São eles que fazem o trabalho principal, e seus programas (`yt-dlp.exe`, `ffmpeg.exe` e `ffprobe.exe`)
  **não** são redistribuídos com este app. (O Electron inclui o próprio `ffmpeg.dll`, a biblioteca de
  mídia LGPL do Chromium. O Baixador não a usa, e ela está coberta pelos avisos do Electron.)
- Incluídos no app: [Electron](https://www.electronjs.org/) (MIT, com o Chromium; os avisos ficam em
  `LICENSES.chromium.html`, ao lado do `Baixador.exe`), [React](https://react.dev/) (MIT), ícones
  [Lucide](https://lucide.dev/) (ISC) e a fonte [Inter](https://rsms.me/inter/) (SIL Open Font License 1.1).
  Os textos completos estão em [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
- Ferramentas de compilação: Vite, Tailwind CSS, TypeScript, esbuild e electron-builder.
- O vídeo das capturas e do banner é *Big Buck Bunny*, © 2008 Blender Foundation |
  [peach.blender.org](https://peach.blender.org/), sob a licença
  [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/deed.pt-br).
