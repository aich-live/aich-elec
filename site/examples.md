<script setup>
import CableCalculator from './CableCalculator.vue'
</script>

# Examples

## Cable sizing and voltage drop

Compare copper PVC cables with equal line, neutral and protective conductor areas.
Try 50 m, then switch installation methods. Look for the first size that passes every check.

<CableCalculator />

### Calculation assumptions

This synthetic TN-S circuit uses 230 V, unity power factor, one circuit at 30 °C and
70 °C conductor temperature. It assumes zero reactance, a 5% drop limit, a B16 breaker,
6 kA breaking capacity and prospective current, 13,225 A²s let-through energy,
0.2 Ω external loop impedance and a 0.95 minimum voltage factor.
The fixed breaker limits the load even if the cable is larger.
Check [model limits](./guide.md#limits) before interpreting results.

## Worked examples

<!--@include: ../README.md#worked-->

<!--@include: ../README.md#sources-->
