import { useEffect, useRef, useState } from 'react'
import { supabase, entrar } from './supabase'
import Chat from './Chat'
import Conta from './Conta'
import Tempo from './Tempo'
import './App.css'

const NAIPE = { c: '♥', o: '♦', p: '♣', e: '♠', x: '★' }
const VALOR = { 0: 'C', 1: 'A', 11: 'J', 12: 'Q', 13: 'K' }
const rank = c => ({ 1: 14, 2: 15, 0: 16 })[c.v] ?? c.v
const porNaipe = (a, b) => a.n.localeCompare(b.n) || rank(a) - rank(b)
const porValor = (a, b) => rank(a) - rank(b) || a.n.localeCompare(b.n)
const curinga = c => c.v === 0 || c.v === 2

function organizar(jogo) {
  const livres = jogo.filter(curinga)
  const nat = jogo.filter(c => !curinga(c)).sort(porValor)
  if (!nat.length || nat.every(c => c.v === nat[0].v)) return [...nat, ...livres]
  const res = []
  nat.forEach((c, i) => {
    if (i && rank(c) - rank(nat[i - 1]) > 1) res.push(...livres.splice(0, 1))
    res.push(c)
  })
  return rank(nat[0]) > 4 ? [...livres, ...res] : [...res, ...livres]
}

// Mesma classificação da pontuação no banco
function tipo(j) {
  if (j.length < 7) return null
  if (j.every(curinga)) return ['curingas', 'Curingas 2000']
  if (j.some(c => c.v === 2)) return ['suja', 'Suja 200']
  if (j.every(c => c.v === 1)) return ['ases', 'Ases 500']
  return ['limpa', 'Limpa 300']
}

function Carta({ c, marcada, onClick }) {
  const cor = c.n === 'c' || c.n === 'o' ? 'vermelha' : c.n === 'x' ? 'coringa' : ''
  return (
    <div className={`carta ${cor} ${marcada ? 'marcada' : ''}`} onClick={onClick}>
      <div className="carta-topo">
        <b>{VALOR[c.v] ?? c.v}</b>
        <span>{NAIPE[c.n]}</span>
      </div>
      <span className="carta-centro">{NAIPE[c.n]}</span>
    </div>
  )
}

const Versos = ({ n }) => (
  <div className="leque">
    {Array.from({ length: Math.max(n, 0) }, (_, i) => <i key={i} className="verso" />)}
  </div>
)

export default function App() {
  const [salaId, setSalaId] = useState(null)
  const [sala, setSala] = useState(null)
  const [jogadores, setJogadores] = useState([])
  const [eu, setEu] = useState(null)
  const [mao, setMao] = useState([])
  const [sel, setSel] = useState([])
  const [ordem, setOrdem] = useState([])
  const [etapa, setEtapa] = useState({}) // 3 vermelho: 1 foi à mesa, 2 reposto
  const primeira = useRef(true)
  const [aviso, setAviso] = useState('')
  const [publica, setPublica] = useState(false)
  const [copiado, setCopiado] = useState(false)
  const [visto, setVisto] = useState('') // resumo já fechado
  const [nome, setNome] = useState('')
  const [nick, setNick] = useState(null)
  const [codigo, setCodigo] = useState(new URLSearchParams(location.search).get('sala') ?? '')

  async function copiar() {
    try {
      await navigator.clipboard.writeText(codigo)
      setCopiado(true)
      setTimeout(() => setCopiado(false), 1500)
    } catch { setAviso('Não foi possível copiar') }
  }

  useEffect(() => {
    document.title = salaId ? `Canastrinhas - sala ${codigo}` : 'Canastrinhas'
  }, [salaId, codigo])

  async function carregar(id = salaId) {
    const [s, j, m, u] = await Promise.all([
      supabase.from('salas').select().eq('id', id).single(),
      supabase.from('jogadores').select().eq('sala_id', id).order('assento'),
      supabase.from('maos').select().eq('sala_id', id).maybeSingle(),
      supabase.auth.getUser(),
    ])
    if (!s.data) return
    // Ao recarregar no meio da rodada, não repete a animação
    if (primeira.current && (s.data.lixo.length || s.data.comprou))
      setEtapa(Object.fromEntries(s.data.tres_vermelhos.flat().map(c => [c.id, 2])))
    primeira.current = false
    setJogadores(j.data ?? [])
    setMao(m.data?.cartas ?? [])
    setEu(u.data.user?.id)
    setSala(s.data)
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
    const { data, error } = await supabase.rpc('entrar_sala', { p_codigo: cod, p_nome: nome || 'Jogador' })
    if (error) return setAviso(error.message)
    history.replaceState(null, '', `?sala=${cod}`)
    setCodigo(cod)
    setSalaId(data)
  }

  async function criarSala(max) {
    await entrar()
    const cod = Math.random().toString(36).slice(2, 8).toUpperCase()
    const { error } = await supabase.from('salas').insert({ codigo: cod, max_jogadores: max, publica })
    if (error) return setAviso(error.message)
    entrarNaSala(cod)
  }

  async function entrarAleatoria() {
    await entrar()
    const { data, error } = await supabase.rpc('entrar_aleatoria', { p_nome: nome || 'Jogador' })
    if (error) return setAviso(error.message)
    if (!data) return setAviso('Nenhuma sala pública com vaga. Crie uma!')
    entrarNaSala(data)
  }

  async function sair() {
    if (sala.status !== 'aguardando' &&
        !confirm('Sair da partida? Você pode voltar pelo código.')) return
    const { error } = await supabase.rpc('sair_sala', { p_sala: salaId })
    if (error) return setAviso(error.message)
    location.href = location.pathname
  }

  useEffect(() => {
    if (!salaId) return
    const atualizar = () => carregar(salaId)
    const canal = supabase.channel(`sala:${salaId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'salas', filter: `id=eq.${salaId}` }, atualizar)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'jogadores', filter: `sala_id=eq.${salaId}` }, atualizar)
      .subscribe(st => st === 'SUBSCRIBED' && atualizar())
    try { setOrdem(JSON.parse(localStorage.getItem(`ordem:${salaId}`)) ?? []) } catch {}
    const ping = () => supabase.rpc('ping', { p_sala: salaId }).then()
    ping()
    const t = setInterval(ping, 60000)
    return () => { clearInterval(t); supabase.removeChannel(canal) }
  }, [salaId])

  // Avança a animação dos 3 vermelhos, um passo por vez
  useEffect(() => {
    if (!sala) return
    if (sala.status !== 'jogando') return setEtapa({})
    const prox = sala.tres_vermelhos.flat().find(c => etapa[c.id] !== 2)
    if (!prox) return
    const t = setTimeout(() => setEtapa(e => ({ ...e, [prox.id]: (e[prox.id] ?? 0) + 1 })), 800)
    return () => clearTimeout(t)
  }, [sala, etapa])

  if (!sala) return (
    <div className="lobby-wrap">
      <main className="lobby">
        <div className="lobby-header">
          <div className="lobby-icone" aria-hidden="true">
            <span>♠</span><span className="suit-red">♥</span><span>♣</span><span className="suit-red">♦</span>
          </div>
          <h1>Canastrinhas</h1>
          <p className="lobby-sub">Canastra online rápida, em dupla ou 1x1</p>
        </div>

        <div className="lobby-bloco">
          <label className="lobby-label" htmlFor="nome-input">Seu apelido</label>
          <input
            id="nome-input"
            placeholder="Como quer ser chamado?"
            value={nick ?? nome}
            readOnly={!!nick}
            onChange={e => setNome(e.target.value)}
          />
        </div>

        <div className="lobby-bloco">
          <button className="primario" onClick={entrarAleatoria}>
            🎲 Entrar em sala aleatória
          </button>
          <div className="lobby-grid-2">
            <button className="secundario" onClick={() => criarSala(2)}>
              Criar (2 jog.)
            </button>
            <button className="secundario" onClick={() => criarSala(4)}>
              Criar (4 jog.)
            </button>
          </div>
          <label className="switch-row">
            <span>Deixar sala pública</span>
            <input type="checkbox" checked={publica} onChange={e => setPublica(e.target.checked)} />
          </label>
        </div>

        <div className="divisor">ou entre com código</div>

        <div className="codigo-form">
          <input
            placeholder="EX: A1B2C3"
            value={codigo}
            maxLength={6}
            onChange={e => setCodigo(e.target.value.toUpperCase())}
            onKeyDown={e => e.key === 'Enter' && entrarNaSala(codigo)}
          />
          <button className="secundario" onClick={() => entrarNaSala(codigo)}>
            Entrar
          </button>
        </div>

        {aviso && <p className="lobby-aviso" role="status">{aviso}</p>}
        <Conta nick={nick} onNick={setNick} />
      </main>
    </div>
  )

  const euJ = jogadores.find(j => j.user_id === eu)
  const assento = euJ?.assento ?? 0
  const minha = assento % 2
  const vez = jogadores.find(j => j.assento === sala.vez)
  const jogando = sala.status === 'jogando'
  const topo = sala.lixo.at(-1)
  const pendentes = a => jogando
    ? sala.tres_vermelhos.flat().filter(c => c.dono === a && etapa[c.id] !== 2).length : 0

  const pos = c => { const i = ordem.indexOf(c.id); return i < 0 ? 999 : i }
  const vista = mao.slice(0, mao.length - pendentes(assento)).sort((a, b) => pos(a) - pos(b))
  const ids = vista.map(c => c.id)
  const guardar = novos => {
    setOrdem(novos)
    try { localStorage.setItem(`ordem:${salaId}`, JSON.stringify(novos)) } catch {}
  }
  function soltar(origem, destino) {
    if (destino === undefined || origem === destino || !ids.includes(origem)) return
    const nova = ids.filter(i => i !== origem)
    nova.splice(ids.indexOf(destino), 0, origem)
    guardar(nova)
  }
  // Move todas as cartas selecionadas juntas, como um bloco
  function mover(passo) {
    const bloco = ids.filter(i => sel.includes(i))
    if (!bloco.length) return
    const resto = ids.filter(i => !sel.includes(i))
    const atual = ids.indexOf(bloco[0]) // nada selecionado antes dele
    resto.splice(Math.max(0, Math.min(resto.length, atual + passo)), 0, ...bloco)
    guardar(resto)
  }
  const marcar = id => setSel(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id])
  const jogar = idx => rpc(sala.comprou ? 'baixar' : 'pegar_lixo', { p_cartas: sel, p_jogo: idx })

  // Antes de comprar, o lixo é pego; depois, recebe o descarte
  function tocarLixo() {
    if (!sala.comprou) return rpc('pegar_lixo', { p_cartas: sel, p_jogo: null })
    if (sel.length !== 1) return setAviso('Selecione uma carta para descartar')
    rpc('descartar', { p_carta: sel[0] })
  }

  const Lado = ({ l }) => (
    <section
      className={`lado ${l === minha ? 'meu' : ''}`}
      onClick={() => l === minha && jogando && sel.length && rpc('baixar', { p_cartas: sel, p_jogo: null })}
    >
      <h2>
        {l === minha ? 'Sua mesa' : 'Adversários'}
        <span className="pts">{sala.placar[l]} pts</span>
      </h2>
      <div className="jogos">
        {sala.tres_vermelhos[l].filter(c => !jogando || etapa[c.id]).map(c => <Carta key={c.id} c={c} />)}
        {sala.jogos[l].map((jogo, i) => {
          const t = tipo(jogo)
          return (
            <div
              key={i}
              className={`jogo ${t?.[0] ?? ''}`}
              onClick={e => {
                e.stopPropagation()
                if (l === minha && jogando && (sel.length || !sala.comprou)) jogar(i)
              }}
            >
              <div>{organizar(jogo).map(c => <Carta key={c.id} c={c} />)}</div>
              {t && <small>{t[1]}</small>}
            </div>
          )
        })}
      </div>
    </section>
  )

  const minhaVez = jogando && vez?.user_id === eu
  const nomes = l => jogadores.filter(j => j.assento % 2 === l).map(j => j.nome).join(' e ')
  const empate = sala.placar[0] === sala.placar[1]
  const lider = sala.placar[0] > sala.placar[1] ? 0 : 1
  const fim = `${sala.status}-${sala.rodada}`
  const resumo = ['entre_rodadas', 'encerrado'].includes(sala.status) && visto !== fim

  return (
    <main className={`mesa ${minhaVez ? 'minha-vez' : ''}`}>
      <header className="topo">
        <button className="canto" onClick={sair}>← Sair</button>
        <button className="codigo" onClick={copiar} aria-label="Copiar código da sala">
          <small>Código · toque para copiar</small>
          <b>{copiado ? 'Copiado!' : codigo}</b>
        </button>
        <Chat salaId={salaId} jogadores={jogadores} eu={eu} />
      </header>

      <div className={`turno ${minhaVez ? 'meu-turno' : ''}`} role="status">
        {!jogando
          ? (sala.status === 'aguardando' ? 'Aguardando o início' : 'Fim da partida')
          : minhaVez
            ? <>SUA VEZ<small>{sala.comprou ? 'Baixe jogos ou descarte no lixo' : 'Compre do monte ou pegue o lixo'}</small></>
            : `Vez de ${vez?.nome}`}
      </div>

      <Tempo sala={sala} />

      <div className="rivais">
        {jogadores.filter(j => j.user_id !== eu).map(j => (
          <div key={j.user_id} className={`rival-card ${jogando && j.assento === sala.vez ? 'ativo' : ''}`}>
            <span>
              {j.nome}
              {j.assento % 2 === minha && ' (dupla)'}
              {j.mortos > 0 && ` · ${j.mortos > 1 ? '2 mortos' : 'morto'}`}
            </span>
            <Versos n={j.qtd_cartas - pendentes(j.assento)} />
          </div>
        ))}
      </div>

      {Lado({ l: 1 - minha })}

      <div className="centro">
        <div className="pilha-wrap">
          <button
            className="pilha monte"
            aria-label="Comprar do monte"
            onClick={() => jogando && rpc('comprar_monte')}
          >
            {sala.qtd_monte === 0 && jogando ? 'Vazio' : ''}
          </button>
          <small>Monte ({sala.qtd_monte})</small>
        </div>

        <div className="pilha-wrap">
          <div
            className="pilha lixo"
            role="button"
            tabIndex={0}
            aria-label="Lixo"
            onClick={() => jogando && tocarLixo()}
            onKeyDown={e => e.key === 'Enter' && jogando && tocarLixo()}
          >
            {topo ? <Carta c={topo} /> : 'Lixo'}
          </div>
          <small>Lixo</small>
        </div>

        <div className="mortos" aria-label={`${2 - sala.mortos_retirados} mortos`}>
          <div className="mortos-pilha">
            {Array.from({ length: 2 - sala.mortos_retirados }, (_, i) => <i key={i} className="verso" />)}
          </div>
          <small>Mortos</small>
        </div>
      </div>

      {Lado({ l: minha })}

      {aviso && <p className="aviso" role="status">{aviso}</p>}
      {euJ?.mortos > 0 && <p className="selo">Você pegou {euJ.mortos > 1 ? '2 mortos' : 'o morto'}</p>}
      {assento === 0 && !jogando && sala.status !== 'encerrado' && (
        <button
          className="iniciar"
          onClick={() => rpc(sala.status === 'aguardando' ? 'iniciar_partida' : 'nova_rodada')}
        >
          {sala.status === 'aguardando' ? 'Iniciar partida' : 'Próxima rodada'}
        </button>
      )}

      {jogando && sala.troca && vez?.user_id === eu && (
        <button className="iniciar" onClick={() => rpc('trocar_primeira')}>
          Trocar a carta comprada
          {mao.filter(c => c.id === sala.troca).map(c => ` (${VALOR[c.v] ?? c.v}${NAIPE[c.n]})`)}
        </button>
      )}

      {resumo && (
        <div className="fundo-modal">
          <div className="modal" role="dialog" aria-modal="true">
            <h2>{sala.status === 'encerrado' ? `🏆 ${nomes(lider)} venceu!` : `Fim da partida ${sala.rodada}`}</h2>
            <p>{empate ? 'Jogo empatado' : `${nomes(lider)} na frente por ${Math.abs(sala.placar[0] - sala.placar[1])} pontos`}</p>
            <table>
              <thead>
                <tr><th></th><th>{nomes(0)}</th><th>{nomes(1)}</th></tr>
              </thead>
              <tbody>
                <tr><td>Pontos totais</td><td><b>{sala.placar[0]}</b></td><td><b>{sala.placar[1]}</b></td></tr>
                <tr><td>Canastras na última</td>{[0, 1].map(l => <td key={l}>{sala.jogos[l].filter(j => j.length >= 7).length}</td>)}</tr>
                <tr><td>Mortos pegos</td>{[0, 1].map(l => <td key={l}>{sala.mortos_dupla[l]}</td>)}</tr>
                <tr><td>3 vermelhos</td>{[0, 1].map(l => <td key={l}>{sala.tres_vermelhos[l].length}</td>)}</tr>
              </tbody>
            </table>
            <p>Partidas jogadas: {sala.rodada}</p>
            {sala.status === 'entre_rodadas' && assento === 0 &&
              <button className="primario" onClick={() => rpc('nova_rodada')}>Próxima partida</button>}
            {sala.status === 'encerrado' &&
              <button className="primario" onClick={() => { location.href = location.pathname }}>Voltar ao início</button>}
            <button onClick={() => setVisto(fim)}>Ver a mesa</button>
          </div>
        </div>
      )}

      <footer>
        <nav>
          <button onClick={() => guardar([...mao].sort(porValor).map(c => c.id))}>Por valor</button>
          <button onClick={() => guardar([...mao].sort(porNaipe).map(c => c.id))}>Por naipe</button>
          <button
            disabled={!sel.length}
            aria-label="Mover para a esquerda"
            onClick={() => mover(-1)}
          >
            ◀
          </button>
          <button
            disabled={!sel.length}
            aria-label="Mover para a direita"
            onClick={() => mover(1)}
          >
            ▶
          </button>
        </nav>
        <div className="mao">
          {vista.map(c => (
            <div
              key={c.id}
              draggable
              onDragStart={e => e.dataTransfer.setData('text', c.id)}
              onDragOver={e => e.preventDefault()}
              onDrop={e => soltar(Number(e.dataTransfer.getData('text')), c.id)}
            >
              <Carta c={c} marcada={sel.includes(c.id)} onClick={() => marcar(c.id)} />
            </div>
          ))}
        </div>
      </footer>
    </main>
  )
}