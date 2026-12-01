import { ref, watchEffect } from 'vue'

export type Theme = 'light' | 'dark'

const KEY = 'constancyfit-theme' // o index.html lê a mesma chave antes de o app carregar
const system = window.matchMedia('(prefers-color-scheme: light)')

function stored(): Theme | null {
  try {
    const value = localStorage.getItem(KEY)
    return value === 'light' || value === 'dark' ? value : null
  } catch {
    return null // armazenamento bloqueado: vale a preferência do sistema
  }
}
const preferred = (): Theme => stored() ?? (system.matches ? 'light' : 'dark')

export const theme = ref<Theme>(preferred())

watchEffect(() => {
  document.documentElement.dataset.theme = theme.value
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.value === 'light' ? '#f4f5f1' : '#17191c')
})

// Sem escolha salva, acompanha o sistema; com escolha, acompanha as outras abas.
system.addEventListener('change', () => (theme.value = preferred()))
window.addEventListener('storage', (event) => {
  if (event.key === KEY || event.key === null) theme.value = preferred()
})

export function toggleTheme() {
  theme.value = theme.value === 'light' ? 'dark' : 'light'
  try {
    localStorage.setItem(KEY, theme.value)
  } catch {
    // Sem armazenamento, a escolha vale até recarregar.
  }
}
