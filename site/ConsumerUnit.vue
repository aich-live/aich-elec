<script setup>
// The worker owns the package calculation. Ignore superseded slider results
// so a verdict always belongs to the latest completed schedule.
import { computed, onMounted, onUnmounted, ref, toRaw, watch } from "vue"
import { branches, defaults } from "./dwelling.mjs"

const settings = ref(defaults())
const result = ref(null)
const error = ref(false)
const passed = computed(() => result.value?.rows.filter(row => row.pass).length)
let worker
let revision = 0

function update() {
  if (!worker) return
  revision += 1
  worker.postMessage({ revision, settings: toRaw(settings.value) })
}

watch(settings, update, { deep: true })
onMounted(() => {
  worker = new Worker(new URL("./board.worker.mjs", import.meta.url), { type: "module" })
  worker.onmessage = ({ data }) => {
    if (data.revision === revision) result.value = data
  }
  worker.onerror = () => {
    error.value = true
    result.value = null
  }
  update()
})
onUnmounted(() => worker?.terminate())
</script>

<template>
  <section class="unit" aria-label="Dwelling single-line diagram">
    <div class="controls">
      <label>Installation
        <select v-model="settings.method">
          <option value="C">C · Clipped direct</option>
          <option value="B2">B2 · Wall conduit</option>
          <option value="A2">A2 · Insulated wall</option>
        </select>
      </label>
      <label>Ambient
        <select v-model.number="settings.ambientC">
          <option v-for="t in [30, 35, 40]" :key="t" :value="t">{{ t }} °C</option>
        </select>
      </label>
      <button type="button" @click="settings = defaults()">Reset</button>
    </div>
    <div class="feed" role="status">
      <strong>230 V · TN-S</strong>
      <template v-if="result">
        <span>{{ result.demand }} A demand</span>
        <strong>{{ passed }}/{{ branches.length }} pass</strong>
        <span>{{ result.elapsed ? result.elapsed.toFixed(3) + ' ms' : 'Below timer resolution' }}</span>
      </template>
      <span v-else>{{ error ? 'Calculation unavailable' : 'Checking circuits…' }}</span>
    </div>
    <div v-for="(b, i) in branches" :key="b.id" class="branch"
         :class="{ failed: result && !result.rows[i].pass }">
      <div class="breaker">
        <svg viewBox="0 0 60 24" aria-hidden="true">
          <path d="M0 16H16M20 16H40M44 16H60M24 21L36 5M26 5H36V12" />
          <circle cx="18" cy="16" r="2" />
          <circle cx="42" cy="16" r="2" />
        </svg>
        B{{ b.inA }}
      </div>
      <div class="load">
        <strong>{{ b.id }} · {{ b.amps }} A</strong>
        <label>
          <input v-model.number="settings.lengths[i]" type="range" min="3" max="100"
                 :aria-label="b.id + ' one-way length in metres'" :aria-describedby="'check-' + i">
          {{ settings.lengths[i] }} m
        </label>
      </div>
      <div :id="'check-' + i" class="reading">
        <span>{{ b.mm2 }} mm²</span>
        <template v-if="result">
          · {{ result.rows[i].capacity }} A · {{ result.rows[i].drop }}% drop
          <strong>{{ result.rows[i].pass ? 'Pass' : 'Fail' }} · {{ result.rows[i].reason }}</strong>
        </template>
      </div>
    </div>
    <details>
      <summary>How to read the diagram</summary>
      Each branch shows its B-curve breaker, load, one-way length, copper PVC core area,
      corrected capacity and voltage drop. A pass names the highest fraction used among
      breaker rating over capacity, drop over 5% and loop impedance over its limit.
      A failure lists the failed checks. Timing covers one board calculation.
      <p>
        This fictional dwelling uses separate runs, equal core areas, unity power factor,
        zero reactance and 70 °C conductors. External loop impedance is 0.2 Ω, minimum
        voltage factor 0.95 and prospective current 6 kA. Each breaker has an assumed
        10 kA breaking capacity and 13,225 A²s let-through energy.
      </p>
      Demand uses individual factors at the board only. The pass count covers full-load
      branches. Incomer sizing, RCD selection and EV-specific requirements are outside this example.
    </details>
  </section>
</template>

<style scoped>
.unit {
  --wire: var(--vp-c-brand-1);
  font-size: 14px;
  line-height: 1.5;
  font-variant-numeric: tabular-nums;
  container-type: inline-size;
}
.controls, .feed {
  display: flex;
  gap: 8px 14px;
  align-items: end;
  flex-wrap: wrap;
  padding: 12px;
  background: var(--vp-c-bg-soft);
}
select, button {
  display: block;
  padding: 6px 9px;
  background: var(--vp-c-bg);
  border: 1px solid var(--vp-c-divider);
  border-radius: 5px;
  color: var(--vp-c-text-1);
  cursor: pointer;
  appearance: auto;
}
:is(select, button, input, summary):focus-visible {
  outline: 2px solid var(--wire);
  outline-offset: 2px;
}
.feed {
  border-bottom: 3px solid var(--wire);
  justify-content: space-between;
}
.branch {
  display: grid;
  grid-template-columns: 60px 1fr 215px;
  align-items: center;
  gap: 0 10px;
  margin-left: 8px;
  border-left: 3px solid var(--wire);
  border-bottom: 1px solid var(--vp-c-divider);
  padding: 9px 0;
}
.breaker {
  text-align: center;
  color: var(--wire);
}
svg {
  display: block;
  stroke: currentColor;
  stroke-width: 2;
  fill: none;
}
.load label {
  display: grid;
  grid-template-columns: 1fr 48px;
  gap: 8px;
  align-items: center;
}
input {
  display: block;
  width: 100%;
  min-width: 0;
  height: 28px;
  accent-color: var(--wire);
}
.reading strong {
  display: block;
  color: var(--vp-c-green-1);
}
.failed {
  background: var(--vp-c-danger-soft);
}
.failed strong, .failed .breaker {
  color: var(--vp-c-danger-1);
}
details {
  padding: 12px;
  background: var(--vp-c-bg-soft);
}
summary {
  cursor: pointer;
  font-weight: 600;
}
@container (max-width: 540px) {
  .branch {
    grid-template-columns: 44px minmax(0, 1fr);
  }
  .reading {
    grid-column: 2;
  }
  .controls {
    padding: 8px 0;
    gap: 6px;
  }
}
</style>
