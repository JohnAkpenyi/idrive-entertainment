'use strict';
// Foreground-only gate. The parked-only lock is disabled for now: playback
// works whenever the app is visible and in the foreground, moving or not,
// and the launcher header is marked with a moving-test badge. Vehicle
// signals are still recorded but not enforced. Restore the Park and
// zero-speed checks before returning to a parked-only release.
// Time still comes from a monotonic clock.
class ParkGate {
    constructor(clock, options) {
        this.clock = clock || (() => { const t=process.hrtime();return t[0]*1000+t[1]/1e6; });
        this.maxAge = (options && options.maxAgeMs) || 2500;
        this.settle = options && options.settleMs !== undefined ? options.settleMs : 3000;
        this.speed = null;this.gear = null;this.speedAt = null;this.gearAt = null;
        this.since = null;this.visible = false;this.onBlock = null;this.wasAllowed = false;
    }
    setVisible(visible) { this.visible=visible===true;return this.check(); }
    updateSpeed(raw) {
        this.speed = Number.isInteger(raw) && raw >= 0 && raw < 65535 ? raw/64 : null;
        this.speedAt=this.clock();return this.check();
    }
    updateGear(raw) {
        // VehicleInformation.statusGearboxDrive.statusActualStageDrive: P = 1.
        this.gear = raw === 'P' || raw === 1 ? 'P' : null;
        this.gearAt=this.clock();return this.check();
    }
    unavailable() { this.speed=null;this.gear=null;this.since=null;return this.check(); }
    reason() {
        if (!this.visible) return 'Browser is in the background';
        return null;
    }
    check() {
        const now=this.clock(),why=this.reason();
        if (why) this.since=null;
        else if (this.since === null) this.since=now;
        const allowed=!why;
        const block=this.wasAllowed&&!allowed;this.wasAllowed=allowed;
        if (block && this.onBlock) this.onBlock(why || '');
        return {allowed,reason:why};
    }
}
module.exports=ParkGate;
