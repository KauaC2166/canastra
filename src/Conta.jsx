import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { formatar } from './Tempo'

// O Supabase exige e-mail: geramos um interno a partir do nickname
const email = nick => `${nick.slice(1)}@jogadores.canastrinhas.app`

export default function Conta({ nick, onNick }) {
  const [tela, setTela] = useState(null) // 'entrar' | 'stats' | 'ranking'
  const [usuario, setUsuario] = useState('@')
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState('')
  const [linhas, setLinhas] = useState([])

  async function carregarPerfil() {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session || session.user.is_anonymous) return onNick(null)
    const { data } = await supabase.rpc('registrar_perfil')
    onNick(data ?? null)
  }
  useEffect(() => { carregarPerfil() }, [])

  async function autenticar(criar) {
    setErro('')
    if (!/^@[a-z0-9_]{3,20}$/.test(usuario)) return setErro('Use @ seguido de 3 a 20 letras, números ou _')
    if (senha.length < 6) return setErro('A senha precisa de ao menos 6 caracteres')
    const dados = { email: email(usuario), password: senha }
    const { error } = criar
      ? await supabase.auth.signUp(dados)
      : await supabase.auth.signInWithPassword(dados)
    if (error) return setErro(criar ? `Não foi possível criar (o nickname pode já existir): ${error.message}` : 'Nickname ou senha incorretos')
    setSenha('')
    await carregarPerfil()
    setTela(null)
  }

  async function sair() {
    await supabase.auth.signOut()
    onNick(null)
  }

  async function abrir(qual) {
    setErro('')
    setLinhas([])
    setTela(qual)
    const { data, error } = qual === 'ranking'
      ? await supabase.rpc('ranking')
      : await supabase.from('resultados').select().order('jogado_em', { ascending: false })
    if (error) return setErro(error.message)
    setLinhas(data)
  }

  const total = linhas.length
  const vitorias = linhas.filter(l => l.venceu).length
  const numeros = [
    ['Jogos', total],
    ['Tempo jogado', formatar(linhas.reduce((t, l) => t + (l.duracao ?? 0), 0))],
    ['Vitórias', vitorias],
    ['Derrotas', total - vitorias],
    ['Aproveitamento', total ? `${Math.round(vitorias / total * 100)}%` : '-'],
    ['Média de pontos', total ? Math.round(linhas.reduce((t, l) => t + l.pontos, 0) / total) : '-'],
    ['Recorde', total ? Math.max(...linhas.map(l => l.pontos)) : '-'],
  ]

  return (
    <>
      <div className="conta-botoes">
        {nick ? (
          <>
            <button onClick={() => abrir('stats')}>Estatísticas</button>
            <button onClick={sair}>Sair da conta</button>
          </>
        ) : <button onClick={() => { setErro(''); setTela('entrar') }}>Entrar / criar conta</button>}
        <button onClick={() => abrir('ranking')}>🏆 Ranking</button>
      </div>

      {tela && (
        <div className="fundo-modal">
          <div className={`modal ${tela === 'stats' ? 'largo' : ''}`} role="dialog" aria-modal="true">
            {tela === 'entrar' && (
              <>
                <h2>Sua conta</h2>
                <input aria-label="Nickname" autoCapitalize="none" value={usuario}
                  onChange={e => setUsuario('@' + e.target.value.replace(/[@\s]/g, '').toLowerCase())} />
                <input aria-label="Senha" type="password" placeholder="Senha" value={senha}
                  onChange={e => setSenha(e.target.value)} />
                <button className="primario" onClick={() => autenticar(false)}>Entrar</button>
                <button onClick={() => autenticar(true)}>Criar conta</button>
                <small>Sem e-mail não há recuperação de senha. Guarde a sua.</small>
              </>
            )}
            {tela === 'stats' && (
              <>
                <h2>{nick}</h2>
                <div className="numeros">
                  {numeros.map(([rotulo, v]) => <div key={rotulo}><b>{v}</b>{rotulo}</div>)}
                </div>
                <table>
                  <thead><tr><th>Data</th><th>Partidas</th><th>Placar</th><th>Resultado</th><th>Adversário</th><th>Tempo</th></tr></thead>
                  <tbody>
                    {linhas.map(l => (
                      <tr key={l.id}>
                        <td>{new Date(l.jogado_em).toLocaleDateString('pt-BR')}</td>
                        <td>{l.partidas}</td>
                        <td>{l.pontos} x {l.pontos_adv}</td>
                        <td>{l.venceu ? 'Vitória' : 'Derrota'}</td>
                        <td>{l.adversarios || '-'}</td>
                        <td>{l.duracao == null ? '-' : formatar(l.duracao)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
            {tela === 'ranking' && (
              <>
                <h2>Ranking de vitórias</h2>
                <table>
                  <thead><tr><th>#</th><th>Jogador</th><th>Vitórias</th><th>Jogos</th></tr></thead>
                  <tbody>
                    {linhas.map((l, i) => (
                      <tr key={l.nick} className={l.nick === nick ? 'eu' : ''}>
                        <td>{i + 1}</td><td>{l.nick}</td><td>{l.vitorias}</td><td>{l.partidas}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
            {erro && <p className="aviso">{erro}</p>}
            <button onClick={() => setTela(null)}>Fechar</button>
          </div>
        </div>
      )}
    </>
  )
}