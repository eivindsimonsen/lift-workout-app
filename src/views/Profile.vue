<script setup lang="ts">
  // ---------------------------------------------------------------------------
  // Imports
  // ---------------------------------------------------------------------------
  import { ref, computed, onMounted } from "vue";
  import { useRouter } from "vue-router";
  import { useHybridData } from "@/composables/useHybridData";
  import { useSupabase } from "@/composables/useSupabase";
  import { useErrorHandler } from "@/composables/useErrorHandler";
  import { useUnits } from "@/composables/useUnits";
  import { formatDate, formatNumber, fromWeightUnit, toWeightUnit } from "@/composables/unitFormat";
  import type { DateFormatId, DistanceUnit, UnitPreferences, WeightUnit } from "@/types/workout";

  // ---------------------------------------------------------------------------
  // State
  // ---------------------------------------------------------------------------

  const router = useRouter();
  const workoutData = useHybridData();
  const { supabase } = useSupabase();
  const { showError, showSuccess, showWarning, handleAuthError } = useErrorHandler();
  const { units, applyUnits } = useUnits();

  const isLoading = computed(() => workoutData.isLoading.value);

  // Form data
  const profileName = ref("");
  const profileEmail = ref("");
  const phoneNumber = ref("");
  /** Typed with a comma or a point, in the chosen weight unit. */
  const bodyweightInput = ref("");
  /** The body weight in kg, as stored in user_metadata.bodyweight. The field only shows it, so kg ↔ lbs never changes it. */
  const bodyweightKg = ref<number | null>(null);
  /** The units chosen in the form; saved with «Lagre endringer». */
  const draftUnits = ref<UnitPreferences>({ ...units.value });
  const currentPassword = ref("");
  const newPassword = ref("");
  const confirmPassword = ref("");

  const isUpdatingProfile = ref(false);
  const isUpdatingPassword = ref(false);

  // Subscription — visual only for now; everyone is on the free plan.
  const subscriptionType = ref("free");
  const subscriptionStatus = ref("active");

  const subscriptionOptions = [{ value: "free", label: "Gratis", description: "Grunnleggende funksjoner" }];

  const currentSubscription = computed(() => subscriptionOptions.find((option) => option.value === subscriptionType.value) || subscriptionOptions[0]);

  // ---------------------------------------------------------------------------
  // Header
  // ---------------------------------------------------------------------------

  const currentUser = computed(() => workoutData.currentUser.value);

  /** Same rule as the avatar in the navigation: two initials from the name, else from the e-mail. */
  const initials = computed(() => {
    const email: string | undefined = currentUser.value?.email;
    if (!email) return "";
    const name: string = currentUser.value?.user_metadata?.name || email.split("@")[0];
    const parts = name.trim().split(/\s+/);
    return (parts.length >= 2 ? parts[0][0] + parts[1][0] : name.substring(0, 2)).toUpperCase();
  });

  const displayName = computed(() => currentUser.value?.user_metadata?.name || "Profil");

  // ---------------------------------------------------------------------------
  // Units
  // ---------------------------------------------------------------------------

  const WEIGHT_UNITS: WeightUnit[] = ["kg", "lbs"];
  const DISTANCE_UNITS: DistanceUnit[] = ["km", "mi"];
  const DATE_FORMATS: DateFormatId[] = ["uk", "us"];

  const BODYWEIGHT_MIN_KG = 30;
  const BODYWEIGHT_MAX_KG = 300;

  /** Today in a format, so the choice shows what it does: "20 Dec" or "Dec 20". */
  const dateFormatSample = (dateFormat: DateFormatId): string => {
    const sampleUnits = { ...draftUnits.value, dateFormat };
    return formatDate(new Date(), sampleUnits, { day: "numeric", month: "short" });
  };

  /** The body weight as the field shows it: in `unit`, at most one decimal. */
  const bodyweightText = (kg: number | null, unit: WeightUnit): string => {
    if (kg === null || !Number.isFinite(kg)) {
      return "";
    }

    return formatNumber(toWeightUnit(kg, unit), draftUnits.value, 1);
  };

  /** What was typed, in kg; null when empty, NaN when it isn't a number. */
  const onBodyweightInput = () => {
    const raw = bodyweightInput.value.trim().replace(",", ".");
    if (raw === "") {
      bodyweightKg.value = null;
      return;
    }

    bodyweightKg.value = fromWeightUnit(Number(raw), draftUnits.value.weight);
  };

  /** kg ↔ lbs is also the unit the whole app shows; the body weight itself stays as it is. */
  const setWeightUnit = (unit: WeightUnit) => {
    draftUnits.value = { ...draftUnits.value, weight: unit };

    if (bodyweightKg.value !== null && Number.isFinite(bodyweightKg.value)) {
      bodyweightInput.value = bodyweightText(bodyweightKg.value, unit);
    }
  };

  const setDistanceUnit = (unit: DistanceUnit) => {
    draftUnits.value = { ...draftUnits.value, distance: unit };
  };

  const setDateFormat = (dateFormat: DateFormatId) => {
    draftUnits.value = { ...draftUnits.value, dateFormat };
  };

  const isSameUnits = (a: UnitPreferences, b: UnitPreferences): boolean => {
    return a.weight === b.weight && a.distance === b.distance && a.dateFormat === b.dateFormat;
  };

  /** The valid range is 30–300 kg, said in the chosen unit. */
  const bodyweightRangeWarning = (unit: WeightUnit): string => {
    if (unit === "lbs") {
      const min = Math.ceil(toWeightUnit(BODYWEIGHT_MIN_KG, "lbs"));
      const max = Math.floor(toWeightUnit(BODYWEIGHT_MAX_KG, "lbs"));
      return `Kroppsvekt må være mellom ${min} og ${max} lbs`;
    }

    return `Kroppsvekt må være mellom ${BODYWEIGHT_MIN_KG} og ${BODYWEIGHT_MAX_KG} kg`;
  };

  // ---------------------------------------------------------------------------
  // Profile
  // ---------------------------------------------------------------------------

  const initializeProfileData = async () => {
    const user = workoutData.currentUser.value;
    if (!user) return;
    // Profile data (name, email, phone) comes from Supabase Auth.
    profileName.value = user.user_metadata?.name || "";
    profileEmail.value = user.email || ""; // Always the auth e-mail — changing it requires verification.
    phoneNumber.value = user.user_metadata?.phone || "";
    const bodyweight = Number(user.user_metadata?.bodyweight);
    draftUnits.value = { ...units.value };
    bodyweightKg.value = bodyweight > 0 ? bodyweight : null;
    bodyweightInput.value = bodyweightText(bodyweightKg.value, draftUnits.value.weight);
    subscriptionType.value = "free";
    subscriptionStatus.value = "active";
  };

  /** Saves name and phone to the auth metadata, and starts an e-mail change if it differs. */
  const updateBasicProfile = async () => {
    if (!workoutData.currentUser.value) return;
    isUpdatingProfile.value = true;

    try {
      const user = workoutData.currentUser.value;
      const currentName = profileName.value.trim();
      const currentPhone = phoneNumber.value.trim();
      const currentEmail = profileEmail.value.trim();

      // Empty clears it; anything else must be a believable body weight, checked in kg.
      const typedKg = bodyweightKg.value;
      const isBodyweightValid = typedKg === null || (Number.isFinite(typedKg) && typedKg >= BODYWEIGHT_MIN_KG && typedKg <= BODYWEIGHT_MAX_KG);
      if (!isBodyweightValid) {
        showWarning(bodyweightRangeWarning(draftUnits.value.weight));
        return;
      }

      // Two decimals, so 180 lbs reads as 180 again and not 179.9
      const currentBodyweight = typedKg === null ? null : Math.round(typedKg * 100) / 100;
      const storedBodyweight = Number(user.user_metadata?.bodyweight) > 0 ? Number(user.user_metadata.bodyweight) : null;

      const hasNameChange = currentName !== (user.user_metadata?.name || "");
      const hasPhoneChange = currentPhone !== (user.user_metadata?.phone || "");
      const hasBodyweightChange = currentBodyweight !== storedBodyweight;
      const hasEmailChange = currentEmail !== user.email;
      const hasUnitsChange = !isSameUnits(draftUnits.value, units.value);

      if (!hasNameChange && !hasPhoneChange && !hasBodyweightChange && !hasEmailChange && !hasUnitsChange) {
        showWarning("Ingen endringer å oppdatere");
        return;
      }

      if (hasNameChange || hasPhoneChange || hasBodyweightChange || hasUnitsChange) {
        const metadata = {
          name: currentName,
          phone: currentPhone,
          bodyweight: currentBodyweight,
          units: { ...draftUnits.value },
        };
        const { error: authError } = await supabase.auth.updateUser({ data: metadata });
        if (authError) {
          console.error("Error updating auth user metadata:", authError);
          handleAuthError({ message: "Kunne ikke oppdatere profilen i Supabase Auth" });
          return;
        }

        applyUnits(metadata.units);

        // Reflect the change at once, then refresh from Supabase for the canonical copy.
        if (workoutData.currentUser.value) {
          workoutData.currentUser.value.user_metadata = { ...workoutData.currentUser.value.user_metadata, ...metadata };
        }
        const {
          data: { user: refreshedUser },
          error: refreshError,
        } = await supabase.auth.getUser();
        if (!refreshError && refreshedUser) workoutData.currentUser.value = refreshedUser;
      }

      if (hasEmailChange) {
        const { error: emailError } = await supabase.auth.updateUser({ email: currentEmail });
        if (emailError) {
          console.error("Error updating auth email:", emailError);
          handleAuthError({ message: "Kunne ikke oppdatere e-postadresse. Prøv igjen senere." });
          return;
        }
      }

      if (hasEmailChange) {
        showSuccess("Profil oppdatert! Sjekk din nye e-postadresse for verifiseringslenke. E-postadressen vil bli oppdatert etter verifisering.");
      } else {
        showSuccess("Profil oppdatert!");
      }

      await initializeProfileData();
    } catch (error: any) {
      console.error("Error updating profile:", error);
      handleAuthError(error);
    } finally {
      isUpdatingProfile.value = false;
    }
  };

  // ---------------------------------------------------------------------------
  // Password
  // ---------------------------------------------------------------------------

  /** Re-checks the current password by signing in with it before setting the new one. */
  const updatePassword = async () => {
    if (!workoutData.currentUser.value) return;
    const user = workoutData.currentUser.value;

    if (!newPassword.value.trim()) {
      showError("Skriv inn nytt passord");
      return;
    }
    if (newPassword.value !== confirmPassword.value) {
      handleAuthError({ message: "Nye passord matcher ikke" });
      return;
    }
    if (!currentPassword.value.trim()) {
      handleAuthError({ message: "Du må oppgi nåværende passord for å endre passord" });
      return;
    }

    isUpdatingPassword.value = true;
    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({ email: user.email!, password: currentPassword.value });
      if (signInError) {
        handleAuthError({ message: "Nåværende passord er feil" });
        return;
      }

      const { error } = await supabase.auth.updateUser({ password: newPassword.value });
      if (error) {
        handleAuthError(error);
        return;
      }

      showSuccess("Passord oppdatert!");
      currentPassword.value = "";
      newPassword.value = "";
      confirmPassword.value = "";
    } catch (error: any) {
      console.error("Error updating password:", error);
      handleAuthError(error);
    } finally {
      isUpdatingPassword.value = false;
    }
  };

  // ---------------------------------------------------------------------------
  // Sign out
  // ---------------------------------------------------------------------------

  const handleSignOut = async () => {
    try {
      await workoutData.signOut();
    } catch (error) {
      console.error("Error during sign out:", error);
    } finally {
      router.push("/login");
    }
  };

  onMounted(async () => {
    await initializeProfileData();
  });
</script>

<template>
  <div class="space-y-5 pb-24 md:pb-8">
    <!-- Header: who is signed in -->
    <header class="flex items-center gap-3">
      <div class="pf-avatar" aria-hidden="true">{{ initials }}</div>
      <div class="min-w-0">
        <h1 class="pf-title">{{ displayName }}</h1>
        <p v-if="currentUser?.email" class="pf-meta">{{ currentUser.email }}</p>
      </div>
    </header>

    <!-- Loading -->
    <div v-if="isLoading" class="space-y-4 animate-pulse">
      <div class="pf-panel h-72"></div>
      <div class="pf-panel h-64"></div>
    </div>

    <template v-else>
      <!-- Personal information -->
      <section class="pf-panel">
        <h2 class="pf-section-title">Personlig informasjon</h2>

        <div class="pf-fields">
          <label class="pf-field">
            <span class="pf-label">Navn</span>
            <input v-model="profileName" type="text" required autocomplete="name" class="input-field w-full" placeholder="Ditt navn" />
          </label>
          <label class="pf-field">
            <span class="pf-label">E-post</span>
            <input v-model="profileEmail" type="email" autocomplete="email" class="input-field w-full" placeholder="din@email.com" />
            <span class="pf-hint">Endringen trer i kraft når du har bekreftet den nye adressen.</span>
          </label>
          <label class="pf-field">
            <span class="pf-label">Mobilnummer <span class="pf-label__soft">valgfritt</span></span>
            <input v-model="phoneNumber" type="tel" autocomplete="tel" class="input-field w-full" placeholder="+47 123 45 678" />
            <span class="pf-hint">Brukes for gjenoppretting av konto.</span>
          </label>
          <div class="pf-field">
            <label class="pf-label" for="pf-bodyweight">Kroppsvekt <span class="pf-label__soft">valgfritt</span></label>
            <!-- kg/lbs here is the weight unit for the whole app, not just the body weight -->
            <div class="pf-unit-field">
              <input
                id="pf-bodyweight"
                v-model="bodyweightInput"
                type="text"
                inputmode="decimal"
                class="input-field w-full"
                :placeholder="draftUnits.weight === 'lbs' ? 'f.eks. 182' : 'f.eks. 82.5'"
                @input="onBodyweightInput" />
              <div class="pf-seg" role="group" aria-label="Vektenhet">
                <button
                  v-for="unit in WEIGHT_UNITS"
                  :key="unit"
                  type="button"
                  class="pf-seg__option"
                  :class="{ 'pf-seg__option--on': draftUnits.weight === unit }"
                  :aria-pressed="draftUnits.weight === unit"
                  @click="setWeightUnit(unit)">
                  {{ unit }}
                </button>
              </div>
            </div>
            <span class="pf-hint">Legges til i volumet på øvelser du logger med «+ kroppsvekt», som dips og pull-ups.</span>
          </div>
          <div class="pf-field">
            <div class="pf-unit-row">
              <span class="pf-label">Distanse</span>
              <div class="pf-seg" role="group" aria-label="Distanse">
                <button
                  v-for="unit in DISTANCE_UNITS"
                  :key="unit"
                  type="button"
                  class="pf-seg__option"
                  :class="{ 'pf-seg__option--on': draftUnits.distance === unit }"
                  :aria-pressed="draftUnits.distance === unit"
                  @click="setDistanceUnit(unit)">
                  {{ unit }}
                </button>
              </div>
            </div>
            <div class="pf-unit-row">
              <span class="pf-label">Datoformat</span>
              <div class="pf-seg" role="group" aria-label="Datoformat">
                <button
                  v-for="dateFormat in DATE_FORMATS"
                  :key="dateFormat"
                  type="button"
                  class="pf-seg__option"
                  :class="{ 'pf-seg__option--on': draftUnits.dateFormat === dateFormat }"
                  :aria-pressed="draftUnits.dateFormat === dateFormat"
                  @click="setDateFormat(dateFormat)">
                  {{ dateFormatSample(dateFormat) }}
                </button>
              </div>
            </div>
          </div>
        </div>

        <div class="pf-actions">
          <button type="button" class="btn-primary pf-action" :disabled="isUpdatingProfile" @click="updateBasicProfile">
            <span v-if="isUpdatingProfile" class="flex items-center gap-2">
              <svg class="animate-spin h-4 w-4" fill="none" viewBox="0 0 24 24">
                <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
              </svg>
              Lagrer…
            </span>
            <span v-else>Lagre endringer</span>
          </button>
        </div>
      </section>

      <!-- Password -->
      <section class="pf-panel">
        <h2 class="pf-section-title">Passord</h2>

        <div class="pf-fields">
          <label class="pf-field pf-field--wide">
            <span class="pf-label">Nåværende passord</span>
            <input v-model="currentPassword" type="password" autocomplete="current-password" class="input-field w-full" placeholder="Ditt nåværende passord" />
          </label>
          <label class="pf-field">
            <span class="pf-label">Nytt passord</span>
            <input v-model="newPassword" type="password" autocomplete="new-password" class="input-field w-full" placeholder="Ditt nye passord" />
          </label>
          <label class="pf-field">
            <span class="pf-label">Bekreft nytt passord</span>
            <input v-model="confirmPassword" type="password" autocomplete="new-password" class="input-field w-full" placeholder="Gjenta det nye passordet" />
          </label>
        </div>

        <div class="pf-actions">
          <button type="button" class="btn-secondary pf-action" :disabled="isUpdatingPassword" @click="updatePassword">
            <span v-if="isUpdatingPassword" class="flex items-center gap-2">
              <svg class="animate-spin h-4 w-4" fill="none" viewBox="0 0 24 24">
                <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
              </svg>
              Oppdaterer…
            </span>
            <span v-else>Oppdater passord</span>
          </button>
        </div>
      </section>

      <!-- Subscription — visual only for now -->
      <section class="pf-panel">
        <h2 class="pf-section-title">Abonnement</h2>
        <div class="pf-plan">
          <div class="min-w-0">
            <p class="pf-plan__name">{{ currentSubscription.label }}</p>
            <p class="pf-plan__desc">{{ currentSubscription.description }}</p>
          </div>
          <span class="pf-status" :class="{ 'pf-status--inactive': subscriptionStatus !== 'active' }">
            {{ subscriptionStatus === "active" ? "Aktiv" : "Inaktiv" }}
          </span>
        </div>
      </section>

      <!-- Sign out: a quiet row, not a big red button -->
      <div class="pf-panel pf-panel--list">
        <button type="button" class="pf-signout" @click="handleSignOut">
          <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
          </svg>
          Logg ut
        </button>
      </div>
    </template>
  </div>
</template>

<style scoped>
  /* ── Header ──────────────────────────────────────────────────────────────── */

  /* Same orange initials circle as in the navigation, larger. */
  .pf-avatar {
    flex-shrink: 0;
    width: 3rem;
    height: 3rem;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 1rem;
    font-weight: 700;
    letter-spacing: 0.02em;
    color: #fff;
    background: #f97316;
    border-radius: 50%;
  }

  .pf-title {
    font-size: 1.5rem;
    font-weight: 700;
    line-height: 1.2;
    color: #fff;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .pf-meta {
    margin-top: 0.125rem;
    font-size: 0.8125rem;
    color: #94a3b8;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* ── Panels ──────────────────────────────────────────────────────────────── */

  .pf-panel {
    padding: 1.125rem;
    background: #111827;
    border: 1px solid #1f2937;
    border-radius: 1rem;
  }

  .pf-panel--list {
    padding: 0;
    overflow: hidden;
  }

  .pf-section-title {
    font-size: 0.75rem;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #94a3b8;
  }

  /* ── Forms ───────────────────────────────────────────────────────────────── */

  .pf-fields {
    display: grid;
    gap: 1rem;
    margin-top: 0.875rem;
  }

  @media (min-width: 768px) {
    .pf-fields {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .pf-field--wide {
      grid-column: 1 / -1;
    }
  }

  .pf-field {
    display: flex;
    flex-direction: column;
    gap: 0.375rem;
  }

  .pf-label {
    font-size: 0.8125rem;
    font-weight: 600;
    color: #cbd5e1;
  }

  .pf-label__soft {
    margin-left: 0.25rem;
    font-weight: 500;
    color: #64748b;
  }

  .pf-hint {
    font-size: 0.75rem;
    color: #64748b;
  }

  /* ── Units: kg/lbs on the body weight field, distance and date format under it ── */

  .pf-unit-field {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  .pf-unit-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    min-height: 2.5rem;
  }

  .pf-seg {
    display: inline-flex;
    flex-shrink: 0;
    padding: 2px;
    background: #0d1117;
    border: 1px solid #1f2937;
    border-radius: 999px;
  }

  .pf-seg__option {
    min-width: 3rem;
    padding: 0.375rem 0.75rem;
    font-size: 0.8125rem;
    font-weight: 600;
    color: #94a3b8;
    border-radius: 999px;
  }

  .pf-seg__option--on {
    color: #fdba74;
    background: #f9731618;
    box-shadow: inset 0 0 0 1px #f9731640;
  }

  .pf-actions {
    display: flex;
    justify-content: flex-end;
    margin-top: 1.125rem;
    padding-top: 1rem;
    border-top: 1px solid #1f2937;
  }

  @media (max-width: 639px) {
    .pf-action {
      width: 100%;
    }
  }

  /* ── Subscription ────────────────────────────────────────────────────────── */

  .pf-plan {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    margin-top: 0.75rem;
  }

  .pf-plan__name {
    font-size: 1.0625rem;
    font-weight: 700;
    color: #fff;
  }

  .pf-plan__desc {
    margin-top: 0.125rem;
    font-size: 0.8125rem;
    color: #94a3b8;
  }

  .pf-status {
    flex-shrink: 0;
    padding: 0.1875rem 0.625rem;
    font-size: 0.75rem;
    font-weight: 700;
    color: #4ade80;
    background: #16a34a1a;
    border: 1px solid #16a34a50;
    border-radius: 999px;
  }

  .pf-status--inactive {
    color: #94a3b8;
    background: #1e293b;
    border-color: #334155;
  }

  /* ── Sign out ────────────────────────────────────────────────────────────── */

  .pf-signout {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.9375rem 1.125rem;
    font-size: 0.9375rem;
    font-weight: 600;
    color: #f87171;
    text-align: left;
    cursor: pointer;
    transition: background 0.15s;
  }

  .pf-signout:active {
    background: #7f1d1d40;
  }

  @media (hover: hover) {
    .pf-signout:hover {
      background: #7f1d1d26;
    }
  }
</style>
