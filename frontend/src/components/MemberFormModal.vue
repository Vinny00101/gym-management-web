<script setup lang="ts">
import { reactive, ref } from 'vue'
import BaseModal from './BaseModal.vue'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/http'
import type { Member } from '@/lib/types'

const props = defineProps<{ member?: Member }>()
const emit = defineEmits<{ close: []; saved: [member: Member] }>()
const form = reactive({ name: props.member?.name ?? '', email: props.member?.email ?? '', password: '' })
const saving = ref(false)
const error = ref('')

async function save() {
  saving.value = true
  error.value = ''
  const name = form.name.trim()
  const email = form.email.trim()
  try {
    emit('saved', props.member
      ? await api.updateMember(props.member.id, { name, email })
      : await api.createMember({ name, email, password: form.password }))
  } catch (reason) {
    error.value = errorMessage(reason)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <BaseModal :title="member ? 'Editar membro' : 'Cadastrar membro'" @close="emit('close')">
    <form class="form" @submit.prevent="save">
      <label class="field"><span>Nome</span><input v-model="form.name" class="input" required maxlength="120" pattern=".*\S.*" autocomplete="off" autofocus></label>
      <label class="field"><span>E-mail</span><input v-model="form.email" class="input" type="email" required maxlength="254" autocomplete="off"></label>
      <label v-if="!member" class="field">
        <span>Senha de acesso</span>
        <input v-model="form.password" class="input" type="password" required minlength="8" maxlength="128" autocomplete="new-password">
        <small>De 8 a 128 caracteres. O membro usa esta senha para entrar.</small>
      </label>
      <p v-if="error" class="form-error" role="alert">{{ error }}</p>
      <div class="row">
        <button class="btn primary" :disabled="saving">{{ saving ? 'Salvando…' : member ? 'Salvar alterações' : 'Cadastrar membro' }}</button>
        <button class="btn" type="button" @click="emit('close')">Cancelar</button>
      </div>
    </form>
  </BaseModal>
</template>
