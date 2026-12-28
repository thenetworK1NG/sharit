// Background of the app: paths leading from this device to the edges of the network.
// While Warp is looking for devices, dots travel along them.
//
// Runs in a worker (see worker/canvas-worker.js) or on the main thread if the browser does not support OffscreenCanvas.
class PathAnimation {

    // x, y: end of the path relative to the window
    // start: moment within a cycle at which the dot sets off
    static paths = [
        {x: -0.03, y: 0.66, start: 0.22},
        {x: 0.02, y: 0.36, start: 0.02},
        {x: 0.11, y: 0.17, start: 0.36},
        {x: 0.24, y: 0.27, start: 0.14},
        {x: 0.36, y: 0.12, start: 0.28},
        {x: 0.50, y: 0.20, start: 0.06},
        {x: 0.63, y: 0.11, start: 0.40},
        {x: 0.77, y: 0.26, start: 0.18},
        {x: 0.88, y: 0.15, start: 0.00},
        {x: 0.98, y: 0.38, start: 0.32},
        {x: 1.03, y: 0.68, start: 0.10}
    ];

    static cycle = 5000; // ms
    static travelTime = 0.58; // share of a cycle a dot needs to reach its end

    constructor(canvas) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.progress = 0;
        this.running = false;
        this.stopAfter = null;
        this.shareMode = false;
    }

    onMessage(message) {
        switch (message.type) {
            case 'resize':
                this._resize(message);
                break;
            case 'animate':
                message.active ? this._start() : this._stop();
                break;
            case 'share-mode':
                this.shareMode = message.active;
                this._draw();
                break;
        }
    }

    _resize({width, height, footerHeight, pixelRatio}) {
        const size = [width, height, footerHeight, pixelRatio].join();
        if (size === this.size) return;
        this.size = size;

        this.w = width;
        this.h = height;
        this.origin = {x: width / 2, y: height - footerHeight + 24}; // hidden behind the dock

        this.canvas.width = width * pixelRatio;
        this.canvas.height = height * pixelRatio;
        this.ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);

        this._draw();
    }

    _start() {
        this.stopAfter = null;
        if (this.running) return;

        this.running = true;
        this.startTime = performance.now();
        requestAnimationFrame(() => this._frame());
    }

    _stop() {
        if (!this.running || this.stopAfter !== null) return;

        // finish the current cycle, so dots do not vanish halfway
        this.stopAfter = this._cycleCount();
    }

    _cycleCount() {
        return Math.floor((performance.now() - this.startTime) / PathAnimation.cycle);
    }

    _frame() {
        if (this.stopAfter !== null && this._cycleCount() > this.stopAfter) {
            this.running = false;
            this.progress = 0;
            this._draw();
            return;
        }

        this.progress = ((performance.now() - this.startTime) % PathAnimation.cycle) / PathAnimation.cycle;
        this._draw();
        requestAnimationFrame(() => this._frame());
    }

    _draw() {
        if (!this.size) return;

        this.ctx.clearRect(0, 0, this.w, this.h);
        PathAnimation.paths.forEach(path => this._drawPath(path));
    }

    _drawPath(path) {
        const ctx = this.ctx;
        const from = this.origin;
        const to = {x: path.x * this.w, y: path.y * this.origin.y};
        const bend = (from.y - to.y) * 0.56;
        const curve = [from, {x: from.x, y: from.y - bend}, {x: to.x, y: to.y + bend}, to];

        const color = this.shareMode ? '230 96 62' : '124 138 178';

        ctx.strokeStyle = `rgb(${color} / ${this.shareMode ? 0.5 : 0.3})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.bezierCurveTo(curve[1].x, curve[1].y, curve[2].x, curve[2].y, to.x, to.y);
        ctx.stroke();

        ctx.fillStyle = `rgb(${color} / 0.55)`;
        this._drawDot(to, 3.5);

        const t = (this.progress - path.start) / PathAnimation.travelTime;
        if (!this.running || t <= 0 || t >= 1) return;

        const eased = t * t * (3 - 2 * t);
        ctx.fillStyle = `rgb(230 96 62 / ${Math.min(1, 6 * t, 6 * (1 - t))})`;
        this._drawDot(PathAnimation._pointOnCurve(curve, eased), 4);
    }

    _drawDot(point, radius) {
        this.ctx.beginPath();
        this.ctx.arc(point.x, point.y, radius, 0, 2 * Math.PI);
        this.ctx.fill();
    }

    static _pointOnCurve([a, b, c, d], t) {
        const s = 1 - t;
        const mix = axis => s ** 3 * a[axis] + 3 * s * s * t * b[axis] + 3 * s * t * t * c[axis] + t ** 3 * d[axis];
        return {x: mix('x'), y: mix('y')};
    }
}
