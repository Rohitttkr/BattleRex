
const express = require('express');
const app = express();
const http = require('http').Server(app);
const io = require('socket.io')(http);

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, 'data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');

// Ensure data folder and file exist
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR);
if (!fs.existsSync(USERS_FILE)) fs.writeFileSync(USERS_FILE, '[]', 'utf8');

function readUsers() {
    try {
        return JSON.parse(fs.readFileSync(USERS_FILE, 'utf8'));
    } catch (err) {
        return [];
    }
}

function writeUsers(users) {
    fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2));
}



app.use(express.static('public'));


app.use(express.json());
app.use(express.urlencoded({ extended: true }));

/// SAVE USER
app.post('/save-user', (req, res) => {
    const { userId, userName, userProfile, userHighScore } = req.body;

    if (!userId || !userName) {
        return res.json({ success: false, message: "Missing data" });
    }

    let users = readUsers();

    // Check if user already exists
    const already = users.find(u => u.userId === userId);
    if (already) {
        return res.json({ success: true, message: "User already exists" });
    }

    // Add new user
    users.push({
        userId,
        userName,
        userHighScore: userHighScore || 0
    });

    try {
        writeUsers(users);
        console.log("User saved:", userName);
        return res.json({ success: true });
    } catch (err) {
        console.error("Failed to write users.json:", err);
        return res.json({ success: false, message: "Failed to save user" });
    }
});

// UPDATE HIGHSCORE
app.post('/update-score', (req, res) => {
    const { userId, score } = req.body;

    if (!userId || score === undefined) {
        return res.json({ success: false, message: "Missing data" });
    }

    let users = readUsers();
    const user = users.find(u => u.userId === userId);

    if (!user) {
        return res.json({ success: false, message: "User not found" });
    }

    if (score > user.userHighScore) {
        user.userHighScore = score;
        try {
            writeUsers(users);
            console.log(`Highscore updated for ${user.userName}: ${score}`);
            return res.json({ success: true });
        } catch (err) {
            console.error("Failed to update users.json:", err);
            return res.json({ success: false, message: "Failed to save highscore" });
        }
    }

    // Score not higher → do nothing
    return res.json({ success: true, message: "Score not higher than current highscore" });
});


let rooms = {};

io.on('connection', (socket) => {
    socket.on('createRoom', () => {
        const roomId = Math.random().toString(36).substring(2, 6).toUpperCase();
        rooms[roomId] = {
            players: {},
            ready: [],
            finished: {},   // kisne game khatam ki
            resultsSent: false,
        };

        rooms[roomId].players[socket.id] = { score: 0, y: 180, id: socket.id };
        socket.join(roomId);
        socket.emit('roomCreated', roomId);
    });

    socket.on('joinRoom', (roomId) => {
        if (rooms[roomId] && Object.keys(rooms[roomId].players).length < 2) {
            rooms[roomId].players[socket.id] = { score: 0, y: 180, id: socket.id };
            socket.join(roomId);
            io.to(roomId).emit('playerJoined', Object.keys(rooms[roomId].players).length, roomId);
        } else {
            socket.emit('errorMsg', 'Room Full or Not Found');
        }
    });

    socket.on('playerReady', (roomId) => {
        if (rooms[roomId]) {
            if (!rooms[roomId].ready.includes(socket.id)) rooms[roomId].ready.push(socket.id);
            if (rooms[roomId].ready.length === 2) io.to(roomId).emit('startCountdown');
        }
    });

    // Dino ki movement aur score sync karna
    socket.on('updateState', (roomId, data) => {
        if (rooms[roomId] && rooms[roomId].players[socket.id]) {
            rooms[roomId].players[socket.id].y = data.y;
            rooms[roomId].players[socket.id].score = data.score;
            // Doosre player ko data bhejo
            socket.to(roomId).emit('opponentUpdate', rooms[roomId].players[socket.id]);
        }
    });

    socket.on('playerDied', (roomId) => {
        const room = rooms[roomId];
        if (!room || room.finished[socket.id]) return;

        // Player ka run khatam
        room.finished[socket.id] = {
            score: room.players[socket.id].score
        };

        // Agar sirf ek hi out hua hai
        if (Object.keys(room.finished).length === 1) {
            socket.emit('waitForOpponent');
            return;
        }

        // Agar dono out ho chuke hain
        if (Object.keys(room.finished).length === 2 && !room.resultsSent) {
            room.resultsSent = true;

            const ids = Object.keys(room.finished);
            const p1 = room.finished[ids[0]];
            const p2 = room.finished[ids[1]];

            if (p1.score > p2.score) {
                io.to(ids[0]).emit('gameResult', 'WIN');
                io.to(ids[1]).emit('gameResult', 'LOSE');
            } else if (p2.score > p1.score) {
                io.to(ids[1]).emit('gameResult', 'WIN');
                io.to(ids[0]).emit('gameResult', 'LOSE');
            } else {
                io.to(roomId).emit('gameResult', 'DRAW');
            }

            // Cleanup
            setTimeout(() => {
                delete rooms[roomId];
            }, 7000);
        }
    });


});





http.listen(3000, () => console.log('Server: http://localhost:3000'));