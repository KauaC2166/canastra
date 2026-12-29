import { useEffect, useState } from 'react'
import { supabase, entrar } from './supabase'
import './App.css'

const NAIPE = { c: '♥', o: '♦', p: '♣', e: '♠', x: '★' }
const VALOR = { 0: 'C', 1: 'A', 11: 'J', 12: 'Q', 13: 'K' }
const ordem = (a, b) => a.n.localeCompare(b.n) || a.v - b.v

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
    setMao((m.data?.cartas ?? []).sort(ordem))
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
          </li>
        ))}
      </ul>

      {[1 - minha, minha].map(lado => (
        <section key={lado} className="lado">
          <h2>{lado === minha ? 'Seus jogos' : 'Adversários'}: {sala.placar[lado]} pontos</h2>
          <div className="jogos">
            {sala.tres_vermelhos[lado].map(c => <Carta key={c.id} c={c} />)}
            {sala.jogos[lado].map((jogo, i) => (
              <div key={i} className={`jogo ${jogo.length >= 7 ? 'canastra' : ''}`}
                onClick={() => lado === minha && sel.length > 0 && jogar(i)}>
                {[...jogo].sort(ordem).map(c => <Carta key={c.id} c={c} />)}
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
        {sala.status === 'aguardando' && <button onClick={() => rpc('iniciar_partida')}>Iniciar partida</button>}
        {sala.status === 'entre_rodadas' && <button onClick={() => rpc('nova_rodada')}>Próxima rodada</button>}
        {sala.status === 'jogando' && <>
          <button onClick={() => jogar(null)}>
            {sala.comprou ? 'Baixar jogo' : 'Pegar lixo'}
          </button>
          <button disabled={sel.length !== 1} onClick={() => rpc('descartar', { p_carta: sel[0] })}>
            Descartar
          </button>
        </>}
      </div>

      <div className="mao">
        {mao.map(c => <Carta key={c.id} c={c} marcada={sel.includes(c.id)} onClick={() => marcar(c.id)} />)}
      </div>
    </main>
  )
}