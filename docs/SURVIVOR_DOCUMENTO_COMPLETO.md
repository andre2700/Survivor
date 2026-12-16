# SURVIVOR — Documento completo do jogo

> Documento de referência para outra IA (ou pessoa) entender tudo sobre o jogo: o que é, como funciona, como foi feito, todas as decisões tomadas (e as descartadas, com o motivo), o estado atual e o que falta. Escrito em 16/12/2026.
>
> O código é a fonte final da verdade. Os documentos `docs/GDD.md` (histórico de decisões, por data) e `docs/ART_PLAN.md` (arte) complementam este arquivo.

---

## Índice

1. Resumo do jogo
2. Onde está tudo (repositório, branches, links)
3. Pilares e filosofia de design
4. Tecnologia e arquitetura
5. A partida (loop principal)
6. Atributos e regras numéricas
7. Heróis
8. Armas
9. Cartas de nível
10. Elementos e reações
11. Inimigos
12. Chefes
13. As 9 fases
14. Eventos aleatórios da partida
15. Baús da partida
16. Armadilhas escondidas
17. Barreiras de terreno (muros, abismos, riachos)
18. O Observador (encontro sobrenatural)
19. Itens equipáveis
20. Pets
21. Companheiros: pets e aliado resgatado (movimento e combate)
22. Progressão permanente (melhorias, dificuldades, estrelas, seleção de fase)
23. Desafio maldito do dia
24. Missões diárias, conquistas, tutorial, dicas e ajustes
25. Interface, telas e toque
26. Painel DEV
27. Arte (estilo, pipeline, regras e auditorias)
28. Animação e movimento (passo, golpe, câmera)
29. Áudio (música e efeitos)
30. Idiomas
31. Monetização (decisões e ideias)
32. Lançamento: o que falta
33. Ideias para depois (backlog)
34. Decisões descartadas e por quê
35. Ferramentas, scripts e testes
36. Como o dono do projeto gosta de trabalhar
37. Glossário

---

## 1. Resumo do jogo

**Survivor** é um RPG 2D de sobrevivência contra hordas (gênero "bullet heaven"/"survivors-like"), em estilo **cartoon** (contorno grosso, sombreado suave, cores vivas), para **Android, iOS e navegador**. O jogador escolhe um herói, anda com um joystick virtual (os ataques são automáticos), sobrevive a ondas cada vez maiores de inimigos, coleta gemas para subir de nível e escolhe 1 de 3 cartas de melhoria a cada nível. Uma partida padrão dura **15 minutos** com **3 chefes** (aos 5, 10 e 15 min); vencer o chefe final libera a próxima fase e, opcionalmente, o **modo infinito**. O ouro da partida compra melhorias permanentes e heróis. Há **9 fases** temáticas, itens equipáveis com raridades, **pets** que evoluem em 5 estágios, eventos aleatórios, armadilhas escondidas, barreiras de terreno, um encontro sobrenatural raríssimo (o **Observador**), um **desafio diário** e missões/conquistas.

- Idiomas: português (idioma de escrita) e inglês (tradução automática na tela).
- Orientação: retrato e paisagem (gira com o celular).
- Classificação etária desejada: **Livre** (decisão do dono). Sem sangue, sem sustos com som alto.
- Modelo de negócio decidido: **gratuito, com anúncios opcionais com recompensa** (nunca forçados). Ver seção 31.
- Nome: "Survivor" é provisório. O nome é genérico demais e é marca registrada do reality show da CBS; precisa trocar antes de publicar (pendente).

---

## 2. Onde está tudo

- Repositório: `andre2700/Survivor` (GitHub).
- Branch de trabalho atual: `claude/festive-mayer-tsiy3z`. Contém todo o jogo e todas as melhorias recentes.
- Branch `claude/survivor-game`: a versão anterior do jogo (PR #1, ainda aberto). A branch atual nasceu dela.
- `main`: só tem o README inicial. O código ainda não foi juntado na `main`.
- Versão jogável no navegador (GitHub Pages, branch `gh-pages`): **https://andre2700.github.io/Survivor/**. Publicar com `npm run deploy:pages`. O navegador guarda cache por ~10 min; usar `?v=N` no fim do link para forçar a versão nova.
- GitHub Actions (workflow **Build**): a cada push roda os testes e gera um **APK de debug** (artefato `survivor-android-debug-apk`) e o jogo num `index.html` único (artefato `survivor-web`, sem as músicas).
- Documentos: `docs/GDD.md` (decisões por data), `docs/ART_PLAN.md` (arte), `README.md` (como rodar), este arquivo.

---

## 3. Pilares e filosofia de design

1. **Liberdade total de build:** sem limite de armas por partida; qualquer arma pode aparecer a qualquer momento.
2. **Conteúdo combinatório:** arma = padrão de ataque + elemento + tags + ciclo de crescimento. Tudo em dados (`src/data`), sem código por item.
3. **Crescimento infinito:** nenhum atributo, arma, melhoria permanente ou dificuldade tem teto. O que poderia quebrar o jogo usa retorno decrescente ou fica caríssimo.
4. **Partida de 15 min + chefe final**, depois modo infinito opcional (ciclos de 5 min). Morrer no infinito não é derrota.
5. **Experimentação:** nenhuma build única vence tudo.
6. **Justo:** 100% do conteúdo se obtém jogando. Itens, ovos e energia **nunca** se compram com dinheiro real (só atalhos de tempo e cosméticos). Anúncios só opcionais.
7. **Toda partida rende algo**, mesmo perdendo (ouro por minuto e por chefe), para o ciclo "tentar, melhorar, tentar de novo".
8. **Todo ataque inimigo tem aviso** antes (círculos e faixas no chão), para o jogador poder desviar andando.
9. **Clima progressivo:** as primeiras fases são coloridas e leves; o mundo fica sério, sombrio e épico.
10. **Polimento visível:** o dono valoriza muito acabamento (animações coerentes, efeitos bonitos, nada "quadrado" ou "tremendo"). A sensação de "jogo inacabado" é o que ele mais quer eliminar.

---

## 4. Tecnologia e arquitetura

- **Phaser 3.90** (motor 2D, WebGL obrigatório), **TypeScript**, **Vite**, **Capacitor 8** (Android/iOS), Node 22+.
- Resolução lógica: coluna de interface de **400 px** de largura; altura de 800 em retrato e 440–640 em paisagem. Na partida, zoom extra de mundo `WORLD_ZOOM = 1.2` e zoom do jogador por pinça ou roda do mouse (0,7×–1,8×, salvo).
- **Texturas em alta resolução** (2–4× a lógica), desenhadas no tamanho lógico por um ajuste no pipeline do Phaser (`installHdSprites` em `src/art/textures.ts`). Todas as imagens vão para um **atlas único em páginas** de até 2048×4096 (limite seguro de celulares simples), na textura `atlas`; o jogo usa `image(x, y, 'atlas', 'nome:quadro')`.
- **Sem física do Phaser:** inimigos, projéteis e coletáveis são objetos em pool (`src/entities.ts`), com grade espacial (`src/core/grid.ts`) para consultas. Meta de desempenho: 60 FPS com 2.000 inimigos e 3.000 projéteis num celular médio.
- **Save:** `localStorage` (chave `survivor-save-v1`); ajustes do DEV em `survivor-dev`. Não há salvamento na nuvem ainda (risco: o jogador perde tudo ao limpar dados ou trocar de celular).
- **Capacitor:** `appId` atual `com.survivor.game` (precisa trocar antes da 1ª publicação), botão voltar do Android pausa, app em segundo plano pausa e silencia (`src/native.ts`). Ícone e splash ainda são os padrões do Capacitor (pendente).

### Estrutura de pastas
```
src/
  main.ts            configuração do Phaser e lista de cenas
  art/               carregamento das texturas, atlas, efeitos e molduras desenhados por código, animação por código (motion.ts)
  assets/art/        sprites prontos (gerados por scripts/process-art.py) + art/sprites.json (resolução, quadros, nomes dos quadros)
  assets/music/      trilhas mp3 (Lyria)
  core/              atributos (stats.ts), grade espacial, formatação de números grandes
  data/              conteúdo: armas, cartas, inimigos, chefes, ondas, fases, heróis, melhorias, itens, pets, missões, dificuldades, elementos
  systems/           lógica: armas, elementos, cartas, save, música, sons, eventos, perigos do mapa, armadilhas, muros, baús, pets,
                     companheiros, Observador, desafio do dia, tutorial, progresso, DEV...
  scenes/            Boot/Menu/Loja, Jogo, HUD, Nível, Pausa, Vitória, Fim, Fases, Equipamento, Pets, Missões, Ajustes, Final,
                     Baú (ChestScene), Desafio (ChallengeScene), DEV
  ui/                tema (botões, painéis, textos, onTap), visão (tamanho lógico), preferências
  i18n/              tradução para inglês
  entities.ts        Inimigo, Projétil, Coletável
  native.ts          integração Capacitor
art/                 manifest.mjs (lista de toda a arte com o prompt de cada imagem) e source/ (imagens brutas geradas)
scripts/             geração e preparo de arte e música, testes visuais e de equilíbrio, publicação
android/, ios/       projetos nativos
docs/                design
```

### Cenas principais
`Boot` → `Menu` (herói, jogar, loja, pets, equipamento, missões, desafio, ajustes, DEV) → `Stages` (seleção de fase) → `Game` + `Hud` (partida). Sobrepostas à partida: `LevelUp`, `Chest`, `Pause`, `Victory`, `GameOver`, `Ending` (final do jogo), `Dev`. Outras: `Shop`, `Equip`, `Pets`, `Missions`, `Settings`, `Challenge`.

---

## 5. A partida (loop principal)

- **Mover:** arrastar o dedo em qualquer lugar (joystick virtual); no computador WASD ou setas. **Atacar é automático.**
- **Subir de nível:** inimigos deixam gemas (azul, verde e vermelha valem mais). XP do próximo nível cresce por nível. Cada nível abre a tela de cartas: escolher **1 de 3** (mais com a melhoria Visão ou o efeito Caos).
- **Rolar, Banir e Fixar** cartas: liberados e aumentados na loja.
- **Duração:** 15 min (o DEV permite 5/3/1 min, comprimindo as ondas). Chefes no fim de cada terço: início (5:00), meio (10:00), final (15:00). Vencer o chefe final = vitória → tela com opção de **modo infinito** (ciclos de 5 min, cada um com chefe e inimigos mais fortes; morrer ali não é derrota) ou **encerrar e coletar**.
- **Ondas:** cada fase tem 15 ondas por minuto (inimigos, taxa e máximo na tela), eventos de **cerco** (anel de inimigos) e **revoada**, e elites periódicos. Com um chefe na tela chegam menos inimigos.
- **Fim da partida:** resumo (tempo, chefes, abates, nível, ouro, dano por arma e por reação), **baú de itens da partida** (1 item depois de 3 min, +1 por chefe, +1 na vitória), XP do pet, ovos, ouro (moedas coletadas + 8 de ouro por minuto + 40 por chefe, vezes a força da fase e da dificuldade).
- **Itens no mapa:** ímã (puxa todas as gemas), bomba (fere os inimigos da tela), coração (cura). Setas na borda da tela apontam para eventos e baús.
- **Pausa:** botão `II`, ESC/P ou o voltar do Android; mostra o painel de atributos e os bônus de tags.

---

## 6. Atributos e regras numéricas

Atributos globais sem teto (`src/core/stats.ts`), combinados como `(base + Σflat) × (1 + Σpct)`:

| Atributo | Base | Observação |
|---|---|---|
| Poder (dano) | 0 | +% de dano |
| Velocidade de ataque | 0 | recarga = base ÷ (1 + vel.), nunca zero |
| Quantidade | 0 | projéteis/golpes extras; acima de 8 por arma vira bônus de dano |
| Área, Duração, Vel. de projétil, Perfuração | 0 | |
| Chance crítica | 5% | acima de 100%, o excesso vira chance de **supercrítico** (crítico do crítico), sem limite |
| Dano crítico | ×1,5 | |
| Potência elemental | 0 | |
| Vida máxima | 100 | |
| Regeneração, Roubo de vida, Espinhos | 0 | |
| Defesa | 0 | retorno decrescente: 20 pontos = 50% de redução, nunca 100% |
| Esquiva | 0 | 50 pontos = 50% de chance, nunca 100% |
| Velocidade de movimento | 60 px/s | retorno decrescente acima do dobro |
| Ímã (alcance de coleta) | 40 px | |
| Sorte | 0 | puxa a raridade das cartas e dos itens |
| Sabedoria (XP), Ganância (ouro) | 0 | |
| Renascimentos | 0 | |
| Maldição | 0 | mais inimigos e mais recompensas |

- Armas sobem de nível **sem teto**; a cada 10 níveis, **despertar** (dano ×1,5, +1 quantidade, visual dourado).
- **Grandeza por faixas de nível** (5, 10 = despertar, 20): cada arma muda de forma nessas faixas.
- **Bônus de tags** (`src/data/tags.ts`): várias armas com a mesma tag (Projétil, Corpo a corpo, Feitiço, Área, Pesada, Rápida, elementos) fortalecem todas.
- **Resistência a controle** (0 a 1) em todo inimigo: chance de ignorar o controle = Resistência × 0,6; quando pega, força e duração × (1 − Resistência × 0,7). Elites +0,25 (máx. 0,9). Chefes resistem muito.

---

## 7. Heróis

| Herói | Arma inicial | Bônus | Custo |
|---|---|---|---|
| Cavaleiro | Espada | resistente: +20 vida, +4 defesa (espada e escudo) | grátis |
| Maga | Varinha Mágica | +15% vel. de ataque, −10 vida | grátis |
| Caçadora | Adagas | ágil: +15% velocidade, +5% crítico | 300 de ouro |
| Bárbaro | Machado | brutal: +20% dano, +40 vida, −5% velocidade | 600 de ouro |

- No menu, heróis **bloqueados aparecem como silhueta toda preta** (suspense), com o nome e o botão LIBERAR com o preço.
- Quadros de cada herói: parado, andar (passo A, passagem, passo B), preparar, golpe, acompanhamento, dano, morte, vitória.
- O visual do herói **não muda com itens** (decisão: só skins completas mudam o visual; ver seção 34).

---

## 8. Armas

14 armas (`src/data/weapons.ts`), cada uma com padrão de ataque, elemento, tags e crescimento:

| Arma | Elemento | Padrão |
|---|---|---|
| Varinha Mágica | Luz | mísseis mágicos que abrem em leque e fazem a curva até o inimigo mais perto, com rastro |
| Espada | Físico | golpe em arco no inimigo mais perto ao alcance (senão, para onde o joystick aponta); despertada solta a lâmina |
| Machado | Físico | machadada de duas mãos; nv 5 racha o chão, nv 10 onda de choque, nv 20 redemoinho de 360° |
| Orbe Sagrado | Luz | orbes girando em volta do herói |
| Aura de Fogo | Fogo | queima continuamente quem está perto |
| Raio | Raio (Fogo+Ar) | raios em inimigos aleatórios da tela; despertado salta entre inimigos |
| Adagas | Físico | adagas rápidas no inimigo mais perto |
| Onda | Água | varre a área à frente e empurra (Onda → Maremoto → Tsunami) |
| Fissura | Terra | rachaduras com espinhos de pedra (→ Terremoto → abalo na tela toda) |
| Tornado | Ar | redemoinhos que vagam, puxam e ferem (→ Ciclone → tornado gigante) |
| Raio de Luz | Luz | laser em linha reta que **rebate nas bordas da tela**; o início acompanha o herói e a direção fica fixa; nasce fino num ponto de luz e abre em cone |
| Bola de Fogo | Fogo | explode em área; nv 10 se divide; nv 20 Meteoro |
| Passos Sísmicos | Terra | ao andar, ondas de choque em círculo saem do herói e empurram |
| Martelo do Trovão | Raio | arremessado em linha, carrega os inimigos e volta para a mão; nv 5 maior, nv 10 trovão na volta, nv 20 descarga ao pegar |

Cada arma tem som próprio (corte, machadada, arremesso, onda, estrondo, rachadura, vento, laser, labareda, trovão).

---

## 9. Cartas de nível

- A tela de nível oferece armas (novas ou +nível) e cartas de atributo, com **raridade**: Comum (+1), Rara (+2), Épica (+3), Lendária (+5). A Sorte aumenta a chance das raras. Cada carta mostra o antes e o depois.
- Cartas de atributo: Poção de Força (dano), Tomo Arcano (vel. de ataque), Eco (quantidade), Amplitude (área), Persistência (duração), Impulso (vel. de projétil), Ponta de Aço (perfuração), Olho de Águia (crítico), Golpe Fatal (dano crítico), Catalisador (potência elemental), Coração Vigoroso (vida), Erva Curativa (regeneração), Armadura (defesa), Reflexos (esquiva), Vampirismo (roubo de vida), Espinhos, Botas Ligeiras (velocidade), Ímã, Trevo (sorte), Cristal da Sabedoria (XP), Ganância (ouro), Maldição.
- Sem opções disponíveis: "Saco de Ouro" (+25) e "Frango Assado" (cura 40).
- As cartas só aceitam toque **0,45 s depois de aparecer** (evita escolher sem querer ao soltar o dedo do joystick).

---

## 10. Elementos e reações

Dados em `src/data/elements.ts`; lógica em `src/systems/elements.ts`.

- **Ciclo:** Água > Fogo > Ar > Terra > Água. Vantagem ×2, desvantagem ×0,5, mesmo elemento ×0,25. Físico e Luz são neutros. Derivados herdam das origens (Raio = Fogo + Ar).
- **Efeitos por chance:** Queimando (dano contínuo), Encharcado (−30% velocidade), Desequilibrado (empurrão, +25% chance crítica contra o alvo), Fraturado (+25% dano recebido). Inimigos não sofrem o efeito do próprio elemento.
- **Reações** quando dois efeitos se encontram no mesmo inimigo (com nome, cor e animação própria): Lava (explosão + queimadura), Gelo (congela), Raio (salta entre 4), Vapor (nuvem em pulsos), Lama (lentidão forte em área), Areia (tempestade em pulsos).
- Inimigos têm variantes elementais (slime de fogo, d'água, goblin da terra, morcego do vento).
- Pendente: reações triplas, Luz/Trevas como elementos, resistências mostradas antes da partida.

---

## 11. Inimigos

- **Comportamentos:** corpo a corpo; à distância (mantém distância e atira, com aviso); conjurador (usa uma habilidade do herói com nível, que cresce com a fase e o tempo); explosivo (corre, pisca e explode); bote/investida; toca (se enterra e irrompe sob o herói).
- **Ao morrer:** Slime de Magma e Diabrete explodem (com aviso); Orc, Lobisomem, Yeti e Brutamontes ficam furiosos com 30% de vida; xamãs, bruxas e feiticeiras curam os aliados em volta; Slime Cuspidor se divide; Lobo e Cão Infernal uivam (a matilha acelera); Cogumelo solta esporos venenosos; Golem de Neve estoura em estilhaços de gelo; Esqueleto e Morto-Vivo se levantam uma vez.
- **Cada criatura pertence a uma fase só** (há teste automático garantindo isso). A criatura "dourada" do evento muda por fase (goblin dourado, sapo dourado, pinguim dourado...).
- Elites: versões mais fortes e douradas, aparecem periodicamente e em eventos.
- Inimigos que **voam** (morcegos, abutre, fogo-fátuo, mosquito, corujas, alma penada, cavaleiro fantasma, diabrete alado, olho flutuante) passam por cima dos muros.

Criaturas por fase (resumo):
- **Clareira:** slime, slime d'água, morcego, goblin, lobo.
- **Bosque Outonal:** slimes de fogo, cuspidor, de magma e bomba; goblin da terra; orc; morcego do vento.
- **Pântano:** sapo, jacaré (bote), mosquito gigante, cogumelo de esporos, xamã sapo (lança a Onda).
- **Dunas:** escorpião, abutre, cacto atirador (leque de 3 espinhos), verme da areia (toca), xamã lagarto (lança o Tornado).
- **Floresta Sombria:** lobisomem, fogo-fátuo, aranha sombria (teia que prende), bruxa (lança o Raio), esqueleto.
- **Pico Congelado:** pinguim guerreiro, coruja da nevasca, golem de neve, yeti, espectro do gelo.
- **Vulcão:** salamandra, morcego de brasa, golem de magma (vira poça de lava ao cair), diabrete lança-chamas, serpente de lava.
- **Ruínas Malditas:** morto-vivo, alma penada, cavaleiro fantasma, arqueiro esqueleto, gárgula (estátua que acorda), necromante, mímico (baú vivo).
- **Cidadela Demoníaca:** diabrete alado, cão infernal, brutamontes demoníaco, olho flutuante (raio em linha), feiticeira demoníaca.

---

## 12. Chefes

- **Três por fase:** início (5:00) e meio (10:00) são criaturas da fase em versão gigante; o **final** tem **fase 2** (quando a vida acaba: fica invulnerável 2,4 s, cresce, muda de cor, volta com 75% da vida e golpes novos). Vencer o do início ou do meio deixa um baú (prata ou ouro) e cura 30%.
- **Golpes** (todos com aviso no chão): pancada (anel), salto até o herói (círculo de pouso), investida em linha (até 4 seguidas), leque de tiros, anel de tiros, chuva do céu (raios, meteoros, espinhos), invocação de ajudantes, teletransporte. Abaixo de uma fração da vida fica **FURIOSO**. Todo golpe dá tempo de fugir andando a 60 px/s.
- Barra grande na tela com a vida em números (ex.: 25K/54K). Chefes não piscam branco ao levar golpe (só um leve tom avermelhado).
- Chefes **derrubam os muros** em que encostam.
- Desde 16/12/2026 o save guarda os chefes já **enfrentados** (`bossesSeen`), e eles passam a **andar na página da fase** na seleção de fases.

| Fase | Início | Meio | Final (fase 2) |
|---|---|---|---|
| Clareira | Rei Slime | Lobo Alfa | Rei Goblin (Furioso) |
| Bosque Outonal | Magma Primordial | Senhor da Guerra Goblin | Chefe Orc (Enfurecido) |
| Pântano | Jacaré Rei | Grão-Xamã Sapo | Rei Sapo (Furioso) |
| Dunas | Verme Colossal | Ancião Lagarto | Imperador Escorpião (Venenoso) |
| Floresta Sombria | Lobisomem Alfa | Bruxa Anciã | Ent Ancião Corrompido (Desperto) |
| Pico Congelado | Yeti Ancião | Rainha do Gelo | Dragão de Gelo (Ancestral) |
| Vulcão | Salamandra Rainha | Senhor das Cinzas | Titã de Magma (Desperto) |
| Ruínas Malditas | Gárgula Ancestral | Grão-Necromante | Rei Lich (Imortal) |
| Cidadela Demoníaca | General Demoníaco | Arquimaga Infernal | Demônio Ancestral (Desperto) |

**Chefe surpresa** (evento): elite gigante (2,2×) com vida de chefe, pancada com aviso, barra pequena sobre a cabeça.

---

## 13. As 9 fases

Força da fase (vida dos inimigos; dano ^0,75; recompensa ^0,85): 1 / 2,8 / 4,5 / 7 / 11 / 16 / 24 / 36 / 52. Ao longo da partida a vida dos inimigos cresce até ×11 aos 15 min e o dano até ×1,75.

| # | Fase | Clima | Perigo do mapa | Eventos próprios | Objetivos (3 estrelas) |
|---|---|---|---|---|---|
| 1 | Clareira Ensolarada | leve | — | (padrões) | vencer o Rei Goblin; libertar o prisioneiro; vencer com ≥50% de vida |
| 2 | Bosque Outonal | leve | — · **barreiras** (troncos, cristas de pedra, riachos) | chuva de meteoros | vencer o Chefe Orc; pegar o goblin dourado; 3.000 abates |
| 3 | Pântano Enevoado | leve→sério | névoa nas bordas, lama (−40% velocidade) | — | vencer o Rei Sapo; abrir o baú guardado; ≥50% de vida |
| 4 | Dunas Escaldantes | sério | areia movediça (−50%) | guerra de tribos, tempestade de areia | vencer o Imperador Escorpião; acabar uma guerra de tribos; 4.000 abates |
| 5 | Floresta Sombria | sombrio | escuridão (só vê perto do herói), teias, árvores bravas | santuário maldito, lua de sangue | vencer o Ent; ativar o santuário; ≥50% de vida |
| 6 | Pico Congelado | sombrio | placas de gelo (escorrega) | nevasca, avalanche | vencer o Dragão de Gelo; sobreviver a uma avalanche; 5.000 abates |
| 7 | Coração do Vulcão | épico | poças de lava, respiros vulcânicos | erupção, rio de lava | vencer o Titã de Magma; escapar de um rio de lava; 6.000 abates |
| 8 | Ruínas Malditas | épico | círculos de maldição, gárgulas e mímicos parados · **barreiras** (muros, grades, abismos) | procissão fantasma, sino amaldiçoado, sala do tesouro | vencer o Rei Lich; silenciar o sino; ≥50% de vida |
| 9 | Cidadela Demoníaca | épico | portais demoníacos, grades de fogo | ecos do passado, chuva infernal, portal abissal | vencer o Demônio Ancestral; fechar o portal abissal; 8.000 abates |

- **Final do jogo:** a primeira vitória na Cidadela no Normal mostra o final ("A CIDADELA CAIU!") com créditos antes da vitória.
- Todo mapa tem decoração gerada por trechos (sempre igual para o mesmo trecho), manchas de chão e armadilhas.

---

## 14. Eventos aleatórios da partida

A cada 60–100 s sai um evento da lista da fase (o evento do objetivo sai primeiro). Com chefe na tela, eventos esperam.

- **Baú guardado** (guardas elites; pode ser um mímico; metade tem armadilha no caminho).
- **Prisioneiro na jaula:** ficar perto 1,2 s liberta; vira **aliado** por 75 s.
- **Chefe surpresa**, **goblin dourado** (foge com tesouro; pegá-lo dá muito ouro), **chuva de meteoros**, **emboscada**.
- **Guerra de tribos** (duas tribos lutam entre si e atacam o herói perto; derrotar uma deixa baú).
- **Cataclismos** (ferem herói **e** inimigos): tempestade de areia, lua de sangue, nevasca, erupção, chuva infernal.
- **Santuário maldito** (escolha arriscada: +1 nível em duas armas e 30% de cura, mas inimigos 30% mais fortes por 45 s).
- **Avalanche / rio de lava** (faixa com aviso de 2,6 s atravessa a tela).
- **Procissão fantasma**, **sino amaldiçoado** (badaladas a cada 6 s fortalecem os inimigos até ser destruído), **sala do tesouro** (5 baús, 2 mímicos).
- **Ecos do passado** (chefes de fases anteriores voltam como sombras), **portal abissal**.

Itens no mapa a cada 35–55 s: ímã, bomba ou coração.

---

## 15. Baús da partida

(`src/systems/chests.ts`, `src/scenes/ChestScene.ts`)

- **Três tipos:** madeira (1 prêmio), prata (3), ouro (5). A Sorte puxa para os melhores. Prata e ouro brilham no chão e a seta da borda tem a cor do baú. Chefe do início deixa prata; do meio, ouro.
- **Abertura animada** (a partida pausa): o baú treme cada vez mais forte, abre com clarão e feixe de luz na cor dele, moedas voam, e os prêmios saem voando para cartões com o ícone **girando como roleta** até parar. Tocar mostra tudo. Botão CONTINUAR.
- **Prêmios:** o 1º é sempre +nível numa arma que já tem (no prata/ouro a raridade pode subir mais); depois: arma nova, carta de atributo, chuva de moedas, vida cheia, **frenesi** (12 s de +60% de dano, ataque e velocidade, com chamas no herói), ímã de gemas e **item guardado** (entra no baú do fim da partida). Os prêmios únicos saem no máximo uma vez por baú.
- **Mímico:** 10% dos baús guardados (depois de 1:30) são mímicos disfarçados de baú de madeira. O único sinal: ele **respira** em vez de flutuar. Ao encostar, acorda (mais forte que o das Ruínas); vencê-lo deixa um baú de prata ou ouro.
- Baús escondidos dentro das salas dos muros não têm seta na borda (só quem explora acha).

---

## 16. Armadilhas escondidas

(`src/systems/traps.ts`)

Marcas discretas, quase da cor do chão: quem repara desvia, quem não repara pisa sem querer. Só o herói aciona; todo golpe tem um instante de aviso; os inimigos no caminho também sofrem.

| Armadilha | Formato | Efeito |
|---|---|---|
| Espinhos | linha de furinhos (90–150 px) | brilham 0,35 s e os espinhos brotam (estacas, gelo, lâminas ou ossos, conforme a fase) |
| Chão que cede: poço | área com rachaduras | 0,6 s de rachaduras e cede: dano e herói lento; inimigos em cima caem |
| Raízes | área | prendem o herói (sem dano) e deixam inimigos lentos |
| Gelo que racha | área | dano e herói lento por mais tempo |
| Crosta que rompe | área | vira lava por 9 s |
| Areia que afunda | redemoinho | puxa herói e inimigos para o centro por 2,6 s; o centro fere |
| Anel de fogo | runa no meio | um círculo de chamas se fecha; cruzar queima |
| Placas de pressão | 3–5 placas ligadas | explodem em sequência a partir da pisada |
| Emboscada | pedrinhas em roda | monstros da onda brotam do chão em volta (com aviso) |
| Runa misteriosa | placa antiga apagada | efeito aleatório (explosão, teletransporte, emboscada, tesouro, preso, cura, raios, maldição) |

Cada fase tem a sua mistura (Dunas: areia que afunda; Pico: gelo; Vulcão: crosta e anel de fogo; Ruínas: lâminas e placas; Cidadela: emboscada demoníaca...).

---

## 17. Barreiras de terreno

(`src/systems/walls.ts`; fases com `walls` em `src/data/stages.ts`: Ruínas Malditas e Bosque Outonal)

- **Peças longas** (decisão do dono: modelar paredes, grades e buracos lineares em vez de enfileirar objetos pequenos):
  - Ruínas: muro de pedra longo, grade de ferro (horizontais, vistos de frente), muro visto de cima (vertical) e **abismo** no chão.
  - Bosque Outonal: tronco caído e crista de pedras (horizontais) e **riacho** no chão.
  - Peças de chão (abismo, riacho) são vistas de cima, então **giram** para as paredes verticais. Cada muro usa poucas peças esticadas no comprimento (menos emendas).
- **Construções** geradas por regiões de 640 px (sempre iguais para a mesma região), longe do início: **salas** (1 ou 2 portas; 40% guardam um baú escondido com armadilha na porta), **corredores** (dois muros paralelos, às vezes com brecha) e **muros em L**.
- Bloqueiam o herói e os inimigos que andam. **Voadores e fantasmas passam por cima. Chefes derrubam** o muro em que encostam (não volta).
- Inimigos **contornam** por um mapa de distâncias até o herói (casas de 16 px, recalculado quando o herói muda de casa); com caminho livre vêm reto.
- Tiros (do herói e dos inimigos) passam por cima dos muros (decisão para não enfraquecer armas; o dono pode mudar).
- Muro em pé fica translúcido quando o herói passa atrás. Decoração, armadilhas e criaturas paradas não nascem dentro dos muros.
- Plano: estender as barreiras às outras fases em atualizações.

---

## 18. O Observador (encontro sobrenatural)

(`src/systems/observer.ts`; easter egg de terror leve)

- Figura cinza, alta e magra demais, rosto liso sem olhos nem boca, braços compridos, capa rasgada. **Destoa do estilo cartoon de propósito.** Sem sangue, sem susto com som alto (classificação livre).
- Nunca nas 3 primeiras partidas, no tutorial ou com chefe da fase na tela. Começa entre 2 e 12 min. **Nenhum texto explica nada.**
- **Observar** (~1 em 30 partidas): aparece parada perto da borda da tela (no lado oposto ao que o herói anda), a **música some até o silêncio**, às vezes inclina a cabeça. Herói chega perto: ela some num piscar. Herói se afasta: ela "segue", reaparecendo na borda, até 4 vezes, cada vez mais perto. **Os monstros têm medo:** num raio de 230 px desistem do herói e fogem dela.
- **Perseguição** (~1 em 150): depois de 7 s observando (ou se o herói chega perto), aparece **CORRA** (letras vermelhas tremendo; "RUN" em inglês), as bordas da tela escurecem e no lugar da música entra um **zumbido grave**. Ela persegue a 90% da velocidade do herói, atravessando muros, por 18 s. **Pega:** 35% da vida (nunca mata), a tela falha e o herói é jogado longe. **Escapou:** ela para, inclina a cabeça e se desfaz; um **item Lendário** vai para o baú da partida.
- O save conta encontros (vistos, perseguições, fugas) para uma futura conquista secreta.

---

## 19. Itens equipáveis

- **10 espaços:** arma, mão secundária, elmo, armadura, botas, capa, 2 anéis, amuleto, relíquia.
- **6 raridades:** Comum, Incomum, Raro, Épico, Lendário, Mítico (0–4 atributos extras, força ×1 a ×4,3).
- Do Raro para cima, **efeito único** visível na partida: Carrasco, Espelho, Sopro do Dragão, Explosão de Espinhos, Passos Ígneos (rastro de fogo), Manto da Tempestade (raios), Vampiro, Caos (+1 opção de carta), Nova de Gelo, Ímã Ancestral, Segundo Fôlego. Efeitos iguais somam.
- Itens vêm do **baú do fim da partida**, de baús de desafio e de prêmios. Nível do item sobe com fase e dificuldade.
- **Forja** (+10% de força, custo crescente em ouro e pó) e **desmanche** (vira pó). Mochila de 80 itens; excedente fraco vira pó. Ordem e filtros salvos; botão de desmanchar comuns/incomuns sem efeito.
- **Itens não mudam o visual do herói.** Épico ou melhor equipado dá um brilho no chão na cor da raridade.

---

## 20. Pets

(`src/data/pets.ts`, `src/systems/pets.ts`, `src/systems/petCompanion.ts`, tela PETS)

- **6 linhagens** (uma por elemento), **6 estágios:** Ovo → Bebê → Criança → Jovem → Adulto → Supremo; depois **Supremo+N** sem fim (+25% de força por ascensão). O pet cresce a cada estágio (o Supremo tem porte de chefe). Na partida os pets são desenhados maiores (×1,45 no Bebê até ×1,05 no Supremo).

| Elemento | Bebê | Criança | Jovem | Adulto | Supremo |
|---|---|---|---|---|---|
| Fogo | Brasinha | Dragãozinho | Draco | Draco Magma | Rei Solar |
| Água | Gotinha | Tartaruguinha | Casco-Maré | Leviatã Coral | Imperador Abissal |
| Ar | Penugem | Corujinha | Gavião-Vento | Grifo Tempestade | Roc Celeste |
| Terra | Pedrinha | Golenzinho | Golem de Pedra | Colosso de Cristal | Titã Ancestral |
| Luz | Faísca | Fadinha | Fada da Luz | Serafina | Arcanjo Radiante |
| Sombra | Sombrinha | Gatinho Sombrio | Pantera Noturna | Lobo Eclipse | Senhor do Eclipse |

**Ataque de cada linhagem** (tipo e formato bem definidos, mostrado na tela de pets):

| Linhagem | Tipo | Ataque básico | Golpe do Adulto (a cada 8 s) | Supremo (a cada 30 s, tela toda) |
|---|---|---|---|---|
| Fogo | À distância | bola em linha reta que explode em área | Sopro de Fogo em leque | Chuva Solar (meteoros) |
| Água | À distância | jato em linha que atravessa e empurra | Onda que atravessa e empurra | Maremoto |
| Ar | À distância | leque de lâminas em arco que empurram | Tornado que puxa | Furacão |
| Terra | À distância | pedra em arco, com a área da queda **marcada no chão**; atordoa | Muralha de espinhos em volta | Terremoto |
| Luz | Suporte | cura o herói e raio de luz do céu no alvo (pontual) | Escudo de Luz (invulnerável) | Julgamento (raios + cura forte) |
| Sombra | Corpo a corpo | avança e golpeia com garras em arco à frente; puxa gemas; rouba ouro (Jovem+) | Frenesi | Eclipse |

- Força por estágio ×0,6 / 1 / 1,5 / 2,2 / 3,2, vezes o nível (+12%/nível), o dano do herói e a força da fase. Meta: o pet rende uns 10–20% do dano total.
- **Teto de nível por estágio:** 5, 12, 22, 35, sem teto no Supremo. XP por partida (10/min, 25 por chefe, 50 pela vitória) e ração comprada com ouro.
- **Requisitos para evoluir:** Bebê→Criança: nível 5 + 3 rações. Criança→Jovem: nível 12 + 300 abates pelo pet + vencer 1 chefe com ele. Jovem→Adulto: nível 22 + missão do elemento (Fogo 1.000 abates queimando; Água 500 reações de Vapor/Gelo; Ar 2.000 empurrões; Terra 300 atordoados; Luz 5.000 de cura; Sombra 3.000 gemas) + 1 Cristal de Evolução. Adulto→Supremo: nível 35 + afinidade máxima (10 corações, 1 a cada 3 partidas) + vencer o chefe final da fase natal no Muito Difícil com ele + 3 Fragmentos Ancestrais.
- **Cristais** (25% por chefe no Difícil+) e **Fragmentos** (30% por chefe no Pesadelo+) no baú.
- **Ovos:** nunca à venda. Caem no baú (20% por chefe, 30% pela vitória, 2% por elite; o 1º chefe da vida garante um), por fase natal; chocam com tempo de partida (3 min o 1º, 15 os outros); chocadeira de 6 ovos; repetido vira XP.
- **Cerimônia de evolução** (silhueta piscando, clarão, "EVOLUIU!"). Formas futuras aparecem em **silhueta preta** com brilho roxo (mistério).
- Ideia para atualização: evolução alternativa conforme como foi criado (ex.: dragão criado na neve → Draco Gélido).

---

## 21. Companheiros: pets e aliado resgatado

(`src/systems/companion.ts`, decisão de 15/12/2026: "mais liberdade, não ficar preso ao herói")

- **Passear:** escolhem pontos em volta do herói (30–75 px + o espaço pessoal do tamanho deles), do lado de onde ele vem ou dos lados, trocando a cada 1,6–3,4 s. Andam com aceleração e freiam ao chegar.
- **Atacar:** o inimigo mais perto do herói (até 170 px dele) vira alvo. Corpo a corpo encosta no alvo; à distância fica a ~75% do alcance, andando de lado de vez em quando. O pet **para para preparar o golpe** e só ataca o alvo ao alcance.
- **Coleira:** mais de 210 px do herói, larga o alvo e volta correndo (1,7× a velocidade dele).
- **Espaço pessoal:** não ficam em cima do herói (saem de perto devagar). Pets grandes passeiam mais longe.
- Os que andam respeitam os muros; os que voam atravessam.
- **Aliado resgatado** (evento do prisioneiro, 75 s): Cavaleiro e Bárbaro lutam corpo a corpo (corte em arco na direção do alvo, com os quadros de ataque); Maga e Caçadora atacam de longe (leque de projéteis). Usa a arma inicial dele num nível que acompanha o do herói (70% do nível + 2 por fase) com os bônus de dano do herói.

---

## 22. Progressão permanente

- **Loja de melhorias** (abas Ataque, Defesa, Exploração, Cartas), **sem teto**, custo crescente: Vitalidade (+5% vida), Poder (+5% dano), Couraça (+1 defesa), Ímpeto (+3% vel. ataque), Precisão (+1% crítico), Agilidade (+3% velocidade), Atração (+10% coleta), Sorte (+5), Crescimento (+5% XP), Ganância (+10% ouro), Rolar, Banir, Fixar (+1 por partida cada), **Visão** (+1 opção de carta; 600 ×3,2) e **Renascer** (+1 renascimento; 500 ×3,5) — as duas que podem quebrar o jogo são caríssimas.
- **Dificuldades por fase:** Normal, Difícil, Muito Difícil, Pesadelo, Pesadelo+1, +2... sem fim. Cada uma libera vencendo o chefe final da anterior na mesma fase. Vida ×1,8 e dano ×1,35 por nível; ouro e XP +80%; mais inimigos. Tremor de tela cheio só no infinito e do Pesadelo para cima.
- **Estrelas:** 3 por fase e por dificuldade (objetivos da seção 13). Vencer o chefe final (1ª estrela) libera a próxima fase.
- **Seleção de fase** (`StageScene`): uma fase por página; o fundo é a própria fase com as criaturas andando (e os **chefes já enfrentados** andando também, maiores); embaixo: dificuldade, os 3 chefes (vencidos aparecem, o próximo em silhueta, os outros "?"), mistérios (eventos encontrados), perigos, tesouros e objetivos. Fase bloqueada mostra só um vislumbre.
- **Ritmo desejado (Normal):** a fase nova encanta e derrota rápido; o jogador tenta de novo, compra melhorias, chega ao chefe do início, perde, melhora... até vencer o final. Simulador de equilíbrio: o robô vence a Clareira na ~16ª partida (o robô não desvia; uma pessoa vai melhor).

---

## 23. Desafio maldito do dia

(`src/systems/challenge.ts`, `src/scenes/ChallengeScene.ts`, botão DESAFIO no canto do menu com "!" até vencer o do dia)

- **Modo livre** (o dono decidiu que não deve exigir anúncio). O **mesmo para todos no mesmo dia** (sorteio pela data, virando à meia-noite no fuso do aparelho).
- Sorteia **uma fase** jogável (mesmo bloqueada: uma espiada nas fases futuras) e **duas maldições**: Gigantes (inimigos 50% maiores, +60% vida, mais lentos), Horda Dupla, Só Feitiços / Só Aço (as cartas só oferecem armas de magia, ou só físicas; nunca as duas juntas), Corpo de Vidro (metade da vida, +50% dano), Sem Cura, Pressa (inimigos +30%, herói +10%), Escuridão, Cartas Comuns (uma carta a mais, todas comuns).
- **10 minutos**, três chefes comprimidos, sempre Normal, sem modo infinito, sem estrelas, não libera fases.
- **Primeira vitória do dia:** 400 de ouro (+25% por fase da trilha), item Épico ou melhor e 1 **Selo Maldito**; **a cada 5 selos, um item Mítico**. Guarda a sequência de dias seguidos e o recorde de tempo do dia. Dá para jogar de novo (sem prêmio).
- Ideia: anúncio opcional "dobrar o prêmio" só depois da 1ª vitória do dia.

---

## 24. Missões diárias, conquistas, tutorial, dicas e ajustes

- **Missões diárias:** 3 por dia, sorteadas pela data (iguais para todos), trocam à meia-noite (ex.: derrote 500 inimigos, sobreviva 10 min somando, vença 2 chefes, colete 400 gemas, cause 40 reações, jogue 3 partidas, derrote 8 elites, jogue 2 com pet, ganhe 300 de ouro). Cada uma dá ouro (150 + 100 por fase vencida) e 20 de pó; as 3 resgatadas abrem o **Baú Diário** (item Raro+ e 40 de pó).
- **Conquistas em níveis:** Exterminador (abates), Caçador de Chefes, Lenda (vitórias), Desbravador (fases diferentes), Sem Medo (dificuldade), Sobrevivente (minutos), Alquimista (reações), Criador (ovos chocados), Evolução, Ferreiro. Recompensas em ouro, pó, cristais e fragmentos.
- **Tutorial da 1ª partida** (`src/systems/tutorial.ts`): balões amarelos um de cada vez (andar, gemas, escolher carta, avisos no chão, chefes). Pode ser revisto nos Ajustes.
- **Dicas do menu:** um balão aponta o botão que vale abrir (melhorias com ouro sobrando, equipamento com itens novos, pets com ovo pronto, missões com recompensa).
- **Ajustes:** efeitos sonoros, música, vibração, tremor de tela, números de dano, idioma, ver o tutorial de novo.

---

## 25. Interface, telas e toque

- Fontes: **Fredoka** (texto) e **Lilita One** (títulos e botões). Molduras cartoon desenhadas por código (9-slice), botões com efeito de pressionar.
- Em paisagem, as telas usam duas colunas lado a lado.
- **Toque seguro (`onTap` em `src/ui/theme.ts`):** todo botão, carta e item só dispara se o toque **começou e terminou no próprio objeto, sem arrastar** (folga de 12 px) e depois de ele aparecer (150 ms; cartas de nível 450 ms). Resolveu os **cliques acidentais**: o dedo do joystick escolhendo carta ao subir de nível, soltar o dedo num botão depois de rolar uma lista ou deslizar entre fases, e o 2º toque de um toque duplo caindo na tela seguinte.
- HUD: barra de XP e nível no topo, tempo, abates, ouro, vida do herói (coração), ícones das armas, anúncios em faixa, setas de borda, joystick.

---

## 26. Painel DEV

(`src/scenes/DevScene.ts`; `DEV_TOOLS = true` em `src/systems/dev.ts` — **desligar antes do lançamento**)

Aberto pelo botão DEV no menu e na pausa. Categorias que abrem e fecham (estado salvo) e lista rolável:
- **Configurações:** Liberar todas as fases; Liberar todas as fases e dificuldades; moedas infinitas; duração da partida (15/5/3/1 min); herói imortal; inimigos imortais; ver todas as fases (sem salvar); velocidade (1×/2×/4×); evoluções sempre liberadas.
- **Partida:** +1 / +5 níveis, todas as armas +5, curar, matar todos, avançar 1 min, chamar o chefe, próximo evento.
- **Baús:** madeira, prata, ouro, mímico.
- **Armadilhas e encontros:** próxima armadilha (cada tipo, em ordem), Observador, Perseguição (CORRA).
- **Armas:** tocar no ícone = +1 nível.
- **Progresso:** ganhar 10 itens, ovo pronto, cumprir requisitos de evolução do pet, todos os ovos, completar missões, reiniciar todo o progresso (pede 2 toques).

---

## 27. Arte

- **Estilo cartoon 2D gerado com IA** (Gemini; decisão de 17/10/2026 após teste lado a lado com pixel art). O cavaleiro é a referência de estilo de tudo.
- **Pipeline:**
  1. `art/manifest.mjs`: toda a arte, com o prompt de cada imagem, tamanho no jogo, papel e tipo de corpo.
  2. `node scripts/gen-art.mjs [nome ...]`: gera o que falta em `art/source/` (personagens no modelo "Pro", objetos e efeitos no barato). Suporta `ref` (referência de estilo), `edit` (edita outra imagem), `aspect`. Chave `GEMINI_API_KEY`.
  3. `python3 scripts/process-art.py [nome ...]`: remove o fundo magenta, recorta, fatia as folhas, alinha, reduz, acrescenta sombra, grava em `src/assets/art/` e o índice em `src/art/sprites.json`. **Cuidado:** sem nomes ele reprocessa toda a arte.
- **Modelo de quadros por papel** (`FRAME_TEMPLATES`): monstro (andar ×3, ataque, dano, morte), especial (+preparar), chefe (parado, andar ×2, preparar, ataque, dano, morte), herói (parado, andar ×3, ataque, dano, morte, vitória, preparar, acompanhamento), pet (andar ×2, preparar, ataque), efeito (4 quadros). As poses mudam com o corpo (bípede, quadrúpede, voador, gelatinoso).
- Folhas geradas numa imagem só (coerência), de perfil olhando para a direita, em formato largo (21:9) quando têm 4+ quadros.
- Efeitos, molduras, brilhos e avisos no chão são **desenhados por código**.
- **Regras aprendidas:** a IA às vezes desenha quadro virado, poses a mais ou de ponta-cabeça; sempre conferir. Pedir "crisp outlines, no soft glow" (brilho difuso vira halo rosado). Voadores morrem **deitados no chão** (antes caíam de ponta-cabeça e pareciam errados).
- **Auditorias:** `python3 scripts/frame-audit.py` confere todas as folhas (quadro vazio, dois corpos num quadro, desenho atravessando a divisa, tamanho fora do normal). Em 29/11/2026 corrigiu a Gárgula (e a Gárgula Ancestral) e o Mímico, que tinham pose duplicada e quadro vazio. Um bug do preparo (`drop_slivers` apagava o retângulo em volta de pedaços soltos, "mordendo" o desenho, como o "dente" quadrado no tornado) foi corrigido e toda a arte reprocessada.
- `npm run artsheet` gera uma prancha com todos os sprites.

---

## 28. Animação e movimento

- **Passo pelo deslocamento** (15/12/2026): o ciclo de andar do herói avança pela **distância andada**, não pelo relógio. Cada quadro troca a cada meio passo (abertura das pernas de cada herói: cavaleiro 24 px, maga 22, caçadora 23, bárbaro 28). Antes, a 10 quadros/s fixos, as pernas iam ao dobro da velocidade do chão ("esteira"). Inimigos também: o ritmo de antes na velocidade normal, e as pernas acompanham quando ficam lentos ou rápidos.
- Balanço por código por cima dos quadros (esticar/achatar, inclinação, respiração).
- **Golpe do herói:** parado, vira para o inimigo mais perto e faz o golpe em 3 tempos (preparar 0,08 s, golpe 0,1 s, acompanhamento 0,14 s) com os quadros de ataque; **andando, continua correndo** e o golpe vira um tranco do corpo (os quadros de ataque têm os pés plantados e o herói parecia deslizar).
- **Câmera presa no herói, sem arredondar o pixel** (16/12/2026): antes seguia com atraso por quadro e arredondando, e o herói "tremia/ficava desfocado" (~1,2 px de vaivém por quadro medido; agora 0). O herói anda com o tempo suavizado do quadro.
- Corpos caídos ficam um instante (até 60 ao mesmo tempo).
- Limitação conhecida: o herói tem só 4 quadros de andar gerados por IA (no cavaleiro a espada muda bastante entre quadros). Possível passo futuro: refazer com 6–8 quadros (custoso, a IA erra pernas).

---

## 29. Áudio

- **Música gravada com o Lyria** (Google, mesma chave do Gemini): 15 trilhas de 2–3 min, cada fase com instrumentos próprios (menu: flauta, harpa e trompa; Clareira: pizzicato e marcha; Outono: violino folk, violão e acordeão; Pântano: valsa com clarinete e marimba; Dunas: oud e darbuka; Floresta Sombria: caixinha de música e violoncelo; Pico: violino, glockenspiel e sinos; Vulcão: taikos e metais; Ruínas: órgão, cravo e coro; Cidadela: orquestra e coro; final: valsa de piano) e 4 trilhas de chefe (natureza, fogo, gelo/trevas, final), com cruzamento de 3 s. As trilhas voltam do fim para o começo sem buraco. As músicas ficam ao lado do `index.html` (baixadas quando vão tocar).
- Gerar: `node scripts/gen-music.mjs --out art/source/music/<id>.mp3 --prompt "..."` (~US$ 0,08 cada; o pedido não pode citar povo/região nem "assustador"), depois `music-prep.mjs` e `music-check.mjs`.
- **Efeitos sonoros sintetizados** com WebAudio (`src/systems/sfx.ts`), incluindo o zumbido do Observador. Gemas pegas em seguida sobem de tom. Na pausa a música abaixa e abafa; em segundo plano todo som para. Vinhetas de vitória e derrota sintetizadas.

---

## 30. Idiomas

Português e inglês. O jogo é escrito em português e cada texto é traduzido na hora de aparecer (`src/i18n/`: o `setText` de todo texto do Phaser passa pelo dicionário `en.ts`). Padrões com números (`'Derrote {} inimigos' → 'Defeat {} enemies'`), textos compostos traduzidos por partes, números no formato inglês. O idioma começa pelo do aparelho e troca nos Ajustes. `GAME_LANG=en npm run audit` lista textos sem tradução. Regra: todo texto novo precisa de entrada em `en.ts`.

---

## 31. Monetização

**Decisão atual do dono:** jogo **gratuito**, com **anúncios opcionais com recompensa** (rewarded). Nunca forçados: o jogador escolhe assistir pensando na recompensa. As recompensas devem ser criativas (não só "reviver").

Regras definidas:
- Anúncio só onde o jogo já está parado (menu, tela de nível, fim de partida), nunca no meio da ação.
- Limite por dia em cada tipo.
- Tudo o que o anúncio dá também é possível sem ele, só mais devagar.

Ideias aprovadas para o lançamento (a implementar):
1. **Pet Supremo emprestado** por uma partida (outra linhagem já no Supremo).
2. **Chocadeira acelerada** (adianta um ovo).
3. **Mercador viajante** no menu (item raro/épico do momento; o anúncio libera a oferta ou derruba o preço).
4. **Bênção da próxima partida** (escolher 1 de 3: começar com arma nv 3, carta extra em toda escolha, 1º baú sempre de ouro, +1 vida extra...).
5. **Carta lendária** (uma vez por partida, transforma uma carta da tela de nível em Lendária).
6. **Baú lacrado** (compartimento extra no baú do fim da partida, uma raridade acima).

Outras ideias: herói bloqueado emprestado, forja abençoada, trocar missão diária, quarta carta, **Pacto sombrio** (reviver com maldição: inimigos mais fortes até o fim, recompensas dobradas), troféu do chefe, dobrar o prêmio do desafio do dia.

Técnica prevista: **AdMob** via plugin do Capacitor, **tela de consentimento** (LGPD/GDPR, UMP do Google), declaração de anúncios no formulário de privacidade da loja. Enquanto não houver conta AdMob, usar os IDs de teste do Google; no navegador, anúncio simulado.

**Classificação etária: Livre.** Atenção: na Google Play o **público-alvo** (se inclui menores de 13) é separado da classificação; se o jogo for considerado infantil, as regras de anúncio ficam bem mais restritas (Families). Decidir na publicação.

Planos antigos do GDD (ainda não descartados formalmente): skins pagas (o visual do herói só muda por skin), VIP de compra única, pacotes de ouro, cosméticos; RevenueCat; salvamento na nuvem.

---

## 32. Lançamento: o que falta

Itens técnicos e de loja:
1. Juntar o trabalho na `main` (PR #1 e a branch atual).
2. **Desligar o painel DEV** (`DEV_TOOLS = false`).
3. **Nome final** (Survivor é marca da CBS e genérico) e **identificador do app** (`com.<empresa>.<nome>`), antes da 1ª publicação.
4. **Ícone e tela de abertura** próprios (hoje são os padrões do Capacitor).
5. **Build assinado:** Android (keystore, `.aab`; o CI hoje só gera APK de debug); iOS (conta Apple Developer, certificados, Mac ou build na nuvem).
6. **Política de privacidade**, formulário "Segurança de dados" do Google Play, classificação IARC, privacidade do iOS.
7. **Anúncios com recompensa** (seção 31) + consentimento.
8. Testar em **celulares reais, inclusive fracos** (o jogo pesa ~50 MB; código de 1,7 MB). No teste sem placa de vídeo roda a ~10 FPS (não representa o celular).
9. **Teste fechado** no Google Play (contas novas: 12 testadores por 14 dias) e/ou TestFlight.
10. **Salvamento** mais seguro (nuvem ou exportar), relatório de falhas e métricas (ex.: Firebase).
11. Imagens e textos da loja (PT/EN), vídeo opcional.
12. Confirmar direitos de uso comercial da arte e música geradas por IA (Gemini/Lyria).
13. Reavaliar o equilíbrio das fases finais e da progressão.

Ordem combinada: refinamentos (feitos) → anúncios → preparação para as lojas → teste fechado → lançamento Android → iOS depois. Decisão do dono: **lançar e ir refinando com atualizações** conforme a reação dos jogadores.

---

## 33. Ideias para depois (backlog)

- Barreiras de terreno nas outras 7 fases (e mais tipos de peça).
- Mímico fugitivo (sai correndo com o tesouro deixando moedas) e baú amaldiçoado (prêmio grande + maldição).
- Animação por partes (esqueleto 2D) para os heróis, permitindo trocar peças (elmo, arma, capa) com o equipamento e movimentos mais fluidos.
- Refazer o andar dos heróis com 6–8 quadros.
- Montarias.
- Reações elementais triplas; elementos Luz e Trevas; resistências mostradas antes da partida.
- Modo "só chefes"; vários chefes de uma vez nos modos especiais.
- Evolução alternativa de pets.
- Conquista secreta do Observador.
- Tiros inimigos bloqueados pelos muros (dá para se esconder) — a decidir.
- Comportamentos novos de inimigo: escudeiro, invocador/totem, divisor, escavador.
- Eventos: mercador, totens que enfraquecem o chefe, ninhos.

---

## 34. Decisões descartadas e por quê

- **Ir para 3D:** descartado. Seria refazer o jogo; o 3D não elimina o trabalho de animação (monstros não humanoides precisam de modelo, esqueleto e animação sob medida); modelos 3D por IA são menos consistentes; centenas de inimigos em 3D pesam no celular; o cartoon 2D é o padrão do gênero e o do jogo já é coerente.
- **Itens mudando o visual do herói:** descartado por ora (21/10/2026; teste feito e removido). O visual muda só com skins completas (mais barato de produzir e com mais valor). Volta a ser possível com a animação por partes.
- **Pixel art:** testada lado a lado e descartada (o cartoon tem mais personalidade e apelo).
- **Gerar cada pose numa imagem separada:** a IA repete a mesma pose; folhas inteiras numa imagem dão coerência.
- **Música sintetizada pelo jogo:** substituída pelas trilhas do Lyria (27/10/2026).
- **Runa redonda e óbvia como armadilha:** substituída pelas armadilhas escondidas com formatos (o jogador pisava por curiosidade, não por acidente).
- **Muros de blocos pequenos enfileirados:** substituídos por peças longas.
- **Desafio do dia exigindo anúncio:** o dono decidiu que é livre.
- **Câmera com atraso suave:** removida (causava tremor); a câmera fica presa no herói.
- **Golpe do herói trocando o corpo inteiro para a pose de ataque enquanto anda:** removido (deslizava).

---

## 35. Ferramentas, scripts e testes

```bash
npm install
npm run dev            # servidor local (abre no celular pela mesma rede)
npm test               # testes de lógica (vitest)
npm run build          # build web em dist/
npm run build:single   # um único index.html com tudo (músicas ao lado)
npm run smoke          # abre o jogo num Chromium sem tela, passa por todas as telas, vence 3 chefes e o infinito
npm run stress         # 2.000 inimigos + build grande: FPS e tempo de lógica
npm run audit          # capturas de todas as telas, em pé e deitado
npm run balance -- <fase> <partidas> <herói> <dificuldade>   # robô de equilíbrio
npm run deploy:pages   # publica no GitHub Pages
npm run android | ios  # build + sync + abre no Android Studio / Xcode
```

Auditorias visuais (Playwright, salvam capturas): `stage-audit.mjs <fase>` (criaturas, eventos e chefes de uma fase), `chest-audit.mjs` (baús), `trap-audit.mjs <fase>` (armadilhas: escondida, aviso, acionada), `wall-audit.mjs <fase>` (muros e teste de contorno), `observer-audit.mjs` (encontros), `challenge-audit.mjs` (desafio do dia), `motion-audit.mjs [herói]` (passo do herói, ataques dos pets, aliado). Arte: `frame-audit.py`, `artsheet`.

Navegador pré-instalado no ambiente: Chromium em `/opt/pw-browsers/chromium` com `playwright-core`.

---

## 36. Como o dono do projeto gosta de trabalhar

- Fala português (respostas em português do Brasil, linguagem simples, sem jargão técnico desnecessário).
- Quer ver resultado: capturas de tela e link do jogo atualizado no GitHub Pages depois de cada etapa (autorizou atualizar o link oficial com cada versão nova).
- Prefere que a IA **confira tudo sozinha** (ex.: "não vou conseguir verificar criatura por criatura, você tem que fazer") — usar as auditorias automáticas e olhar as imagens.
- Decisões grandes de arte e de direção são sempre consultadas antes; detalhes técnicos a IA decide.
- Valoriza polimento e personalidade; detesta coisas que passam sensação de jogo inacabado.
- Pede para avisar no início da resposta quando outro modelo de IA seria mais adequado.
- O painel DEV deve continuar ligado até o lançamento (ele testa pelo DEV).

---

## 37. Glossário

- **Despertar:** a cada 10 níveis de uma arma, ela fica dourada, com dano ×1,5 e +1 quantidade.
- **Grandeza:** faixas de nível (5, 10, 20) em que a arma muda de forma.
- **Elite:** inimigo mais forte, dourado.
- **Cataclismo:** evento que fere herói e inimigos.
- **Fase 2:** transformação do chefe final quando a vida acaba.
- **Infinito:** continuação depois da vitória, em ciclos de 5 min.
- **Pó:** material de forja, vem de desmanchar itens.
- **Selo Maldito:** prêmio do desafio do dia; 5 = item Mítico.
- **Cristal de Evolução / Fragmento Ancestral:** materiais para evoluir pets.
- **Afinidade (corações):** 1 a cada 3 partidas com o pet.
- **Supremo+N:** ascensão infinita do pet depois do Supremo.
- **Mímico:** baú vivo.
- **Observador:** a criatura do encontro sobrenatural raro.
- **onTap:** a regra de toque seguro de todos os botões.
