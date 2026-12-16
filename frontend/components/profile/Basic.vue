<script lang="ts" setup>
import { useLocale } from "vuetify";
import GamerTagDialog from "~/components/account/GamerTagDialog.vue";

type ContactType = "email" | "phone";
interface PendingContact {
  type: ContactType;
  entry: string;
  otpID: number;
}

const locale = useLocale();
const { t } = locale;
const client = useSanctumClient();
const { refreshIdentity } = useSanctumAuth<DataResponse>();
const data = useSanctumUser<DataResponse>();
const user = computed(() => data.value?.user);

const editingTag = ref(false);
const phone = ref(user.value?.phone ? String(user.value.phone) : "");
const email = ref(user.value?.email ?? "");

// Keep the fields in step with the account once it loads or changes.
watch(user, (next) => {
  if (!pending.value) {
    phone.value = next?.phone ? String(next.phone) : "";
    email.value = next?.email ?? "";
  }
});

const phoneDigits = computed(() => phone.value.replace(/\D/g, ""));
const emailEntry = computed(() => email.value.trim());

const phoneValid = computed(() => phoneDigits.value.length >= 7 && phoneDigits.value.length <= 15);
const emailValid = computed(() => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailEntry.value));

const phoneChanged = computed(() =>
  !!phoneDigits.value && phoneDigits.value !== String(user.value?.phone ?? ""));
const emailChanged = computed(() =>
  !!emailEntry.value && emailEntry.value.toLowerCase() !== (user.value?.email ?? "").toLowerCase());

const phoneErrors = computed(() =>
  phoneChanged.value && !phoneValid.value ? [t("$vuetify.server_errors.invalid_phone_number")] : []);
const emailErrors = computed(() =>
  emailChanged.value && !emailValid.value ? [t("$vuetify.validation.email")] : []);

// The next contact to verify: email first, then phone. One code at a time.
const nextChange = computed<{ type: ContactType; entry: string } | null>(() => {
  if (emailChanged.value && emailValid.value) return { type: "email", entry: emailEntry.value };
  if (phoneChanged.value && phoneValid.value) return { type: "phone", entry: phoneDigits.value };
  return null;
});

const pending = ref<PendingContact | null>(null);
const code = ref("");
const busy = ref(false);

// Changing the field being verified drops the code step.
watch([phoneDigits, emailEntry], () => {
  const p = pending.value;
  if (!p) return;
  const current = p.type === "phone" ? phoneDigits.value : emailEntry.value;
  if (current !== p.entry) {
    pending.value = null;
    code.value = "";
  }
});

const COOLDOWN_SECONDS = 60;
const cooldown = ref(0);
let cooldownTimer: ReturnType<typeof setInterval> | undefined;
function startCooldown() {
  cooldown.value = COOLDOWN_SECONDS;
  clearInterval(cooldownTimer);
  cooldownTimer = setInterval(() => {
    if (--cooldown.value <= 0) clearInterval(cooldownTimer);
  }, 1000);
}
onBeforeUnmount(() => clearInterval(cooldownTimer));

async function sendCode(target = nextChange.value) {
  if (!target || busy.value) return;
  busy.value = true;
  try {
    const res = await client<OtpResponse>("/otp", {
      method: "POST",
      body: { entry: target.entry },
    });
    pending.value = { ...target, otpID: res.otpID };
    code.value = "";
    startCooldown();
    displayServerMessage(res.message, locale);
  } catch (e) {
    displayError(e, locale);
  } finally {
    busy.value = false;
  }
}

async function verify() {
  const p = pending.value;
  if (!p || code.value.length !== 6 || busy.value) return;
  busy.value = true;
  try {
    const res = await client<{ message: string }>("/user/contact", {
      method: "POST",
      body: { type: p.type, entry: p.entry, otp: code.value, otpID: p.otpID },
    });
    pending.value = null;
    code.value = "";
    await refreshIdentity().catch(() => undefined);
    displayServerMessage(res.message, locale);
  } catch (e) {
    displayError(e, locale);
  } finally {
    busy.value = false;
  }
}

function onSubmit() {
  if (pending.value) verify();
  else sendCode();
}

const canSubmit = computed(() =>
  pending.value ? code.value.length === 6 : !!nextChange.value);
</script>

<template>
  <v-form @submit.prevent="onSubmit">
    <v-card
      :title="t('$vuetify.profile.basicInformation')"
      rounded="xl"
      class="pa-2"
    >
      <v-card-text class="pb-0 pt-3">
        <v-text-field
          :model-value="user?.name ?? ''"
          :label="t('$vuetify.gamerTag.label')"
          :hint="t('$vuetify.profile.nameHint')"
          persistent-hint
          readonly
          density="comfortable"
          class="mb-4"
          variant="outlined"
          append-inner-icon="mdi-pencil-outline"
          @click:append-inner="editingTag = true"
          @click="editingTag = true"
        />
        <GamerTagDialog v-model="editingTag" />
        <v-text-field
          v-model="email"
          :label="t('$vuetify.profile.email')"
          :hint="t('$vuetify.profile.emailHint')"
          :error-messages="emailErrors"
          :disabled="busy"
          density="comfortable"
          class="mb-4"
          variant="outlined"
          type="email"
          autocomplete="email"
        />
        <v-text-field
          v-model="phone"
          :label="t('$vuetify.profile.phone')"
          :hint="t('$vuetify.profile.phoneHint')"
          :error-messages="phoneErrors"
          :disabled="busy"
          density="comfortable"
          variant="outlined"
          type="tel"
          inputmode="numeric"
          autocomplete="tel"
        />

        <div
          v-if="pending"
          class="mt-4"
        >
          <div class="text-body-medium mb-2">
            {{ t('$vuetify.profile.codeSentTo', pending.entry) }}
          </div>
          <v-locale-provider :rtl="false">
            <v-otp-input
              v-model="code"
              :length="6"
              :disabled="busy"
              :aria-label="t('$vuetify.profile.verificationCode')"
              variant="outlined"
              density="comfortable"
              focus-all
              @finish="verify"
            />
          </v-locale-provider>
          <v-btn
            variant="text"
            size="small"
            :disabled="cooldown > 0 || busy"
            @click="sendCode({ type: pending.type, entry: pending.entry })"
          >
            {{ cooldown > 0 ? t('$vuetify.profile.resendIn', cooldown) : t('$vuetify.profile.resendCode') }}
          </v-btn>
        </div>
      </v-card-text>

      <template #actions>
        <v-btn
          type="submit"
          color="tertiary"
          :disabled="!canSubmit"
          :loading="busy"
        >
          {{ pending ? t('$vuetify.profile.verifyAndSave') : t('$vuetify.profile.sendCode') }}
        </v-btn>
      </template>
    </v-card>
  </v-form>
</template>
