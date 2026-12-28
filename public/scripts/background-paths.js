// Background of the app: paths leading from this device to the edges of the network.
// While Warp is looking for devices, dots travel along them. While files are transferred, light races along all paths in the
// direction of the transfer, and the light stream between the two devices is drawn on top (see transfer-stream.js).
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

        this.streams = [];
        this.effects = [];
        this.dimmed = 0; // the paths step back while there are streams
        this.rush = 0; // brightness of the light racing along the paths
        this.rushed = 0; // distance it has covered
        this.lastFrame = 0;
        this.frameRequested = false;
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
            case 'stream':
                this._updateStream(message.stream);
                break;
            case 'stream-end':
                this._findStream(message.id)?.end(message.success);
                break;
            case 'shot':
                this.effects.push(new Shot(message.shot, this.effects));
                this._requestFrame();
                break;
        }
    }

    _findStream(id) {
        return this.streams.find(stream => stream.id === id && stream.closing === null);
    }

    _updateStream(data) {
        const stream = this._findStream(data.id);
        if (stream) {
            stream.update(data);
        }
        else {
            this.streams.push(new TransferStream(data, this.effects));
        }
        this._requestFrame();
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
        this._requestFrame();
    }

    _stop() {
        if (!this.running || this.stopAfter !== null) return;

        // finish the current cycle, so dots do not vanish halfway
        this.stopAfter = this._cycleCount();
    }

    _cycleCount() {
        return Math.floor((performance.now() - this.startTime) / PathAnimation.cycle);
    }

    _requestFrame() {
        if (this.frameRequested) return;
        this.frameRequested = true;
        requestAnimationFrame(() => this._frame());
    }

    _frame() {
        this.frameRequested = false;

        const now = performance.now();
        const dt = Math.min(0.05, (now - this.lastFrame) / 1000);
        this.lastFrame = now;

        if (this.stopAfter !== null && this._cycleCount() > this.stopAfter) {
            this.running = false;
            this.stopAfter = null;
        }
        this.progress = this.running
            ? ((now - this.startTime) % PathAnimation.cycle) / PathAnimation.cycle
            : 0;

        this.dimmed += ((this.streams.length ? 1 : 0) - this.dimmed) * (1 - Math.exp(-6 * dt));
        if (!this.streams.length && this.dimmed < 0.01) this.dimmed = 0;
        this._advanceRush(dt);

        this._draw(dt);

        if (this.running || this.streams.length || this.effects.length || this.dimmed || this.rush) this._requestFrame();
    }

    _advanceRush(dt) {
        const stream = this.streams.find(stream => !stream.waiting && !stream.still && stream.closing === null);
        if (stream) this.rushSource = stream;
        this.rush += ((stream ? 1 : 0) - this.rush) * (1 - Math.exp(-4 * dt));
        if (!stream && this.rush < 0.01) this.rush = 0;
        if (this.rush) this.rushed += dt * (0.55 + 0.9 * this.rushSource.speed);
    }

    _draw(dt = 0) {
        if (!this.size) return;

        this.ctx.clearRect(0, 0, this.w, this.h);
        PathAnimation.paths.forEach(path => this._drawPath(path));

        this.streams.forEach(stream => stream.draw(this.ctx, dt));
        this.streams = this.streams.filter(stream => !stream.isFinished());

        // effects can add other effects while they are drawn
        const effects = this.effects.splice(0);
        this.effects.push(...effects.filter(effect => effect.draw(this.ctx, dt)));
    }

    _drawPath(path) {
        const ctx = this.ctx;
        const from = this.origin;
        const to = {x: path.x * this.w, y: path.y * this.origin.y};
        const bend = (from.y - to.y) * 0.56;
        const curve = [from, {x: from.x, y: from.y - bend}, {x: to.x, y: to.y + bend}, to];

        const color = this.shareMode ? '230 96 62' : '124 138 178';
        const opacity = 1 - 0.55 * this.dimmed;

        ctx.strokeStyle = `rgb(${color} / ${(this.shareMode ? 0.5 : 0.3) * opacity})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.bezierCurveTo(curve[1].x, curve[1].y, curve[2].x, curve[2].y, to.x, to.y);
        ctx.stroke();

        ctx.fillStyle = `rgb(${color} / ${0.55 * opacity})`;
        this._drawDot(to, 3.5);

        if (this.rush) {
            this._drawRush(curve, 7 * path.start);
            this._drawRush(curve, 7 * path.start + 0.83);
        }

        const t = (this.progress - path.start) / PathAnimation.travelTime;
        if (!this.running || t <= 0 || t >= 1) return;

        const eased = t * t * (3 - 2 * t);
        ctx.fillStyle = `rgb(230 96 62 / ${Math.min(1, 6 * t, 6 * (1 - t)) * (1 - this.dimmed)})`;
        this._drawDot(PathAnimation._pointOnCurve(curve, eased), 4);
    }

    _drawRush(curve, start) {
        const {direction, colors} = this.rushSource;
        const steps = 10, length = 0.34, distance = 1.66;
        const head = (this.rushed + start) % distance;

        this.ctx.lineCap = 'round';
        let last;
        for (let i = 0; i <= steps; i++) {
            const position = head - length * (1 - i / steps);
            const isVisible = position >= 0 && position <= 1;
            const t = position ** 1.6; // faster further away
            const point = isVisible && PathAnimation._pointOnCurve(curve, direction === 'receive' ? 1 - position ** 0.8 : t);
            if (point && last) {
                const strength = i / steps;
                drawLine(this.ctx, last, point, mixColors(colors[1], colors[0], strength), 0.8 * this.rush * strength ** 1.5, 0.8 + 2 * strength);
            }
            last = point;
        }
        this.ctx.lineCap = 'butt';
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
