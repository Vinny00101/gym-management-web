<script setup lang="ts">
import { X } from '@lucide/vue'
import { onMounted, ref, useId } from 'vue'

defineProps<{ title: string }>()
const emit = defineEmits<{ close: [] }>()
const dialog = ref<HTMLDialogElement>()
const id = useId()

// <dialog> nativo: prende o foco e trata Esc sem código extra.
onMounted(() => dialog.value?.showModal())
</script>

<template>
  <dialog ref="dialog" class="modal glass" :aria-labelledby="id" @cancel.prevent="emit('close')">
    <header>
      <h2 :id="id">{{ title }}</h2>
      <button class="icon-btn" type="button" aria-label="Fechar" @click="emit('close')"><X :size="18" /></button>
    </header>
    <slot />
  </dialog>
</template>

<style scoped>
.modal { width: min(480px, calc(100vw - 32px)); max-height: calc(100dvh - 32px); overflow-y: auto; border-radius: var(--radius-card); padding: 24px; color: inherit; }
.modal::backdrop { background: var(--scrim); backdrop-filter: blur(3px); }
header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; }
h2 { font-size: 18px; font-weight: 600; }
</style>
