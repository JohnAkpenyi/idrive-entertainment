// Pause the selected file and relinquish the speaker route. Keep the cached
// media and the control channel, so Resume only has to restart local audio.
Daemon.prototype.suspendPlayback = async function () {
    const gen = this.gen, client = this.client, cur = this.cur;
    const active = () => this.gen === gen && this.client === client && this.cur === cur;
    try {
        if (!cur || !this.ticking || this.waiting() || this.replayingNow() || this.switching ||
            this.recovering || !['playing', 'paused'].includes(this.state)) throw Error('busy');
        if (this.micHeld) {
            clearTimeout(this.micHeld.timer);
            this.micHeld = null;
        }
        this.setVideo(false);
        await this.pause();
        if (!active()) return;
        if (!this.paused || !Number.isFinite(this.stoppedAt)) throw Error('no bookmark');
        await this.audio.release(true);
        if (active()) this.emit({ ev: 'suspended', ok: true, id: cur.id, elapsed: this.stoppedAt });
    } catch (_) {
        if (active()) this.emit({ ev: 'suspended', ok: false });
    }
};
