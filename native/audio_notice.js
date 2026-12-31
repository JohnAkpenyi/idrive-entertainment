// A brief phone sound may coincide with a player status change. Give the
// existing track a chance to keep ticking without issuing any transport command.
Daemon.prototype.onPlayerState = function (value) {
    const pending = this.pendingStop;
    if (pending && (value === 'PLAYER_STATE_PLAY' || pending.gen !== this.gen || pending.cur !== this.cur)) {
        clearTimeout(pending.timer);
        this.pendingStop = null;
    }
    if (value !== 'PLAYER_STATE_STOP' || !this.ticking || !this.sawPlay || this.paused ||
        this.state !== 'playing' || !this.videoOn || this.switching || this.recovering ||
        this.head || this.headWait || this.replayingNow() || !(this.total - this.elapsed > 4000)) {
        return this.applyPlayerState(value);
    }
    if (this.pendingStop) return;
    const stop = this.pendingStop = { gen: this.gen, cur: this.cur, at: this.elapsed };
    stop.timer = setTimeout(() => {
        if (this.pendingStop !== stop) return;
        this.pendingStop = null;
        if (this.gen !== stop.gen || this.cur !== stop.cur || !this.ticking ||
            this.paused || this.state !== 'playing' || this.elapsed > stop.at ||
            this.replayingNow() || this.switching || this.recovering) return;
        this.applyPlayerState(value);
    }, 650);
};
