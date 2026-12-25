# Plano do projeto — Manager 98 (nome de trabalho)

## Visão

Criar um jogo original de gestão de futebol inspirado na simplicidade, ritmo e apresentação dos managers de futebol dos anos 90. O jogo deverá funcionar no navegador e evoluir para Windows, macOS, Linux, Android e iOS, partilhando o máximo possível de código.

O objetivo é reproduzir a experiência de gestão — escolher equipa, preparar plantel e tática, negociar, jogar épocas e construir uma carreira — sem copiar código, imagens, sons, marcas, nomes de clubes/jogadores ou outros materiais protegidos do Elifoot 98.

## Estado inicial do repositório

- Repositório: `AlfieSolomon5/Elifoot-98`
- Branch principal observada: `main`
- Stack existente: Next.js 15, React 19 e TypeScript.
- Dependências já presentes: Supabase SSR/client e PostgreSQL.
- Interface atual: demonstração concentrada em `app/page.tsx`.
- Persistência: ainda não implementada, segundo o README atual.
- Deploy anunciado: Vercel.

A estratégia é evoluir a base existente, evitando uma reescrita desnecessária.

## Público e princípios de experiência

1. Interface retro, compacta, rápida e orientada a tabelas/listas.
2. Navegação direta, com poucos níveis de menus.
3. Partidas resolvidas rapidamente, com relato textual e estatísticas.
4. Regras consistentes, resultados reproduzíveis e dados guardados.
5. Boa utilização em ecrãs pequenos, sem perder a identidade clássica.
6. Jogo individual como experiência principal; multiplayer fica para uma fase posterior.

## Âmbito funcional

### Gestão de carreira
- Criar carreira e escolher clube.
- Perfil do treinador, objetivos e reputação.
- Possibilidade de despedimento e contratação por outros clubes (fase posterior).
- Várias épocas, histórico e arquivo de troféus.

### Universo futebolístico
- Países, competições, divisões, clubes e estádios fictícios.
- Jogadores com idade, nacionalidade fictícia/gerada, posição, atributos, condição, moral, potencial e contrato.
- Treinadores e árbitros gerados.
- Editor/importador de dados próprios, respeitando direitos de terceiros.

### Plantel e tática
- Titulares, suplentes e reservas.
- Formação, mentalidade, estilo e instruções.
- Adequação dos jogadores às posições.
- Fadiga, condição, moral, lesões e suspensões.

### Competições
- Ligas em formato configurável.
- Taças a eliminar.
- Calendário, classificação e desempates configuráveis.
- Promoções e despromoções.
- Histórico de resultados e estatísticas.

### Motor de partidas
- Simulação determinística com seed guardada.
- Força coletiva calculada a partir de atributos, posições, tática, condição, moral e fator casa.
- Eventos: oportunidades, golos, cartões, lesões e substituições.
- Relato textual e resumo estatístico.
- Testes de equilíbrio e invariantes (por exemplo, golos não negativos e classificação coerente).

### Mercado e finanças
- Compra, venda e empréstimo.
- Negociação de salário, duração e valor de transferência.
- Orçamento, salários, receitas, despesas e prémios.
- Bilheteira e assistência numa fase posterior.

### Persistência
- Gravação automática e manual de carreiras.
- Exportar/importar ficheiro de carreira.
- IndexedDB para modo local/offline.
- Supabase como opção de conta, sincronização e cópia na nuvem; o jogo individual não deve depender de ligação permanente.

## Plataforma e estratégia técnica

### Base comum
- Manter Next.js + React + TypeScript do repositório.
- Separar o motor de jogo da interface e das APIs.
- Manter regras e simulação em módulos TypeScript puros, sem dependências de browser.
- PWA para instalação e experiência offline no navegador.
- Capacitor para empacotar a experiência web em Android/iOS, após estabilizar a PWA.
- Avaliar Tauri para desktop numa fase posterior; validar a estratégia de build/servidor antes de prometer distribuição nativa.

### Dados
- IndexedDB como armazenamento local principal.
- Supabase/PostgreSQL para contas e sincronização opcional.
- Migrações versionadas e validação de dados.
- Nunca guardar segredos de servidor no cliente.

### Qualidade
- TypeScript estrito.
- Testes unitários do motor e das regras de competição.
- Testes de integração para gravação/carregamento.
- Lint e build em CI.
- Testes responsivos em telemóvel, tablet e desktop.
- Seeds fixas nos testes para reproduzir resultados.

## Estrutura alvo (evolutiva)

```text
app/
  (game)/
  api/
components/
  layout/
  game/
  tables/
  forms/
features/
  career/
  clubs/
  squad/
  tactics/
  competitions/
  transfers/
  finances/
  match/
lib/
  engine/
    match/
    standings/
    schedule/
    transfers/
  domain/
  persistence/
  validation/
data/
  seeds/
docs/
  PLANO_DO_PROJETO.md
  ARQUITETURA.md
  MODELO_DE_DADOS.md
```

A estrutura é uma direção, não uma ordem para mover tudo já. A refatoração será incremental e acompanhada por testes.

## Marcos de entrega

### M0 — Fundação e auditoria
- Confirmar stack, estrutura, scripts e estado do deploy.
- Documentar domínio, arquitetura e roadmap.
- Definir convenções e critérios de aceitação.

### M1 — Núcleo jogável local
- Tipos de domínio para clube, jogador, plantel, competição e carreira.
- Dados de demonstração originais.
- Criar carreira, escolher clube, ver plantel e calendário.
- Gravar e recuperar carreira localmente.

### M2 — Motor de competição
- Gerar calendário.
- Simular partidas com seed.
- Atualizar resultados, classificação e estatísticas.
- Cobrir regras com testes automatizados.

### M3 — Gestão desportiva
- Táticas e convocatórias.
- Condição, moral, lesões e suspensões.
- Evolução e envelhecimento dos jogadores.

### M4 — Mercado e economia
- Transferências e contratos.
- Orçamento, salários, receitas e despesas.
- Regras de negociação e validação financeira.

### M5 — Carreira completa
- Taças, promoções e despromoções.
- Várias épocas e histórico.
- Objetivos, reputação e mudanças de clube.

### M6 — Produto multiplataforma
- PWA instalável e offline.
- Capacitor Android/iOS.
- Avaliação e implementação do empacotamento desktop.
- Testes em dispositivos reais e publicação.

### M7 — Sincronização e funcionalidades online
- Contas opcionais e sincronização Supabase.
- Recuperação de conflitos e cópias de segurança.
- Multiplayer só depois de o modo individual estar estável.

## Critérios para considerar a primeira versão completa

- É possível iniciar uma carreira, escolher clube e jogar uma época inteira.
- Calendário, resultados e classificação mantêm-se consistentes.
- Mercado, contratos e finanças funcionam sem criar estados impossíveis.
- A carreira é guardada, recuperada e exportada/importada.
- O jogo continua utilizável offline.
- O layout é utilizável em desktop e telemóvel.
- Testes automatizados cobrem as regras críticas do motor.

## Riscos e decisões em aberto

- **Direitos de autor:** usar apenas conteúdo original ou licenciado. Não incluir executáveis, imagens, sons ou bases de dados extraídas do jogo original.
- **Escala do universo:** número de países, divisões e clubes será configurável; começar com uma liga portuguesa fictícia de teste.
- **Multiplayer:** não faz parte do primeiro lançamento; exige sincronização, autoridade de servidor e regras anti-abuso.
- **Desktop nativo:** validar Tauri com a arquitetura Next.js existente antes de fixar a solução.
- **Dados reais:** nomes, emblemas e plantéis reais só serão adicionados com uma fonte e licença adequadas.

## Próxima tarefa técnica

Auditar a página de demonstração e extrair os tipos e regras de domínio para módulos testáveis, sem alterar a experiência atual até existir cobertura de testes e uma migração segura.
