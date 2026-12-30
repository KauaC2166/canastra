import { useEffect, useState } from 'react'

export function formatar(seg) {
  const h = Math.floor(seg / 3600)
  const m = String(Math.floor(seg / 60) % 60).padStart(2, '0')
  const s = String(seg % 60).padStart(2, '0')
  return h ? `${h}:${m}:${s}` : `${m}:${s}`
}

export default function Tempo({ sala }) {
  const [agora, setAgora] = useState(Date.now())

  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])

  if (!sala.inicio_partida) return null
  const fim = sala.status === 'jogando' ? agora : Date.parse(sala.fim_partida)
  const partida = Math.max(0, Math.floor((fim - Date.parse(sala.inicio_partida)) / 1000))
  // tempo_jogado só inclui as partidas já terminadas
  const jogo = sala.tempo_jogado + (sala.status === 'jogando' ? partida : 0)

  return (
    <div className="tempo">
      <span>Partida {sala.rodada}: <b>{formatar(partida)}</b></span>
      <span>Jogo: <b>{formatar(jogo)}</b></span>
    </div>
  )
}