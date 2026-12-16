<script setup lang="ts">
import { pingColor, useNetworkMonitor } from "~/composables/useNetworkMonitor";
import { localDigits, msUnit } from "~/utils/localeFormat";

// An adapter's internet ping, from the same Go stream as the Multi Internet
// page. Mount it only while it is on screen: mounting starts the stream.
const props = defineProps<{ name: string }>();
const { monitor } = useNetworkMonitor();
const ping = computed(() => monitor.value?.interfaces?.find((iface) => iface.name === props.name)?.ping);
</script>

<template>
  <span
    class="adapter-ping text-body-small font-weight-medium lz-num"
    :class="ping && ping.now > 0 ? `text-${pingColor(ping.now, ping.quality)}` : 'text-medium-emphasis'"
  >
    {{ ping && ping.now > 0 ? `${localDigits(ping.now)}${msUnit()}` : "—" }}
  </span>
</template>

<style scoped>
/* A fixed width, so a ping changing digits never moves what sits beside it. */
.adapter-ping {
  display: inline-block;
  min-width: 56px;
  text-align: end;
  font-variant-numeric: tabular-nums;
}
</style>
