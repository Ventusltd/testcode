// Pure presentation of an already admitted generic walking instruction.
export const caution = 'Guidance based on mapped roads and paths. Check local conditions, signs and access restrictions. Use your own judgement.';
const allowed = new Set(['Turn left','Turn right','Continue straight','Follow route','Follow the footpath']);
export function present(state) {
  if (state?.status !== 'tracking' || state?.kind !== 'route') return {text:'Route unavailable',caution};
  if (!Number.isFinite(state.remainingM) || state.remainingM < 0) return {text:'Route unavailable',caution};
  if (!allowed.has(state.nextInstruction)) return {text:'Turn instruction unavailable',caution};
  const metres = Math.round(state.remainingM);
  return {text:`${state.nextInstruction} · ${metres} m remaining`,caution};
}
