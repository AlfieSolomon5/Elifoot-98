# Modelo de domínio inicial

Este documento define o vocabulário de domínio. Não representa ainda um schema SQL definitivo.

## Entidades principais

### Career
- id
- managerName
- selectedClubId
- currentSeasonId
- createdAt / updatedAt
- rulesVersion
- saveVersion

### Manager
- id
- name
- reputation
- careerHistory

### Country
- id
- name
- code
- generatedContent flag

### Club
- id
- countryId
- name
- shortName
- city
- stadiumId
- reputation
- finances
- currentCompetitionIds

### Player
- id
- clubId (opcional quando livre)
- name
- birthDate ou ageAtSeasonStart
- nationalityId
- primaryPosition
- secondaryPositions
- attributes
- potential
- condition
- morale
- injury
- suspension
- contractId

### PlayerAttributes
- goalkeeping
- defending
- tackling
- passing
- technique
- pace
- stamina
- shooting
- heading
- teamwork

Os atributos devem usar uma escala documentada e centralizada, por exemplo 1–100. O balanceamento final será determinado por testes de simulação.

### Contract
- id
- playerId
- clubId
- weeklyWage
- startSeasonId
- endSeasonId
- transferStatus

### Competition
- id
- name
- countryId
- type (league | cup)
- rules
- seasonId

### Season
- id
- competitionIds
- startDate
- endDate
- status

### Fixture / Match
- id
- competitionId
- seasonId
- round
- homeClubId
- awayClubId
- scheduledAt
- status
- homeGoals / awayGoals
- randomSeed
- engineVersion
- events

### Standing
- competitionId
- clubId
- played
- won
- drawn
- lost
- goalsFor
- goalsAgainst
- points

A classificação deve ser calculada a partir dos resultados confirmados ou atualizada através de uma operação transacional idempotente.

### Transfer
- id
- playerId
- fromClubId
- toClubId
- fee
- wage
- status
- proposedAt
- completedAt

### FinancialTransaction
- id
- clubId
- seasonId
- type
- amountInMinorUnits
- description
- createdAt

## Regras de integridade

- Um jogador só pode ter um contrato ativo de clube de cada vez.
- Uma partida concluída não pode ser simulada novamente por acidente.
- Cada resultado deve afetar a classificação exatamente uma vez.
- Um clube não pode gastar acima dos limites definidos sem uma regra explícita de crédito.
- Uma transferência só é concluída se jogador, clubes, contrato e saldo forem válidos.
- A idade deve avançar uma vez por época, não uma vez por jornada.
- A seed e a versão do motor devem ser guardadas em cada partida.

## Dados iniciais

A primeira liga de teste será inteiramente fictícia. Os nomes, clubes, jogadores e emblemas serão originais/gerados. A dimensão das ligas será configurável, evitando assumir uma estrutura fixa no motor.
