import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { api } from '@/lib/api'
import type { Member, Staff } from '@/lib/types'

/** Nomes em memória: check-ins e eventos de plano trazem só ids. */
export const useDirectory = defineStore('directory', () => {
  const members = ref<Member[]>([])
  const staff = ref<Staff[]>([])
  const trainers = computed(() => staff.value.filter((person) => person.role === 'trainer'))
  const names = computed(() => new Map(members.value.map((member) => [member.id, member.name])))
  let generation = 0

  async function loadMembers() {
    const started = generation
    const all: Member[] = []
    for (let page = 1, pages = 1; page <= pages; page++) {
      const result = await api.members({ page, limit: 100 })
      all.push(...result.data)
      pages = result.totalPages
    }
    if (started === generation) members.value = all
    return all
  }
  /** Só o admin pode listar a equipe. */
  async function loadStaff() {
    const started = generation
    const all = await api.staff()
    if (started === generation) staff.value = all
    return all
  }
  function clear() {
    generation++
    members.value = []
    staff.value = []
  }
  const nameOf = (id: number) => names.value.get(id) ?? `Membro nº ${id}`

  return { members, staff, trainers, loadMembers, loadStaff, clear, nameOf }
})
