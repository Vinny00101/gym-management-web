<script setup lang="ts">
import { ref } from 'vue'
import AsyncBlock from '@/components/AsyncBlock.vue'
import EmptyState from '@/components/EmptyState.vue'
import PagerBar from '@/components/PagerBar.vue'
import PersonCell from '@/components/PersonCell.vue'
import { api } from '@/lib/api'
import { formatDate } from '@/lib/format'
import { useAsync } from '@/lib/use-async'

const page = ref(1)
const pageSize = 12
const { data, error, loading, run } = useAsync(() => api.inactiveMembers({ page: page.value, pageSize }))
function go(to: number) {
  page.value = to
  void run()
}
</script>

<template>
  <div class="stack">
    <header><h1 class="title">Sem frequência</h1><p class="muted">Membros ativos sem check-in há mais de 30 dias.</p></header>
    <section class="card">
      <AsyncBlock :loading="loading" :error="error" :ready="!!data" @retry="run">
        <template v-if="data?.items.length">
          <div class="table-wrap">
            <table class="table">
              <thead><tr><th scope="col">Membro</th><th scope="col">Último check-in</th></tr></thead>
              <tbody>
                <tr v-for="item in data.items" :key="item.id">
                  <td><RouterLink :to="`/membros/${item.id}`"><PersonCell :name="item.name" :detail="item.email" /></RouterLink></td>
                  <td class="num">{{ item.lastCheckIn ? formatDate(item.lastCheckIn) : 'Nunca' }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <PagerBar :page="page" :page-size="pageSize" :total="data.total" @go="go" />
        </template>
        <EmptyState v-else title="Todos em dia" text="Nenhum membro ativo está há mais de 30 dias sem vir." />
      </AsyncBlock>
    </section>
  </div>
</template>
