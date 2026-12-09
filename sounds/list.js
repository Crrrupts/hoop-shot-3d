// sounds/list.js — which real sound files to use.
//
// Every sound in the game is made in code (audio.js) until a real file
// replaces it. To replace one:
//   1. Put the file in this folder, named after the sound: swish.mp3, rim.wav, cheer.ogg ...
//   2. Add its file name to the list below.
// The sound names are listed in audio.js (SOUNDS) and in the README.
// Use only free-to-use or self-recorded audio and add the credit to the README.
// Real recordings, all free to use (credits in the README). A name ending in
// -2, -3 ... is another take of the same sound: the game picks one at random.
window.SOUND_FILES = [
    'swish.wav', 'swish-2.wav', 'swish-3.wav',      // the net, on every make
    'rim.wav', 'rim-2.wav', 'rim-3.wav',            // the ball hits the rim
    'board.wav', 'floor.wav', 'pole.wav', 'shoot.wav',
    'cheer.wav', 'boo.wav', 'boo-2.wav', 'gasp.wav', 'groan.wav',
    'airball.wav', 'airball-2.wav', 'stomp.wav', 'stomp-2.wav',
    'fire.wav', 'hiss.wav', 'chime.wav',            // chime: the game raises its pitch as the streak grows
    'buzzer.wav',                                   // (the clock's tick-tock is made in code: audio.js)
    'reel.wav', 'land.wav', 'fanfare.wav',          // the power-up pick
    'click.wav'
];

// Background music: two tracks that loop. Put each file in this folder and
// write its name here ('' = no music there). The game fades between them.
window.MUSIC_FILES = {
    menu: 'music-menu.mp3',     // the menus and the result screen: "Hella Bumps" by The Cynic Project (CC0, credit in the README)
    game: ''            // e.g. 'music-game.mp3': during a match (played quieter, under the sound effects)
};
