import { useEffect, useState } from 'react'
import { supabase } from './supabase'

export default function Chat({ salaId, jogadores, eu }) {
  const [msgs, setMsgs] = useState([])
  const [texto, setTexto] = useState('')
  const [aberto, setAberto] = useState(false)
  const [lida, setLida] = useState(0)

  useEffect(() => {
    const carregar = async () => {
      const { data } = await supabase.from('mensagens').select()
        .eq('sala_id', salaId).order('id', { ascending: false }).limit(50)
      setMsgs((data ?? []).reverse())
    }
    const canal = supabase.channel(`chat:${salaId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'mensagens', filter: `sala_id=eq.${salaId}` }, carregar)
      .subscribe(st => st === 'SUBSCRIBED' && carregar())
    return () => { supabase.removeChannel(canal) }
  }, [salaId])

  const ultima = msgs.at(-1)?.id ?? 0
  useEffect(() => { if (aberto) setLida(ultima) }, [aberto, ultima])
  const novas = msgs.filter(m => m.id > lida && m.user_id !== eu).length

  async function enviar() {
    if (!texto.trim()) return
    const { error } = await supabase.from('mensagens').insert({ sala_id: salaId, texto: texto.trim() })
    if (!error) setTexto('')
  }

  return (
    <>
      <button className="canto direita" onClick={() => setAberto(!aberto)}>💬 Chat{!aberto && novas > 0 && ` (${novas})`}</button>
      {aberto && (
        <aside className="chat">
          <header><b>Chat da sala</b><button onClick={() => setAberto(false)}>Fechar</button></header>
          <div className="mensagens">
            {msgs.map(m => <p key={m.id}><b>{jogadores.find(j => j.user_id === m.user_id)?.nome ?? 'Jogador'}:</b> {m.texto}</p>)}
          </div>
          <div className="envio">
            <input value={texto} maxLength={300} placeholder="Mensagem" onChange={e => setTexto(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && enviar()} />
            <button onClick={enviar}>Enviar</button>
          </div>
        </aside>
      )}
    </>
  )
}