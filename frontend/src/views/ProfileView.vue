<script setup lang="ts">
import AsyncBlock from '@/components/AsyncBlock.vue'
import EmptyState from '@/components/EmptyState.vue'
import PersonCell from '@/components/PersonCell.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { api } from '@/lib/api'
import { useAsync } from '@/lib/use-async'

const { data, error, loading, run } = useAsync(api.me)
</script>

<template>
  <div class="stack">
    <h1 class="title">Meu perfil</h1>
    <AsyncBlock :loading="loading" :error="error" :ready="!!data" @retry="run">
      <div v-if="data" class="grid">
        <section class="card">
          <div class="card-head"><h2>Dados</h2><StatusBadge :status="data.status" /></div>
          <dl class="pairs">
            <div><dt>Nome</dt><dd>{{ data.name }}</dd></div>
            <div><dt>E-mail</dt><dd>{{ data.email }}</dd></div>
            <div><dt>Número de membro</dt><dd class="num">{{ data.id }}</dd></div>
          </dl>
        </section>
        <section class="card">
          <div class="card-head"><h2>Instrutor responsável</h2></div>
          <PersonCell v-if="data.instructor" :name="data.instructor.name" :detail="data.instructor.email" />
          <EmptyState v-else title="Sem instrutor" text="A academia ainda vai definir quem acompanha você." />
        </section>
      </div>
    </AsyncBlock>
  </div>
</template>
