<template>
  <!-- Mobile Browser Blocker - Full Screen -->
  <div v-if="isBlocking" class="mobile-browser-banner fixed inset-0 z-[9999] bg-dark-900 flex items-center justify-center overflow-hidden px-6 py-8">
    <div class="max-w-md w-full text-center">
      <!-- App Icon -->
      <div class="w-24 h-24 bg-primary-500 rounded-2xl mx-auto mb-8 flex items-center justify-center">
        <svg class="w-12 h-12 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
        </svg>
      </div>

      <!-- Title -->
              <h1 class="text-2xl font-bold text-white mb-4">LIFT</h1>
      
      <!-- Subtitle -->
      <p class="text-dark-300 mb-8">Training log with full control over your workouts and progress tracking</p>

      <!-- Installation Instructions -->
      <div class="bg-dark-800 rounded-lg p-6 mb-8 border border-dark-700">
        <h2 class="text-lg font-semibold text-white mb-4">Install the app for the best experience</h2>
        
        <!-- iOS Safari Instructions -->
        <div v-if="isIOSSafari" class="text-left">
          <h3 class="font-medium text-white mb-3">On iPhone/iPad (Safari):</h3>
          <ol class="text-dark-300 space-y-2 text-sm">
            <li>1. Tap the Share button (square with an arrow up)</li>
            <li>2. Scroll down and tap "Add to Home Screen"</li>
            <li>3. Tap "Add" to install</li>
          </ol>
        </div>

        <!-- Chrome on iOS Instructions -->
        <div v-else-if="isChromeOnIOS" class="text-left">
          <h3 class="font-medium text-white mb-3">On iPhone/iPad (Chrome):</h3>
          <ol class="text-dark-300 space-y-2 text-sm">
            <li>1. Tap the Share icon (square with an arrow up) in the address bar</li>
            <li>2. Choose "Add to Home Screen"</li>
            <li>3. Tap "Add" to install</li>
          </ol>
        </div>

        <!-- Android Instructions -->
        <div v-else-if="isAndroid" class="text-left">
          <h3 class="font-medium text-white mb-3">On Android:</h3>
          <ol class="text-dark-300 space-y-2 text-sm">
            <li>1. Tap the menu button (three dots)</li>
            <li>2. Choose "Add to Home screen"</li>
            <li>3. Tap "Add" to install</li>
          </ol>
        </div>

        <!-- Generic Instructions -->
        <div v-else class="text-left">
          <h3 class="font-medium text-white mb-3">Other browsers:</h3>
          <ol class="text-dark-300 space-y-2 text-sm">
            <li>1. Find the Share or menu button in your browser</li>
            <li>2. Look for "Add to Home Screen"</li>
            <li>3. Follow the steps to install</li>
          </ol>
        </div>
      </div>

      <!-- Install Button for Android/Chrome/Edge -->
      <button 
        v-if="deferredPrompt"
        @click="handleInstall"
        class="w-full bg-primary-500 hover:bg-primary-600 text-white font-semibold py-4 px-6 rounded-lg transition-colors mb-4"
      >
        Install app
      </button>

      <!-- Additional Instructions for Android Users -->
      <div v-if="isAndroid && deferredPrompt" class="text-center mb-4">
        <p class="text-xs text-dark-400 mb-2">Or follow the steps above</p>
      </div>

      <!-- Alternative Instructions -->
      <p class="text-xs text-dark-400">
        After installing, open the app from your home screen
      </p>
    </div>
  </div>

  <!-- App Content - Only shown when blocker is NOT active -->
  <div v-else>
    <slot />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { useRoute } from 'vue-router'

// The password reset link in the email opens in the phone's browser, not in the installed app.
const routesAllowedInBrowser = ['ResetPassword']

const route = useRoute()
const showBlocker = ref(false)
const deferredPrompt = ref<any>(null)
const isIOSSafari = ref(false)
const isChromeOnIOS = ref(false)
const isAndroid = ref(false)

// Check if we're in development mode
const isDevelopment = computed(() => {
  return import.meta.env.DEV
})

const isAllowedInBrowser = computed(() => {
  const routeName = String(route.name ?? '')
  return routesAllowedInBrowser.includes(routeName)
})

const isBlocking = computed(() => showBlocker.value && !isAllowedInBrowser.value)

// The page behind the blocker must not scroll, but the allowed pages must.
watch(
  isBlocking,
  (blocking) => {
    document.body.classList.toggle('overflow-hidden', blocking)
  },
  { immediate: true }
)

// Check if user is on mobile browser (not PWA)
const isMobileBrowser = () => {
  const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent)
  const isPWA = window.matchMedia('(display-mode: standalone)').matches
  return isMobile && !isPWA
}

// Detect specific platform and browser combinations
const detectPlatformAndBrowser = () => {
  const userAgent = navigator.userAgent
  const isIOS = /iPad|iPhone|iPod/.test(userAgent)
  
  if (isIOS) {
    isChromeOnIOS.value = /CriOS/.test(userAgent)
    isIOSSafari.value = /Safari/.test(userAgent) && !/CriOS|FxiOS|OPiOS|mercury/.test(userAgent)
  } else {
    isAndroid.value = /Android/.test(userAgent)
  }
}

// Check if user has already installed the PWA
const hasInstalledPWA = () => {
  return localStorage.getItem('pwa-installed') === 'true'
}

// Handle PWA installation
const handleInstall = async () => {
  if (deferredPrompt.value) {
    deferredPrompt.value.prompt()
    const { outcome } = await deferredPrompt.value.userChoice
    if (outcome === 'accepted') {
      localStorage.setItem('pwa-installed', 'true')
      showBlocker.value = false
    }
    deferredPrompt.value = null
  }
}

// Listen for PWA install prompt
const handleBeforeInstallPrompt = (e: Event) => {
  e.preventDefault()
  deferredPrompt.value = e
}

// Listen for PWA installation success
const handleAppInstalled = () => {
  localStorage.setItem('pwa-installed', 'true')
  showBlocker.value = false
  deferredPrompt.value = null
}

onMounted(() => {
  detectPlatformAndBrowser()
  
  // TODO: Comment this out when we have a production build
  /* if (isMobileBrowser() && !hasInstalledPWA()) {
      showBlocker.value = false
  } */
  
  // TODO: Uncomment this when we have a production build
  if (isMobileBrowser() && !hasInstalledPWA() && !isDevelopment.value) {
      showBlocker.value = true
  }
  
  window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
  window.addEventListener('appinstalled', handleAppInstalled)
})

onUnmounted(() => {
  window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
  window.removeEventListener('appinstalled', handleAppInstalled)
  document.body.classList.remove('overflow-hidden')
})
</script>
