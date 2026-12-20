<script setup lang="ts">
// Compare a fixed series of cable sizes under identical circuit conditions.
// All verdicts and voltage drops come from the package build.
import { computed, ref } from "vue"
import { checkCircuit, iec, type Supply } from "../dist/index.js"

const length = ref<number | "">(40)
const load = ref<number | "">(2300)
const method = ref("C")
const supply: Supply = {
  system: "TN-S", phases: 1, u0: 230, lineVoltage: 400, ze: 0.2, prospectiveA: 6000,
}
const rules = { ratings: iec, demand: { line: 1 }, maxDropPercent: 5, cmin: 0.95 }
const device = { curve: "B", inA: 16, breakingA: 6000, letThroughA2s: 13225 } as const

const rows = computed(() => {
  const lengthM = length.value
  const watts = load.value
  if (!lengthM || !watts || lengthM < 0.1 || watts < 1 || lengthM > 1000 || watts > 10000) return []
  return [1.5, 2.5, 4, 6, 10, 16, 25].map(mm2 => {
    const row = checkCircuit(supply, {
      id: "line", device, loads: [{ phase: "L1", watts, pf: 1 }],
      cable: {
        material: "Cu", insulation: "PVC", method: method.value, mm2, cpcMm2: mm2,
        lengthM, grouping: 1, ambientC: 30, operatingC: 70, drop: { xOhmKm: 0 },
      },
    }, rules)
    const checks = ["capacity", "drop", "fault", "thermal", "breaking"] as const
    return { ...row, failures: checks.filter(key => !row[key].pass).join(", ") }
  })
})
const first = computed(() => rows.value.find(row => row.pass))
</script>

<template>
  <div class="controls">
    <label>One-way length (m)
      <input v-model.number="length" type="number" min="0.1" max="1000" step="any">
    </label>
    <label>Load (W)
      <input v-model.number="load" type="number" min="1" max="10000" step="any">
    </label>
    <label>Installation method
      <select v-model="method">
        <option>A1</option><option>A2</option><option>B1</option>
        <option>B2</option><option>C</option><option>E</option>
      </select>
    </label>
  </div>
  <p aria-live="polite">
    <template v-if="rows.length">
      {{ rows[0].ib.toFixed(2) }} A ·
      <strong v-if="first">Smallest passing size shown {{ first.cable.mm2 }} mm²</strong>
      <strong v-else>No listed size passes</strong>
    </template>
    <template v-else>Enter 0.1–1000 m and 1–10,000 W.</template>
  </p>
  <table v-if="rows.length">
    <thead>
      <tr><th>Area (mm²)</th><th>Rating (A)</th><th>Drop (V)</th><th>Drop (%)</th><th>Result</th></tr>
    </thead>
    <tbody>
      <tr v-for="row in rows" :key="row.cable.mm2" :class="{ selected: row === first }">
        <td>{{ row.cable.mm2 }}</td>
        <td>{{ row.iz }}</td>
        <td>{{ row.drop.volts.toFixed(2) }}</td>
        <td>{{ row.vdPercent.toFixed(2) }}</td>
        <td>{{ row.pass ? "Pass" : "Failed " + row.failures }}</td>
      </tr>
    </tbody>
  </table>
</template>

<style scoped>
.controls {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
  gap: 1rem;
}
input, select {
  display: block;
  width: 100%;
  margin-top: 0.3rem;
  padding: 0.45rem;
  border: 1px solid var(--vp-c-divider);
  border-radius: 6px;
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-text-1);
  appearance: auto;
}
.selected td {
  background: var(--vp-c-brand-soft);
  font-weight: 600;
}
</style>
