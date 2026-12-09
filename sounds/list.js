// sounds/list.js — which real sound files to use.
//
// Every sound in the game is made in code (audio.js) until a real file
// replaces it. To replace one:
//   1. Put the file in this folder, named after the sound: swish.mp3, rim.wav, cheer.ogg ...
//   2. Add its file name to the list below.
// The sound names are listed in audio.js (SOUNDS) and in the README.
// Use only free-to-use or self-recorded audio and add the credit to the README.
window.SOUND_FILES = [
    // 'swish.mp3',
    // 'rim.wav'
];

// Background music: two tracks that loop. Put each file in this folder and
// write its name here ('' = no music there). The game fades between them.
window.MUSIC_FILES = {
    menu: 'music-menu.mp3',     // the menus and the result screen: "Hella Bumps" by The Cynic Project (CC0, credit in the README)
    game: ''            // e.g. 'music-game.mp3': during a match (played quieter, under the sound effects)
};
