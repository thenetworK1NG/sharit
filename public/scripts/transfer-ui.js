// Outline that fills with light from the middle of one side, both ways around, to the middle of the other side
class OutlineTrace {

    static count = 0;

    // start: 'top' or 'bottom'
    constructor($host, radius, start) {
        this.$host = $host;
        this.radius = radius;
        this.start = start;

        const id = `trace-${OutlineTrace.count++}`;
        $host.insertAdjacentHTML('beforeend', `
            <svg class="trace hidden" aria-hidden="true">
                <linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" x2="0">
                    <stop offset="0" class="trace-from"></stop>
                    <stop offset="1" class="trace-to"></stop>
                </linearGradient>
                ${['trace-glow', 'trace-glow', 'trace-line', 'trace-line'].map(name =>
                    `<path class="${name}" pathLength="1" stroke="url(#${id})"></path>`).join('')}
                <g class="trace-tip"><circle r="8"></circle><circle r="3.5"></circle></g>
                <g class="trace-tip"><circle r="8"></circle><circle r="3.5"></circle></g>
            </svg>`);
        this.$svg = $host.lastElementChild;
        this.$gradient = this.$svg.querySelector('linearGradient');
        this.$paths = [...this.$svg.querySelectorAll('path')];
        this.$tips = [...this.$svg.querySelectorAll('.trace-tip')];
    }

    _fit() {
        const w = this.$host.offsetWidth, h = this.$host.offsetHeight;
        if (w === this.w && h === this.h) return;
        this.w = w;
        this.h = h;

        const i = 0.75, r = this.radius - i; // follow the middle of the border
        const [from, to] = this.start === 'top' ? [i, h - i] : [h - i, i];
        const dy = this.start === 'top' ? r : -r;
        const half = (side, sweep) => `M${w / 2} ${from}H${side + (sweep ? -r : r)}`
            + `A${r} ${r} 0 0 ${this.start === 'top' ? +sweep : +!sweep} ${side} ${from + dy}V${to - dy}`
            + `A${r} ${r} 0 0 ${this.start === 'top' ? +sweep : +!sweep} ${side + (sweep ? -r : r)} ${to}H${w / 2}`;

        this.$paths.forEach((path, index) => path.setAttribute('d', index % 2 ? half(w - i, true) : half(i, false)));
        this.length = this.$paths[0].getTotalLength();
        this.$gradient.setAttribute('y1', from);
        this.$gradient.setAttribute('y2', to);
    }

    _show(state) {
        this._fit();
        if (this.state === state) return;
        this.state = state;
        this.$svg.getAnimations?.().forEach(animation => animation.cancel());
        this.$svg.setAttribute('class', `trace ${state}`);
    }

    set(progress) {
        this._show('filling');
        this.$paths.forEach(path => path.style.strokeDashoffset = 1 - progress);
        this.$tips.forEach((tip, i) => {
            const {x, y} = this.$paths[i].getPointAtLength(progress * this.length);
            tip.setAttribute('transform', `translate(${x} ${y})`);
            tip.style.opacity = Math.min(1, 25 * progress, 25 * (1 - progress));
        });
    }

    // Two lights that meet again and again, while it is not known how long it takes
    search() {
        this._show('searching');
        this.$paths.forEach(path => path.style.strokeDashoffset = '');
    }

    // colors: two arrays with the values of red, green and blue
    paint(colors) {
        ['--accent-color', '--glow-color'].forEach((name, i) => this.$svg.style.setProperty(name, `rgb(${colors[i]})`));
    }

    flash() {
        this.set(1);
        this.$svg.animate?.([
            {opacity: 1, strokeWidth: '5px'},
            {opacity: 1, strokeWidth: '3px', offset: 0.45},
            {opacity: 0, strokeWidth: '2.5px'}
        ], {duration: 1100, easing: 'ease-out', fill: 'forwards'});
    }

    hide() {
        this._show('hidden');
    }
}

// Percentage with digits that roll like a mechanical counter
class Counter {

    constructor($el) {
        this.$el = $el;
        const reel = `<span class="digit"><span class="reel">${[...'01234567890'].map(digit => `<i>${digit}</i>`).join('')}</span></span>`;
        $el.innerHTML = `${reel}${reel}<span class="unit">%</span>`;
        [this.$tens, this.$ones] = $el.querySelectorAll('.reel');
    }

    set(progress) {
        const value = Math.min(99, 100 * progress);
        const whole = Math.floor(value);
        const ones = whole % 10;
        // rest on a digit, and roll over to the next one shortly before it is reached
        const t = Math.max(0, (value - whole - 0.65) / 0.35);
        const roll = t * t * (3 - 2 * t);

        this._turn(this.$ones, ones + roll);
        this._turn(this.$tens, Math.floor(whole / 10) + (ones === 9 ? roll : 0));
        this.$el.classList.toggle('single', value < 9.65);

        if (whole === this.value) return;
        this.value = whole;
        this.$el.setAttribute('aria-valuenow', whole);
    }

    _turn($reel, digit) {
        $reel.style.transform = `translateY(${-digit}em)`;
    }
}

// The file itself: leaves this device or arrives at it
class Payload {

    // payload: thumbnail (data url, optional), count
    constructor(payload = {}) {
        this.$el = document.createElement('div');
        this.$el.className = 'payload';
        this.$el.setAttribute('aria-hidden', true);

        // only images are allowed here, as the thumbnail can come from another device
        if (/^data:image\/(jpeg|png|webp);base64,/.test(payload.thumbnail)) {
            const $img = document.createElement('img');
            $img.src = payload.thumbnail;
            this.$el.appendChild($img);
        }
        else {
            this.$el.innerHTML = '<svg class="icon"><use xlink:href="#file"></use></svg>';
        }

        if (payload.count > 1) {
            const $count = document.createElement('b');
            $count.textContent = payload.count;
            this.$el.appendChild($count);
        }
    }

    // Rises from the dock and warps off to the other device
    // way: vector from the dock to the card of the other device
    launch(way) {
        this._animate([
            {transform: 'translate(-50%, 30%) scale(0.3)', opacity: 0, easing: 'cubic-bezier(0.2, 1.4, 0.4, 1)'},
            {transform: 'translate(-50%, -112%) rotate(-4deg)', opacity: 1, offset: 0.42},
            {transform: `translate(-50%, -104%) rotate(${0.6 * this._angle(way)}rad) scale(1.08, 0.88)`, opacity: 1, offset: 0.66, easing: 'cubic-bezier(0.7, 0, 1, 0.6)'},
            {transform: this._warped(way), opacity: 0}
        ], 820);
    }

    // Comes out of warp right above the dock
    land(way) {
        this._animate([
            {transform: this._warped(way), opacity: 0, easing: 'cubic-bezier(0.1, 0.7, 0.3, 1)'},
            {transform: 'translate(-50%, -100%) rotate(0rad) scale(1.14, 0.86)', opacity: 1, offset: 0.32},
            {transform: 'translate(-50%, -112%) rotate(3deg)', opacity: 1, offset: 0.5},
            {transform: 'translate(-50%, -112%) rotate(3deg)', opacity: 1, offset: 0.8, easing: 'ease-in'},
            {transform: 'translate(-50%, -150%) scale(1.5)', opacity: 0}
        ], 1050);
    }

    _angle({x, y}) {
        return Math.atan2(x, -y);
    }

    // Stretched to a streak of light close to the other device
    _warped(way) {
        return `translate(-50%, -50%) translate(${0.85 * way.x}px, ${0.85 * way.y}px) rotate(${this._angle(way)}rad) scale(0.06, 3.2)`;
    }

    _animate(keyframes, duration) {
        const dock = $$('.dock').getBoundingClientRect();
        if (!this.$el.animate) return;

        this.$el.style.left = `${dock.left + dock.width / 2}px`;
        this.$el.style.top = `${dock.top}px`;
        document.body.appendChild(this.$el);
        this.$el.animate(keyframes, {duration: duration, fill: 'both'}).onfinish = _ => this.$el.remove();
    }
}

// Shows the files that travel from or to one device: on its card, on the dock and as a light stream in between.
//
// Phases: idle -> waiting (for the files or the other device) -> moving -> landing (everything arrived, the display catches up)
// -> landed (celebration) -> idle. Files that are zipped after they were received add the phase 'processing' at the end.
class TransferUI {

    static running = new Set();
    static celebrationTime = 1500; // ms
    static fastest = 1.25; // share of a transfer that is shown per second at most, so small files can be seen as well

    constructor($peer) {
        this.$peer = $peer;
        this.$label = $peer.querySelector('label');
        this.$status = $peer.querySelector('.status');
        this.$counter = $peer.querySelector('.counter');
        this.counter = new Counter(this.$counter);
        this.trace = new OutlineTrace($peer, 22, 'bottom');
        this.phase = 'idle';
    }

    static get reducedMotion() {
        return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }

    // detail: progress, status (prepare, wait, transfer, process), direction (send, receive), totalSize, payload
    update({progress, status, direction, totalSize, payload}) {
        if (this._isRunning() && direction !== this.direction) return; // one direction at a time

        if (status === 'process') {
            this._onProcess(progress);
            return;
        }

        if (progress >= 1) {
            if (status === 'transfer') this._land();
            if (status === 'wait') this._fail(); // declined or aborted
            return;
        }

        const isNew = !this._isRunning() || (this.phase === 'landing' && status !== 'transfer');
        if (isNew) this._start(direction);
        if (payload) this.payload = payload;

        if (status === 'transfer') {
            if (this.phase === 'landing') return;
            if (this.phase === 'waiting') this._depart(totalSize);
            this.target = Math.max(this.target, progress);
        }
        else {
            this._setStatus(status);
        }

        if (document.hidden) this.shown = this.target; // no frames are drawn
    }

    // Resolves as soon as the received files have arrived on the display
    whenLanded() {
        if (!this.landed || document.hidden) return Promise.resolve();
        return Promise.race([this.landed, new Promise(resolve => setTimeout(resolve, 2500))]);
    }

    // The device is gone
    remove() {
        if (this._isRunning()) this._fail();
        clearTimeout(this.timer);
    }

    _isRunning() {
        return ['waiting', 'moving', 'landing'].includes(this.phase);
    }

    _start(direction) {
        clearTimeout(this.timer);
        if (this.phase === 'landing') this._end(true);

        this.phase = 'waiting';
        this.direction = direction;
        this.payload = undefined;
        this.processing = false;
        this.shown = 0;
        this.target = 0;
        this.speed = 0;
        this.landed = new Promise(resolve => this._resolveLanded = resolve);
        this.colors = this._readColors();

        this.trace.hide();
        if (direction === 'send') {
            this.trace.search();
        }
        else {
            TransferUI.dockTrace.paint(this.colors.colors);
        }

        TransferUI.running.add(this);
        TransferUI._requestFrame();
    }

    _depart(totalSize) {
        this.phase = 'moving';
        this.totalSize = totalSize || 0;
        this.sample = {time: performance.now(), progress: 0};
        this._setStatus('transfer');
        if (this.direction === 'send' && !TransferUI.reducedMotion && !document.hidden) new Payload(this.payload).launch(this._way());
    }

    _land() {
        if (this.phase !== 'waiting' && this.phase !== 'moving') return;

        if (this.phase === 'waiting') this._depart(0);
        this.phase = 'landing';
        this.target = 1;
        if (document.hidden || TransferUI.reducedMotion) this._celebrate();
    }

    _celebrate() {
        this._end(true);
        this.phase = 'landed';
        this.$peer.setAttribute('status', 'done');
        this.$status.textContent = '';

        if (this.direction === 'send') {
            this.trace.flash();
        }
        else {
            TransferUI.dockTrace.flash();
            if (!TransferUI.reducedMotion && !document.hidden) new Payload(this.payload).land(this._way());
        }
        if (!TransferUI.reducedMotion) {
            const $target = this.direction === 'send' ? this.$label : $$('.dock');
            $target.animate?.([
                {transform: 'none'},
                {transform: 'scale(1.035)', offset: 0.25},
                {transform: 'scale(0.992)', offset: 0.6},
                {transform: 'none'}
            ], {duration: 620, delay: 180, easing: 'ease-out'});
        }

        // let the files be seen before the dialog opens
        setTimeout(this._resolveLanded, TransferUI.reducedMotion ? 0 : 800);
        this.timer = setTimeout(() => this._settle(), TransferUI.celebrationTime);
    }

    _fail() {
        if (!this._isRunning()) return;
        this._end(false);
        this._resolveLanded();
        this._settle();
    }

    _settle() {
        this.trace.hide();
        if (this.processing) {
            this.phase = 'processing';
            this._setStatus('process');
            this.trace.search();
            return;
        }
        this.phase = 'idle';
        this.$peer.removeAttribute('status');
        this.$peer.style.removeProperty('--charge');
        this.$status.textContent = '';
    }

    // Received files are complete, but might have to be zipped
    _onProcess(progress) {
        this._land();
        this.processing = progress > 0 && progress < 1;
        if (this.phase === 'idle' && this.processing || this.phase === 'processing' && !this.processing) this._settle();
    }

    _end(success) {
        TransferUI.running.delete(this);
        Events.fire('canvas', {type: 'stream-end', id: this.$peer.id, success: success});
        if (this.direction === 'receive') TransferUI._updateDock();
    }

    _setStatus(status) {
        const key = {prepare: 'preparing', wait: 'waiting', transfer: 'transferring', process: 'processing'}[status];
        this.$peer.setAttribute('status', status);
        this.$status.textContent = Localization.getTranslation(`peer-ui.${key}`);
        this.$status.removeAttribute('dir');
        this.$counter.setAttribute('aria-label', this.$status.textContent);
    }

    // Called on every frame
    _advance(now, dt) {
        if (this.phase !== 'waiting') {
            const missing = this.target - this.shown;
            const step = Math.max(missing * (1 - Math.exp(-7 * dt)), (this.phase === 'landing' ? 0.7 : 0.03) * dt);
            this.shown += Math.min(missing, step, TransferUI.fastest * dt);
            this._measureSpeed(now);

            this.counter.set(this.shown);
            this.$peer.style.setProperty('--charge', this.shown.toFixed(3));
            if (this.direction === 'send') this.trace.set(this.shown);
        }

        if (this.phase === 'landing' && this.shown > 0.9995) {
            this._celebrate();
            return;
        }

        Events.fire('canvas', {
            type: 'stream',
            stream: {
                id: this.$peer.id,
                direction: this.direction,
                waiting: this.phase === 'waiting',
                progress: this.shown,
                speed: Math.min(1, this.speed / 2e7), // 20 MB/s is full speed
                still: TransferUI.reducedMotion,
                ...this.colors,
                ...this._readPositions()
            }
        });
    }

    _measureSpeed(now) {
        const elapsed = (now - this.sample.time) / 1000;
        if (elapsed < 0.6 || this.phase !== 'moving' || !this.totalSize) return;

        const speed = (this.target - this.sample.progress) * this.totalSize / elapsed;
        this.speed = this.speed ? 0.6 * this.speed + 0.4 * speed : speed;
        this.sample = {time: now, progress: this.target};
        if (this.speed < 1) return;

        const secondsLeft = Math.ceil((1 - this.target) * this.totalSize / this.speed);
        const hours = Math.floor(secondsLeft / 3600);
        const minutes = Math.floor(secondsLeft / 60) % 60;
        const time = [...(hours ? [hours] : []), hours ? String(minutes).padStart(2, '0') : minutes, String(secondsLeft % 60).padStart(2, '0')];

        this.$status.dir = 'ltr';
        this.$status.textContent = `${TransferUI._formatSpeed(this.speed)}  ·  ${time.join(':')}`;
    }

    static _formatSpeed(bytesPerSecond) {
        return bytesPerSecond >= 1048576
            ? `${(bytesPerSecond / 1048576).toFixed(1)} MB/s`
            : `${Math.ceil(bytesPerSecond / 1024)} KB/s`;
    }

    _readColors() {
        const style = getComputedStyle(this.$peer);
        const read = name => {
            const hex = style.getPropertyValue(name).trim().substring(1);
            return [0, 2, 4].map(i => parseInt(hex.substring(i, i + 2), 16));
        };
        return {
            colors: [read('--accent-color'), read('--glow-color')],
            dark: read('--dialog-bg-color')[0] < 128
        };
    }

    _readPositions() {
        const list = $$('x-peers').getBoundingClientRect();
        const card = this.$peer.getBoundingClientRect();
        const dock = $$('.dock').getBoundingClientRect();
        // the list scrolls if there are many devices
        const top = Math.min(Math.max(card.top, list.top - card.height), list.bottom - card.height);
        return {
            card: {x: card.left, y: top, w: card.width, h: card.height, radius: 22},
            dock: {x: dock.left, y: dock.top, w: dock.width, h: dock.height, radius: 26}
        };
    }

    // Vector from the dock to the card
    _way() {
        const {card, dock} = this._readPositions();
        return {x: card.x + card.w / 2 - dock.x - dock.w / 2, y: card.y + card.h - dock.y};
    }

    static get dockTrace() {
        if (!this._dockTrace) this._dockTrace = new OutlineTrace($$('.dock'), 26, 'top');
        return this._dockTrace;
    }

    // The dock fills up with everything that is received at the moment
    static _updateDock() {
        const receiving = [...TransferUI.running].filter(transfer => transfer.direction === 'receive');
        const moving = receiving.filter(transfer => transfer.phase !== 'waiting');

        if (moving.length) {
            TransferUI.dockTrace.set(moving.reduce((sum, transfer) => sum + transfer.shown, 0) / moving.length);
        }
        else if (receiving.length) {
            TransferUI.dockTrace.search();
        }
        else {
            TransferUI.dockTrace.hide();
        }
    }

    static _requestFrame() {
        if (this._frameRequested) return;
        this._frameRequested = true;
        requestAnimationFrame(now => {
            this._frameRequested = false;
            const dt = Math.min(0.05, (now - (this._lastFrame || 0)) / 1000);
            this._lastFrame = now;

            const receiving = [...this.running].some(transfer => transfer.direction === 'receive');
            if (receiving) this._updateDock();
            [...this.running].forEach(transfer => transfer._advance(now, dt));
            if (this.running.size) this._requestFrame();
        });
    }

    // Messages are a single streak of light
    static shoot(peerId, direction) {
        const transfer = $(peerId)?.ui.transfer;
        if (!transfer || document.hidden || TransferUI.reducedMotion) return;
        Events.fire('canvas', {type: 'shot', shot: {direction: direction, ...transfer._readColors(), ...transfer._readPositions()}});
    }
}
