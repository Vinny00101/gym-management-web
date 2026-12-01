import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { api } from '@/lib/api'
import { bindSession, refreshSession, setAccessToken } from '@/lib/http'
import type { LoginResult, SessionUser } from '@/lib/types'
import { useDirectory } from './directory'

export const useAuth = defineStore('auth', () => {
  const user = ref<SessionUser | null>(null)
  const role = computed(() => user.value?.role)
  let boot: Promise<void> | null = null

  function accept(result: LoginResult) {
    // Outra aba entrou com outra conta: recarrega para não misturar dados.
    const switched = user.value !== null && user.value.id !== result.user.id
    setAccessToken(result.accessToken)
    user.value = result.user
    if (switched) window.location.assign('/')
  }
  function clear() {
    setAccessToken(null)
    user.value = null
    useDirectory().clear()
  }

  bindSession({
    session: accept,
    expired: () => {
      clear()
      const here = window.location.pathname + window.location.search
      window.location.assign(`/login?next=${encodeURIComponent(here)}`)
    },
  })

  /** Tenta recuperar a sessão pelo cookie uma única vez, ao abrir o app. */
  function restore() {
    boot ??= refreshSession().catch(() => undefined)
    return boot
  }
  async function login(email: string, password: string) {
    const result = await api.login(email, password)
    clear()
    accept(result)
  }
  async function logout() {
    await api.logout()
    clear()
  }

  return { user, role, restore, login, logout }
})
