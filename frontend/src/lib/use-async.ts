import { onScopeDispose, ref, shallowRef } from 'vue'
import { errorMessage } from './http'

/** Estado de uma consulta. Respostas atrasadas de chamadas antigas são descartadas. */
export function useAsync<T>(load: () => Promise<T>) {
  const data = shallowRef<T>()
  const error = ref('')
  const loading = ref(false)
  let current = 0

  async function run() {
    const call = ++current
    loading.value = true
    error.value = ''
    try {
      const result = await load()
      if (call === current) data.value = result
    } catch (reason) {
      if (call === current) error.value = errorMessage(reason)
    } finally {
      if (call === current) loading.value = false
    }
  }

  onScopeDispose(() => {
    current++
  })
  void run()
  return { data, error, loading, run }
}
