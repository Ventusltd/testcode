// Browser boundary only: route progression and accuracy policy remain in the controller.
export function createBrowserGPS({geolocation, onFix, onError = () => {}, now = Date.now}) {
  if (typeof onFix !== 'function') throw new TypeError('onFix required');
  let active = null;
  function stop() {
    const session = active;
    active = null; // invalidate queued callbacks before clearing the watch
    if (session && session.id !== null) geolocation.clearWatch(session.id);
  }
  function start() {
    if (active) return true;
    if (!geolocation || typeof geolocation.watchPosition !== 'function' || typeof geolocation.clearWatch !== 'function') {
      onError('unavailable'); return false;
    }
    const session = {id:null};
    active = session;
    try {
      const id = geolocation.watchPosition(position => {
        if (active !== session) return;
        const c = position?.coords;
        const fix = {longitude:c?.longitude, latitude:c?.latitude, accuracyM:c?.accuracy, timestampMs:position?.timestamp};
        if (!Object.values(fix).every(Number.isFinite) || Math.abs(fix.longitude)>180 || Math.abs(fix.latitude)>90 || fix.accuracyM<0 || fix.timestampMs<0) {
          onError('invalid-fix'); return;
        }
        onFix(fix, now()); // canonical follower decides freshness, accuracy and progression
      }, error => {
        if (active !== session) return;
        const reason = error?.code === 1 ? 'permission-denied' : error?.code === 3 ? 'timeout' : 'unavailable';
        if (reason === 'permission-denied') stop();
        onError(reason);
      }, {enableHighAccuracy:true, maximumAge:0, timeout:15000});
      session.id = id;
      // Also covers synchronous callback/cancellation during watch registration.
      if (active !== session) geolocation.clearWatch(id);
      return active === session;
    } catch (error) {
      if (active !== session) throw error;
      stop();
      onError(error?.name === 'NotAllowedError' || error?.name === 'SecurityError' ? 'permission-denied' : 'unavailable');
      return false;
    }
  }
  return {start, stop, get active(){return active !== null;}};
}
