"use client";

import { useMemo, useState } from "react";

type Player = { name: string; position: string; rating: number; age: number };
const squads: Record<string, Player[]> = {
  Benfica: [
    { name: "Rui Costa", position: "Médio", rating: 91, age: 26 },
    { name: "João Pinto", position: "Avançado", rating: 88, age: 26 },
    { name: "Michel Preud’homme", position: "Guarda-redes", rating: 92, age: 39 },
    { name: "André Cruz", position: "Defesa", rating: 84, age: 30 },
  ],
  Porto: [
    { name: "Jardel", position: "Avançado", rating: 92, age: 24 },
    { name: "Drulović", position: "Extremo", rating: 86, age: 30 },
    { name: "Jorge Costa", position: "Defesa", rating: 88, age: 26 },
    { name: "Vítor Baía", position: "Guarda-redes", rating: 90, age: 28 },
  ],
  Sporting: [
    { name: "Peter Schmeichel", position: "Guarda-redes", rating: 93, age: 34 },
    { name: "Beto", position: "Defesa", rating: 86, age: 22 },
    { name: "Pedro Barbosa", position: "Médio", rating: 88, age: 26 },
    { name: "Iordanov", position: "Avançado", rating: 85, age: 30 },
  ],
  Boavista: [
    { name: "Litos", position: "Defesa", rating: 84, age: 24 },
    { name: "Ernesto", position: "Médio", rating: 83, age: 27 },
    { name: "Martelinho", position: "Avançado", rating: 85, age: 25 },
    { name: "Ricardo", position: "Guarda-redes", rating: 82, age: 24 },
  ],
  Braga: [
    { name: "Quim", position: "Guarda-redes", rating: 82, age: 22 },
    { name: "Barroso", position: "Médio", rating: 84, age: 26 },
    { name: "Chiquinho", position: "Avançado", rating: 81, age: 25 },
    { name: "Nuno Frechaut", position: "Defesa", rating: 80, age: 21 },
  ],
};
const clubs = Object.keys(squads);

export default function Home() {
  const [club, setClub] = useState("Benfica");
  const [played, setPlayed] = useState(0);
  const [points, setPoints] = useState(0);
  const [cash, setCash] = useState(12500000);
  const [lastResult, setLastResult] = useState("Ainda não disputaste qualquer jogo.");
  const players = useMemo(() => squads[club], [club]);
  function playMatch() {
    const opponents = clubs.filter((item) => item !== club);
    const opponent = opponents[Math.floor(Math.random() * opponents.length)];
    const home = Math.floor(Math.random() * 5);
    const away = Math.floor(Math.random() * 4);
    const won = home > away;
    const draw = home === away;
    setPlayed((n) => n + 1);
    setPoints((n) => n + (won ? 3 : draw ? 1 : 0));
    setCash((n) => n + (won ? 350000 : draw ? 150000 : 50000));
    setLastResult(`${club} ${home} — ${away} ${opponent}`);
  }
  return (
    <main className="game-shell">
      <header className="topbar"><div className="brand"><span className="brand-mark">E98</span><div><h1>ELLIFOOT 98</h1><p>O futebol está nas tuas mãos</p></div></div><div className="season">ÉPOCA 1998 / 99</div></header>
      <section className="welcome panel"><div><p className="eyebrow">CENTRO DE COMANDO</p><h2>Bem-vindo, treinador.</h2><p className="muted">Constrói uma equipa, gere o clube e escreve a tua história.</p></div><div className="manager-stamp">TREINADOR<br/><strong>PRINCIPAL</strong></div></section>
      <section className="club-picker panel"><div><label htmlFor="club">ESCOLHE O TEU CLUBE</label><select id="club" value={club} onChange={(e) => setClub(e.target.value)}>{clubs.map((name) => <option key={name}>{name}</option>)}</select></div><div className="club-name"><span className="club-ball">⚽</span><div><strong>{club}</strong><small>Primeira Liga · Portugal</small></div></div></section>
      <section className="stats-grid"><article className="stat panel"><span>JOGOS</span><strong>{played}</strong></article><article className="stat panel"><span>PONTOS</span><strong>{points}</strong></article><article className="stat panel"><span>TESOURARIA</span><strong>{(cash / 1000000).toFixed(2)}M €</strong></article></section>
      <section className="content-grid"><article className="panel squad"><div className="section-heading"><div><p className="eyebrow">A TUA EQUIPA</p><h3>Plantel principal</h3></div><span className="count">{players.length} JOGADORES</span></div><div className="table-wrap"><table><thead><tr><th>JOGADOR</th><th>POSIÇÃO</th><th>IDADE</th><th>VAL.</th></tr></thead><tbody>{players.map((player) => <tr key={player.name}><td className="player-name">{player.name}</td><td>{player.position}</td><td>{player.age}</td><td><b className="rating">{player.rating}</b></td></tr>)}</tbody></table></div></article>
      <aside className="panel match-panel"><p className="eyebrow">PRÓXIMO DESAFIO</p><h3>Jornada {played + 1}</h3><div className="pitch"><div className="pitch-circle">⚽</div><span>{club.toUpperCase()}</span></div><p className="result-label">ÚLTIMO RESULTADO</p><div className="result">{lastResult}</div><button onClick={playMatch}>DISPUTAR JOGO <span>▶</span></button><small className="hint">Simulação de demonstração — os resultados são aleatórios.</small></aside></section>
      <footer>ELLIFOOT 98 <span>·</span> VERSÃO DE DESENVOLVIMENTO 0.1.0</footer>
    </main>
  );
}
