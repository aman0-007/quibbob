// Zazzbo Shared Screen Wake Lock Manager
(function () {
    class WakeLockManager {
        constructor() {
            this.sentinel = null;
            this.enabled = false;
            this.requestInFlight = false;
            this.boundVisibilityHandler = () => {
                if (this.enabled && document.visibilityState === 'visible') {
                    this.acquire();
                }
            };
            this.boundGestureHandler = () => {
                if (this.enabled && !this.sentinel && document.visibilityState === 'visible') {
                    this.acquire();
                }
            };

            document.addEventListener('visibilitychange', this.boundVisibilityHandler);
            window.addEventListener('pagehide', () => this.releaseSentinel());
        }

        isSupported() {
            return typeof navigator !== 'undefined' && 'wakeLock' in navigator && typeof navigator.wakeLock.request === 'function';
        }

        isActive() {
            return Boolean(this.sentinel && !this.sentinel.released);
        }

        async acquire() {
            if (!this.isSupported() || !this.enabled || this.requestInFlight) return false;
            if (this.isActive() || document.visibilityState !== 'visible') return this.isActive();

            this.requestInFlight = true;
            try {
                const sentinel = await navigator.wakeLock.request('screen');
                // Handle case where disable() was called while awaiting request()
                if (!this.enabled) {
                    await sentinel.release().catch(() => {});
                    return false;
                }

                this.sentinel = sentinel;
                sentinel.addEventListener('release', () => {
                    if (this.sentinel === sentinel) {
                        this.sentinel = null;
                    }
                });
                return true;
            } catch {
                // Browser policy, battery saver, or hidden tab may deny wake lock silently
                return false;
            } finally {
                this.requestInFlight = false;
            }
        }

        enable() {
            this.enabled = true;
            if (!this.isSupported()) return;

            this.acquire();
            document.addEventListener('click', this.boundGestureHandler, { passive: true });
            document.addEventListener('touchstart', this.boundGestureHandler, { passive: true });
            document.addEventListener('keydown', this.boundGestureHandler, { passive: true });
        }

        disable() {
            this.enabled = false;
            document.removeEventListener('click', this.boundGestureHandler);
            document.removeEventListener('touchstart', this.boundGestureHandler);
            document.removeEventListener('keydown', this.boundGestureHandler);
            this.releaseSentinel();
        }

        releaseSentinel() {
            const current = this.sentinel;
            this.sentinel = null;
            if (current && !current.released) {
                current.release().catch(() => {});
            }
        }
    }

    window.wakeLockManager = new WakeLockManager();
})();
