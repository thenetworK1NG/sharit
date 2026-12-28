importScripts('../transfer-stream.js', '../background-paths.js');

let animation;

self.onmessage = e => {
    if (e.data.type === 'create') {
        animation = new PathAnimation(e.data.canvas);
        return;
    }
    animation.onMessage(e.data);
};
