/* ===============================
   USER MENU / LOCAL STORAGE LOGIC
================================ */

let currentUser = null;

// Page load hote hi check
window.onload = () => {
    const savedUser = localStorage.getItem("dinoUser");

    if (savedUser) {
        currentUser = JSON.parse(savedUser);
        showHome(currentUser);
    } else {
        document.getElementById("menu2").style.display = "block";
        document.getElementById("menu").style.visibility = "hidden";
        document.getElementById("logoutBtn").style.display = "none";
        document.getElementById("appriciate").style.display = "none";
    }
};



const socket = io();
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
canvas.width = 800; canvas.height = 250;

let isWaiting = false;
let currentRoom = null;
let isMultiplayer = false;
let isGameOver = false;
let myScore = 0;
let oppScore = 0;
let gameSpeed = 6;
const GRAVITY = 0.6;

const cloudImg = new Image();
cloudImg.src = "/assets/cloud.png";


const dinoRun1 = document.getElementById('dino-run1');
const dinoRun2 = document.getElementById('dino-run2');
const cactusImg = document.getElementById('cactus-img');
const groundImg = document.getElementById('ground-img');

const jumpSound = new Audio("/assets/jump.mp3");
const dieSound = new Audio("/assets/die.mp3");
const scoreSound = new Audio("/assets/point.mp3");
const bgMusic = new Audio("/assets/bg.mp3");



function submitMenu2() {
    const name = document.getElementById("menu2Input").value.trim();
    if (!name) return alert("Please enter your name");

    currentUser = {
        userId: Date.now(),
        userName: name,
        userHighScore: 0
    };

    // Save locally
    localStorage.setItem("dinoUser", JSON.stringify(currentUser));

    // Send to server
    fetch("/save-user", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(currentUser)
    })
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                console.log("User saved on server:", currentUser.userName);
            } else {
                console.error("Error saving user:", data.message);
            }
        })
        .catch(err => console.error("Fetch error:", err));

    document.getElementById("menu").style.visibility = "visible";
    document.getElementById("logoutBtn").style.display = "block";
    document.getElementById("appriciate").style.display = "block";

    showHome(currentUser);

}


function showHome(user) {
    // Popup hide
    document.getElementById("menu2").style.display = "none";

    // Home menu show
    document.getElementById("menu").style.display = "block";

    // Top bar show
    document.getElementById("topBar").style.display = "flex";

    // Username set
    document.getElementById("homeUsername").innerText = "Hey " + user.userName + "! Welcome to the T-Rex Chrome Dino Multiplayer";
    // 👇 YE ADD KARO
    document.getElementById("bgOverlay").classList.remove("active");
}




//Cloud Class
class Cloud {
    constructor(x, y, speed) {
        this.x = x;
        this.y = y;
        this.speed = speed;
        this.width = 100;  // apni image ke hisab se adjust karo
        this.height = 60;  // apni image ke hisab se adjust karo
    }

    draw() {
        ctx.drawImage(cloudImg, this.x, this.y, this.width, this.height);
    }

    update() {
        this.x -= this.speed; // left move
        if (this.x + this.width < 0) { // agar left se bahar ho gaya
            this.x = canvas.width + Math.random() * 200; // right se wapas aayega
            this.y = Math.random() * 100; // random height
            this.speed = 1 + Math.random() * 2; // random speed
        }
        this.draw();
    }
}


//Cloud   Array

let clouds = [];
for (let i = 0; i < 5; i++) { // 5 clouds initially
    clouds.push(new Cloud(
        Math.random() * canvas.width,   // random x
        Math.random() * 100,            // random y
        1 + Math.random() * 2            // random speed
    ));
}



// Dino Objects
const dino = {
    x: 50, y: 180, width: 44, height: 47, dy: 0, grounded: false, frame: 0,
    update() {
        this.y += this.dy;
        if (this.y + this.height < canvas.height - 20) { this.dy += GRAVITY; this.grounded = false; }
        else { this.dy = 0; this.grounded = true; this.y = canvas.height - 20 - this.height; }
        if (this.grounded && !isGameOver) this.frame = Math.floor(Date.now() / 100) % 2;
    }
};

let opponentData = { y: 180, score: 0 }; // Opponent ki live state

// --- LOBBY LOGIC ---
function startSolo() {

    isMultiplayer = false;
    document.getElementById('menu').style.display = 'none';
    document.getElementById('gameCanvasHeader').style.display = 'block';
    document.getElementById('menu-content-header').style.display = 'none';
    startGame();

}


function createRoom() { socket.emit('createRoom'); }
function joinRoom() {
    const id = document.getElementById('roomInput').value.toUpperCase();
    if (id) { currentRoom = id; socket.emit('joinRoom', id); }
}

socket.on('roomCreated', id => { currentRoom = id; showLobby(id); });
socket.on('playerJoined', (count, id) => {
    currentRoom = id;
    showLobby(id);
    if (count === 2) document.getElementById('readyBtn').style.display = 'block';
});

function showLobby(id) {
    document.getElementById('menu').style.display = 'none';
    document.getElementById('lobby').style.display = 'block';
    document.getElementById('roomDisplay').innerText = "ROOM: " + id;
}

function sendReady() { socket.emit('playerReady', currentRoom); document.getElementById('readyBtn').style.display = 'none'; }

socket.on('startCountdown', () => {
    let c = 3;
    let t = setInterval(() => {
        document.getElementById('countdown').innerText = c <= 0 ? "GO!" : c;
        if (c < 0) { clearInterval(t); startGame(); }
        c--;
    }, 1000);
});

// --- GAMEPLAY ---
let obstacles = [];

function startGame() {
    isMultiplayer = currentRoom !== null;
    document.getElementById('lobby').style.display = 'none';
    canvas.style.display = 'block';
    isGameOver = false; myScore = 0; oppScore = 0; obstacles = [];
    animate();
}




// ✅ YE NAYA FUNCTION HAI - ISE animate() KE UPAR PASTE KAREIN
function drawStaticGame() {
    // 1. Screen Clear
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // 2. Draw Ground
    ctx.drawImage(groundImg, 0, canvas.height - 25, canvas.width, 20);

    // 3. Draw Clouds
    clouds.forEach(cloud => cloud.draw());

    // 4. Draw Dino (Ruka hua)
    const myImg = (dino.frame === 0 || !dino.grounded) ? dinoRun1 : dinoRun2;
    ctx.drawImage(myImg, dino.x, dino.y, dino.width, dino.height);

    // 5. Draw Obstacles (Cactus)
    obstacles.forEach(obs => {
        ctx.drawImage(cactusImg, obs.x, obs.y, obs.width, obs.height);
    });

    // 6. Draw Score
    drawScores();
}


// ✅ YE NAYA ANIMATE FUNCTION HAI - PURANA DELETE KARKE YE PASTE KAREIN
function animate() {
    // Agar Result aa gaya hai toh yahan se return (Animation stop)
    if (isGameOver) return;

    // 🔴 WAIT MODE (Background + Text)
    if (isWaiting) {
        drawStaticGame(); // Piche ka game draw karega

        // Thoda dhundhla filter (Taaki text saaf dikhe)
        // ctx.fillStyle = "rgba(255, 255, 255, 0.7)";
        ctx.fillStyle = "rgba(255, 255, 255, 0.9)";


        ctx.fillRect(0, 0, canvas.width, canvas.height);

        // Waiting Text
        ctx.fillStyle = "black";
        ctx.textAlign = "center";
        ctx.font = "bold 28px Courier New";
        ctx.fillText(
            "WAIT YOUR FRIEND IS PLAYING...",
            canvas.width / 2,
            canvas.height / 2
        );

        requestAnimationFrame(animate); // Loop chalu rakhein taki screen update hoti rahe
        return;
    }

    // ===== NORMAL GAME START =====
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Ground
    ctx.drawImage(groundImg, 0, canvas.height - 25, canvas.width, 20);

    // Clouds Move
    clouds.forEach(cloud => cloud.update());

    // Dino Logic
    dino.update();

    // Music
    bgMusic.loop = true;
    bgMusic.volume = 0.1;
    bgMusic.play();

    // Draw Dino
    const myImg = (dino.frame === 0 || !dino.grounded) ? dinoRun1 : dinoRun2;
    ctx.drawImage(myImg, dino.x, dino.y, dino.width, dino.height);

    // Multiplayer Ghost Dino
    if (isMultiplayer) {
        ctx.globalAlpha = 0.4;
        ctx.drawImage(dinoRun1, 50, opponentData.y, 44, 47);
        ctx.globalAlpha = 1.0;

        socket.emit('updateState', currentRoom, {
            y: dino.y,
            score: myScore
        });
    }

    handleObstacles();
    drawScores();

    requestAnimationFrame(animate);
}




function drawScores() {
    ctx.fillStyle = "#555555";
    ctx.font = "bold 30px Courier New";
    if (isMultiplayer) {
        ctx.textAlign = "left";
        ctx.fillText("FRIEND SCORE: " + oppScore, 20, 30);
        ctx.textAlign = "right";
        ctx.fillText("YOUR SCORE: " + myScore, 780, 30);
    } else {
        ctx.textAlign = "right";
        ctx.fillText("SCORE: " + myScore, 780, 30);
    }
}

function handleObstacles() {
    // if (Math.random() < 0.015 && (!obstacles.length || obstacles[obstacles.length - 1].x < 500)) {
    //     obstacles.push({ x: canvas.width, y: canvas.height - 61, width: 25, height: 45 });
    // }


    if (
        Math.random() < 0.015 &&
        (!obstacles.length || obstacles[obstacles.length - 1].x < 450)
    ) {
        const cactusCount = Math.floor(Math.random() * 3) + 1; // 1 to 3

        for (let i = 0; i < cactusCount; i++) {
            obstacles.push({
                x: canvas.width + i * 24, // thoda gap ke sath
                y: canvas.height - 52,
                width: 25,
                height: 45
            });
        }
    }




    obstacles.forEach((obs, i) => {
        obs.x -= gameSpeed;
        ctx.drawImage(cactusImg, obs.x, obs.y, obs.width, obs.height);

        // Collision
        if (dino.x + 10 < obs.x + obs.width - 10 && dino.x + dino.width - 10 > obs.x + 10 &&
            dino.y + 10 < obs.y + obs.height - 10 && dino.y + dino.height - 10 > obs.y + 10) {
            if (isMultiplayer) {
                dieSound.currentTime = 0;
                dieSound.play();
                socket.emit('playerDied', currentRoom);
                isWaiting = true;
                bgMusic.pause();
                bgMusic.currentTime = 0;

            } else {
                dieSound.currentTime = 0;
                dieSound.play();
                finish("GAME OVER");
                bgMusic.pause();
                bgMusic.currentTime = 0;

            }
        }
        if (obs.x + obs.width < 0) {
            obstacles.splice(i, 1);
            myScore += 10;
        }

        // if (myScore % 100 === 0) {
        //     scoreSound.currentTime = 0;
        //     scoreSound.play();
        // }

        if (myScore % 100 === 0 && gameSpeed < 14) {
            gameSpeed += 0.005;
        }
    });
}

// Socket Receivers
socket.on('opponentUpdate', (data) => {
    opponentData.y = data.y;
    oppScore = data.score;
});

// socket.on('gameResult', (res) => {
//     finish(res === 'WIN' ? "YOU WIN! 🏆" : "YOU LOSE! ❌");
// });

socket.on('gameResult', (res) => {
    isWaiting = false;   // 🔴 WAIT band
    isGameOver = true;  // 🔴 GAME band

    if (res === 'WIN') finish("YOU WIN!");
    else if (res === 'LOSE') finish("YOU LOSE!");
    else finish("DRAW 🤝");

    bgMusic.pause();
    bgMusic.currentTime = 0;

    // 🏠 MULTIPLAYER → 5 sec baad HOME
    if (isMultiplayer) {
        goToHomeAfterResult();
    }

});



function updateHighscoreOnServer(score) {
    if (!currentUser) return;

    fetch("/update-score", {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify({
            userId: currentUser.userId,
            score: score
        })
    })
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                console.log("Highscore updated on server:", score);

                // Local highscore bhi update rakho
                if (score > currentUser.userHighScore) {
                    currentUser.userHighScore = score;
                    localStorage.setItem("dinoUser", JSON.stringify(currentUser));
                }
            } else {
                console.error("Highscore update failed:", data.message);
            }
        })
        .catch(err => console.error("Update-score error:", err));
}



function finish(msg) {
    isWaiting = false; // Waiting band
    isGameOver = true; // Game Over logic ON

    // 🔥 HIGHSCORE AUTO UPDATE
    updateHighscoreOnServer(myScore);


    // Pura game ek aakhri baar draw karein taki background dikhe
    drawStaticGame();

    // Text ke piche thoda white box/layer
    // ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
    ctx.fillStyle = "rgba(255, 255, 255, 0.6)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Result Text
    ctx.fillStyle = "#555555"; // Red color for attention
    ctx.textAlign = "center";
    ctx.font = "bold 45px Courier New";
    ctx.fillText(msg, canvas.width / 2, canvas.height / 2);
}


function goToHomeAfterResult() {
    let timeLeft = 4;

    const countdownInterval = setInterval(() => {
        // Background freeze
        drawStaticGame();

        // White overlay
        ctx.fillStyle = "rgba(255, 255, 255, 0.8)";
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        // Result already drawn, ab countdown text
        ctx.fillStyle = "#555555";
        ctx.textAlign = "center";
        ctx.font = "bold 26px Courier New";
        ctx.fillText(
            `RETURNING HOME IN ${timeLeft}...`,
            canvas.width / 2,
            canvas.height / 2 + 60
        );

        timeLeft--;

        if (timeLeft < 0) {
            clearInterval(countdownInterval);

            // ===== HOME RESET =====
            isGameOver = false;
            isWaiting = false;
            currentRoom = null;
            isMultiplayer = false;

            canvas.style.display = "none";
            document.getElementById("lobby").style.display = "none";
            document.getElementById("menu").style.display = "block";

            document.getElementById("menu-content-header").style.display = "block";
            document.getElementById("gameCanvasHeader").style.display = "none";

            bgMusic.pause();
            bgMusic.currentTime = 0;
        }

    }, 1000);
}




function restartSoloGame() {
    if (isMultiplayer) return; // safety

    isGameOver = false;
    isWaiting = false;

    // reset score & speed
    myScore = 0;
    gameSpeed = 6;

    // reset obstacles
    obstacles = [];

    // reset dino
    dino.y = canvas.height - 20 - dino.height;
    dino.dy = 0;
    dino.grounded = true;

    // music restart
    bgMusic.currentTime = 0;
    bgMusic.play();

    // start animation again
    requestAnimationFrame(animate);
}

socket.on('waitForOpponent', () => {
    isWaiting = true;
});




window.addEventListener('keydown', (e) => {

    // 🔁 SOLO RESTART
    if (!isMultiplayer && isGameOver && e.code === 'Space') {
        restartSoloGame();
        return;
    }

    // 🦖 NORMAL JUMP
    if ((e.code === 'Space' || e.code === 'ArrowUp') && dino.grounded && !isGameOver) {
        dino.dy = -12;
        jumpSound.currentTime = 0;
        jumpSound.play();
    }
});





window.addEventListener('touchstart', () => {

    // 🔁 SOLO RESTART (mobile)
    if (!isMultiplayer && isGameOver) {
        restartSoloGame();
        return;
    }

    if (document.getElementById('gameCanvas').style.display !== 'none') {
        if (dino.grounded && !isGameOver) {
            dino.dy = -12;
            jumpSound.currentTime = 0;
            jumpSound.play();
        }
    }
});


function logout() {
    // local user data remove
    localStorage.removeItem("dinoUser");

    // current session clear
    currentUser = null;

    // optional: page reload
    location.reload();
}
