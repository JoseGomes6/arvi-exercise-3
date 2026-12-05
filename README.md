# Exercício 3: Locomoção

José Pedro Rodrigues Gomes - 2025171142

Unidade curricular: Ambientes de Realidade Virtual Interativos

Mundo de obstáculos em A-Frame, percorrido por teletransporte.

**The Lantern Gallery.** Anoitece e o museu da ilha está sem energia. A ponte que lá leva é elétrica e quem a alimenta é o farol. É preciso atravessar o cais em ruínas e o jardim muralhado, subir até ao botão de energia do farol, carregar nele e voltar para atravessar a ponte. Como extensão, na galeria está o quiosque do Exercício 2: escolhem-se imagens e vídeos e vêem-se num ecrã grande.

## Como ver

Na pasta do projeto:

```bash
python3 serve.py
```

Abrir <http://localhost:8000>.

No Meta Quest (o WebXR exige HTTPS), com o computador e o óculos na mesma rede Wi-Fi:

```bash
python3 serve.py --https
```

1. Abrir no Meta Quest Browser o endereço que o script mostra (`https://...:8443`).
2. Aceitar o aviso do certificado (*Avançadas*, depois *Continuar*): é criado localmente, só para testes.
3. Carregar no botão **VR mode**, no painel do canto superior esquerdo.

Se a página não abrir: confirmar que estão os dois na mesma rede e permitir ligações de entrada ao Python, se o macOS perguntar. Redes de universidade ou de convidados costumam impedir a ligação entre aparelhos; um hotspot do telemóvel resolve. Os modelos 3D dos comandos e das mãos são descarregados de `cdn.aframe.io` (precisam de internet); o resto está no projeto.

## Como usar

O painel do canto superior esquerdo tem os botões **PC mode** (rato e teclado, o modo inicial) e **VR mode** (entra em VR, com um óculos ou o emulador), e mostra os controlos do modo escolhido.

| Entrada | Teletransporte | Rodar | Carregar num botão |
| --- | --- | --- | --- |
| Comandos VR | manípulo **direito** para a frente/trás avança e recua o arco, e largar teleporta; em alternativa, manter o gatilho, apontar e largar | manípulo **esquerdo** para os lados | apontar e gatilho |
| Mãos | pinch mantido, apontar e largar | rodar o corpo | apontar e pinch |
| Rato | apontar para o chão e clicar | arrastar, ou teclas Q / E | clicar |

Com o manípulo direito, o arco aparece a 3 m: mantê-lo para a frente afasta-o, para trás aproxima-o (de 0,5 a 7 m), e o comando escolhe o lado. O ecrã sobre o alvo mostra os metros. Passar da frente para trás não teleporta: só ao ficar um instante no centro. Os valores estão no atributo `locomotion` (`reachStart`, `reachSpeed`, `releaseDelay`).

Para recomeçar, recarregar a página.

## Percurso

Cada obstáculo tem uma razão de ser no mundo:

1. **O cais antigo.** A ponte velha caiu: os pilares de pedra (contorno verde-água, com lanterna) aguentam, as jangadas podres (contorno vermelho) afundam. Só se salta até 7 m, por isso é preciso ir até à beira e escolher.
2. **O jardim muralhado.** O arco não atravessa paredes; é preciso procurar as aberturas.
3. **O botão de energia.** A ponte está levantada por falta de energia (vê-se o contorno tracejado). O botão está no alto de umas ruínas a leste, demasiado altas para subir de uma vez (máximo 1,25 m): passa-se primeiro pelo degrau.
4. **A energia volta.** Ao carregar no botão (rato: clicar; comandos: apontar e gatilho; mãos: pinch), a ponte desce, os candeeiros acendem-se em sequência, o farol começa a rodar e a galeria ilumina-se. É preciso voltar atrás e atravessar.
5. **A galeria.** Um círculo dourado marca o sítio de onde se usa o quiosque; ao teletransportar para lá, o utilizador fica alinhado de frente para o ecrã. Os botões só respondem perto do quiosque.

Um feixe de luz marca sempre o objetivo atual: laranja sobre o botão e, depois de voltar a energia, dourado sobre a galeria.

## Pistas visuais e de outros sentidos

| Situação | Pista |
| --- | --- |
| Superfície onde se pode aterrar | contorno verde-água, que pulsa enquanto se aponta |
| Destino válido | arco e alvo verdes, seta com a direção em que se vai ficar, e distância |
| Destino inválido | arco vermelho, cruz e motivo: *Too far*, *Too high*, *Blocked*, *Water*, *Rotten raft*, *Aim on top* |
| Teletransporte | escurecimento rápido (evita enjoo), som e vibração |
| Tentativa inválida | som de recusa, vibração e mensagem |
| Progresso | objetivos numerados (1/4 a 4/4), placas, feixe sobre o objetivo, candeeiros que se acendem, som da ponte a descer |

## Estrutura

Tudo o que se pode declarar está em HTML; o JavaScript trata só do que o HTML não faz.

- `index.html`: a cena inteira. Ilhas, pilares, jangadas, muralhas, ponte, farol, candeeiros, árvores, montanhas, pirilampos, água, céu, placas, botão de energia, galeria, quiosque, comandos, mãos, arco, alvo, mensagens, sons e animações (água, contornos, jangadas, candeeiros, farol, escurecimento, descida da ponte).
- `world.js`: as regras do teletransporte (alcance, altura, colisões do arco), em geometria pura.
- `locomotion.js`: os componentes `obstacle` (lê o tamanho e a posição de cada caixa do HTML), `power-switch` (o botão de energia), `locomotion` (apontar, teletransportar, rodar, objetivos) e `xr-pointer` (comandos e mãos). O rato usa o `cursor` do A-Frame para os botões.
- `modes.js`: o componente `mode-switch` (botões PC mode / VR mode do painel).
- `gallery.js`: componentes do Exercício 2 (botões e visualizador).
- `optimize.js`: o componente `merge-static` junta os objetos que não mudam em poucas malhas, para o óculos ter muito menos para desenhar (também faz pulsar os contornos). O HTML não muda; um elemento animado ou que se esconde em conjunto leva o seu próprio `merge-static`.
- `realism.js`: `sky-light` (a fotografia do céu ilumina a cena e reflete-se na água) e `static-shadows` (as sombras só são recalculadas quando algo muda de sítio).
- `serve.py`, `lib/`, `assets/`: servidor local, A-Frame 1.8.0 e recursos.

### Alterar o percurso (só HTML)

Cada caixa com o atributo `obstacle` entra nas regras; basta mudar `position`, `width`, `height` e `depth` (e, se for uma plataforma, o topo e os contornos que tem dentro).

| Atributo | Efeito |
| --- | --- |
| `obstacle="type: ..."` | `ground`, `stone`, `bridge` (aterra-se), `sink` (pedra que afunda), `wall`, `solid` (bloqueiam) |
| `data-goal`, `data-goal-open` | mensagem ao chegar, antes e depois de baixar a ponte |
| `data-snap="x y z"` | ponto exato de aterragem |
| `data-face` | ao aterrar num ponto com `data-snap`, vira o utilizador de frente (-z), até a energia voltar |

O botão é o elemento com `power-switch="target: #bridge; reach: 2"`: só responde a quem está a menos de `reach` metros. Quando a energia volta, os elementos com a classe `.on-power` recebem o evento `power`, e o resto está declarado em HTML: as animações (candeeiros, farol, ponte, luz da galeria) e os mixins `show-on-power` e `hide-on-power`, que fazem aparecer ou desaparecer. As cores do arco estão no atributo `locomotion` (`good`, `bad`).

A seta do alvo mostra para onde o utilizador vai ficar virado. Mantém-se a direção atual, exceto no círculo dourado e no topo das ruínas, que viram o utilizador para o objetivo. A rotação é contínua (`turn: smooth; turnSpeed: 90`, em graus por segundo). Quem enjoar pode mudar para saltos de 45° com `turn: snap`. O alcance e a subida máxima estão no atributo `locomotion` da `<a-scene>`; o ponto de partida é a posição de `#rig`.

## Conteúdo e créditos

As obras são de domínio público (Wikimedia Commons), as mesmas do Exercício 2. A fonte é a Roboto (licença Apache 2.0). Vídeos e sons foram gerados para estes trabalhos.

As fotografias do céu (`qwantani_dusk_1_puresky`) e dos materiais (`aerial_grass_rock`, `cobblestone_floor_08`, `castle_brick_02_red`, `medieval_blocks_02`, `weathered_planks`, `rock_face`, `wood_floor`, `white_plaster_02`, `bark_brown_02`) são do [Poly Haven](https://polyhaven.com), licença CC0. O céu foi escurecido para o anoitecer e levou estrelas e montanhas ao longe; a folhagem e as ondas da água foram geradas por código.

## Estado dos testes

- **Navegador de desktop, A-Frame 1.8.0:** percurso completo (cais, muralhas, farol, ponte, galeria), com as deslocações disparadas por código; no quiosque, seleção de vídeo e pausa com cliques (antes dos materiais fotográficos); com os novos materiais, carregamento, energia e ponte; sem erros na consola.
- **Regras do mundo:** uma procura automática em Node sobre as caixas do HTML, com o arco do rato e o arco balístico dos comandos, confirma que a galeria só é alcançável depois de baixar a ponte.
- **VR simulada** (antes dos materiais fotográficos; o código de entrada não mudou): com um comando simulado por código no navegador, percurso completo por manípulo, rotação, botão de energia, quiosque (vídeo, pausa, som, barra, imagem), teletransporte por pinch e recusa de uma jangada.
- **Immersive Web Emulator** (extensão do Chrome, Meta Quest 3 emulado, versão atual): entrada em VR; percurso completo com o manípulo (cais, muralhas, farol), botão de energia com o gatilho, ponte, galeria, rotação em saltos de 45° (antes de passar a contínua), quiosque (vídeo e pausa); com mãos, seleção de imagem e teletransporte por pinch; recusas por água e por parede. Sem alterações ao código.
- **Manípulos atuais** (esquerdo roda, direito avança e recua o arco; acrescentados depois do teste no emulador): lógica testada em Node com comandos simulados; no navegador, distâncias testadas por código. Por experimentar no emulador.
- **Desempenho:** no navegador, entre cerca de 80 e 170 chamadas de desenho por olho nos pontos medidos. Os materiais realistas e as sombras pesam mais do que a versão anterior.
- **Servidor HTTPS:** arranca e serve os ficheiros (testado no próprio computador).
- **Não testado:** num Meta Quest real, incluindo o conforto e a fluidez.
