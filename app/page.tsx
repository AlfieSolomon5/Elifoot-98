"use client";

import { useEffect, useMemo, useState } from "react";

type Player = { id: string; name: string; position: string; rating: number; age: number; shirtNumber?: number; injuryUntil?: string | null; suspensionMatches?: number; yellowCards?: number; redCards?: number; wageCents?: string; contractUntil?: string | null };
type TacticPlayer = { id: string; name: string; position: string; rating: number; shirtNumber: number | null; injuryUntil: string | null; suspensionMatches: number };
type Club = {
  id: string; name: string; shortName: string; city: string | null; stadium: string | null;
  budgetCents: string; country: string; countryCode: string; division: number; stadiumCapacity: number; ticketPriceCents: string; attendanceAverage: number; players: Player[];
};
type Fixture = { id: string; round: number; status: string; homeGoals: number | null; awayGoals: number | null; homeName: string; awayName: string; homeClubId: string; awayClubId: string };
type MatchEvent = { minute:number; type:string; description:string; clubId:string };
type CupMatch = { id:string; round:number; status:string; homeGoals:number|null; awayGoals:number|null; homeName:string; awayName:string; winnerName:string|null };
type CupFixture = { id:string; round:number; status:string; homeGoals:number|null; awayGoals:number|null; homeName:string; awayName:string; competitionName:string };
type CupData = { country:string; seasonName:string; matches:CupMatch[]; winner:string|null };
type Standing = { clubId: string; name: string; played: number; wins: number; draws: number; losses: number; goalsFor: number; goalsAgainst: number; points: number };
type MarketPlayer = {
  id: string; playerName: string; position: string; overall: number; potential: number;
  marketValueCents: string; wageCents: string; transferListed: boolean;
  clubId: string; clubName: string; country: string; division: number;
};
type MarketOffer = { id:string; status:string; amountCents:string; playerName:string; sellingClub:string; buyingClub:string; offeredAt:string };
type Auction = { id:string; playerId:string; playerName:string; position:string; overall:number; startingBidCents:string; currentBidCents:string; roundsRemaining:number; sellerClub:string; highestBidder:string|null };
type Transfer = { id:string; seasonLabel:string; feeCents:string; transferredAt:string; playerName:string; position:string; overall:number; fromClub:string; toClub:string };
type FinanceTransaction = { id:string; round:number; type:string; amountCents:string; description:string; seasonName:string; playedAt:string };
type ClubLoan = { id:string; principalCents:string; outstandingCents:string; totalInterestCents:string; installmentCents:string; installmentsTotal:number; installmentsPaid:number; missedInstallments:number; interestRateBps:number; status:string; createdAt:string };
type LoanTransaction = { id:string; type:string; amountCents:string; description:string; round:number|null; seasonName:string|null; createdAt:string };
type FinanceData = { club:{name:string;balanceCents:string}; totals:{incomeCents:string;expenseCents:string;debtCents:string}; loans:ClubLoan[]; loanTransactions:LoanTransaction[]; transactions:FinanceTransaction[] };
type StadiumData = { stadium:{clubId:string;clubName:string;capacity:number;ticketPriceCents:string;attendanceAverage:number;budgetCents:string} };
const sections = ["Visão geral", "Plantel", "Táticas", "Calendário", "Classificação", "Taça", "Finanças", "Estádio", "Contratos", "Mercado", "Leilões", "Histórico"];
const positionNames: Record<string, string> = { GK: "Guarda-redes", DF: "Defesa", MF: "Médio", FW: "Avançado" };
const countries = [
  { code: "PT", name: "Portugal" }, { code: "ES", name: "Espanha" },
  { code: "IT", name: "Itália" }, { code: "EN", name: "Inglaterra" }, { code: "DE", name: "Alemanha" },
];
const money = (cents: string | number) =>
  (Number(cents || 0) / 100).toLocaleString("pt-PT", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });

export default function Home() {
  const [club, setClub] = useState("");
  const [countryCode, setCountryCode] = useState("PT");
  const [division, setDivision] = useState(4);
  const [section, setSection] = useState("Visão geral");
  const [clubData, setClubData] = useState<Club[]>([]);
  const [marketPlayers, setMarketPlayers] = useState<MarketPlayer[]>([]);
  const [marketOffers, setMarketOffers] = useState<MarketOffer[]>([]);
  const [auctions, setAuctions] = useState<Auction[]>([]);
  const [auctionMessage, setAuctionMessage] = useState("");
  const [auctionBusy, setAuctionBusy] = useState("");
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [transferMessage, setTransferMessage] = useState("");
  const [dataSource, setDataSource] = useState<"loading" | "database" | "demo">("loading");
  const [marketMessage, setMarketMessage] = useState("");
  const [marketBusy, setMarketBusy] = useState("");
  const [played, setPlayed] = useState(0);
  const [points, setPoints] = useState(0);
  const [cash, setCash] = useState(0);
  const [financeData, setFinanceData] = useState<FinanceData | null>(null);
  const [financeMessage, setFinanceMessage] = useState("");
  const [loanAmount, setLoanAmount] = useState("10000");
  const [loanInstallments, setLoanInstallments] = useState("8");
  const [loanBusy, setLoanBusy] = useState(false);
  const [stadiumData, setStadiumData] = useState<StadiumData | null>(null);
  const [stadiumPrice, setStadiumPrice] = useState("5");
  const [stadiumMessage, setStadiumMessage] = useState("");
  const [stadiumBusy, setStadiumBusy] = useState(false);
  const [contractPlayerId, setContractPlayerId] = useState("");
  const [contractWage, setContractWage] = useState("");
  const [contractYears, setContractYears] = useState("2");
  const [contractMessage, setContractMessage] = useState("");
  const [contractBusy, setContractBusy] = useState(false);
  const [lastResult, setLastResult] = useState("Ainda não disputaste qualquer jogo.");
  const [fixtures, setFixtures] = useState<Fixture[]>([]);
  const [cupFixtures, setCupFixtures] = useState<CupFixture[]>([]);
  const [standings, setStandings] = useState<Standing[]>([]);
  const [matchBusy, setMatchBusy] = useState(false);
  const [matchEvents, setMatchEvents] = useState<MatchEvent[]>([]);
  const [tacticPlayers, setTacticPlayers] = useState<TacticPlayer[]>([]);
  const [startingPlayerIds, setStartingPlayerIds] = useState<string[]>([]);
  const [substitutePlayerIds, setSubstitutePlayerIds] = useState<string[]>([]);
  const [formation, setFormation] = useState("4-4-2");
  const [strategy, setStrategy] = useState("balanced");
  const [tacticsMessage, setTacticsMessage] = useState("");
  const [tacticsBusy, setTacticsBusy] = useState(false);
  const [cupData, setCupData] = useState<CupData | null>(null);
  const [cupBusy, setCupBusy] = useState(false);
  const [cupMessage, setCupMessage] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([fetch("/api/clubs"), fetch("/api/market")])
      .then(async ([clubsResponse, marketResponse]) => {
        if (!clubsResponse.ok || !marketResponse.ok) throw new Error("API indisponível");
        return Promise.all([clubsResponse.json(), marketResponse.json()]);
      })
      .then(([clubs, market]) => {
        if (!active) return;
        const loadedClubs: Club[] = clubs.clubs ?? [];
        setClubData(loadedClubs);
        setMarketPlayers(market.players ?? []);
        const startingClub = loadedClubs.find((item) => item.countryCode === "PT" && item.division === 4);
        if (startingClub) setClub(startingClub.name);
        setDataSource("database");
      })
      .catch(() => { if (active) setDataSource("demo"); });
    return () => { active = false; };
  }, []);

  const availableClubs = useMemo(
    () => clubData.filter((item) => item.countryCode === countryCode && item.division === division),
    [clubData, countryCode, division]
  );
  const selectedClub = clubData.find((item) => item.name === club) ?? availableClubs[0];
  const players = selectedClub?.players ?? [];
  const visibleMarketPlayers = marketPlayers.filter((player) => player.clubId !== selectedClub?.id);

  useEffect(() => {
    if (availableClubs.length && !availableClubs.some((item) => item.name === club)) {
      setClub(availableClubs[0].name);
    }
  }, [availableClubs, club]);

  useEffect(() => {
    if (selectedClub) setCash(Number(selectedClub.budgetCents) / 100);
  }, [selectedClub?.id, selectedClub?.budgetCents]);

  useEffect(() => {
    if (section !== "Finanças" || !selectedClub?.id) return;
    let active = true;
    setFinanceMessage("");
    fetch(`/api/finances?clubId=${selectedClub.id}`)
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || "Não foi possível carregar as finanças.");
        return data as FinanceData;
      })
      .then((data) => { if (active) setFinanceData(data); })
      .catch((error) => { if (active) setFinanceMessage(error instanceof Error ? error.message : "Erro nas finanças."); });
    return () => { active = false; };
  }, [section, selectedClub?.id, played]);

  useEffect(() => {
    if (section !== "Estádio" || !selectedClub?.id) return;
    let active = true;
    setStadiumMessage("");
    fetch(`/api/stadium?clubId=${selectedClub.id}`)
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || "Não foi possível carregar o estádio.");
        return data as StadiumData;
      })
      .then((data) => {
        if (!active) return;
        setStadiumData(data);
        setStadiumPrice((Number(data.stadium.ticketPriceCents) / 100).toFixed(2));
      })
      .catch((error) => { if (active) setStadiumMessage(error instanceof Error ? error.message : "Erro no estádio."); });
    return () => { active = false; };
  }, [section, selectedClub?.id]);

  async function requestLoan() {
    if (!selectedClub || loanBusy) return;
    const amountCents = Math.round(Number(loanAmount.replace(",", ".")) * 100);
    setLoanBusy(true);
    setFinanceMessage("");
    try {
      const response = await fetch("/api/loans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clubId: selectedClub.id, amountCents, installments: Number(loanInstallments) }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Não foi possível pedir o empréstimo.");
      setFinanceMessage(data.message);
      const [financeResponse, clubsResponse] = await Promise.all([
        fetch(`/api/finances?clubId=${selectedClub.id}`), fetch("/api/clubs")
      ]);
      if (financeResponse.ok) setFinanceData(await financeResponse.json());
      if (clubsResponse.ok) {
        const clubs = await clubsResponse.json();
        setClubData(clubs.clubs ?? []);
      }
    } catch (error) {
      setFinanceMessage(error instanceof Error ? error.message : "Erro ao pedir empréstimo.");
    } finally {
      setLoanBusy(false);
    }
  }

  async function updateStadium(action: "ticket-price" | "expand") {
    if (!selectedClub) return;
    setStadiumBusy(true);
    setStadiumMessage("");
    try {
      const body = action === "ticket-price"
        ? { clubId: selectedClub.id, action, ticketPriceCents: Math.round(Number(stadiumPrice.replace(",", ".")) * 100) }
        : { clubId: selectedClub.id, action };
      const response = await fetch("/api/stadium", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Não foi possível atualizar o estádio.");
      setStadiumMessage(data.message);
      const [stadiumResponse, clubsResponse] = await Promise.all([fetch(`/api/stadium?clubId=${selectedClub.id}`), fetch("/api/clubs")]);
      if (stadiumResponse.ok) setStadiumData(await stadiumResponse.json());
      if (clubsResponse.ok) { const clubs = await clubsResponse.json(); setClubData(clubs.clubs ?? []); }
    } catch (error) {
      setStadiumMessage(error instanceof Error ? error.message : "Erro ao atualizar o estádio.");
    } finally { setStadiumBusy(false); }
  }

  async function refreshLeague(clubId: string) {
    const response = await fetch(`/api/matches?clubId=${clubId}`);
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || "Não foi possível carregar o campeonato.");
    setFixtures(data.fixtures ?? []);
    setCupFixtures(data.cupFixtures ?? []);
    setStandings(data.standings ?? []);
    setMatchEvents(data.latestMatchEvents ?? []);
    const playedMatches = (data.fixtures ?? []).filter((match: Fixture) => match.status === "played");
    setPlayed(playedMatches.length);
    const ownStanding = (data.standings ?? []).find((item: Standing) => item.clubId === clubId);
    setPoints(ownStanding?.points ?? 0);
    const latest = playedMatches[playedMatches.length - 1];
    if (latest) setLastResult(`${latest.homeName}  ${latest.homeGoals} - ${latest.awayGoals}  ${latest.awayName}`);
  }

  useEffect(() => {
    if (!selectedClub?.id) return;
    refreshLeague(selectedClub.id).catch((error) => setLastResult(error.message));
  }, [selectedClub?.id]);

  useEffect(() => {
    if (!selectedClub?.id) return;
    let active = true;
    fetch(`/api/tactics?clubId=${selectedClub.id}`)
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || "Erro ao carregar táticas.");
        return data;
      })
      .then((data) => {
        if (!active) return;
        const roster: TacticPlayer[] = data.players ?? [];
        setTacticPlayers(roster);
        setFormation(data.tactics?.formation ?? "4-4-2");
        setStrategy(data.tactics?.strategy ?? "balanced");
        const saved: string[] = data.tactics?.startingPlayerIds ?? [];
        const eligible = roster.filter((p) => (!p.injuryUntil || new Date(p.injuryUntil) < new Date(new Date().toDateString())) && (p.suspensionMatches ?? 0) === 0);
        const ranked = [...eligible].sort((a, b) => b.rating - a.rating);
        const savedEligible = saved.filter((id) => eligible.some((player) => player.id === id));
        const preferred = [
          ...ranked.filter((p) => p.position === "GK").slice(0, 1),
          ...ranked.filter((p) => p.position === "DF").slice(0, 4),
          ...ranked.filter((p) => p.position === "MF").slice(0, 4),
          ...ranked.filter((p) => p.position === "FW").slice(0, 2),
        ];
        const balancedIds = [...preferred, ...ranked.filter((p) => !preferred.some((chosen) => chosen.id === p.id))]
          .slice(0, 11).map((p) => p.id);
        const initial = savedEligible.length === 11 ? savedEligible : balancedIds;
        setStartingPlayerIds(initial);
        const savedSubs: string[] = data.tactics?.substitutePlayerIds ?? [];
        setSubstitutePlayerIds(savedSubs.filter((id) => eligible.some((player) => player.id === id) && !initial.includes(id)).slice(0, 5).length ? savedSubs.filter((id) => eligible.some((player) => player.id === id) && !initial.includes(id)).slice(0, 5) : ranked.filter((p) => !initial.includes(p.id)).slice(0, 5).map((p) => p.id));
      })
      .catch((error) => { if (active) setTacticsMessage(error.message); });
    return () => { active = false; };
  }, [selectedClub?.id]);

  function toggleStartingPlayer(playerId: string) {
    setStartingPlayerIds((current) => current.includes(playerId)
      ? current.filter((id) => id !== playerId)
      : current.length < 11 ? [...current, playerId] : current);
  }

  function toggleSubstitute(playerId: string) {
    setSubstitutePlayerIds((current) => current.includes(playerId) ? current.filter((id) => id !== playerId) : current.length < 5 && !startingPlayerIds.includes(playerId) ? [...current, playerId] : current);
  }

  async function saveTactics() {
    if (!selectedClub || startingPlayerIds.length !== 11) {
      setTacticsMessage("Tens de escolher exatamente 11 jogadores.");
      return;
    }
    setTacticsBusy(true);
    setTacticsMessage("");
    try {
      const response = await fetch("/api/tactics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clubId: selectedClub.id, formation, strategy, startingPlayerIds, substitutePlayerIds }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Não foi possível guardar.");
      setTacticsMessage(data.message);
    } catch (error) {
      setTacticsMessage(error instanceof Error ? error.message : "Erro ao guardar táticas.");
    } finally {
      setTacticsBusy(false);
    }
  }

  async function playMatch() {
    if (!selectedClub || matchBusy) return;
    setMatchBusy(true);
    try {
      const response = await fetch("/api/matches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clubId: selectedClub.id }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Não foi possível simular o jogo.");
      if (result.match) {
        setLastResult(`${result.match.homeName}  ${result.match.homeGoals} - ${result.match.awayGoals}  ${result.match.awayName}`);
        setMatchEvents(result.match.events ?? []);
      } else {
        setLastResult(result.message);
      }
      await refreshLeague(selectedClub.id);
      if (result.match) {
        await fetch("/api/auctions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "advance", countryCode: selectedClub.countryCode, clubId: selectedClub.id }) });
        const aiMarketResponse = await fetch("/api/transfers", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "advance-ai", countryCode: selectedClub.countryCode, clubId: selectedClub.id }) });
        const aiMarketData = await aiMarketResponse.json();
        const aiContractsResponse = await fetch("/api/contracts/advance-ai", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ countryCode: selectedClub.countryCode, clubId: selectedClub.id }) });
        const aiContractsData = await aiContractsResponse.json();
        if (aiContractsData.renewed) setContractMessage(aiContractsData.message);
        if (aiMarketData.transferred) setTransferMessage(aiMarketData.message);
        if (section === "Histórico") await refreshTransfers();
        const clubsResponse = await fetch("/api/clubs");
        if (clubsResponse.ok) { const clubsData = await clubsResponse.json(); setClubData(clubsData.clubs ?? []); }
        if (section === "Leilões") await refreshAuctions();
      }
    } catch (error) {
      setLastResult(error instanceof Error ? error.message : "Erro no motor de jogo.");
    } finally {
      setMatchBusy(false);
    }
  }

  async function refreshCup() {
    if (!selectedClub) return;
    const response = await fetch(`/api/cup?countryCode=${selectedClub.countryCode}`);
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || "Não foi possível carregar a taça.");
    setCupData(data);
  }

  useEffect(() => {
    if (section !== "Taça" || !selectedClub) return;
    refreshCup().catch((error) => setCupMessage(error.message));
  }, [section, selectedClub?.countryCode]);

  async function playCupRound() {
    if (!selectedClub || cupBusy) return;
    setCupBusy(true);
    setCupMessage("");
    try {
      const response = await fetch("/api/cup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ countryCode: selectedClub.countryCode }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Não foi possível disputar a eliminatória.");
      setCupData(data);
      if (data.results?.length) {
        setCupMessage(data.results.map((match: { homeName:string; awayName:string; homeGoals:number; awayGoals:number }) =>
          `${match.homeName} ${match.homeGoals}-${match.awayGoals} ${match.awayName}`).join(" · "));
      } else setCupMessage(data.message || "Taça atualizada.");
    } catch (error) {
      setCupMessage(error instanceof Error ? error.message : "Erro na taça.");
    } finally {
      setCupBusy(false);
    }
  }

  async function refreshMarket(clubId: string) {
    const response = await fetch(`/api/market?clubId=${clubId}`);
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || "Não foi possível atualizar o mercado.");
    setMarketPlayers(data.players ?? []);
    setMarketOffers(data.offers ?? []);
  }

  useEffect(() => {
    if (section !== "Mercado" || !selectedClub?.id) return;
    refreshMarket(selectedClub.id).catch((error) => setMarketMessage(error.message));
  }, [section, selectedClub?.id]);

  async function makeOffer(player: MarketPlayer) {
    if (!selectedClub) return;
    setMarketBusy(player.id);
    setMarketMessage("");
    try {
      const response = await fetch("/api/market", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          playerId: player.id,
          buyingClubId: selectedClub.id,
          offerAmountCents: Number(player.marketValueCents),
          wageOfferCents: Number(player.wageCents),
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Não foi possível enviar a proposta.");
      setMarketMessage(result.message || "Proposta processada.");
      await refreshMarket(selectedClub.id);
      const clubsResponse = await fetch("/api/clubs");
      if (clubsResponse.ok) {
        const clubsData = await clubsResponse.json();
        setClubData(clubsData.clubs ?? []);
      }
    } catch (error) {
      setMarketMessage(error instanceof Error ? error.message : "Erro ao enviar proposta.");
    } finally {
      setMarketBusy("");
    }
  }

  async function renewContract() {
    if (!selectedClub || !contractPlayerId) return;
    const wageCents = Math.round(Number(contractWage.replace(",", ".")) * 100);
    if (!Number.isSafeInteger(wageCents) || wageCents <= 0) { setContractMessage("Indica um salário válido em euros."); return; }
    setContractBusy(true); setContractMessage("");
    try {
      const response = await fetch("/api/contracts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ playerId: contractPlayerId, clubId: selectedClub.id, wageCents, years: Number(contractYears) }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Não foi possível renovar.");
      setContractMessage(data.message);
      const clubsResponse = await fetch("/api/clubs");
      if (clubsResponse.ok) { const clubsData = await clubsResponse.json(); setClubData(clubsData.clubs ?? []); }
    } catch (error) { setContractMessage(error instanceof Error ? error.message : "Erro ao renovar contrato."); }
    finally { setContractBusy(false); }
  }
  async function refreshTransfers() {
    if (!selectedClub) return;
    const response = await fetch(`/api/transfers?countryCode=${selectedClub.countryCode}`);
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || "Não foi possível carregar o histórico.");
    setTransfers(data.transfers ?? []);
  }

  useEffect(() => {
    if (section !== "Histórico" || !selectedClub) return;
    refreshTransfers().catch((error) => setTransferMessage(error.message));
  }, [section, selectedClub?.countryCode]);

  async function refreshAuctions() {
    if (!selectedClub) return;
    const response = await fetch(`/api/auctions?countryCode=${selectedClub.countryCode}`);
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || "Não foi possível carregar os leilões.");
    setAuctions(data.auctions ?? []);
  }

  useEffect(() => {
    if (section !== "Leilões" || !selectedClub) return;
    refreshAuctions().catch((error) => setAuctionMessage(error.message));
  }, [section, selectedClub?.countryCode]);

  async function bidOnAuction(auction: Auction) {
    if (!selectedClub) return;
    const base = Number(auction.currentBidCents || auction.startingBidCents);
    const bidCents = Math.ceil(base * 1.05);
    setAuctionBusy(auction.id);
    setAuctionMessage("");
    try {
      const response = await fetch("/api/auctions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "bid", auctionId: auction.id, clubId: selectedClub.id, bidCents }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Não foi possível licitar.");
      setAuctionMessage(data.message);
      await refreshAuctions();
      const clubsResponse = await fetch("/api/clubs");
      if (clubsResponse.ok) {
        const clubsData = await clubsResponse.json();
        setClubData(clubsData.clubs ?? []);
      }
    } catch (error) {
      setAuctionMessage(error instanceof Error ? error.message : "Erro ao licitar.");
    } finally {
      setAuctionBusy("");
    }
  }

  return (
    <main className="desktop">
      <div className="window">
        <header className="titlebar">
          <div className="title-left"><span className="app-icon">M</span><span>MISTER 26 — GESTÃO DO CLUBE</span></div>
          <div className="window-controls"><span>_</span><span>□</span><span>×</span></div>
        </header>
        <div className="menubar"><span>Ficheiro</span><span>Clube</span><span>Competições</span><span>Mercado</span><span>Ajuda</span></div>
        <div className="masthead">
          <div><div className="wordmark">MISTER <b>26</b></div><div className="tagline">O TEU CLUBE. A TUA HISTÓRIA.</div></div>
          <div className="season-box"><small>ÉPOCA EM CURSO</small><strong>1998 / 99</strong><small>{selectedClub?.country.toUpperCase() ?? "PORTUGAL"} · {selectedClub?.division ?? 3}.ª DIVISÃO</small></div>
        </div>
        <nav className="tabs" aria-label="Secções do jogo">
          {sections.map((item) => <button key={item} className={section === item ? "tab active" : "tab"} onClick={() => setSection(item)}>{item}</button>)}
        </nav>
        <div className="workspace">
          <aside className="sidebar">
            <div className="side-heading">O MEU CLUBE</div>
            <label htmlFor="country">PAÍS</label>
            <select id="country" value={countryCode} onChange={(e) => setCountryCode(e.target.value)}>
              {countries.map((item) => <option key={item.code} value={item.code}>{item.name}</option>)}
            </select>
            <label htmlFor="division">DIVISÃO</label>
            <select id="division" value={division} onChange={(e) => setDivision(Number(e.target.value))}>
              <option value={1}>1.ª Divisão</option><option value={2}>2.ª Divisão</option><option value={3}>3.ª Divisão</option><option value={4}>4.ª Divisão</option>
            </select>
            <label htmlFor="club">CLUBE</label>
            <select id="club" value={selectedClub?.name ?? ""} onChange={(e) => setClub(e.target.value)}>
              {availableClubs.map((item) => <option key={item.id} value={item.name}>{item.name}</option>)}
            </select>
            <div className="club-crest">{(selectedClub?.name ?? "M").slice(0, 1)}</div>
            <strong className="side-club-name">{(selectedClub?.name ?? "A CARREGAR").toUpperCase()}</strong>
            <div className="side-rule" />
            <div className="side-data"><span>JOGOS</span><b>{played}</b></div>
            <div className="side-data"><span>PONTOS</span><b>{points}</b></div>
            <div className="side-data"><span>CAIXA</span><b>{(cash / 1000000).toFixed(2)} M€</b></div>
            <div className="side-note">DADOS: <b>{dataSource === "database" ? "NEON" : dataSource === "loading" ? "A CARREGAR" : "SEM LIGAÇÃO"}</b></div>
          </aside>
          <section className="main-panel">
            <div className="panel-caption"><span>{section.toUpperCase()}</span><span>ÉPOCA 1998/99</span></div>
            {section === "Visão geral" && <>
              <div className="welcome-strip"><div><small>BEM-VINDO, TREINADOR</small><h1>{selectedClub?.name ?? "Mister 26"}</h1><p>A tua carreira começa na terceira divisão.</p></div><div className="manager-badge">TREINADOR<br/><b>PRINCIPAL</b></div></div>
              <div className="two-columns">
                <div className="inset">
                  <h2>ÚLTIMO RESULTADO</h2><div className="scoreboard">{lastResult}</div>
                  <h2>CRONOLOGIA DO ÚLTIMO JOGO</h2><div className="news-box">{matchEvents.length ? matchEvents.map((event, index) => <p key={`${event.minute}-${event.type}-${index}`}><b>{String(event.minute).padStart(2,"0")}'</b> — {event.description}</p>) : <p>A cronologia aparecerá depois de disputares uma partida.</p>}</div>
                  <h2>PRÓXIMO JOGO</h2><div className="fixture"><span>{selectedClub?.name ?? "O teu clube"}</span><b>VS</b><span>ADVERSÁRIO</span></div>
                  <button className="action-button" onClick={playMatch} disabled={!selectedClub || matchBusy}>{matchBusy ? "A SIMULAR..." : "▶  DISPUTAR JOGO"}</button>
                  <p className="demo-warning">Motor de jogo ativo: resultados e classificação gravados na Neon.</p>
                </div>
                <div className="inset">
                  <h2>RESUMO DA ÉPOCA</h2>
                  <div className="summary-row"><span>Jogos disputados</span><b>{played}</b></div>
                  <div className="summary-row"><span>Pontos conquistados</span><b>{points}</b></div>
                  <div className="summary-row"><span>Jogadores no plantel</span><b>{players.length}</b></div>
                  <div className="summary-row"><span>Próxima jornada</span><b>{fixtures.find((item) => item.status === "scheduled")?.round ?? "Fim"}</b></div>
                  <div className="summary-row"><span>Orçamento disponível</span><b>{(cash / 1000000).toFixed(2)} M€</b></div>
                  <div className="news-box"><b>NOTÍCIA DO CLUBE</b><p>O treinador prepara a equipa para uma nova jornada.</p></div>
                </div>
              </div>
            </>}
            {section === "Plantel" && <div className="inset table-inset"><h2>PLANTEL PRINCIPAL — {players.length} JOGADORES</h2><p>Sem fadiga: apenas lesões e castigos afetam a disponibilidade.</p><table><thead><tr><th>JOGADOR</th><th>POSIÇÃO</th><th>IDADE</th><th>QUAL.</th><th>ESTADO</th></tr></thead><tbody>{players.map((player) => { const injured = !!player.injuryUntil && new Date(player.injuryUntil) >= new Date(new Date().toDateString()); const status = injured ? `LESIONADO (${new Date(player.injuryUntil!).toLocaleDateString("pt-PT")})` : (player.suspensionMatches ?? 0) > 0 ? `CASTIGADO (${player.suspensionMatches} J)` : "DISPONÍVEL"; return <tr key={player.id}><td><b>{player.name}</b></td><td>{positionNames[player.position] ?? player.position}</td><td>{player.age}</td><td className="rating-cell">{player.rating}</td><td>{status}{(player.yellowCards ?? 0) > 0 ? ` · ${player.yellowCards} A` : ""}{(player.redCards ?? 0) > 0 ? ` · ${player.redCards} V` : ""}</td></tr>; })}</tbody></table></div>}
            {section === "Táticas" && <div className="inset table-inset">
              <h2>QUADRO TÁTICO — ONZE INICIAL</h2>
              <p>Onze inicial: <b>{startingPlayerIds.length}/11</b> · Suplentes: <b>{substitutePlayerIds.length}/5</b>. Lesionados ou castigados não podem ser escolhidos.</p>
              <div className="summary-row"><label htmlFor="formation">FORMAÇÃO</label><select id="formation" value={formation} onChange={(e) => setFormation(e.target.value)}><option>4-4-2</option><option>4-3-3</option><option>3-5-2</option><option>4-2-3-1</option><option>5-3-2</option></select></div>
              <div className="summary-row"><label htmlFor="strategy">ESTRATÉGIA</label><select id="strategy" value={strategy} onChange={(e) => setStrategy(e.target.value)}><option value="balanced">Equilibrada</option><option value="attacking">Ofensiva</option><option value="defensive">Defensiva</option><option value="counter">Contra-ataque</option></select></div>
              {tacticsMessage && <div className="news-box"><p>{tacticsMessage}</p></div>}
              <table><thead><tr><th>ONZE</th><th>SUPL.</th><th>JOGADOR</th><th>POS.</th><th>QUAL.</th><th>ESTADO</th></tr></thead><tbody>{tacticPlayers.map((player) => { const injured = !!player.injuryUntil && new Date(player.injuryUntil) >= new Date(new Date().toDateString()); const unavailable = injured || (player.suspensionMatches ?? 0) > 0; return <tr key={player.id}><td><input aria-label="Titular" type="checkbox" checked={startingPlayerIds.includes(player.id)} disabled={unavailable || (!startingPlayerIds.includes(player.id) && startingPlayerIds.length >= 11) || substitutePlayerIds.includes(player.id)} onChange={() => toggleStartingPlayer(player.id)} /></td><td><input aria-label="Suplente" type="checkbox" checked={substitutePlayerIds.includes(player.id)} disabled={unavailable || (!substitutePlayerIds.includes(player.id) && substitutePlayerIds.length >= 5) || startingPlayerIds.includes(player.id)} onChange={() => toggleSubstitute(player.id)} /></td><td><b>{player.name}</b></td><td>{positionNames[player.position] ?? player.position}</td><td>{player.rating}</td><td>{injured ? "LESIONADO" : (player.suspensionMatches ?? 0) > 0 ? `CASTIGADO (${player.suspensionMatches})` : "DISPONÍVEL"}</td></tr>; })}</tbody></table>
              <button className="action-button" onClick={saveTactics} disabled={tacticsBusy || startingPlayerIds.length !== 11}>{tacticsBusy ? "A GUARDAR..." : "GUARDAR TÁTICAS E ONZE"}</button>
              <p className="demo-warning">A formação e a estratégia influenciam o motor de jogo. Os titulares definem a força inicial; até cinco suplentes ficam registados para a gestão do jogo. Não existe fadiga.</p>
            </div>}
            {section === "Calendário" && <div className="inset table-inset"><h2>CALENDÁRIO DE JOGOS</h2>{lastResult && <div className="news-box"><p>{lastResult}</p></div>}<h3>CAMPEONATO</h3><table><thead><tr><th>JORN.</th><th>JOGO</th><th>RESULTADO</th><th>ESTADO</th></tr></thead><tbody>{fixtures.map((item) => <tr key={item.id}><td>{item.round}</td><td>{item.homeName} — {item.awayName}</td><td>{item.status === "played" ? `${item.homeGoals} - ${item.awayGoals}` : "—"}</td><td>{item.status === "played" ? "JOGADO" : "POR DISPUTAR"}</td></tr>)}</tbody></table><h3>TAÇA NACIONAL</h3><table><thead><tr><th>FASE</th><th>JOGO</th><th>RESULTADO</th><th>ESTADO</th></tr></thead><tbody>{cupFixtures.length ? cupFixtures.map((item) => <tr key={item.id}><td>{["","32 clubes","Oitavos","Quartos","Meias-finais","Final"][item.round] ?? item.round}</td><td>{item.homeName} — {item.awayName}</td><td>{item.status === "played" ? `${item.homeGoals} - ${item.awayGoals}` : "—"}</td><td>{item.status === "played" ? "JOGADO" : "POR DISPUTAR"}</td></tr>) : <tr><td colSpan={4}>A taça nacional ainda não tem jogos associados ao teu clube.</td></tr>}</tbody></table><button className="action-button" onClick={playMatch} disabled={matchBusy}>{matchBusy ? "A SIMULAR..." : "▶  SIMULAR PRÓXIMO JOGO DO CAMPEONATO"}</button></div>}
            {section === "Classificação" && <div className="inset table-inset"><h2>CLASSIFICAÇÃO — {selectedClub?.country.toUpperCase()} · {division}.ª DIVISÃO</h2><table><thead><tr><th>#</th><th>CLUBE</th><th>J</th><th>P</th></tr></thead><tbody>{standings.map((item, i) => <tr key={item.clubId}><td>{i + 1}</td><td><b>{item.name}</b></td><td>{item.played}</td><td>{item.points}</td></tr>)}</tbody></table></div>}
            {section === "Taça" && <div className="inset table-inset">
              <h2>{selectedClub ? `TAÇA DE ${selectedClub.country.toUpperCase()}` : "TAÇA NACIONAL"}</h2>
              <p>Competição eliminatória nacional: 32 clubes, cinco rondas, jogo único e final.</p>
              {cupMessage && <div className="news-box"><p>{cupMessage}</p></div>}
              {cupData?.winner && <div className="welcome-strip"><div><small>VENCEDOR DA TAÇA</small><h1>{cupData.winner}</h1></div></div>}
              <div className="summary-row"><span>Época</span><b>{cupData?.seasonName ?? "A carregar..."}</b></div>
              {[1,2,3,4,5].map((round) => {
                const roundNames: Record<number,string> = {1:"1.ª eliminatória (32 clubes)",2:"Oitavos-de-final",3:"Quartos-de-final",4:"Meias-finais",5:"Final"};
                const games = cupData?.matches.filter((match) => match.round === round) ?? [];
                return <div key={round} className="cup-round">
                  <h2>{roundNames[round]}</h2>
                  {games.length ? <table><thead><tr><th>JOGO</th><th>RESULTADO</th><th>VENCEDOR</th></tr></thead><tbody>
                    {games.map((match) => <tr key={match.id}><td>{match.homeName} — {match.awayName}</td><td>{match.status === "played" ? `${match.homeGoals} - ${match.awayGoals}` : "—"}</td><td>{match.winnerName ?? (match.status === "played" ? "Apurado" : "Por disputar")}</td></tr>)}
                  </tbody></table> : <p className="demo-warning">Esta eliminatória ainda não foi sorteada.</p>}
                </div>;
              })}
              <button className="action-button" onClick={playCupRound} disabled={cupBusy || !!cupData?.winner}>
                {cupBusy ? "A DISPUTAR..." : cupData?.winner ? "TAÇA CONCLUÍDA" : "▶  DISPUTAR PRÓXIMA ELIMINATÓRIA"}
              </button>
              <p className="demo-warning">Todos os 32 clubes do país participam. Os jogos de cada ronda são simulados em simultâneo; em caso de empate, há prolongamento representado no resultado final.</p>
            </div>}
            {section === "Estádio" && <div className="inset table-inset">
              <h2>ESTÁDIO DO CLUBE</h2>
              {stadiumMessage && <div className="news-box"><p>{stadiumMessage}</p></div>}
              <div className="finance-total">{(stadiumData?.stadium.capacity ?? selectedClub?.stadiumCapacity ?? 0).toLocaleString("pt-PT")} LUGARES</div>
              <div className="summary-row"><span>Nome do estádio</span><b>{selectedClub?.stadium ?? "Estádio Municipal"}</b></div>
              <div className="summary-row"><span>Capacidade</span><b>{(stadiumData?.stadium.capacity ?? selectedClub?.stadiumCapacity ?? 0).toLocaleString("pt-PT")} lugares</b></div>
              <div className="summary-row"><span>Assistência média</span><b>{(stadiumData?.stadium.attendanceAverage ?? selectedClub?.attendanceAverage ?? 0).toLocaleString("pt-PT")} espectadores</b></div>
              <div className="summary-row"><span>Preço atual do bilhete</span><b>{money(stadiumData?.stadium.ticketPriceCents ?? selectedClub?.ticketPriceCents ?? 0)}</b></div>
              <div className="summary-row"><span>Orçamento disponível</span><b>{money(stadiumData?.stadium.budgetCents ?? selectedClub?.budgetCents ?? 0)}</b></div>
              <h2>PREÇO DOS BILHETES</h2>
              <div className="summary-row"><label htmlFor="stadium-price">NOVO PREÇO (€)</label><input id="stadium-price" type="number" min="1" max="100" step="0.5" value={stadiumPrice} onChange={(e) => setStadiumPrice(e.target.value)} /></div>
              <button className="action-button" disabled={stadiumBusy} onClick={() => updateStadium("ticket-price")}>{stadiumBusy ? "A GUARDAR..." : "ATUALIZAR PREÇO"}</button>
              <h2>EXPANSÃO DO ESTÁDIO</h2>
              <p>Constrói mais 1 000 lugares por 25 000 €. O custo é retirado imediatamente do orçamento do clube.</p>
              <button className="action-button" disabled={stadiumBusy || (stadiumData?.stadium.capacity ?? selectedClub?.stadiumCapacity ?? 0) >= 100000} onClick={() => updateStadium("expand")}>{stadiumBusy ? "A PROCESSAR..." : "EXPANDIR +1 000 LUGARES · 25 000 €"}</button>
              <p className="demo-warning">A assistência varia em torno da média do estádio e nunca ultrapassa a capacidade. A bilheteira é calculada com o preço definido e registada no final de cada jogo em casa.</p>
            </div>}
            {section === "Finanças" && <div className="inset table-inset">
              <h2>TESOURARIA DO CLUBE</h2>
              <div className="finance-total">{money(financeData?.club.balanceCents ?? selectedClub?.budgetCents ?? 0)}</div>
              {financeMessage && <div className="news-box"><p>{financeMessage}</p></div>}
              <div className="summary-row"><span>Saldo disponível</span><b>{money(financeData?.club.balanceCents ?? selectedClub?.budgetCents ?? 0)}</b></div>
              <div className="summary-row"><span>Receitas de bilheteira</span><b>{money(financeData?.totals.incomeCents ?? 0)}</b></div>
              <div className="summary-row"><span>Despesas de jornada e deslocações</span><b>{money(financeData?.totals.expenseCents ?? 0)}</b></div>
              <div className="summary-row"><span>Orçamento para transferências</span><b>{money(selectedClub?.budgetCents ?? 0)}</b></div>
              <h2>MASSA SALARIAL</h2>
              <div className="summary-row"><span>Soma dos salários registados</span><b>{money(players.reduce((total, player) => total + Number(player.wageCents ?? 0), 0))}</b></div>
              <div className="summary-row"><span>Jogadores com contrato a terminar nesta época</span><b>{players.filter((player) => player.contractUntil && new Date(player.contractUntil + "T00:00:00") <= new Date("1999-06-30T23:59:59")).length}</b></div>
              <p className="demo-warning">A bilheteira é calculada por divisão, com assistência e preço médio estimados. As despesas de organização e deslocação são lançadas uma única vez por jogo. Os salários continuam sem débito até definirmos a sua periodicidade.</p>
              <h2>EMPRÉSTIMOS BANCÁRIOS</h2>
              <div className="summary-row"><span>Dívida total por liquidar</span><b>{money(financeData?.totals.debtCents ?? 0)}</b></div>
              {financeData?.loans.filter((loan) => loan.status !== "paid").map((loan) => (
                <div className="loan-summary" key={loan.id}>
                  <div className="summary-row"><span>Capital recebido</span><b>{money(loan.principalCents)}</b></div>
                  <div className="summary-row"><span>Em dívida</span><b>{money(loan.outstandingCents)}</b></div>
                  <div className="summary-row"><span>Juros totais (8%)</span><b>{money(loan.totalInterestCents)}</b></div>
                  <div className="summary-row"><span>Prestação</span><b>{money(loan.installmentCents)} · {loan.installmentsPaid}/{loan.installmentsTotal} pagas</b></div>
                  <div className="summary-row"><span>Situação</span><b>{loan.status === "overdue" ? "PRESTAÇÃO EM ATRASO" : loan.missedInstallments > 0 ? `ATIVO · ${loan.missedInstallments} ATRASO(S) REGISTADO(S)` : "ATIVO"}</b></div>
                </div>
              ))}
              {(!financeData?.loans.length) && <p className="demo-warning">O clube não tem empréstimos bancários.</p>}
              <h3>PEDIR EMPRÉSTIMO</h3>
              <div className="summary-row"><label htmlFor="loan-amount">MONTANTE (€)</label><input id="loan-amount" type="number" min="1000" max="100000" step="1000" value={loanAmount} onChange={(e) => setLoanAmount(e.target.value)} /></div>
              <div className="summary-row"><label htmlFor="loan-installments">PRESTAÇÕES</label><select id="loan-installments" value={loanInstallments} onChange={(e) => setLoanInstallments(e.target.value)}><option value="4">4 jornadas</option><option value="8">8 jornadas</option><option value="12">12 jornadas</option></select></div>
              <div className="summary-row"><span>Juros fixos totais</span><b>8%</b></div>
              <div className="summary-row"><span>Prestação estimada</span><b>{money(Math.ceil((Number(loanAmount.replace(",", ".")) * 100 * 1.08) / Number(loanInstallments || 8)))}</b></div>
              <button className="action-button" disabled={loanBusy || !selectedClub || !!financeData?.loans.some((loan) => loan.status !== "paid") || Number(loanAmount.replace(",", ".")) < 1000 || Number(loanAmount.replace(",", ".")) > 100000} onClick={requestLoan}>CONFIRMAR PEDIDO</button>
              <p className="demo-warning">O banco cobra 8% de juros simples sobre o capital inicial. As prestações são tentadas no fim de cada jornada. Se o saldo for insuficiente, a prestação fica em atraso e não há débito nem juros compostos. Só é permitido um empréstimo ativo de cada vez.</p>
              {financeData?.loanTransactions.length ? <table><thead><tr><th>MOVIMENTO</th><th>ÉPOCA</th><th>JORN.</th><th>VALOR</th></tr></thead><tbody>
                {financeData.loanTransactions.map((entry) => <tr key={entry.id}><td>{entry.description}</td><td>{entry.seasonName ?? "—"}</td><td>{entry.round ?? "—"}</td><td>{entry.type === "disbursement" ? "+" : entry.type === "repayment" ? "−" : "EM FALTA · "}{money(entry.amountCents)}</td></tr>)}
              </tbody></table> : null}
              <h2>ÚLTIMOS MOVIMENTOS</h2>
              {financeData?.transactions.length ? <table><thead><tr><th>ÉPOCA</th><th>JORN.</th><th>MOVIMENTO</th><th>VALOR</th></tr></thead><tbody>
                {financeData.transactions.map((entry) => <tr key={entry.id}><td>{entry.seasonName}</td><td>{entry.round}</td><td>{entry.description}</td><td>{entry.type === "ticket_income" ? "+" : "−"}{money(entry.amountCents)}</td></tr>)}
              </tbody></table> : <p className="demo-warning">Ainda não existem movimentos financeiros de jogos neste clube.</p>}
            </div>}
            {section === "Leilões" && <div className="inset table-inset">
              <h2>MERCADO DE LEILÕES — JOGADORES EM DISPUTA</h2>
              <p>Os leilões avançam com cada jornada. Os clubes da inteligência artificial também licitam; o valor só é debitado no fim, se venceres.</p>
              {auctionMessage && <div className="news-box"><b>INFORMAÇÃO</b><p>{auctionMessage}</p></div>}
              <table><thead><tr><th>JOGADOR</th><th>VENDEDOR</th><th>QUAL.</th><th>LANCE ATUAL</th><th>MAIOR LICITADOR</th><th>DURAÇÃO</th><th>AÇÃO</th></tr></thead>
                <tbody>{auctions.length ? auctions.map((auction) => <tr key={auction.id}>
                  <td><b>{auction.playerName}</b><br/><small>{positionNames[auction.position] ?? auction.position}</small></td>
                  <td>{auction.sellerClub}</td><td className="rating-cell">{auction.overall}</td>
                  <td>{money(auction.currentBidCents === "0" ? auction.startingBidCents : auction.currentBidCents)}</td>
                  <td>{auction.highestBidder ?? "Sem licitador"}</td>
                  <td>{auction.roundsRemaining} jornada(s)</td>
                  <td><button className="action-button" disabled={auctionBusy === auction.id || !selectedClub || auction.highestBidder === selectedClub.name} onClick={() => bidOnAuction(auction)}>{auctionBusy === auction.id ? "A LICITAR..." : auction.highestBidder === selectedClub?.name ? "A LIDERAR" : "LICITAR +5%"}</button></td>
                </tr>) : <tr><td colSpan={7}>Não existem leilões ativos. Avança uma jornada para abrir novos leilões.</td></tr>}</tbody>
              </table>
              <p className="demo-warning">Cada jornada atualiza os lances da IA e reduz a duração dos leilões. Os jogadores adjudicados são transferidos automaticamente e o negócio fica no histórico.</p>
            </div>}
            {section === "Histórico" && <div className="inset table-inset">
              <h2>HISTÓRICO DE TRANSFERÊNCIAS</h2>
              <p>Negócios concluídos entre clubes, incluindo compras diretas e adjudicações de leilões.</p>
              {transferMessage && <div className="news-box"><b>ÚLTIMO NEGÓCIO DA IA</b><p>{transferMessage}</p></div>}
              {transfers.length ? <table><thead><tr><th>ÉPOCA</th><th>JOGADOR</th><th>ORIGEM</th><th>DESTINO</th><th>VALOR</th><th>QUAL.</th><th>DATA</th></tr></thead>
                <tbody>{transfers.map((transfer) => <tr key={transfer.id}>
                  <td>{transfer.seasonLabel}</td>
                  <td><b>{transfer.playerName}</b><br/><small>{positionNames[transfer.position] ?? transfer.position}</small></td>
                  <td>{transfer.fromClub}</td><td>{transfer.toClub}</td><td>{money(transfer.feeCents)}</td>
                  <td className="rating-cell">{transfer.overall}</td>
                  <td>{new Date(transfer.transferredAt).toLocaleDateString("pt-PT")}</td>
                </tr>)}</tbody></table> : <p className="demo-warning">Ainda não existem transferências registadas nesta liga.</p>}
              <p className="demo-warning">Os clubes da IA podem comprar jogadores disponíveis e vender jogadores excedentários. A atividade é processada no avanço das jornadas.</p>
            </div>}
            {section === "Contratos" && <div className="inset table-inset">
              <h2>CONTRATOS E SALÁRIOS DO PLANTEL</h2>
              <p>Consulta a validade dos contratos e renova os jogadores que queres manter. A renovação atualiza o salário acordado e prolonga o contrato.</p>
              {contractMessage && <div className="news-box"><b>INFORMAÇÃO</b><p>{contractMessage}</p></div>}
              <table><thead><tr><th>JOGADOR</th><th>QUAL.</th><th>SALÁRIO</th><th>FIM DO CONTRATO</th><th>SITUAÇÃO</th></tr></thead>
                <tbody>{players.map((player) => {
                  const end = player.contractUntil ? new Date(player.contractUntil + "T00:00:00") : null;
                  const gameDate = new Date("1998-08-01T00:00:00");
                  const days = end ? Math.ceil((end.getTime() - gameDate.getTime()) / 86400000) : null;
                                    const positionWages = players.filter((item) => item.position === player.position).map((item) => Number(item.wageCents ?? 0));
                  const averagePositionWage = positionWages.length ? positionWages.reduce((sum, wage) => sum + wage, 0) / positionWages.length : 0;
                  const endingThisSeason = !!end && end <= new Date("1999-06-30T23:59:59");
                  const belowPositionAverage = averagePositionWage > 0 && Number(player.wageCents ?? 0) < averagePositionWage;
                  const situation = !end ? "SEM DATA REGISTADA" : days! < 0 ? "TERMINADO" : endingThisSeason && belowPositionAverage ? "INSATISFEITO · RENOVAÇÃO" : endingThisSeason ? "A TERMINAR" : "VÁLIDO";
                  return <tr key={player.id}><td><b>{player.name}</b></td><td className="rating-cell">{player.rating}</td><td>{money(player.wageCents ?? 0)}</td><td>{end ? end.toLocaleDateString("pt-PT") : "—"}</td><td>{situation}</td></tr>;
                })}</tbody>
              </table>
              <h2>RENOVAR CONTRATO</h2>
              <div className="summary-row"><label htmlFor="contract-player">JOGADOR</label><select id="contract-player" value={contractPlayerId} onChange={(e) => { setContractPlayerId(e.target.value); const chosen = players.find((item) => item.id === e.target.value); setContractWage(chosen ? (Number(chosen.wageCents ?? 0) / 100).toFixed(2) : ""); }}><option value="">Selecionar jogador...</option>{players.map((player) => <option key={player.id} value={player.id}>{player.name}</option>)}</select></div>
              <div className="summary-row"><label htmlFor="contract-wage">NOVO SALÁRIO (€)</label><input id="contract-wage" type="number" min="1" step="1" value={contractWage} onChange={(e) => setContractWage(e.target.value)} /></div>
              <div className="summary-row"><label htmlFor="contract-years">DURAÇÃO</label><select id="contract-years" value={contractYears} onChange={(e) => setContractYears(e.target.value)}><option value="1">1 época</option><option value="2">2 épocas</option><option value="3">3 épocas</option><option value="4">4 épocas</option></select></div>
              <button className="action-button" onClick={renewContract} disabled={contractBusy || !contractPlayerId}>{contractBusy ? "A RENOVAR..." : "RENOVAR CONTRATO"}</button>
              <p className="demo-warning">Os salários ficam associados ao jogador. Não é debitado qualquer salário antecipadamente nem alterado o orçamento de transferências.</p>
            </div>}
            {section === "Mercado" && <div className="inset table-inset">
              <h2>MERCADO DE TRANSFERÊNCIAS — JOGADORES DISPONÍVEIS</h2>
              <p>Apresenta uma proposta pelo valor de mercado. A inteligência artificial responde e, se aceitar, a transferência é concluída de imediato.</p>
              {marketMessage && <div className="news-box"><b>INFORMAÇÃO</b><p>{marketMessage}</p></div>}
              <table><thead><tr><th>JOGADOR</th><th>CLUBE</th><th>DIV.</th><th>VALOR</th><th>QUAL.</th><th>PROPOSTA</th></tr></thead>
                <tbody>{visibleMarketPlayers.slice(0, 80).map((player) => <tr key={player.id}>
                  <td><b>{player.playerName}</b><br/><small>{positionNames[player.position] ?? player.position}</small></td>
                  <td>{player.clubName}<br/><small>{player.country}</small></td><td>{player.division}.ª</td>
                  <td>{money(player.marketValueCents)}</td><td className="rating-cell">{player.overall}</td>
                  <td><button className="action-button" disabled={marketBusy === player.id || !selectedClub} onClick={() => makeOffer(player)}>{marketBusy === player.id ? "A ENVIAR..." : "PROPOR"}</button></td>
                </tr>)}</tbody>
              </table>
              <h2>ÚLTIMAS PROPOSTAS E TRANSFERÊNCIAS</h2>
              {marketOffers.length ? <table><thead><tr><th>JOGADOR</th><th>CLUBE VENDEDOR</th><th>VALOR</th><th>ESTADO</th></tr></thead><tbody>{marketOffers.map((offer) => <tr key={offer.id}><td><b>{offer.playerName}</b></td><td>{offer.sellingClub}</td><td>{money(offer.amountCents)}</td><td>{offer.status === "completed" ? "TRANSFERÊNCIA CONCLUÍDA" : offer.status === "rejected" ? "PROPOSTA REJEITADA" : offer.status.toUpperCase()}</td></tr>)}</tbody></table> : <p className="demo-warning">Ainda não apresentaste propostas nesta carreira.</p>}
              <p className="demo-warning">As propostas são avaliadas pela inteligência artificial. O saldo do comprador e do vendedor é atualizado e o histórico da transferência fica guardado.</p>
            </div>}
          </section>
        </div>
        <footer className="statusbar"><span>PRONTO</span><span>MISTER 26 · VERSÃO 0.4.0 · INTERFACE RETRO</span></footer>
      </div>
      <div className="desktop-footer">MISTER 26 © 2026 <span>·</span> UM JOGO DE GESTÃO DE FUTEBOL</div>
    </main>
  );
}
