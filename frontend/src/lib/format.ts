import type { PlanAction, Role, UserStatus } from './types'

export const ROLE_LABEL: Record<Role, string> = { admin: 'Administrador', trainer: 'Instrutor', member: 'Membro' }
export const STATUS_LABEL: Record<UserStatus, string> = { active: 'Ativo', inactive: 'Inativo', suspended: 'Suspenso' }
export const ACTION_LABEL: Record<PlanAction, string> = {
  created: 'Plano criado',
  updated: 'Plano editado',
  divisionAdded: 'Divisão adicionada',
  exerciseAdded: 'Exercício adicionado',
  assigned: 'Definido como treino de um membro',
}

const TZ = 'America/Sao_Paulo'
const isoDay = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' })
const clock = new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' })
const dayMonth = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', day: '2-digit', month: 'short' })
const longDay = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' })
const fullDay = new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, dateStyle: 'short' })
const monthYear = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', month: 'long', year: 'numeric' })

const utc = (day: string) => new Date(`${day}T00:00:00Z`)

/** Dia atual da academia (YYYY-MM-DD), na mesma zona usada pela API. */
export const today = () => isoDay.format(new Date())
export function addDays(day: string, amount: number) {
  const date = utc(day)
  date.setUTCDate(date.getUTCDate() + amount)
  return date.toISOString().slice(0, 10)
}
export function daysBetween(from: string, to: string) {
  const days: string[] = []
  for (let day = from; day <= to; day = addDays(day, 1)) days.push(day)
  return days
}

export const formatDay = (day: string) => dayMonth.format(utc(day.slice(0, 10))).replace(' de ', ' ').replace('.', '')
export const formatLongDay = (day: string) => longDay.format(utc(day.slice(0, 10)))
export const formatMonth = (month: string) => monthYear.format(utc(`${month.slice(0, 7)}-01`))
export const formatTime = (instant: string) => clock.format(new Date(instant))
export const formatDate = (instant: string) => fullDay.format(new Date(instant))
export const formatDateTime = (instant: string) => `${formatDate(instant)} às ${formatTime(instant)}`
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

export const initials = (name: string) => {
  const parts = name.trim().split(/\s+/)
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? (parts.at(-1)?.[0] ?? '') : '')).toUpperCase()
}
export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name
export function greeting() {
  const hour = Number(clock.format(new Date()).slice(0, 2))
  return hour >= 5 && hour < 12 ? 'Bom dia' : hour >= 12 && hour < 18 ? 'Boa tarde' : 'Boa noite'
}
export const normalize = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
