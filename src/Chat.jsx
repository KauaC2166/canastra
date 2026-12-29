import { useEffect, useState } from 'react'
import { supabase } from './supabase'

export default function Chat({ salaId, jogadores }) {
  const [msgs, setMsgs] = useState([])
  const [texto, setTexto] = useState('')

  useEffect(() => {
    const carregar = async () => {
      const { data } = await supabase.from('mensagens').select()
        .eq('sala_id', salaId).order('id', { ascending: false }).limit(50)
      setMsgs((data ?? []).reverse())
    }
    const canal = supabase.channel(`chat:${salaId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'mensagens',
        filter: `sala_id=eq.${salaId}` }, carregar)
      .subscribe(st => st === 'SUBSCRIBED' && carregar())
    return () => { supabase.removeChannel(canal) }
  }, [salaId])

  async function enviar() {
    if (!texto.trim()) return
    const { error } = await supabase.from('mensagens')
      .insert({ sala_id: salaId, texto: texto.trim() })
    if (!error) setTexto('')
  }

  const nome = id => jogadores.find(j => j.user_id === id)?.nome ?? 'Jogador'

  return (
    <details>
      <summary>Chat ({msgs.length})</summary>
      <div className="mensagens">
        {msgs.map(m => <p key={m.id}><b>{nome(m.user_id)}:</b> {m.texto}</p>)}
      </div>
      <div>
        <input value={texto} maxLength={300} placeholder="Mensagem"
          onChange={e => setTexto(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && enviar()} />
        <button onClick={enviar}>Enviar</button>
      </div>
    </details>
  )
}