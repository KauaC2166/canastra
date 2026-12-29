import { useEffect, useState } from 'react'
import { supabase, entrar } from './supabase'
import './App.css'
import Chat from './Chat'

const NAIPE = { c: '♥', o: '♦', p: '♣', e: '♠', x: '★' }
const VALOR = { 0: 'C', 1: 'A', 11: 'J', 12: 'Q', 13: 'K' }
const rank = c => ({ 1: 14, 2: 15, 0: 16 })[c.v] ?? c.v
const porNaipe = (a, b) => a.n.localeCompare(b.n) || rank(a) - rank(b)
const porValor = (a, b) => rank(a) - rank(b) || a.n.localeCompare(b.n)

// Põe o curinga no lugar da carta que ele substitui
function organizar(jogo) {
  const curingas = jogo.filter(c => c.v === 0 || c.v === 2)
  const nat = jogo.filter(c => c.v !== 0 && c.v !== 2).sort(porValor)
  if (!nat.length || nat.every(c => c.v === nat[0].v)) return [...nat, ...curingas]
  const livres = [...curingas]
  const res = []
  nat.forEach((c, i) => {
    if (i && rank(c) - rank(nat[i - 1]) > 1) res.push(...livres.splice(0, 1))
    res.push(c)
  })
  // Curinga sobrando fica numa ponta e muda de lugar conforme o jogo cresce
  return rank(nat[0]) > 4 ? [...livres, ...res] : [...res, ...livres]
}

function Carta({ c, marcada, onClick }) {
  const cor = c.n === 'c' || c.n === 'o' ? 'vermelha' : c.n === 'x' ? 'curinga' : ''
  return (
    <button className={`carta ${cor} ${marcada ? 'marcada' : ''}`} onClick={onClick}>
      <b>{VALOR[c.v] ?? c.v}</b><span>{NAIPE[c.n]}</span>
    </button>
  )
}

export default function App() {
  const [salaId, setSalaId] = useState(null)
  const [sala, setSala] = useState(null)
  const [jogadores, setJogadores] = useState([])
  const [eu, setEu] = useState(null)
  const [mao, setMao] = useState([])
  const [sel, setSel] = useState([])
  const [ordem, setOrdem] = useState([])
  const [aviso, setAviso] = useState('')
  const [nome, setNome] = useState('')
  const [codigo, setCodigo] = useState(new URLSearchParams(location.search).get('sala') ?? '')

  async function carregar(id = salaId) {
    const [s, j, m, u] = await Promise.all([
      supabase.from('salas').select().eq('id', id).single(),
      supabase.from('jogadores').select().eq('sala_id', id).order('assento'),
      supabase.from('maos').select().eq('sala_id', id).maybeSingle(),
      supabase.auth.getUser(),
    ])
    setSala(s.data)
    setJogadores(j.data ?? [])
    setMao(m.data?.cartas ?? [])
    setEu(u.data.user?.id)
  }

  async function rpc(funcao, args) {
    setAviso('')
    const { error } = await supabase.rpc(funcao, { p_sala: salaId, ...args })
    if (error) return setAviso(error.message)
    setSel([])
    carregar()
  }

  async function entrarNaSala(cod) {
    await entrar()
    const { data, error } = await supabase.rpc('entrar_sala',
      { p_codigo: cod, p_nome: nome || 'Jogador' })
    if (error) return setAviso(error.message)
    history.replaceState(null, '', `?sala=${cod}`)
    setCodigo(cod)
    setSalaId(data)
  }

  async function criarSala(max) {
    await entrar()
    const cod = Math.random().toString(36).slice(2, 8).toUpperCase()
    const { error } = await supabase.from('salas').insert({ codigo: cod, max_jogadores: max })
    if (error) return setAviso(error.message)
    entrarNaSala(cod)
  }

  useEffect(() => {
    if (!salaId) return
    const atualizar = () => carregar(salaId)
    const canal = supabase.channel(`sala:${salaId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'salas',
        filter: `id=eq.${salaId}` }, atualizar)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'jogadores',
        filter: `sala_id=eq.${salaId}` }, atualizar)
      .subscribe(st => st === 'SUBSCRIBED' && atualizar())
    return () => { supabase.removeChannel(canal) }
  }, [salaId])

  // Lembra a ordem da mão e avisa o banco de que a sala está em uso
  useEffect(() => {
    if (!salaId) return
    try { setOrdem(JSON.parse(localStorage.getItem(`ordem:${salaId}`)) ?? []) } catch {}
    const ping = () => supabase.rpc('ping', { p_sala: salaId }).then()
    ping()
    const t = setInterval(ping, 60000)
    return () => clearInterval(t)
  }, [salaId])

  function guardar(ids) {
    setOrdem(ids)
    try { localStorage.setItem(`ordem:${salaId}`, JSON.stringify(ids)) } catch {}
  }

  if (!sala) return (
    <main className="lobby">
      <h1>Canastra</h1>
      <input placeholder="Seu nome" value={nome} onChange={e => setNome(e.target.value)} />
      <button onClick={() => criarSala(2)}>Criar sala para 2</button>
      <button onClick={() => criarSala(4)}>Criar sala para 4</button>
      <input placeholder="Código da sala" value={codigo}
        onChange={e => setCodigo(e.target.value.toUpperCase())} />
      <button onClick={() => entrarNaSala(codigo)}>Entrar na sala</button>
      <p>{aviso}</p>
    </main>
  )

  const pos = c => { const i = ordem.indexOf(c.id); return i < 0 ? 999 : i }
  const vista = [...mao].sort((a, b) => pos(a) - pos(b))
  const ids = vista.map(c => c.id)
  const host = jogadores.find(j => j.user_id === eu)?.assento === 0

  // Move uma carta para a posição de outra
  function soltar(origem, destino) {
    if (origem === destino || !ids.includes(origem)) return
    const nova = ids.filter(i => i !== origem)
    nova.splice(ids.indexOf(destino), 0, origem)
    guardar(nova)
  }
  // Empurra a carta selecionada uma posição
  function mover(passo) {
    const destino = ids[ids.indexOf(sel[0]) + passo]
    if (destino) soltar(sel[0], destino)
  }

  const minha = (jogadores.find(j => j.user_id === eu)?.assento ?? 0) % 2
  const vez = jogadores.find(j => j.assento === sala.vez)
  const topo = sala.lixo.at(-1)
  const marcar = id => setSel(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id])
  // Com "Pegar lixo" ativo, tocar em um jogo usa o topo do lixo nele
  const jogar = idx => rpc(sala.comprou ? 'baixar' : 'pegar_lixo', { p_cartas: sel, p_jogo: idx })

  return (
    <main className="mesa">
      <header>
        <span>Sala {codigo}</span>
        <span>{sala.status === 'jogando' ? `Vez de ${vez?.nome}` : sala.status.replace('_', ' ')}</span>
      </header>

      <ul className="jogadores">
        {jogadores.map(j => (
          <li key={j.user_id} className={j.assento === sala.vez ? 'ativo' : ''}>
            {j.nome}: {j.qtd_cartas} cartas
            {j.mortos > 0 && <strong> (pegou {j.mortos > 1 ? '2 mortos' : 'o morto'})</strong>}
          </li>
        ))}
      </ul>
      <p>Mortos restantes: {2 - sala.mortos_retirados}</p>
      <Chat salaId={salaId} jogadores={jogadores} />

      {[1 - minha, minha].map(lado => (
        <section key={lado} className="lado">
          <h2>{lado === minha ? 'Seus jogos' : 'Adversários'}: {sala.placar[lado]} pontos</h2>
          <div className="jogos">
            {sala.tres_vermelhos[lado].map(c => <Carta key={c.id} c={c} />)}
            {sala.jogos[lado].map((jogo, i) => (
              <div key={i} className={`jogo ${jogo.length >= 7 ? 'canastra' : ''}`}
                onClick={() => lado === minha && sala.status === 'jogando' && (sel.length > 0 || !sala.comprou) && jogar(i)}>
                {organizar(jogo).map(c => <Carta key={c.id} c={c} />)}
              </div>
            ))}
          </div>
        </section>
      ))}

      <div className="centro">
        <button className="monte" onClick={() => rpc('comprar_monte')}>
          Comprar<small>{sala.qtd_monte} no monte</small>
        </button>
        <div>{topo ? <Carta c={topo} /> : 'Lixo vazio'}<small>{sala.lixo.length} no lixo</small></div>
      </div>

      <p className="aviso" role="status">{aviso}</p>

      <div className="acoes">
        {host && sala.status === 'aguardando' && <button onClick={() => rpc('iniciar_partida')}>Iniciar partida</button>}
        {host && sala.status === 'entre_rodadas' && <button onClick={() => rpc('nova_rodada')}>Próxima rodada</button>}
        {sala.status === 'jogando' && <>
          <button onClick={() => jogar(null)}>
            {sala.comprou ? 'Baixar jogo' : 'Pegar lixo'}
          </button>
          <button disabled={sel.length !== 1} onClick={() => rpc('descartar', { p_carta: sel[0] })}>
            Descartar
          </button>
        </>}
      </div>

      <div className="acoes">
        <button onClick={() => guardar([...mao].sort(porValor).map(c => c.id))}>Ordenar por valor</button>
        <button onClick={() => guardar([...mao].sort(porNaipe).map(c => c.id))}>Ordenar por naipe</button>
        <button disabled={sel.length !== 1} aria-label="Mover para a esquerda" onClick={() => mover(-1)}>◀</button>
        <button disabled={sel.length !== 1} aria-label="Mover para a direita" onClick={() => mover(1)}>▶</button>
      </div>

      <div className="mao">
        {vista.map(c => (
          <div key={c.id} draggable
            onDragStart={e => e.dataTransfer.setData('text', c.id)}
            onDragOver={e => e.preventDefault()}
            onDrop={e => soltar(Number(e.dataTransfer.getData('text')), c.id)}>
            <Carta c={c} marcada={sel.includes(c.id)} onClick={() => marcar(c.id)} />
          </div>
        ))}
      </div>
    </main>
  )
}