// Pure bridge between resource availability and an existing presentation consumer.
// No routing, coordinates, map, GPS watch or access decisions belong here.
import {coverageStatus} from './coverage.mjs';
export function compose(input, present) {
  if (typeof present !== 'function') throw new TypeError('presentation consumer required');
  const {resources, field, tracking} = input && typeof input === 'object' ? input : {};
  const coverage = coverageStatus(resources);
  const ready = coverage.state === 'complete' && field?.canGuide === true &&
    tracking?.status === 'tracking' && tracking?.kind === 'route' &&
    Number.isFinite(tracking.remainingM) && tracking.remainingM >= 0;
  const view = present(ready ? tracking : null);
  return {coverage, guidanceEnabled: ready && view.text !== 'Turn instruction unavailable' && view.text !== 'Route unavailable', ...view};
}
