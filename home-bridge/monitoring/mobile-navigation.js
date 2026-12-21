/**
 * Handle short, stationary touches on the two phone navigation rows.
 * Leave scrolling, long presses, multi-touch and ordinary clicks to the browser.
 */
(() => {
    const maxTravelPixels = 10;
    const maxTapMilliseconds = 450;
    const phonePath = /^\/d\/bridge-phone-(overview|activity|system)\//;
    let start;

    /** Only accept the three same-origin dashboard links on phone pages. */
    function destination(target) {
        const anchor = target.closest?.("a[href]");
        if (!anchor || !phonePath.test(location.pathname)) return;
        const url = new URL(anchor.href, location.href);
        if (url.origin === location.origin && phonePath.test(url.pathname) &&
            url.search === "?kiosk") return url.href;
    }

    /** Cancel the gesture if the finger moves beyond normal tap jitter. */
    function moved(touch) {
        return !touch || Math.hypot(touch.clientX - start.x, touch.clientY - start.y) > maxTravelPixels;
    }

    const observe = {capture: true, passive: true};
    document.addEventListener("touchstart", event => {
        start = undefined;
        if (event.touches.length !== 1) return;
        const href = destination(event.target);
        const touch = event.touches[0];
        if (href) start = {href, x: touch.clientX, y: touch.clientY, time: event.timeStamp};
    }, observe);
    document.addEventListener("touchmove", event => {
        if (start && moved(event.touches[0])) start = undefined;
    }, observe);
    document.addEventListener("touchcancel", () => { start = undefined; }, observe);
    document.addEventListener("touchend", event => {
        if (!start) return;
        const tap = start;
        const stationary = !moved(event.changedTouches[0]);
        start = undefined;
        if (!stationary || event.touches.length || !event.cancelable ||
            event.timeStamp - tap.time >= maxTapMilliseconds) return;
        // Suppress the synthetic click so one tap makes only one navigation.
        event.preventDefault();
        location.assign(tap.href);
    }, {capture: true, passive: false});
})();
