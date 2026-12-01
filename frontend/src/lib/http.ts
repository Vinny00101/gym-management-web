import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios'
import type { LoginResult } from './types'

type RetriableConfig = InternalAxiosRequestConfig & { retried?: boolean }

export const http = axios.create({ baseURL: '/api/v1', timeout: 15_000 })

// O access token fica só em memória; quem sobrevive ao F5 é o cookie httpOnly.
let accessToken: string | null = null
let onSession: (result: LoginResult) => void = () => {}
let onExpired: () => void = () => {}

export function setAccessToken(token: string | null) {
  accessToken = token
}

export function bindSession(handlers: { session: typeof onSession; expired: typeof onExpired }) {
  onSession = handlers.session
  onExpired = handlers.expired
}

let refreshing: Promise<void> | null = null

async function requestRefresh() {
  const { data } = await axios.post<LoginResult>('/api/v1/auth/refresh', {}, { timeout: 15_000 })
  onSession(data)
}

/**
 * Renova a sessão. O refresh token é rotacionado a cada uso, então duas
 * renovações simultâneas com o mesmo cookie derrubariam a segunda: a promise
 * compartilhada serializa na aba e o Web Lock serializa entre abas.
 */
export function refreshSession(): Promise<void> {
  refreshing ??= Promise.resolve(
    navigator.locks ? navigator.locks.request('constancyfit-refresh', requestRefresh) : requestRefresh(),
  ).finally(() => {
    refreshing = null
  })
  return refreshing
}

export function statusOf(error: unknown): number | undefined {
  return axios.isAxiosError(error) ? error.response?.status : undefined
}

http.interceptors.request.use((config) => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`
  return config
})

http.interceptors.response.use(undefined, async (error: AxiosError) => {
  const config = error.config as RetriableConfig | undefined
  if (error.response?.status !== 401 || !config || config.retried || config.url?.startsWith('/auth/')) {
    throw error
  }
  config.retried = true
  try {
    await refreshSession()
  } catch (refreshError) {
    // Só encerra quando a API recusa; falha de rede não derruba a sessão.
    if (statusOf(refreshError) === 401) onExpired()
    throw refreshError
  }
  return http(config)
})

const TRANSLATED: Record<string, string> = {
  'A record with the provided unique value already exists.': 'Esse registro já existe.',
  'Internal server error': 'O servidor encontrou um erro. Tente novamente.',
}

export function errorMessage(error: unknown): string {
  if (!axios.isAxiosError(error)) return 'Algo deu errado. Tente novamente.'
  if (!error.response) return 'Não foi possível conectar à API. Verifique se ela está no ar.'
  const { status } = error.response
  const body = error.response.data as { message?: string; details?: string[]; requestId?: string } | undefined
  if (status === 429) return 'Muitas tentativas. Aguarde um minuto e tente de novo.'
  if (body?.details?.length) return `Revise os dados: ${body.details.join('; ')}`
  const message = (body?.message && (TRANSLATED[body.message] ?? body.message)) || 'Não foi possível concluir a operação. Verifique se a API está no ar.'
  return status >= 500 && body?.requestId ? `${message} (código ${body.requestId})` : message
}
