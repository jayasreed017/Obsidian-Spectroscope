
const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const levelText = document.getElementById("level");
const locksText = document.getElementById("locks");
const spectrumText = document.getElementById("spectrum");
const shadowStatus = document.getElementById("shadowStatus");
const objectiveText = document.getElementById("objective");

const overlay = document.getElementById("overlay");
const overlayTitle = document.getElementById("overlayTitle");
const overlayMessage = document.getElementById("overlayMessage");
const startBtn = document.getElementById("startBtn");

const WIDTH = canvas.width;
const HEIGHT = canvas.height;

const colors = {
    RED: "#ff405d",
    GREEN: "#48ffae",
    BLUE: "#50aaff"
};

let gameState = "menu";
let currentLevel = 1;
let selectedSpectrum = "RED";
let keys = {};
let lastTime = 0;
let trail = [];
let lastShadowTime = 0;

const player = {
    x: 70,
    y: 250,
    width: 25,
    height: 30,
    speed: 190
};

let locks = [];
let platforms = [];
let particles = [];

let shadow = {
    x: 70,
    y: 250,
    width: 27,
    height: 32
};

const shadowDelay = 3000;

function setupLevel(level) {

    currentLevel = level;

    player.x = 70;
    player.y = 250;

    shadow.x = 70;
    shadow.y = 250;

    trail = [];
    particles = [];

    selectedSpectrum = "RED";

    if (level === 1) {

        locks = [
            {
                x: 680,
                y: 240,
                color: "RED",
                active: false
            }
        ];

        platforms = [];

        objectiveText.textContent =
            "Reach the red elemental lock, select RED, and activate the spectroscope.";

    } else {

        locks = [
            { x: 330, y: 100, color: "RED", active: false },
            { x: 520, y: 380, color: "GREEN", active: false },
            { x: 750, y: 180, color: "BLUE", active: false }
        ];

        platforms = [
            { x: 210, y: 140, width: 100, height: 65, timer: 0, state: "stable" },
            { x: 400, y: 260, width: 100, height: 65, timer: 0, state: "stable" },
            { x: 610, y: 330, width: 100, height: 65, timer: 0, state: "stable" }
        ];

        objectiveText.textContent =
            "Activate all three elemental locks while avoiding the shadow and collapsing glass.";
    }

    updateHUD();
}

function updateHUD() {

    levelText.textContent = currentLevel;

    const activeLocks = locks.filter(lock => lock.active).length;

    locksText.textContent = `${activeLocks} / ${locks.length}`;

    spectrumText.textContent = selectedSpectrum;

    spectrumText.style.color = colors[selectedSpectrum];

    shadowStatus.textContent = "ACTIVE";
}

function showOverlay(title, message, buttonText) {

    overlayTitle.textContent = title;
    overlayMessage.textContent = message;
    startBtn.textContent = buttonText;

    overlay.classList.remove("hidden");
}

function hideOverlay() {
    overlay.classList.add("hidden");
}

function startGame() {

    gameState = "playing";

    setupLevel(1);

    hideOverlay();

    lastTime = performance.now();
    lastShadowTime = lastTime;

    requestAnimationFrame(gameLoop);
}

function restartGame() {

    gameState = "playing";

    setupLevel(1);

    hideOverlay();

    lastTime = performance.now();
    lastShadowTime = lastTime;

    requestAnimationFrame(gameLoop);
}

startBtn.addEventListener("click", () => {

    if (gameState === "menu" ||
        gameState === "gameover" ||
        gameState === "victory") {

        startGame();

    } else if (gameState === "levelcomplete") {

        setupLevel(2);
        gameState = "playing";
        hideOverlay();

        lastTime = performance.now();
        lastShadowTime = lastTime;

        requestAnimationFrame(gameLoop);

    } else if (gameState === "paused") {

        gameState = "playing";
        hideOverlay();

        lastTime = performance.now();

        requestAnimationFrame(gameLoop);
    }
});

document.getElementById("restartBtn").addEventListener("click", restartGame);

document.addEventListener("keydown", event => {

    const key = event.key.toLowerCase();

    if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) {
        event.preventDefault();
    }

    keys[key] = true;

    if (key === "1") selectedSpectrum = "RED";
    if (key === "2") selectedSpectrum = "GREEN";
    if (key === "3") selectedSpectrum = "BLUE";

    if (key === " " && gameState === "playing") {
        activateSpectroscope();
    }

    if (key === "escape" && gameState === "playing") {

        gameState = "paused";

        showOverlay(
            "GAME PAUSED",
            "Take a moment before returning to the quarry.",
            "RESUME"
        );
    }
});

document.addEventListener("keyup", event => {
    keys[event.key.toLowerCase()] = false;
});

function playerCenter() {
    return {
        x: player.x + player.width / 2,
        y: player.y + player.height / 2
    };
}

function activateSpectroscope() {

    const center = playerCenter();

    const nearestLock = locks.find(lock => {

        const distance = Math.hypot(
            center.x - (lock.x + 15),
            center.y - (lock.y + 15)
        );

        return distance < 65 && !lock.active;

    });

    if (!nearestLock) return;

    if (nearestLock.color === selectedSpectrum) {

        nearestLock.active = true;

        for (let i = 0; i < 18; i++) {
            particles.push({
                x: nearestLock.x + 15,
                y: nearestLock.y + 15,
                vx: (Math.random() - 0.5) * 160,
                vy: (Math.random() - 0.5) * 160,
                life: 1,
                color: colors[selectedSpectrum]
            });
        }

        updateHUD();

        if (locks.every(lock => lock.active)) {
            completeLevel();
        }

    } else {

        objectiveText.textContent =
            "Incorrect spectral band! Choose the color displayed on the lock.";
    }
}

function completeLevel() {

    if (currentLevel === 1) {

        gameState = "levelcomplete";

        showOverlay(
            "LEVEL 1 COMPLETED!",
            "The first elemental lock is open. Prepare for the fractured quarry.",
            "ENTER LEVEL 2"
        );

    } else {

        gameState = "victory";

        showOverlay(
            "MISSION ACCOMPLISHED!",
            "You mastered the spectrum and escaped the Obsidian Quarry!",
            "PLAY AGAIN"
        );
    }
}

function gameOver(message) {

    gameState = "gameover";

    showOverlay(
        "GAME OVER",
        message,
        "RESTART ADVENTURE"
    );
}

function updatePlayer(dt) {

    let dx = 0;
    let dy = 0;

    if (keys["arrowleft"] || keys["a"]) dx--;
    if (keys["arrowright"] || keys["d"]) dx++;
    if (keys["arrowup"] || keys["w"]) dy--;
    if (keys["arrowdown"] || keys["s"]) dy++;

    if (dx !== 0 && dy !== 0) {
        dx *= 0.7071;
        dy *= 0.7071;
    }

    const oldX = player.x;
    const oldY = player.y;

    player.x += dx * player.speed * dt;
    player.y += dy * player.speed * dt;

    player.x = Math.max(10, Math.min(WIDTH - player.width - 10, player.x));
    player.y = Math.max(10, Math.min(HEIGHT - player.height - 10, player.y));

    if (checkPlatformCollision()) {
        player.x = oldX;
        player.y = oldY;
    }

    // Save the player's path with timestamps.
    trail.push({
        x: player.x,
        y: player.y,
        time: performance.now()
    });

    // Keep only the recent path needed by the shadow.
    const cutoff = performance.now() - shadowDelay - 500;

    while (trail.length > 0 && trail[0].time < cutoff) {
        trail.shift();
    }
}

function checkPlatformCollision() {

    let collision = false;

    platforms.forEach(platform => {

        if (platform.state === "broken") return;

        const overlap =
            player.x < platform.x + platform.width &&
            player.x + player.width > platform.x &&
            player.y < platform.y + platform.height &&
            player.y + player.height > platform.y;

        if (overlap) {

            collision = true;

            if (platform.state === "stable") {
                platform.state = "cracking";
                platform.timer = 0;
            }
        }
    });

    return collision;
}

function updatePlatforms(dt) {

    platforms.forEach(platform => {

        if (platform.state === "cracking") {

            platform.timer += dt;

            if (platform.timer > 0.8) {

                platform.state = "broken";

                for (let i = 0; i < 12; i++) {

                    particles.push({
                        x: platform.x + Math.random() * platform.width,
                        y: platform.y + Math.random() * platform.height,
                        vx: (Math.random() - 0.5) * 140,
                        vy: (Math.random() - 0.5) * 140,
                        life: 1,
                        color: "#8bdfff"
                    });
                }
            }
        }
    });
}

function updateShadow() {

    const targetTime = performance.now() - shadowDelay;

    if (trail.length === 0 || targetTime < trail[0].time) return;

    let target = trail[0];

    for (let i = 0; i < trail.length; i++) {

        if (trail[i].time <= targetTime) {
            target = trail[i];
        } else {
            break;
        }
    }

    shadow.x = target.x;
    shadow.y = target.y;

    const distance = Math.hypot(
        player.x - shadow.x,
        player.y - shadow.y
    );

    if (distance < 24) {
        gameOver("The trailing shadow caught you!");
    }
}

function updateParticles(dt) {

    particles.forEach(p => {

        p.x += p.vx * dt;
        p.y += p.vy * dt;

        p.life -= dt;
    });

    particles = particles.filter(p => p.life > 0);
}

function drawBackground() {

    const gradient = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);

    gradient.addColorStop(0, "#17102b");
    gradient.addColorStop(0.5, "#100d20");
    gradient.addColorStop(1, "#080713");

    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    // Volcanic glass crystals.
    for (let i = 0; i < 18; i++) {

        const x = (i * 137) % WIDTH;
        const y = (i * 83) % HEIGHT;

        ctx.fillStyle = "rgba(119, 75, 190, 0.15)";

        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + 15, y - 30);
        ctx.lineTo(x + 28, y);
        ctx.closePath();
        ctx.fill();
    }

    // Floor grid.
    ctx.strokeStyle = "rgba(120, 100, 180, 0.08)";
    ctx.lineWidth = 1;

    for (let x = 0; x < WIDTH; x += 50) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, HEIGHT);
        ctx.stroke();
    }

    for (let y = 0; y < HEIGHT; y += 50) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(WIDTH, y);
        ctx.stroke();
    }
}

function drawPlayer() {

    const center = playerCenter();

    // Spectroscope light beam.
    if (keys[" "] && gameState === "playing") {

        ctx.save();

        ctx.globalAlpha = 0.55;

        ctx.fillStyle = colors[selectedSpectrum];

        ctx.beginPath();
        ctx.moveTo(center.x, center.y);
        ctx.lineTo(center.x + 150, center.y - 65);
        ctx.lineTo(center.x + 150, center.y + 65);
        ctx.closePath();
        ctx.fill();

        ctx.restore();
    }

    ctx.shadowBlur = 18;
    ctx.shadowColor = "#bd8aff";

    ctx.fillStyle = "#c6a1ff";
    ctx.fillRect(player.x, player.y, player.width, player.height);

    ctx.shadowBlur = 0;

    ctx.fillStyle = "#211332";
    ctx.fillRect(player.x + 6, player.y + 8, 4, 4);
    ctx.fillRect(player.x + 16, player.y + 8, 4, 4);
}

function drawShadow() {

    ctx.save();

    ctx.globalAlpha = 0.7;
    ctx.shadowBlur = 20;
    ctx.shadowColor = "#a000ff";

    ctx.fillStyle = "#390d50";

    ctx.fillRect(
        shadow.x,
        shadow.y,
        shadow.width,
        shadow.height
    );

    ctx.restore();
}

function drawLocks() {

    locks.forEach(lock => {

        ctx.save();

        ctx.shadowBlur = 20;
        ctx.shadowColor = colors[lock.color];

        ctx.fillStyle = lock.active ? colors[lock.color] : "#242035";

        ctx.strokeStyle = colors[lock.color];
        ctx.lineWidth = 3;

        ctx.beginPath();
        ctx.arc(lock.x + 15, lock.y + 15, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.shadowBlur = 0;

        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 10px Arial";
        ctx.textAlign = "center";

        ctx.fillText(
            lock.active ? "✓" : lock.color[0],
            lock.x + 15,
            lock.y + 19
        );

        ctx.restore();
    });
}

function drawPlatforms() {

    platforms.forEach(platform => {

        if (platform.state === "broken") return;

        ctx.save();

        ctx.fillStyle =
            platform.state === "cracking" ? "#704b89" : "#24405c";

        ctx.strokeStyle =
            platform.state === "cracking" ? "#ff6baf" : "#69cfff";

        ctx.lineWidth = 2;

        ctx.fillRect(
            platform.x,
            platform.y,
            platform.width,
            platform.height
        );

        ctx.strokeRect(
            platform.x,
            platform.y,
            platform.width,
            platform.height
        );

        if (platform.state === "cracking") {

            ctx.strokeStyle = "#ffffff";

            ctx.beginPath();
            ctx.moveTo(platform.x + 20, platform.y + 5);
            ctx.lineTo(platform.x + 50, platform.y + 30);
            ctx.lineTo(platform.x + 75, platform.y + 10);
            ctx.stroke();
        }

        ctx.restore();
    });
}

function drawExit() {

    const allActive = locks.every(lock => lock.active);

    ctx.save();

    ctx.shadowBlur = 20;
    ctx.shadowColor = allActive ? "#48ffae" : "#604b79";

    ctx.strokeStyle = allActive ? "#48ffae" : "#66547a";
    ctx.lineWidth = 4;

    ctx.strokeRect(835, 210, 35, 100);

    ctx.fillStyle = allActive
        ? "rgba(72,255,174,0.3)"
        : "rgba(100,80,120,0.15)";

    ctx.fillRect(835, 210, 35, 100);

    ctx.restore();

    ctx.fillStyle = "#fff";
    ctx.font = "12px Arial";
    ctx.textAlign = "center";
    ctx.fillText("EXIT", 852, 325);
}

function drawParticles() {

    particles.forEach(p => {

        ctx.globalAlpha = p.life;
        ctx.fillStyle = p.color;

        ctx.fillRect(p.x, p.y, 5, 5);
    });

    ctx.globalAlpha = 1;
}

function drawInstructions() {

    ctx.fillStyle = "rgba(255,255,255,0.6)";
    ctx.font = "12px Arial";
    ctx.textAlign = "left";

    ctx.fillText(
        "SPECTRUM: " + selectedSpectrum,
        15,
        25
    );

    ctx.fillText(
        "ACTIVATE: SPACE",
        15,
        43
    );
}

function drawGame() {

    drawBackground();
    drawPlatforms();
    drawExit();
    drawLocks();
    drawShadow();
    drawPlayer();
    drawParticles();
    drawInstructions();
}

function update(dt) {

    updatePlayer(dt);
    updatePlatforms(dt);
    updateShadow();
    updateParticles(dt);

    updateHUD();
}

function gameLoop(timestamp) {

    if (gameState !== "playing") return;

    const dt = Math.min((timestamp - lastTime) / 1000, 0.05);

    lastTime = timestamp;

    update(dt);
    drawGame();

    requestAnimationFrame(gameLoop);
}

// Initial screen.
drawGame();

showOverlay(
    "OBSIDIAN SPECTROSCOPE",
    "Explore volcanic glass quarries. Master spectral light, unlock elemental gates, and escape the shadow that follows your path.",
    "START ADVENTURE"
);
