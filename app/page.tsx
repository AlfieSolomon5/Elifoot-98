"use client";

import { useEffect, useMemo, useState } from "react";

type Player = { id?: string; name: string; position: string; rating: number; age: number; shirtNumber?: number };
type Club = { id: string; name: string; shortName: string; city: string | null; stadium: string | null; budgetCents: string; players: Player[] };
const squads: Record<string, Player[]> = {
  Benfica: [
    { name: "Rui Costa", position: "MF", rating: 91, age: 26 },
    { name: "João Pinto", position: "FW", rating: 88, age: 26 },
    { name: "Michel Preud’homme", position: "GK", rating: 92, age: 39 },
    { name: "André Cruz", position: "DF", rating: 84, age: 30 },
  ],
  Porto: [
    { name: "Jardel", position: "FW", rating: 92, age: 24 },
    { name: "Drulović", position: "MF", rating: 86, age: 30 },
    { name: "Jorge Costa", position: "DF", rating: 88, age: 26 },
    { name: "Vítor Baía", position: "GK", rating: 90, age: 28 },
  ],
  Sporting: [
    { name: "Peter Schmeichel", position: "GK", rating: 93, age: 34 },
    { name: "Beto", position: "DF", rating: 86, age: 22 },
    { name: "Pedro Barbosa", position: "MF", rating: 88, age: 26 },
    { name: "Iordanov", position: "FW", rating: 85, age: 30 },
  ],
  Boavista: [
    { name: "Litos", position: "DF", rating: 84, age: 24 },
    { name: "Ernesto", position: "MF", rating: 83, age: 27 },
    { name: "Martelinho", position: "FW", rating: 85, age: 25 },
    { name: "Ricardo", position: "GK", rating: 82, age: 24 },
  ],
  Braga: [
    { name: "Quim", position: "GK", rating: 82, age: 22 },
    { name: "Barroso", position: "MF", rating: 84, age: 26 },
    { name: "Chiquinho", position: "FW", rating: 81, age: 25 },
    { name: "Nuno Frechaut", position: "DF", rating: 80, age: 21 },
  ],
};
const sections = ["Visão geral", "Plantel", "Calendário", "Classificação", "Finanças"];
const positionNames: Record<string, string> = { GK: "Guarda-redes", DF: "Defesa", MF: "Médio", FW: "Avançado" };

export default function Home() {
  const [club, setClub] = useState("Benfica");
  const [section, setSection] = useState("Visão geral");
  const [clubData, setClubData] = useState<Club[]>([]);
  const [dataSource, setDataSource] = useState<"loading" | "database" | "demo">("loading");
  const [played, setPlayed] = useState(0);
  const [points, setPoints] = useState(0);
  const [cash, setCash] = useState(12500000);
  const [lastResult, setLastResult] = useState("Ainda não disputaste qualquer jogo.");

  useEffect(() => {
    let active = true;
    fetch("/api/clubs")
      .then((response) => {
        if (!response.ok) throw new Error("API indisponível");
        return response.json();
      })
      .then((data) => {
        if (!active) return;
        setClubData(data.clubs ?? []);
        setDataSource("database");
      })
      .catch(() => {
        if (active) setDataSource("demo");
      });
    return () => { active = false; };
  }, []);

  const clubNames = clubData.length ? clubData.map((item) => item.name) : Object.keys(squads);
  const selectedClub = clubData.find((item) => item.name === club);
  const players = useMemo(
    () => selectedClub?.players ?? squads[club] ?? [],
    [selectedClub, club]
  );

  useEffect(() => {
    if (selectedClub) setCash(Number(selectedClub.budgetCents) / 100);
  }, [selectedClub?.id]);

  function playMatch() {
    const opponents = clubNames.filter((item) => item !== club);
    const opponent = opponents[Math.floor(Math.random() * opponents.length)] ?? "Adversário";
    const home = Math.floor(Math.random() * 5);
    const away = Math.floor(Math.random() * 4);
    setPlayed((n) => n + 1);
    setPoints((n) => n + (home > away ? 3 : home === away ? 1 : 0));
    setCash((n) => n + (home > away ? 350000 : home === away ? 150000 : 50000));
    setLastResult(`${club}  ${home} - ${away}  ${opponent}`);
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
          <div className="season-box"><small>ÉPOCA EM CURSO</small><strong>1998 / 99</strong><small>PORTUGAL · 1.ª DIVISÃO</small></div>
        </div>
        <nav className="tabs" aria-label="Secções do jogo">
          {sections.map((item) => <button key={item} className={section === item ? "tab active" : "tab"} onClick={() => setSection(item)}>{item}</button>)}
        </nav>
        <div className="workspace">
          <aside className="sidebar">
            <div className="side-heading">O MEU CLUBE</div>
            <label htmlFor="club">CLUBE</label>
            <select id="club" value={club} onChange={(e) => setClub(e.target.value)}>{clubNames.map((name) => <option key={name}>{name}</option>)}</select>
            <div className="club-crest">{club.slice(0, 1)}</div>
            <strong className="side-club-name">{club.toUpperCase()}</strong>
            <div className="side-rule" />
            <div className="side-data"><span>JOGOS</span><b>{played}</b></div>
            <div className="side-data"><span>PONTOS</span><b>{points}</b></div>
            <div className="side-data"><span>CAIXA</span><b>{(cash / 1000000).toFixed(2)} M€</b></div>
            <div className="side-note">DADOS: <b>{dataSource === "database" ? "NEON" : dataSource === "loading" ? "A CARREGAR" : "DEMONSTRAÇÃO"}</b></div>
          </aside>
          <section className="main-panel">
            <div className="panel-caption"><span>{section.toUpperCase()}</span><span>ÉPOCA 1998/99</span></div>
            {section === "Visão geral" && <>
              <div className="welcome-strip"><div><small>BEM-VINDO, TREINADOR</small><h1>{club}</h1><p>Prepara a equipa para o próximo desafio.</p></div><div className="manager-badge">TREINADOR<br/><b>PRINCIPAL</b></div></div>
              <div className="two-columns">
                <div className="inset">
                  <h2>ÚLTIMO RESULTADO</h2><div className="scoreboard">{lastResult}</div>
                  <h2>PRÓXIMO JOGO</h2><div className="fixture"><span>{club}</span><b>VS</b><span>ADVERSÁRIO</span></div>
                  <button className="action-button" onClick={playMatch}>▶ &nbsp; DISPUTAR JOGO</button>
                  <p className="demo-warning">Simulação provisória: os resultados ainda não ficam gravados.</p>
                </div>
                <div className="inset">
                  <h2>RESUMO DA ÉPOCA</h2>
                  <div className="summary-row"><span>Jogos disputados</span><b>{played}</b></div>
                  <div className="summary-row"><span>Pontos conquistados</span><b>{points}</b></div>
                  <div className="summary-row"><span>Jogadores no plantel</span><b>{players.length}</b></div>
                  <div className="summary-row"><span>Orçamento disponível</span><b>{(cash / 1000000).toFixed(2)} M€</b></div>
                  <div className="news-box"><b>NOTÍCIA DO CLUBE</b><p>O treinador prepara a equipa para uma nova jornada.</p></div>
                </div>
              </div>
            </>}
            {section === "Plantel" && <div className="inset table-inset"><h2>PLANTEL PRINCIPAL — {players.length} JOGADORES</h2><table><thead><tr><th>JOGADOR</th><th>POSIÇÃO</th><th>IDADE</th><th>VAL.</th></tr></thead><tbody>{players.map((player) => <tr key={player.id ?? player.name}><td><b>{player.name}</b></td><td>{positionNames[player.position] ?? player.position}</td><td>{player.age}</td><td className="rating-cell">{player.rating}</td></tr>)}</tbody></table></div>}
            {section === "Calendário" && <div className="inset"><h2>CALENDÁRIO DE JOGOS</h2><div className="summary-row"><span>Jornada {played + 1}</span><b>{club} — Adversário</b></div><div className="summary-row"><span>Estado</span><b>Por disputar</b></div><button className="action-button" onClick={playMatch}>▶ &nbsp; SIMULAR PRÓXIMO JOGO</button></div>}
            {section === "Classificação" && <div className="inset table-inset"><h2>CLASSIFICAÇÃO — DEMONSTRAÇÃO</h2><table><thead><tr><th>#</th><th>CLUBE</th><th>J</th><th>P</th></tr></thead><tbody>{clubNames.map((name, i) => <tr key={name}><td>{i + 1}</td><td><b>{name}</b></td><td>{name === club ? played : 0}</td><td>{name === club ? points : 0}</td></tr>)}</tbody></table></div>}
            {section === "Finanças" && <div className="inset"><h2>TESOURARIA DO CLUBE</h2><div className="finance-total">{(cash / 1000000).toFixed(2)} M€</div><div className="summary-row"><span>Saldo disponível</span><b>{cash.toLocaleString("pt-PT")} €</b></div><div className="summary-row"><span>Receitas de jogos</span><b>Incluídas no saldo</b></div></div>}
          </section>
        </div>
        <footer className="statusbar"><span>PRONTO</span><span>MISTER 26 · VERSÃO 0.3.0 · INTERFACE RETRO</span></footer>
      </div>
      <div className="desktop-footer">MISTER 26 © 2026 <span>·</span> UM JOGO DE GESTÃO DE FUTEBOL</div>
    </main>
  );
}
