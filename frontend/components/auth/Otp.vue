<script lang="ts" setup>
import { useForm } from "vee-validate";
import { object, string } from 'zod';
import { toTypedSchema } from '@vee-validate/zod';
import { ref, onMounted } from 'vue';
import { useLocale } from "vuetify";

const locale = useLocale();
const { t } = locale
const { limit, submit, replace } = useDeviceLogin()
const replacing = ref(false)
const emit = defineEmits(['back'])

interface RegisterProps {
  type: AuthBy;
  entry: string;
}
const props = defineProps<RegisterProps>()

const { defineField, handleSubmit, isSubmitting } = useForm<LoginOtpForm>({
  validationSchema: toTypedSchema(
    object({
      otp: string().min(6).max(6),
    })
  )
});
const [otp, otpAttrs] = defineField("otp", vuetifyConfig);

let otpID: number | undefined

const COOLDOWN_SECONDS = 60
const cooldown = ref(0)
let cooldownInterval: NodeJS.Timeout | undefined

function startCooldown() {
  cooldown.value = COOLDOWN_SECONDS
  if (cooldownInterval) clearInterval(cooldownInterval)
  cooldownInterval = setInterval(() => {
    if (cooldown.value > 0) {
      cooldown.value--
    } else {
      clearInterval(cooldownInterval)
    }
  }, 1000)
}

const onSubmit = handleSubmit(async (values) => {
  try {
    await submit({
      type: props.type,
      phone: props.type == 'phone' ? parseInt(props.entry) : undefined,
      email: props.type == 'email' ? props.entry : undefined,
      otp: values.otp,
      otpID: otpID,
    })
  } catch (e) {
    displayError(e, locale)
  }
})

async function onReplace(ids: string[]) {
  replacing.value = true
  try {
    await replace(ids)
  } catch (e) {
    displayError(e, locale)
  } finally {
    replacing.value = false
  }
}

async function requestOTP() {
  if (cooldown.value > 0) return // Prevent multiple requests during cooldown
  
  try {
    const { data } = await useSanctumFetch<OtpResponse>("/otp", {
      method: "POST",
      body: {
        ...props,
        otpID: otpID
      }
    })

    otpID =  data?.value?.otpID

    startCooldown()
    displayServerMessage(data?.value?.message, locale, 1000)
  } catch (e) {
    displayError(e, locale)
  }
}

onMounted(() => {
  requestOTP()
})

</script>

<template>
  <v-form @submit="onSubmit">
    <v-toolbar color="transparent">
      <template #prepend>
        <v-btn
          :disabled="isSubmitting"
          icon="mdi-arrow-left"
          @click="emit('back')"
        />
      </template>

      <v-toolbar-title
        class="text-title-large"
        :text="t('$vuetify.auth.login.title')"
      />
    </v-toolbar>
    <v-card-text>
      <div class="d-flex flex-column align-center mb-5">
        <v-avatar
          size="96"
          class="mb-3"
        >
          <Logo />
        </v-avatar>
        <v-chip
          rounded="pill"
          color="primary"
          size="large"
          @click="emit('back')"
        >
          <v-icon
            :icon="type == 'phone' ? 'mdi-phone' : 'mdi-email'"
            start
          />
          {{ entry }}
        </v-chip>
      </div>

      {{ props.type == 'email' ? t('$vuetify.auth.login.descriptionOtpEmail') : t('$vuetify.auth.login.descriptionOtpPhone') }}
      <v-locale-provider :rtl="false">
        <v-otp-input
          v-model="otp"
          v-bind="otpAttrs"
          :error="otpAttrs['error-messages']?.length"
          focus-all
          variant="outlined"
          density="comfortable"
          label="کد یکبار مصرف"
        />
      </v-locale-provider>

      <div class="text-body-small">
        {{ t('$vuetify.auth.register.codeNotReceived') }}
        <v-btn
          size="small"
          variant="text"
          color="primary"
          :disabled="cooldown > 0"
          @click="requestOTP"
        >
          {{ t('$vuetify.auth.register.resendCode') }}
          <span v-if="cooldown > 0">
            ({{ cooldown }})
          </span>
        </v-btn>
      </div>
    </v-card-text>

    <v-card-actions>
      <v-btn
        type="submit"
        rounded="xl"
        block
        variant="tonal"
        size="large"
        :loading="isSubmitting"
      >
        {{ t('$vuetify.auth.login.loginButton') }}
      </v-btn>
    </v-card-actions>
    <DialogDeviceLimit :limit="limit" :loading="replacing" @replace="onReplace" @cancel="limit = null" />
  </v-form>
</template>
