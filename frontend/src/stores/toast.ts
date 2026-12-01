import { defineStore } from 'pinia'
import { ref } from 'vue'
import { errorMessage } from '@/lib/http'

export const useToast = defineStore('toast', () => {
  const items = ref<{ id: number; kind: 'ok' | 'error'; text: string }[]>([])
  let next = 1
  function dismiss(id: number) {
    items.value = items.value.filter((item) => item.id !== id)
  }
  function push(kind: 'ok' | 'error', text: string) {
    const id = next++
    items.value.push({ id, kind, text })
    setTimeout(() => dismiss(id), kind === 'ok' ? 4500 : 8000)
  }
  return { items, dismiss, ok: (text: string) => push('ok', text), fail: (error: unknown) => push('error', errorMessage(error)) }
})
