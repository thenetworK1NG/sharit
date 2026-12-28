// The light stream between this device and another one while files travel from one to the other.
// Drawn on the background canvas by PathAnimation (see background-paths.js).
//
// A stream is a twisted cable of light along the path from the dock to the card of the device. It hangs loose while waiting,
// tightens with the speed of the transfer and is lit up to the point the transfer has reached.
//
// Positions along the stream are given as a share of its length, starting at the device that sends.

const TAU = 2 * Math.PI;
const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const easeOut = t => 1 - (1 - clamp(t)) ** 3;
const easeInOut = t => {
    t = clamp(t);
    return t * t * (3 - 2 * t);
};
const mixColors = (a, b, t) => a.map((value, i) => Math.round(value + (b[i] - value) * clamp(t))).join(' ');

function drawLine(ctx, from, to, color, alpha, width) {
    ctx.strokeStyle = `rgb(${color} / ${alpha})`;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
}

// Path between the dock and a card, starting at the dock
class StreamPath {

    static steps = 44;

    constructor(card, dock) {
        const here = {x: dock.x + dock.w / 2, y: dock.y + 20};
        const there = {x: card.x + card.w / 2, y: card.y + card.h - 10};
        const bend = (here.y - there.y) * 0.56;

        this.points = [];
        this.length = 0;

        for (let i = 0; i <= StreamPath.steps; i++) {
            const t = i / StreamPath.steps, s = 1 - t;
            const x = here.x * (s ** 3 + 3 * s * s * t) + there.x * (3 * s * t * t + t ** 3);
            const y = here.y * s ** 3 + 3 * s * s * t * (here.y - bend) + 3 * s * t * t * (there.y + bend) + there.y * t ** 3;
            const last = this.points[i - 1];
            if (last) this.length += Math.hypot(x - last.x, y - last.y);
            this.points.push({x, y});
        }
        this.length = Math.max(1, this.length);

        this.points.forEach((point, i) => {
            const a = this.points[Math.max(0, i - 1)], b = this.points[Math.min(StreamPath.steps, i + 1)];
            const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
            point.nx = -(b.y - a.y) / length;
            point.ny = (b.x - a.x) / length;
        });
    }

    // offset: distance from the center of the path
    at(position, offset = 0) {
        const index = clamp(position) * StreamPath.steps;
        const i = Math.min(StreamPath.steps - 1, Math.floor(index)), t = index - i;
        const a = this.points[i], b = this.points[i + 1];
        const mix = key => a[key] + (b[key] - a[key]) * t;
        return {x: mix('x') + mix('nx') * offset, y: mix('y') + mix('ny') * offset};
    }
}

class TransferStream {

    static strands = 6;
    static openingTime = 0.5; // s
    static arrivalTime = 0.22; // s until the light has arrived after a transfer is completed
    static closingTime = 0.75; // s

    constructor(message, effects) {
        this.effects = effects;
        this.age = 0;
        this.spin = 0;
        this.width = 1;
        this.kick = 0;
        this.comets = [];
        this.nextComet = 0;
        this.closing = null;
        this.update(message);
    }

    // message: id, direction, waiting, progress, speed (0..1), card, dock, colors, dark, still
    update(message) {
        Object.assign(this, message);
        this.path = new StreamPath(this.card, this.dock);
    }

    end(success) {
        this.success = success;
        this.closing = 0;
        this.waiting = false;
        if (success) this.progress = 1;
    }

    isFinished() {
        return this.closing !== null && this.closing >= TransferStream.closingTime;
    }

    draw(ctx, dt) {
        this._advance(dt);

        // the stream grows out of the sending device, and is swallowed by the receiving one
        this.from = this.success ? easeInOut((this.closing - TransferStream.arrivalTime) / 0.45) : 0;
        this.to = this.still ? 1 : easeOut(this.age / TransferStream.openingTime);
        this.alpha = this.closing !== null && !this.success ? 1 - this.closing / TransferStream.closingTime : 1;

        ctx.save();
        if (this.dark) ctx.globalCompositeOperation = 'lighter';
        this._drawGlow(ctx);
        this._drawStrands(ctx);
        ctx.lineCap = 'round';
        this.comets.forEach(comet => this._drawComet(ctx, comet));
        this._drawFront(ctx);
        ctx.restore();
    }

    _advance(dt) {
        this.age += dt;
        if (!this.still) this.spin += dt * (this.waiting ? 1.1 : 3 + 5 * this.speed);
        this.kick *= Math.exp(-9 * dt);

        let width = this.waiting ? 1 : 0.8 - 0.3 * this.speed;
        if (this.closing !== null) {
            const arrived = this.closing >= TransferStream.arrivalTime;
            this.closing += dt;
            width = this.success ? 0 : 1.6;
            if (this.success && !arrived && this.closing >= TransferStream.arrivalTime) this._arrive();
        }
        this.width += (width - this.width) * (1 - Math.exp(-(this.success ? 16 : 5) * dt));

        this._advanceComets(dt);
    }

    _advanceComets(dt) {
        if (this.still) return;

        const speed = (420 + 520 * this.speed) / this.path.length;
        this.comets = this.comets.filter(comet => {
            comet.position += speed * comet.pace * dt;
            if (comet.position < this.progress) return true;
            if (this.closing === null) this.kick = 1; // pushes the front forward
            return false;
        });

        this.nextComet -= dt;
        if (this.nextComet > 0 || this.waiting || this.closing !== null || this.progress < 0.04) return;
        this.nextComet = 0.15 - 0.09 * this.speed;
        this.comets.push({
            position: 0,
            strand: Math.floor(Math.random() * TransferStream.strands),
            pace: 0.8 + 0.5 * Math.random()
        });
    }

    _arrive() {
        if (this.still) return;

        const target = this.direction === 'receive' ? this.dock : this.card;
        this.effects.push(new Shockwave(target, this.colors[0], 0), new Shockwave(target, this.colors[1], 0.13));
        for (let i = 0; i < 30; i++) this.effects.push(new Spark(target, this.colors[i % 2]));
    }

    _onPath(position) {
        return this.direction === 'receive' ? 1 - position : position;
    }

    _at(position, strand) {
        const p = this._onPath(position);
        if (strand === undefined) return this.path.at(p);

        const turns = clamp(this.path.length / 190, 0.7, 4);
        // the twist runs towards the receiving device
        const angle = TAU * (strand / TransferStream.strands + p * turns) + (this.direction === 'receive' ? this.spin : -this.spin);
        const radius = Math.min(32, 14 + 0.045 * this.path.length) * this.width * Math.sin(Math.PI * clamp(p)) ** 0.6;
        const point = this.path.at(p, radius * Math.sin(angle));
        point.depth = (Math.cos(angle) + 1) / 2; // 0: behind, 1: in front
        return point;
    }

    _color(position) {
        return mixColors(this.colors[0], this.colors[1], position);
    }

    _drawGlow(ctx) {
        const steps = 14;
        const end = Math.min(this.to, this.progress);
        if (end <= this.from) return;

        for (const [width, alpha] of [[56, 0.05], [30, 0.07], [12, 0.12]]) {
            for (let i = 0; i < steps; i++) {
                const a = this.from + (end - this.from) * i / steps;
                const b = this.from + (end - this.from) * (i + 1) / steps;
                drawLine(ctx, this._at(a), this._at(b), this._color(a), alpha * this.alpha, width);
            }
        }
    }

    _drawStrands(ctx) {
        const steps = StreamPath.steps;
        // while waiting, a pulse knocks at the other device
        const pulse = (this.age % 1.7) / 1.7 * 1.3 - 0.15;

        for (let strand = 0; strand < TransferStream.strands; strand++) {
            let last = this._at(0, strand);

            for (let i = 1; i <= steps; i++) {
                const position = i / steps;
                const point = this._at(position, strand);

                if (position > this.from && position <= this.to + 0.001) {
                    const lit = !this.waiting && position <= this.progress;
                    let alpha = lit ? 0.35 + 0.65 * point.depth : 0.14 + 0.2 * point.depth;
                    if (this.waiting && !this.still) {
                        alpha += 0.6 * point.depth * Math.exp(-(((position - pulse) * this.path.length / 55) ** 2));
                    }
                    drawLine(ctx, last, point, this._color(position), alpha * this.alpha, lit ? 1.2 + 2.2 * point.depth : 0.9 + 0.8 * point.depth);
                }
                last = point;
            }
        }
    }

    _drawComet(ctx, comet) {
        const steps = 9, tail = 90 / this.path.length;
        let last = this._at(Math.max(0, comet.position - tail), comet.strand);

        for (let i = 1; i <= steps; i++) {
            const point = this._at(Math.max(0, comet.position - tail * (1 - i / steps)), comet.strand);
            drawLine(ctx, last, point, this._highlight(i / steps), (i / steps) ** 2, 0.8 + 4 * i / steps);
            last = point;
        }
    }

    // white-hot on a dark background, deep color on a light one
    _highlight(strength) {
        return this.dark
            ? mixColors(this.colors[1], [255, 255, 255], 0.75 * strength)
            : mixColors(this.colors[1], this.colors[0], strength);
    }

    _drawFront(ctx) {
        if (this.waiting || this.closing !== null || this.progress <= 0.01 || this.progress > this.to) return;

        const point = this._at(this.progress);
        const color = this._color(this.progress);
        for (const [radius, alpha] of [[32 + 14 * this.kick, 0.1], [18 + 8 * this.kick, 0.18], [10 + 4 * this.kick, 0.35]]) {
            ctx.fillStyle = `rgb(${color} / ${alpha})`;
            ctx.beginPath();
            ctx.arc(point.x, point.y, radius, 0, TAU);
            ctx.fill();
        }
        ctx.fillStyle = `rgb(${this._highlight(1)})`;
        ctx.beginPath();
        ctx.arc(point.x, point.y, 5 + 1.5 * this.kick, 0, TAU);
        ctx.fill();
    }
}

// Effects return false from draw() as soon as they are over

// Outline of a card or the dock that spreads out from it
class Shockwave {

    constructor(rect, color, delay, reach = 46) {
        this.rect = rect;
        this.color = color.join(' ');
        this.age = -delay;
        this.reach = reach;
    }

    draw(ctx, dt) {
        this.age += dt;
        const t = this.age / 0.8;
        if (t < 0) return true;
        if (t >= 1) return false;

        const {x, y, w, h, radius} = this.rect;
        const d = this.reach * easeOut(t), r = radius + d;
        const left = x - d, top = y - d, right = x + w + d, bottom = y + h + d;

        ctx.strokeStyle = `rgb(${this.color} / ${0.8 * (1 - t) ** 1.5})`;
        ctx.lineWidth = 0.5 + 4 * (1 - t);
        ctx.beginPath();
        ctx.moveTo(left + r, top);
        ctx.arcTo(right, top, right, bottom, r);
        ctx.arcTo(right, bottom, left, bottom, r);
        ctx.arcTo(left, bottom, left, top, r);
        ctx.arcTo(left, top, right, top, r);
        ctx.closePath();
        ctx.stroke();
        return true;
    }
}

// Streak of light that is thrown off the edge of a card or the dock
class Spark {

    constructor({x, y, w, h}, color) {
        const t = Math.random();
        const [position, normal] = Math.random() < w / (w + h)
            ? (Math.random() < 0.6 ? [{x: x + t * w, y}, {x: 0, y: -1}] : [{x: x + t * w, y: y + h}, {x: 0, y: 1}])
            : (Math.random() < 0.5 ? [{x, y: y + t * h}, {x: -1, y: 0}] : [{x: x + w, y: y + t * h}, {x: 1, y: 0}]);
        const speed = 130 + 300 * Math.random();

        this.position = position;
        this.velocity = {
            x: normal.x * speed + 160 * (Math.random() - 0.5),
            y: normal.y * speed + 160 * (Math.random() - 0.5)
        };
        this.color = color.join(' ');
        this.age = 0;
        this.life = 0.45 + 0.5 * Math.random();
    }

    draw(ctx, dt) {
        this.age += dt;
        if (this.age >= this.life) return false;

        const {position, velocity} = this;
        const drag = Math.exp(-3.2 * dt);
        velocity.x *= drag;
        velocity.y *= drag;
        position.x += velocity.x * dt;
        position.y += velocity.y * dt;

        const tail = {x: position.x - 0.07 * velocity.x, y: position.y - 0.07 * velocity.y};
        drawLine(ctx, tail, position, this.color, 1 - this.age / this.life, 2);
        return true;
    }
}

// Single streak of light for messages
class Shot {

    // message: direction, card, dock, colors
    constructor(message, effects) {
        this.message = message;
        this.effects = effects;
        this.path = new StreamPath(message.card, message.dock);
        this.age = 0;
    }

    draw(ctx, dt) {
        const {direction, card, dock, colors} = this.message;
        this.age += dt;
        const t = this.age / 0.6;

        if (t >= 1.15) {
            this.effects.push(new Shockwave(direction === 'receive' ? dock : card, colors[0], 0, 30));
            return false;
        }

        const steps = 18, tail = 0.5 * Math.sin(Math.PI * clamp(t));
        const head = easeInOut(t);
        const at = position => this.path.at(direction === 'receive' ? 1 - position : position);
        let last = at(Math.max(0, head - tail));

        ctx.save();
        ctx.lineCap = 'round';
        for (let i = 1; i <= steps; i++) {
            const point = at(Math.max(0, head - tail * (1 - i / steps)));
            drawLine(ctx, last, point, mixColors(colors[1], colors[0], i / steps), (i / steps) ** 1.5, 1 + 4 * i / steps);
            last = point;
        }
        ctx.restore();
        return true;
    }
}
