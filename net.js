// net.js — 2 Players on two computers (online play), part 1: the connection.
//
// One player hosts and gets a short room code; the other types it in. The
// two browsers then talk directly (WebRTC, through the PeerJS library). A
// free PeerJS server only introduces them to each other; after that the
// game's messages go straight between the two computers. That works on the
// same Wi-Fi and between homes, but some strict school or work networks
// block it.
//
// Every message is a small object with a type, t: { t: 'hello', name, protocol }.
// Both games must speak the same PROTOCOL (bump it when the messages change),
// so two different versions of the game refuse to play each other.
//
// The first part (codes and message checks) also runs in Node for
// tests/net.test.js; the rest only in the browser. Online matches give no
// gold, XP or leaderboard entries (so nobody can farm them).

const Net = (function () {
    const PROTOCOL = 1;
    const PREFIX = 'hoopshot3d-v' + PROTOCOL + '-';         // a room code's id on the PeerJS server
    const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';  // no 0 / O or 1 / I / L to mix up
    const CODE_LENGTH = 5;
    const NAME_LENGTH = 12;
    const MAX_MESSAGE = 4000;                                 // characters of JSON
    // The message types, and the fields each must have (name: kind)
    const MESSAGES = {
        hello: { name: 'string', protocol: 'number' },        // the first message each way
        full:  {},                                            // the room already has two players
        ping:  { at: 'number' },                              // how long a message takes there and back
        pong:  { at: 'number' },
        wave:  {},                                            // the lobby's Wave button (a connection check)
        bye:   {}                                             // leaving on purpose
    };

    // ---------- Room codes ----------
    function makeCode(random) {
        random = random || Math.random;
        let code = '';
        for (let i = 0; i < CODE_LENGTH; i++) code += CODE_LETTERS[Math.floor(random() * CODE_LETTERS.length)];
        return code;
    }
    // What a person typed, as a code: capitals, and only letters a code can have
    function cleanCode(text) {
        return String(text || '').toUpperCase().split('').filter((ch) => CODE_LETTERS.indexOf(ch) >= 0).join('').slice(0, CODE_LENGTH);
    }
    function validCode(code) { return typeof code === 'string' && code.length === CODE_LENGTH && cleanCode(code) === code; }
    function peerId(code) { return PREFIX + code; }

    function cleanName(name, fallback) {
        return String(name || '').trim().split(/ +/).join(' ').slice(0, NAME_LENGTH) || fallback || 'Player';
    }

    // ---------- Checking a message from the other computer ----------
    // Returns the message if it is one we know and well formed, otherwise null
    // (anything else is ignored: never trust what comes over the network).
    function checkMessage(m) {
        if (!m || typeof m !== 'object' || Array.isArray(m) || typeof m.t !== 'string') return null;
        const fields = MESSAGES.hasOwnProperty(m.t) ? MESSAGES[m.t] : null;
        if (!fields) return null;
        let size = 0;
        try { size = JSON.stringify(m).length; } catch (e) { return null; }
        if (size > MAX_MESSAGE) return null;
        for (const key of Object.keys(fields)) {
            if (typeof m[key] !== fields[key]) return null;
            if (fields[key] === 'number' && !isFinite(m[key])) return null;
        }
        return m;
    }

    const logic = { PROTOCOL, PREFIX, CODE_LETTERS, CODE_LENGTH, NAME_LENGTH, MESSAGES, makeCode, cleanCode, validCode, peerId, cleanName, checkMessage };
    if (typeof document === 'undefined') return logic;

    // ================= The connection (browser only) =================
    // PeerJS is loaded from a CDN the first time someone hosts or joins (the
    // integrity hash makes the browser refuse a changed file).
    const PEERJS_URL = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.5/dist/peerjs.min.js';
    const PEERJS_HASH = 'sha384-x0YgkOr/3UOZP2CRDxGW9e0Q+2Qjyr3uJrm4xU32Y7ZCNAo7Cc7bjhrZMi/dwczu';
    const CONNECT_SECONDS = 15;         // give up reaching the server or the host after this long
    const PING_EVERY = 2000;            // ms
    const LOST_AFTER = 9000;            // ms with nothing heard: the connection is lost

    let loading = null;
    function loadPeerJS() {
        if (window.Peer) return Promise.resolve();
        if (loading) return loading;
        loading = new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = PEERJS_URL;
            script.integrity = PEERJS_HASH;
            script.crossOrigin = 'anonymous';
            script.onload = resolve;
            script.onerror = () => { loading = null; script.remove(); reject(new Error('load')); };
            document.head.appendChild(script);
        });
        return loading;
    }

    // What the screens show. status: 'idle', 'starting', 'waiting' (host, no
    // guest yet), 'joining', 'connected', 'closed'
    const state = { role: null, code: '', status: 'idle', me: '', them: '', ping: null, error: '' };
    let peer = null, conn = null, pingTimer = null, giveUpTimer = null, lastHeard = 0, helloDone = false;
    const listeners = {};
    function on(type, fn) { (listeners[type] = listeners[type] || []).push(fn); }
    function emit(type, data) { (listeners[type] || []).forEach((fn) => fn(data)); }
    function setStatus(status, error) {
        state.status = status;
        state.error = error || '';
        emit('status', state);
    }

    function send(message) {
        if (!conn || !conn.open) return false;
        try { conn.send(message); return true; } catch (e) { return false; }
    }

    // Close everything; error = what to tell the player (or none)
    function stop(error) {
        clearInterval(pingTimer); clearTimeout(giveUpTimer);
        pingTimer = giveUpTimer = null;
        if (conn) { try { conn.close(); } catch (e) { /* already closed */ } }
        if (peer) { try { peer.destroy(); } catch (e) { /* already gone */ } }
        conn = peer = null;
        helloDone = false;
        state.ping = null;
        setStatus(error ? 'closed' : 'idle', error);
        if (!error) { state.role = null; state.code = ''; state.them = ''; }
    }
    function leave() {
        if (conn && conn.open) send({ t: 'bye' });
        setTimeout(() => stop(), 50);       // a moment for the goodbye to go out
    }

    function giveUpIn(seconds, message) {
        clearTimeout(giveUpTimer);
        giveUpTimer = setTimeout(() => stop(message), seconds * 1000);
    }

    // The PeerJS errors, in words a player can act on
    function explain(err) {
        const type = err && err.type;
        if (type === 'peer-unavailable') return `No game with the code ${state.code}. Check the code on your friend's screen; they must keep the game open.`;
        if (type === 'network' || type === 'server-error' || type === 'socket-error' || type === 'socket-closed')
            return "Can't reach the connection server. Check the internet connection (some school or work networks block online play).";
        if (type === 'browser-incompatible' || type === 'webrtc') return 'This browser cannot play online. Try Chrome, Edge or Firefox.';
        return 'The connection failed' + (type ? ` (${type})` : '') + '. Try again.';
    }

    // Set up the line to the other player (both sides)
    function useConnection(c) {
        conn = c;
        c.on('open', () => {
            send({ t: 'hello', name: state.me, protocol: PROTOCOL });
            lastHeard = performance.now();
            clearInterval(pingTimer);
            pingTimer = setInterval(() => {
                if (performance.now() - lastHeard > LOST_AFTER) { stop(`Lost the connection to ${state.them || 'the other player'}.`); return; }
                send({ t: 'ping', at: performance.now() });
            }, PING_EVERY);
        });
        c.on('data', (data) => {
            const m = checkMessage(data);
            if (!m) return;
            lastHeard = performance.now();
            if (m.t === 'hello') {
                if (m.protocol !== PROTOCOL) { stop('Your friend has a different version of the game. Both of you: reload the page and try again.'); return; }
                state.them = cleanName(m.name, state.role === 'host' ? 'Guest' : 'Host');
                helloDone = true;
                clearTimeout(giveUpTimer);
                setStatus('connected');
                return;
            }
            if (!helloDone) return;                     // nothing counts before the hello
            if (m.t === 'ping') { send({ t: 'pong', at: m.at }); return; }
            if (m.t === 'pong') { state.ping = Math.round(performance.now() - m.at); emit('status', state); return; }
            if (m.t === 'bye') { stop(`${state.them} left the game.`); return; }
            emit(m.t, m);
        });
        c.on('close', () => { if (conn === c) stop(`${state.them || 'The other player'} left the game.`); });
        c.on('error', () => { if (conn === c) stop('The connection to the other player failed. Try again.'); });
    }

    // ---------- Host: make a room and wait for a friend ----------
    async function host(name) {
        stop();
        state.role = 'host'; state.me = cleanName(name, 'Host');
        setStatus('starting');
        try { await loadPeerJS(); } catch (e) { stop("Can't load the online play library. Check the internet connection."); return; }
        if (state.role !== 'host') return;             // left while it loaded
        openRoom(0);
    }
    function openRoom(tries) {
        state.code = makeCode();
        const p = new Peer(peerId(state.code));
        peer = p;
        giveUpIn(CONNECT_SECONDS, explain({ type: 'network' }));
        p.on('open', () => { clearTimeout(giveUpTimer); setStatus('waiting'); });
        p.on('connection', (c) => {
            if (conn) {                                 // a third player: the room is full
                c.on('open', () => { try { c.send({ t: 'full' }); } catch (e) { /* ignore */ } setTimeout(() => c.close(), 300); });
                return;
            }
            useConnection(c);
            giveUpIn(CONNECT_SECONDS, 'Your friend could not finish connecting. Try again.');
        });
        p.on('error', (err) => {
            if (peer !== p) return;
            if (err.type === 'unavailable-id' && tries < 3) { p.destroy(); openRoom(tries + 1); return; }     // that code is taken: another
            if (conn && err.type === 'peer-unavailable') return;
            stop(explain(err));
        });
        // lost the server (the game itself goes on): try to get it back so others can still join
        p.on('disconnected', () => { if (peer === p && !conn) { try { p.reconnect(); } catch (e) { /* ignore */ } } });
    }

    // ---------- Join a friend's room ----------
    async function join(code, name) {
        stop();
        code = cleanCode(code);
        if (!validCode(code)) { setStatus('closed', `A room code has ${CODE_LENGTH} letters and numbers.`); return; }
        state.role = 'guest'; state.code = code; state.me = cleanName(name, 'Guest');
        setStatus('joining');
        try { await loadPeerJS(); } catch (e) { stop("Can't load the online play library. Check the internet connection."); return; }
        if (state.role !== 'guest') return;
        const p = new Peer();
        peer = p;
        giveUpIn(CONNECT_SECONDS, explain({ type: 'network' }));
        p.on('open', () => {
            const c = p.connect(peerId(code), { reliable: true });
            c.on('data', (data) => { const m = checkMessage(data); if (m && m.t === 'full') stop('That game already has two players.'); });
            useConnection(c);
            giveUpIn(CONNECT_SECONDS, `Could not reach the game ${code}. Check the code, and that your friend still has the game open.`);
        });
        p.on('error', (err) => { if (peer === p) stop(explain(err)); });
    }

    // Leaving the page: tell the other player at once
    window.addEventListener('pagehide', () => { if (conn && conn.open) send({ t: 'bye' }); });

    return Object.assign(logic, { host, join, leave, send, on, state, connected: () => state.status === 'connected' });
})();

if (typeof module !== 'undefined') module.exports = Net;
