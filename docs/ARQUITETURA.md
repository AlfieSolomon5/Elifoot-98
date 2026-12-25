# Arquitetura técnica

## Princípio central

O jogo deve ser local-first e o motor deve ser independente da interface. A interface apresenta estado e envia comandos; o domínio valida as regras; o motor calcula resultados; a persistência guarda snapshots e eventos.

## Camadas

1. **Interface (Next.js/React):** ecrãs, navegação, tabelas, formulários e acessibilidade.
2. **Aplicação:** casos de uso como iniciar carreira, escolher onze, avançar jornada, negociar transferência e terminar época.
3. **Domínio:** entidades e regras de clubes, jogadores, contratos, competições, finanças e carreira.
4. **Motor:** calendário, simulação de partidas, classificação, progressão e mercado.
5. **Persistência:** repositórios IndexedDB locais e adaptador Supabase opcional.

As camadas de domínio e motor não devem importar React, Next.js, APIs do browser ou SDKs de base de dados.

## Fluxo de uma jornada

1. O utilizador escolhe "Jogar próxima jornada".
2. O caso de uso valida a carreira e a convocatória.
3. O motor recebe estado, versão das regras e seed aleatória.
4. O motor devolve eventos, resultado e estado atualizado.
5. O domínio atualiza classificação, estatísticas, condição e finanças.
6. A persistência grava a nova versão da carreira.
7. A interface apresenta o relato e o resumo.

Guardar a seed, a versão do motor e os eventos permite reproduzir e depurar simulações.

## Modelo de estado

- Identificadores estáveis para carreira, época, competição, clube, jogador e partida.
- Datas e dinheiro em formatos normalizados; evitar números de vírgula flutuante para valores monetários.
- Atributos e regras validados na fronteira de entrada.
- Estado da carreira versionado para permitir futuras migrações.

## Aleatoriedade

Não usar chamadas aleatórias globais dentro das regras. Injetar um gerador pseudoaleatório com seed. Os testes usam seeds fixas; cada partida guarda a sua seed para reprodução.

## Persistência e sincronização

### Local
IndexedDB guarda carreiras, preferências e snapshots. A gravação deve ser transacional e tolerar encerramento inesperado.

### Nuvem
Supabase é opcional para autenticação e sincronização. A nuvem não deve ser requisito para jogar uma carreira local. Definir política de resolução de conflitos antes de ativar sincronização multi-dispositivo.

## Multiplataforma

- **Web:** aplicação Next.js responsiva e PWA.
- **Android/iOS:** Capacitor, validando armazenamento, navegação, teclado e ciclo de vida da aplicação.
- **Desktop:** avaliar Tauri após a PWA e o fluxo de build estarem estabilizados. A compatibilidade com SSR/rotas server-side deve ser verificada num protótipo técnico.

## Qualidade e segurança

- Testes unitários para cálculo de força, eventos, calendário, classificação, contratos e finanças.
- Testes de integração para iniciar/guardar/carregar carreira.
- Validar todo o input importado.
- Nunca confiar no cliente para operações multiplayer ou economia partilhada.
- Não colocar chaves secretas no bundle do navegador.
- Registar alterações de schema e migrações.

## Decisões registadas

| ID | Decisão | Estado |
|---|---|---|
| ADR-001 | Manter Next.js, React e TypeScript existentes | Aceite |
| ADR-002 | Motor de jogo em TypeScript puro, separado da UI | Aceite |
| ADR-003 | IndexedDB como persistência local principal | Proposto |
| ADR-004 | Supabase para conta/sincronização opcional | Proposto |
| ADR-005 | PWA primeiro; Capacitor e Tauri em fases seguintes | Proposto |
| ADR-006 | Simulação determinística com seed persistida | Aceite |
