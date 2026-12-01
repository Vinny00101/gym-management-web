<script setup lang="ts">
import { defineAsyncComponent } from 'vue'
import { useAuth } from '@/stores/auth'

const auth = useAuth()
const AdminHome = defineAsyncComponent(() => import('./home/AdminHome.vue'))
const TrainerHome = defineAsyncComponent(() => import('./home/TrainerHome.vue'))
const MemberHome = defineAsyncComponent(() => import('./home/MemberHome.vue'))
</script>

<template>
  <div>
    <AdminHome v-if="auth.role === 'admin'" />
    <TrainerHome v-else-if="auth.role === 'trainer'" />
    <MemberHome v-else-if="auth.role === 'member'" />
  </div>
</template>
