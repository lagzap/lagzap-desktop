<script lang="ts" setup>
import { useLocale } from "vuetify";

const locale = useLocale();
const { t } = locale;
const client = useSanctumClient();
const data = useSanctumUser<DataResponse>();
const user = computed(() => data.value?.user);

// The code goes to the account's own email, or its phone when it has no email.
const contact = computed(() => {
  if (user.value?.email) return user.value.email;
  if (user.value?.phone) return String(user.value.phone);
  return "";
});

const password = ref("");
const passwordConfirm = ref("");
const code = ref("");
const otpID = ref<number>();
const busy = ref(false);

const passwordErrors = computed(() => {
  if (!password.value) return [];
  if (password.value.length < 6) return [t("$vuetify.validation.min", 6)];
  if (password.value.length > 32) return [t("$vuetify.validation.max", 32)];
  return [];
});
const confirmErrors = computed(() =>
  passwordConfirm.value && passwordConfirm.value !== password.value
    ? [t("$vuetify.validation.passwordNotMatch")]
    : []);
const passwordReady = computed(() =>
  !!password.value && !passwordErrors.value.length
  && passwordConfirm.value === password.value);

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

async function requestOTP() {
  if (!contact.value || busy.value || cooldown.value > 0) return;
  busy.value = true;
  try {
    const res = await client<OtpResponse>("/otp", {
      method: "POST",
      body: { entry: contact.value },
    });
    otpID.value = res.otpID;
    code.value = "";
    startCooldown();
    displayServerMessage(res.message, locale);
  } catch (e) {
    displayError(e, locale);
  } finally {
    busy.value = false;
  }
}

async function save() {
  if (!passwordReady.value || code.value.length !== 6 || !otpID.value || busy.value) return;
  busy.value = true;
  try {
    const res = await client<ProfileResponse>("/user/password", {
      method: "POST",
      body: {
        password: password.value,
        passwordConfirm: passwordConfirm.value,
        otp: code.value,
        otpID: otpID.value,
      },
    });
    password.value = "";
    passwordConfirm.value = "";
    code.value = "";
    otpID.value = undefined;
    displayServerMessage(res.message, locale);
  } catch (e) {
    displayError(e, locale);
  } finally {
    busy.value = false;
  }
}

function onSubmit() {
  if (otpID.value) save();
  else requestOTP();
}

const canSubmit = computed(() =>
  passwordReady.value && !!contact.value && (otpID.value ? code.value.length === 6 : cooldown.value === 0));
</script>

<template>
  <v-form @submit.prevent="onSubmit">
    <v-card
      :title="t('$vuetify.profile.updatePassword')"
      rounded="xl"
      class="pa-2"
    >
      <v-card-text class="pb-0 pt-3">
        <v-text-field
          v-model="password"
          :label="t('$vuetify.auth.fields.password')"
          :error-messages="passwordErrors"
          :disabled="busy"
          variant="outlined"
          density="comfortable"
          class="mb-3"
          type="password"
          autocomplete="new-password"
        />
        <v-text-field
          v-model="passwordConfirm"
          :label="t('$vuetify.auth.fields.passwordConfirm')"
          :error-messages="confirmErrors"
          :disabled="busy"
          variant="outlined"
          density="comfortable"
          type="password"
          autocomplete="new-password"
        />

        <div class="text-body-medium mt-2">
          {{ contact
            ? (otpID ? t('$vuetify.profile.codeSentTo', contact) : t('$vuetify.profile.passwordCodeHint', contact))
            : t('$vuetify.profile.passwordNoContact') }}
        </div>

        <div
          v-if="otpID"
          class="mt-2"
        >
          <v-locale-provider :rtl="false">
            <v-otp-input
              v-model="code"
              :length="6"
              :disabled="busy"
              :aria-label="t('$vuetify.profile.verificationCode')"
              variant="outlined"
              density="comfortable"
              focus-all
            />
          </v-locale-provider>
          <v-btn
            variant="text"
            size="small"
            :disabled="cooldown > 0 || busy"
            @click="requestOTP"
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
          {{ otpID ? t('$vuetify.profile.updatePassword') : t('$vuetify.profile.sendCode') }}
        </v-btn>
      </template>
    </v-card>
  </v-form>
</template>
