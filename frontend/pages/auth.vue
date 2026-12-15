<script lang="ts" setup>
import { ref } from "vue";
import { useLocale } from "vuetify";

definePageMeta({
  layout: "guest",
  sanctum: {
    excluded: true,
  },
});

const router = useRouter();

const { isAuthenticated } = useSanctumAuth();
if (isAuthenticated.value) {
  router.push({ name: "start-service" });
}

const { t } = useLocale();
const kick = useKickNotice();
const kickOpen = computed({
  get: () => kick.value != null,
  set: (open) => {
    if (!open) kick.value = null;
  },
});

const registerConfirmDialog = ref(false);

const step = ref("check");
const authType = ref<AuthBy>();
const authEntry = ref<string>("");

function onLogin(type: AuthBy, entry: string, otp: boolean = false) {
  authEntry.value = entry;

  if (type == "phone") {
    authType.value = "phone";
  } else if (type == "email") {
    authType.value = "email";
  }

  step.value = otp ? "otp" : "login";
}

function onRegister(type: AuthBy, entry: string) {
  registerConfirmDialog.value = true;
  authEntry.value = entry;

  if (type == "phone") {
    authType.value = "phone";
  } else if (type == "email") {
    authType.value = "email";
  }
}
</script>

<template>
  <v-card width="400" class="v-card--topborder">
    <v-slide-x-reverse-transition leave-absolute>
      <AuthCheck v-if="step == 'check'" @login="onLogin" @register="onRegister" />
      <AuthLogin
        v-else-if="step == 'login'"
        :type="authType"
        :entry="authEntry"
        @back="step = 'check'"
        @otp="onLogin"
      />
      <AuthOtp
        v-else-if="step == 'otp'"
        :type="authType"
        :entry="authEntry"
        @back="step = 'check'"
      />
      <AuthRegister
        v-else-if="step == 'register'"
        :type="authType"
        :entry="authEntry"
        @back="step = 'check'"
      />
    </v-slide-x-reverse-transition>
  </v-card>

  <v-dialog v-model="kickOpen" max-width="500">
    <v-card
      :title="t('$vuetify.auth.kicked.title')"
      :text="kick?.reason === 'replaced'
        ? t('$vuetify.auth.kicked.replaced', kick?.by || t('$vuetify.auth.kicked.unknownDevice'))
        : t('$vuetify.auth.kicked.removed')"
    >
      <template #actions>
        <v-btn variant="tonal" block rounded="xl" size="large" @click="kickOpen = false">
          {{ t('$vuetify.auth.kicked.ok') }}
        </v-btn>
      </template>
    </v-card>
  </v-dialog>

  <DialogRegisterConfirm
    v-model="registerConfirmDialog"
    @register="
      registerConfirmDialog = false;
      step = 'register';
    "
  />
</template>
