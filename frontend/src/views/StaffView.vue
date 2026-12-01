<script setup lang="ts">
import { UserPlus } from '@lucide/vue'
import { reactive, ref } from 'vue'
import AsyncBlock from '@/components/AsyncBlock.vue'
import PersonCell from '@/components/PersonCell.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { api } from '@/lib/api'
import { ROLE_LABEL } from '@/lib/format'
import { errorMessage } from '@/lib/http'
import type { Role } from '@/lib/types'
import { useAsync } from '@/lib/use-async'
import { useDirectory } from '@/stores/directory'
import { useToast } from '@/stores/toast'

const directory = useDirectory()
const toast = useToast()
const form = reactive({ name: '', email: '', password: '', role: 'trainer' as Role })
const saving = ref(false)
const formError = ref('')
const { data, error, loading, run } = useAsync(directory.loadStaff)

async function save() {
  saving.value = true
  formError.value = ''
  try {
    const person = await api.createStaff({ ...form, name: form.name.trim(), email: form.email.trim() })
    void run()
    toast.ok(person.role === 'trainer' ? `${person.name} agora é instrutor.` : `${person.name} agora é administrador.`)
    Object.assign(form, { name: '', email: '', password: '' })
  } catch (reason) {
    formError.value = errorMessage(reason)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="stack">
    <h1 class="title">Equipe</h1>
    <div class="grid">
      <section class="card">
        <div class="card-head"><h2>Cadastrar pessoa</h2></div>
        <form class="form" @submit.prevent="save">
          <div class="field">
            <span id="role-label">Papel</span>
            <div class="segmented" role="group" aria-labelledby="role-label">
              <button type="button" :aria-pressed="form.role === 'trainer'" @click="form.role = 'trainer'">Instrutor</button>
              <button type="button" :aria-pressed="form.role === 'admin'" @click="form.role = 'admin'">Administrador</button>
            </div>
          </div>
          <label class="field"><span>Nome</span><input v-model="form.name" class="input" required maxlength="120" pattern=".*\S.*" autocomplete="off"></label>
          <label class="field"><span>E-mail</span><input v-model="form.email" class="input" type="email" required maxlength="254" autocomplete="off"></label>
          <label class="field"><span>Senha de acesso</span><input v-model="form.password" class="input" type="password" required minlength="8" maxlength="128" autocomplete="new-password"><small>De 8 a 128 caracteres.</small></label>
          <p v-if="formError" class="form-error" role="alert">{{ formError }}</p>
          <button class="btn primary" :disabled="saving"><UserPlus :size="18" /> {{ saving ? 'Salvando…' : form.role === 'trainer' ? 'Cadastrar instrutor' : 'Cadastrar administrador' }}</button>
        </form>
      </section>
      <section class="card">
        <div class="card-head"><h2>Pessoas cadastradas</h2></div>
        <AsyncBlock :loading="loading" :error="error" :ready="!!data" @retry="run">
          <ul class="list">
            <li v-for="person in directory.staff" :key="person.id">
              <PersonCell :name="person.name" :detail="person.email" />
              <span class="row"><span class="muted small">{{ ROLE_LABEL[person.role] }}</span><StatusBadge v-if="person.status !== 'active'" :status="person.status" /></span>
            </li>
          </ul>
        </AsyncBlock>
      </section>
    </div>
  </div>
</template>
