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
    const PROTOCOL = 4;                                       // 2: online matches; 3: power-ups, shared difficulty and crowd; 4: match modifiers
    const PREFIX = 'hoopshot3d-v' + PROTOCOL + '-';         // a room code's id on the PeerJS server
    const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';  // no 0 / O or 1 / I / L to mix up
    const CODE_LENGTH = 5;
    const NAME_LENGTH = 12;
    const MAX_MESSAGE = 4000;                                 // characters of JSON
    // The message types, and the fields each must have (name: kind)
    const MESSAGES = {
        hello: { name: 'string', protocol: 'number', money: 'number' },     // the first message each way (money: my money spot, 1-5)
        full:  {},                                            // the room already has two players
        ping:  { at: 'number' },                              // how long a message takes there and back
        pong:  { at: 'number' },
        wave:  {},                                            // the lobby's Wave button (a connection check)
        bye:   {},                                            // leaving on purpose
        // ---- the match (online.js) ----
        // host -> guest: start a match (court, power-up seed, who has home court, when the Money Rack comes)
        start: { court: 'string', seed: 'number', home: 'string', moneyRackAt: 'number', length: 'number', difficulty: 'string' },
        // a shot: where it left the hands (relative to the shooter's own hoop), its speed and the wind on it
        shot:  { id: 'number', spot: 'number', points: 'number', pos: 'vec3', vel: 'vec3', wind: 'vec3' },
        // that shot's result, as the shooter's own game decided it, and their new total
        result: { id: 'number', make: 'boolean', swish: 'boolean', bank: 'boolean', airball: 'boolean', points: 'number', score: 'number', streak: 'number', best: 'number' },
        clock: { timeLeft: 'number', overtime: 'boolean', fans: 'number' },     // host -> guest, every second (fans: the crowd meter, + = the host's side)
        pick:  { n: 'number' },                               // host -> guest: power-up pick number n starts now
        chose: { n: 'number', slot: 'string' },               // my choice at pick n: 'buff', 'sabotage', 'skip' ... (two with the Double modifier: 'buff,sabotage2')
        reroll: { n: 'number', slot: 'string' },              // Take a Chance: I rerolled this card at pick n
        done:  { score: 'number' },                           // guest -> host: my clock is over and my balls have landed
        overtime: {},                                         // host -> guest: it was close, one minute more
        end:   { hostScore: 'number', guestScore: 'number' },  // host -> guest: the final score
        rematch: {}                                           // I want to play again
    };
    const BIGGEST = 1e10;                                     // no number in a message is bigger than this (a match seed is up to 2.2 billion)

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
            const kind = fields[key], v = m[key];
            if (kind === 'vec3') {                            // a position or speed: 3 ordinary numbers
                if (!Array.isArray(v) || v.length !== 3 || !v.every((x) => typeof x === 'number' && isFinite(x) && Math.abs(x) < 1000)) return null;
                continue;
            }
            if (typeof v !== kind) return null;
            if (kind === 'number' && (!isFinite(v) || Math.abs(v) > BIGGEST)) return null;
        }
        return m;
    }

    // ---------- Matchmaking (Online multiplayer: Find a match) ----------
    // There are QUEUE_SLOTS waiting spots, each a fixed id on the PeerJS server.
    // Someone looking for a match first tries every spot at once: whoever is
    // waiting there answers and is the match. If nobody answers, they take the
    // lowest free spot and wait. Someone waiting in a higher spot also keeps
    // trying the spots below theirs, so two people who start at the same moment
    // still find each other (the lower spot is always the host).
    const QUEUE_SLOTS = 10;
    function queueId(k) { return PREFIX + 'queue-' + k; }
    // Strangers get a random name (nobody sees what you typed), at most NAME_LENGTH letters
    const NAME_WORDS = [
        ['Swift', 'Quick', 'Bold', 'Calm', 'Lucky', 'Sly', 'Brave', 'Cool', 'Wild', 'Sharp', 'Steady', 'Sunny', 'Icy', 'Royal', 'Smooth'],
        ['Hawk', 'Fox', 'Tiger', 'Comet', 'Rocket', 'Falcon', 'Otter', 'Wolf', 'Panda', 'Viper', 'Bison', 'Eagle', 'Lynx', 'Moose', 'Shark']
    ];
    function makeOnlineName(random) {
        random = random || Math.random;
        const pick = (list) => list[Math.floor(random() * list.length)];
        let name = pick(NAME_WORDS[0]) + ' ' + pick(NAME_WORDS[1]);
        while (name.length > NAME_LENGTH) name = pick(NAME_WORDS[0]) + ' ' + pick(NAME_WORDS[1]);
        return name;
    }

    const logic = { QUEUE_SLOTS, queueId, makeOnlineName, NAME_WORDS, PROTOCOL, PREFIX, CODE_LETTERS, CODE_LENGTH, NAME_LENGTH, MESSAGES, makeCode, cleanCode, validCode, peerId, cleanName, checkMessage };
    if (typeof document === 'undefined') return logic;

    // ================= The connection (browser only) =================
    // PeerJS is loaded from a CDN the first time someone hosts or joins (the
    // integrity hash makes the browser refuse a changed file).
    const PEERJS_URL = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.5/dist/peerjs.min.js';
    const PEERJS_HASH = 'sha384-x0YgkOr/3UOZP2CRDxGW9e0Q+2Qjyr3uJrm4xU32Y7ZCNAo7Cc7bjhrZMi/dwczu';
    const CONNECT_SECONDS = 20;         // give up reaching the server or the host after this long

    // ---------- How the two computers find a path to each other ----------
    // STUN servers tell each computer its address as the internet sees it, so
    // the two can try to connect directly. When a network keeps devices apart
    // (common on school, work and guest Wi-Fi, and on some home routers) no
    // direct line is possible, and a relay (TURN) server has to pass the
    // messages along. PeerJS's own free relay no longer exists, so this uses
    // the team's free Metered relay (metered.ca, workspace hoopshot3d, the
    // "Hoop Shot 3D game" credential; free plan: 500 MB a month, hard-capped,
    // so it can never cost money). Its login is public in this file on
    // purpose: it is made only for this game. If it gets abused or runs out,
    // make a new credential in the Metered dashboard and paste it here.
    // Port 443 over TCP / TLS (turns:) gets through most strict networks.
    const RELAY_LOGIN = { username: '1f4eaf4dfe4d44300c931eb1', credential: 'cHedwbXmoyeq1OkL' };
    const RELAYS = [
        Object.assign({ urls: ['turn:global.relay.metered.ca:80', 'turn:global.relay.metered.ca:80?transport=tcp'] }, RELAY_LOGIN),
        Object.assign({ urls: ['turn:global.relay.metered.ca:443', 'turns:global.relay.metered.ca:443?transport=tcp'] }, RELAY_LOGIN)
    ];
    const ICE_SERVERS = [
        { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
        { urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.relay.metered.ca:80'] }
    ].concat(RELAYS);
    const PEER_OPTIONS = { config: { iceServers: ICE_SERVERS } };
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
    // (myMoney / theirMoney: each player's money spot; some cards need the other player's)
    // (matched: this connection came from Find a match; searchSince: when the search began)
    const state = { role: null, code: '', status: 'idle', me: '', them: '', ping: null, error: '', myMoney: 3, theirMoney: 3, matched: false, searchSince: 0 };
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
        if (search) { clearInterval(search.scanTimer); clearTimeout(search.helloTimer); search = null; }
        if (conn) { try { conn.close(); } catch (e) { /* already closed */ } }
        path.state = ''; path.found = {};
        if (peer) { try { peer.destroy(); } catch (e) { /* already gone */ } }
        conn = peer = null;
        helloDone = false;
        state.ping = null;
        setStatus(error ? 'closed' : 'idle', error);
        if (!error) { state.role = null; state.code = ''; state.them = ''; state.matched = false; }
    }
    // (session counts each host, join or search, so a goodbye's late stop never ends a newer one)
    let session = 0;
    function leave() {
        if (conn && conn.open) send({ t: 'bye' });
        const mine = session;
        setTimeout(() => { if (session === mine) stop(); }, 50);       // a moment for the goodbye to go out
    }

    // Give up after a while. With a fallback (and no message) the reason is
    // worked out then: a direct line that never opened, or the fallback.
    function giveUpIn(seconds, message, fallback) {
        clearTimeout(giveUpTimer);
        giveUpTimer = setTimeout(() => stop(message || stillConnecting(fallback)), seconds * 1000);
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

    // ---------- Watching the direct line being set up ----------
    // path.state is the browser's ICE state (checking, connected, failed ...);
    // path.found the kinds of address this computer offered: host (the local
    // network), srflx (as the internet sees it, from STUN), relay (TURN).
    // A failure is reported at once, in words, and logged to the console
    // (F12) for whoever is fixing it.
    const path = { state: '', found: {} };
    function watchPath(c) {
        const pc = c.peerConnection;
        if (!pc) { setTimeout(() => { if (conn === c && c.peerConnection) watchPath(c); }, 100); return; }
        pc.addEventListener('icecandidate', (e) => {
            const m = e.candidate && / typ ([a-z]+)/.exec(e.candidate.candidate);
            if (m) path.found[m[1]] = true;
        });
        pc.addEventListener('iceconnectionstatechange', () => {
            if (conn !== c) return;
            path.state = pc.iceConnectionState;
            console.info('[online] connection:', path.state, '| this computer offered:', Object.keys(path.found).join(', ') || 'nothing yet');
            if (path.state === 'failed' && !helloDone) stop(pathFailed());
        });
    }
    function pathFailed() {
        const offered = Object.keys(path.found).join(', ') || 'none';
        const relayNote = RELAYS.length ? (path.found.relay ? '' : ' The relay server could not be reached either.')
            : ' This game has no relay server set up yet to pass messages along when that happens.';
        return 'Your two computers found each other but could not open a direct line. The network is probably keeping ' +
            'devices apart (common on school, work and guest Wi-Fi, and some home routers). Try both computers on a ' +
            `phone hotspot or another Wi-Fi.${relayNote} (Details: ${path.state || 'no answer'}; offered ${offered}.)`;
    }
    // Giving up while the line was still being set up. The PeerJS server had
    // already put the two in touch (a wrong code fails at once with
    // 'peer-unavailable'), so the direct line is what failed.
    function stillConnecting(fallback) {
        if (!conn) return fallback;
        if (!path.state && conn.peerConnection) path.state = conn.peerConnection.iceConnectionState;
        return pathFailed();
    }

    // Set up the line to the other player (both sides)
    function useConnection(c) {
        conn = c;
        watchPath(c);
        const opened = () => {
            send({ t: 'hello', name: state.me, protocol: PROTOCOL, money: state.myMoney });
            lastHeard = performance.now();
            clearInterval(pingTimer);
            pingTimer = setInterval(() => {
                if (performance.now() - lastHeard > LOST_AFTER) { stop(`Lost the connection to ${state.them || 'the other player'}.`); return; }
                send({ t: 'ping', at: performance.now() });
            }, PING_EVERY);
        };
        if (c.open) opened(); else c.on('open', opened);       // (a match found by scanning is already open)
        c.on('data', (data) => {
            const m = checkMessage(data);
            if (!m) return;
            lastHeard = performance.now();
            if (m.t === 'hello') {
                if (m.protocol !== PROTOCOL) { stop('Your friend has a different version of the game. Both of you: reload the page and try again.'); return; }
                state.them = cleanName(m.name, state.role === 'host' ? 'Guest' : 'Host');
                state.theirMoney = Math.max(1, Math.min(5, Math.round(m.money))) || 3;
                helloDone = true;
                clearTimeout(giveUpTimer);
                if (search) {
                    // Find a match: this is the one. Give the waiting spot back (the line to
                    // the other player stays open; only the PeerJS server lets go of the spot).
                    clearInterval(search.scanTimer); clearTimeout(search.helloTimer);
                    const spot = search.slot;
                    search = null;
                    state.matched = true;
                    if (spot >= 0 && peer) { try { peer.disconnect(); } catch (e) { /* ignore */ } }
                }
                setStatus('connected');
                return;
            }
            // someone else got there first: keep looking (or, with a code, the room is full)
            if (m.t === 'full' && !helloDone) { if (search) dropCandidate(c); else stop('That game already has two players.'); return; }
            if (!helloDone) return;                     // nothing counts before the hello
            if (m.t === 'ping') { send({ t: 'pong', at: m.at }); return; }
            if (m.t === 'pong') { state.ping = Math.round(performance.now() - m.at); emit('status', state); return; }
            if (m.t === 'bye') { stop(`${state.them} left the game.`); return; }
            emit(m.t, m);
        });
        // (while finding a match, a line that closes before the hello just means keep looking)
        c.on('close', () => { if (conn !== c) return; if (search && !helloDone) dropCandidate(c); else stop(`${state.them || 'The other player'} left the game.`); });
        c.on('error', () => { if (conn !== c) return; if (search && !helloDone) dropCandidate(c); else stop('The connection to the other player failed. Try again.'); });
    }

    // ---------- Host: make a room and wait for a friend ----------
    // money (optional): your money spot, 1-5 (sent in the hello)
    async function host(name, money) {
        stop();
        session++;
        state.role = 'host'; state.me = cleanName(name, 'Host'); state.myMoney = money || 3;
        setStatus('starting');
        try { await loadPeerJS(); } catch (e) { stop("Can't load the online play library. Check the internet connection."); return; }
        if (state.role !== 'host') return;             // left while it loaded
        openRoom(0);
    }
    function openRoom(tries) {
        state.code = makeCode();
        const p = new Peer(peerId(state.code), PEER_OPTIONS);
        peer = p;
        giveUpIn(CONNECT_SECONDS, explain({ type: 'network' }));
        p.on('open', () => { clearTimeout(giveUpTimer); setStatus('waiting'); });
        p.on('connection', (c) => {
            if (conn) {                                 // a third player: the room is full
                c.on('open', () => { try { c.send({ t: 'full' }); } catch (e) { /* ignore */ } setTimeout(() => c.close(), 300); });
                return;
            }
            useConnection(c);
            giveUpIn(CONNECT_SECONDS, null, 'Your friend could not finish connecting. Try again.');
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
    async function join(code, name, money) {
        stop();
        session++;
        code = cleanCode(code);
        if (!validCode(code)) { setStatus('closed', `A room code has ${CODE_LENGTH} letters and numbers.`); return; }
        state.role = 'guest'; state.code = code; state.me = cleanName(name, 'Guest'); state.myMoney = money || 3;
        setStatus('joining');
        try { await loadPeerJS(); } catch (e) { stop("Can't load the online play library. Check the internet connection."); return; }
        if (state.role !== 'guest') return;
        const p = new Peer(PEER_OPTIONS);
        peer = p;
        giveUpIn(CONNECT_SECONDS, explain({ type: 'network' }));
        p.on('open', () => {
            const c = p.connect(peerId(code), { reliable: true });
            c.on('data', (data) => { const m = checkMessage(data); if (m && m.t === 'full') stop('That game already has two players.'); });
            useConnection(c);
            giveUpIn(CONNECT_SECONDS, null, `Could not reach the game ${code}. Check the code, and that your friend still has the game open.`);
        });
        p.on('error', (err) => { if (peer === p) stop(explain(err)); });
    }

    // ---------- Find a match ----------
    const SCAN_MS = 3500;               // how long to wait for an answer from the waiting spots
    const LOOK_EVERY = 4000;            // someone waiting looks at the spots below theirs this often (ms)
    const HELLO_MS = 10000;             // a match that does not finish saying hello in this long is dropped
    let search = null;                  // while finding a match: { slot (-1 = none yet), scanTimer, helloTimer }

    async function findMatch(name, money) {
        stop();
        session++;
        const mine = search = { slot: -1, scanTimer: null, helloTimer: null };
        state.role = 'searching'; state.me = cleanName(name, 'Player'); state.myMoney = money || 3;
        state.searchSince = Date.now(); state.code = '';
        setStatus('searching');
        try { await loadPeerJS(); } catch (e) { stop("Can't load the online play library. Check the internet connection."); return; }
        if (search !== mine) return;                    // cancelled while it loaded
        const p = new Peer(PEER_OPTIONS);
        peer = p;
        giveUpIn(CONNECT_SECONDS, explain({ type: 'network' }));
        p.on('open', () => {
            clearTimeout(giveUpTimer);
            // is anyone waiting? if nobody answers, wait in the lowest free spot
            scanSlots(p, 0, QUEUE_SLOTS, () => claimSlot(0, mine));
        });
        p.on('error', (err) => { if (peer === p && err.type !== 'peer-unavailable') stop(explain(err)); });
    }
    // Try every waiting spot in [from, to) at once; the first to answer is the match
    function scanSlots(p, from, to, nobody) {
        const mine = search, tries = [];
        let taken = false;
        for (let k = from; k < to; k++) {
            const c = p.connect(queueId(k), { reliable: true });
            tries.push(c);
            c.on('open', () => {
                if (taken || conn || search !== mine) { c.close(); return; }
                taken = true;
                for (const other of tries) if (other !== c) other.close();
                state.role = 'guest';                   // (the one who was waiting hosts)
                candidate(c);
            });
        }
        setTimeout(() => {
            for (const c of tries) if (!c.open) c.close();
            if (!taken && search === mine && nobody) nobody();
        }, SCAN_MS);
    }
    // Wait in spot k (or the next free one)
    function claimSlot(k, mine) {
        if (search !== mine) return;
        if (k >= QUEUE_SLOTS) { stop('Lots of people are looking for a match right now. Try again in a minute.'); return; }
        const old = peer;
        const p = new Peer(queueId(k), PEER_OPTIONS);
        peer = p;
        mine.slot = k;
        if (old) { try { old.destroy(); } catch (e) { /* gone */ } }
        p.on('open', () => {
            if (search !== mine) return;
            // whoever waits in a lower spot is the host: try them every few seconds
            if (k > 0) mine.scanTimer = setInterval(() => { if (!conn && peer === p && search === mine) scanSlots(p, 0, k, null); }, LOOK_EVERY);
        });
        p.on('connection', (c) => {
            if (conn || search !== mine) {          // already busy with someone
                c.on('open', () => { try { c.send({ t: 'full' }); } catch (e) { /* ignore */ } setTimeout(() => c.close(), 300); });
                return;
            }
            state.role = 'host';
            candidate(c);
        });
        p.on('error', (err) => {
            if (peer !== p) return;
            if (err.type === 'unavailable-id') { try { p.destroy(); } catch (e) { /* gone */ } claimSlot(k + 1, mine); return; }     // taken: the next spot
            if (err.type === 'peer-unavailable') return;     // (a spot below with nobody in it)
            stop(explain(err));
        });
        p.on('disconnected', () => { if (peer === p && !conn && search === mine) { try { p.reconnect(); } catch (e) { /* ignore */ } } });
    }
    // A possible match: it counts once the two have said hello
    function candidate(c) {
        const mine = search;
        useConnection(c);
        clearTimeout(mine.helloTimer);
        mine.helloTimer = setTimeout(() => { if (conn === c && !helloDone) dropCandidate(c); }, HELLO_MS);
    }
    // That one fell through (they matched someone else, or never finished): keep looking
    function dropCandidate(c) {
        if (conn !== c || !search) return;
        conn = null;
        helloDone = false;
        clearInterval(pingTimer); clearTimeout(giveUpTimer); clearTimeout(search.helloTimer);
        try { c.close(); } catch (e) { /* closed */ }
        state.role = 'searching';
        setStatus('searching');
        const mine = search, p = peer;
        // not waiting in a spot yet: look again, then wait
        if (mine.slot < 0 && p) setTimeout(() => { if (search === mine && !conn && peer === p) scanSlots(p, 0, QUEUE_SLOTS, () => claimSlot(0, mine)); }, 500);
    }

    // Leaving the page: tell the other player at once
    window.addEventListener('pagehide', () => { if (conn && conn.open) send({ t: 'bye' }); });

    return Object.assign(logic, { host, join, findMatch, leave, send, on, state, connected: () => state.status === 'connected' });
})();

if (typeof module !== 'undefined') module.exports = Net;
