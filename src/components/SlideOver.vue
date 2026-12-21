<template>
  <teleport to="body">
    <div v-if="isOpen" class="fixed inset-0 z-[100]">
      <!-- Backdrop -->
      <div class="absolute inset-0 bg-black/60" @click="onClose" />

      <!-- Panel -->
      <div class="absolute inset-y-0 right-0 flex h-full">
        <section
          class="overlay-glass h-full w-[85vw] max-w-md border-l border-[var(--lift-overlay-edge)] shadow-[inset_1px_0_0_#ffffff14,-12px_0_40px_#00000090] flex flex-col"
          :style="safeAreaStyle"
          role="dialog"
          aria-modal="true"
        >
          <!-- Header -->
          <div class="flex items-center justify-between px-4 pt-[calc(var(--top-bar)+0.75rem)] pb-3 border-b border-[var(--lift-overlay-divider)] sticky top-0 z-40">
            <h3 class="text-white font-semibold text-base">{{ title }}</h3>
            <button type="button" class="text-dark-400 hover:text-white" @click="onClose" aria-label="Close">
              <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          <!-- Body -->
          <div class="flex-1 overflow-y-auto px-4 py-3 relative">
            <slot />
          </div>

          <!-- Footer (optional slot) -->
          <div v-if="$slots.footer" class="px-4 py-3 border-t border-[var(--lift-overlay-divider)]">
            <slot name="footer" />
          </div>
        </section>
      </div>
    </div>
  </teleport>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, computed } from 'vue'
import { useBodyScrollLock } from '@/composables/useBodyScrollLock'

const props = withDefaults(defineProps<{
  isOpen: boolean
  title?: string
}>(), {
  title: 'Panel'
})

const emit = defineEmits<{ (e: 'close'): void }>()

const onClose = () => emit('close')

// Shared with the bottom sheets, so one closing as this opens can't undo the lock
useBodyScrollLock(() => props.isOpen)

const handleKeydown = (e: KeyboardEvent) => {
  if (e.key === 'Escape' && props.isOpen) onClose()
}

onMounted(() => {
  document.addEventListener('keydown', handleKeydown)
})

onBeforeUnmount(() => {
  document.removeEventListener('keydown', handleKeydown)
})

const safeAreaStyle = computed(() => ({
  paddingBottom: 'env(safe-area-inset-bottom)'
}))
</script>


