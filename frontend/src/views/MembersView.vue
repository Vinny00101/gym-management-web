<script setup lang="ts">
import { ChevronRight, Search, UserPlus } from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import AsyncBlock from '@/components/AsyncBlock.vue'
import EmptyState from '@/components/EmptyState.vue'
import MemberFormModal from '@/components/MemberFormModal.vue'
import PagerBar from '@/components/PagerBar.vue'
import PersonCell from '@/components/PersonCell.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { api } from '@/lib/api'
import { STATUS_LABEL, normalize } from '@/lib/format'
import type { Member, UserStatus } from '@/lib/types'
import { useAsync } from '@/lib/use-async'
import { useAuth } from '@/stores/auth'
import { useDirectory } from '@/stores/directory'
import { useToast } from '@/stores/toast'

const auth = useAuth()
const toast = useToast()
const directory = useDirectory()
const router = useRouter()
const status = ref<UserStatus | ''>('')
const search = ref('')
const page = ref(1)
const creating = ref(false)
const limit = 12
const options: [UserStatus | '', string][] = [['', 'Todos'], ...(Object.entries(STATUS_LABEL) as [UserStatus, string][])]

const term = computed(() => normalize(search.value.trim()))
// A API filtra por situação, mas não por texto: a busca usa a lista completa.
const { data, error, loading, run } = useAsync(async () => {
  if (!term.value) {
    const result = await api.members({ status: status.value, page: page.value, limit })
    return { items: result.data, total: result.total }
  }
  const all = directory.members.length ? directory.members : await directory.loadMembers()
  const found = all.filter(
    (m) => (!status.value || m.status === status.value) && normalize(`${m.name} ${m.email}`).includes(term.value),
  )
  return { items: found.slice((page.value - 1) * limit, page.value * limit), total: found.length }
})
let timer: ReturnType<typeof setTimeout> | undefined
watch([status, term], () => {
  page.value = 1
  clearTimeout(timer)
  timer = setTimeout(run, 200)
})
function go(to: number) {
  page.value = to
  void run()
}
function created(member: Member) {
  creating.value = false
  directory.members = []
  toast.ok(`${member.name} agora é membro.`)
  void router.push(`/membros/${member.id}`)
}
</script>

<template>
  <div class="stack">
    <header class="page-head">
      <h1 class="title">{{ auth.role === 'trainer' ? 'Meus membros' : 'Membros' }}</h1>
      <button v-if="auth.role === 'admin'" class="btn primary" type="button" @click="creating = true"><UserPlus :size="18" /> Cadastrar membro</button>
    </header>
    <div class="row between">
      <div class="segmented" role="group" aria-label="Situação">
        <button v-for="[value, label] in options" :key="value" type="button" :aria-pressed="status === value" @click="status = value">{{ label }}</button>
      </div>
      <label class="with-icon search"><span class="sr-only">Buscar membro</span><Search :size="16" /><input v-model="search" class="input" type="search" placeholder="Buscar por nome ou e-mail"></label>
    </div>
    <section class="card">
      <AsyncBlock :loading="loading" :error="error" :ready="!!data" @retry="run">
        <template v-if="data?.items.length">
          <div class="table-wrap">
            <table class="table">
              <thead><tr><th scope="col">Membro</th><th scope="col">Situação</th><th scope="col"><span class="sr-only">Abrir</span></th></tr></thead>
              <tbody>
                <tr v-for="member in data.items" :key="member.id">
                  <td><RouterLink :to="`/membros/${member.id}`"><PersonCell :name="member.name" :detail="member.email" /></RouterLink></td>
                  <td><StatusBadge :status="member.status" /></td>
                  <td class="end"><RouterLink class="icon-btn" :to="`/membros/${member.id}`" :aria-label="`Abrir ${member.name}`"><ChevronRight :size="18" /></RouterLink></td>
                </tr>
              </tbody>
            </table>
          </div>
          <PagerBar :page="page" :page-size="limit" :total="data.total" @go="go" />
        </template>
        <EmptyState v-else title="Nenhum membro encontrado" :text="status || term ? 'Mude o filtro ou a busca.' : auth.role === 'trainer' ? 'O administrador associa os membros a você.' : 'Cadastre o primeiro membro da academia.'" />
      </AsyncBlock>
    </section>
    <MemberFormModal v-if="creating" @close="creating = false" @saved="created" />
  </div>
</template>

<style scoped>
.search { width: 280px; max-width: 100%; }
</style>
