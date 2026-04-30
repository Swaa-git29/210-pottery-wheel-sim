const canvas = document.getElementById('pottery-canvas');
const ctx = canvas.getContext('2d');

let width, height;
const NUM_SEGMENTS = 50; // Vertical segments of the clay
let clayNodes = [];
let baseRadius = 80;
let isFired = false;
let color = '#B47C5A'; // Terracotta

// Audio context
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
let bgPlayed = false;

document.body.addEventListener('click', () => {
    if(!bgPlayed) {
        document.getElementById('bg-audio').play().catch(e=>console.log(e));
        bgPlayed = true;
    }
}, {once: true});

function createWheelSound() {
    if(audioCtx.state === 'suspended') audioCtx.resume();
    const osc = audioCtx.createOscillator();
    const filter = audioCtx.createBiquadFilter();
    const gain = audioCtx.createGain();
    
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(30, audioCtx.currentTime); // Low hum
    
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(200, audioCtx.currentTime);
    
    gain.gain.setValueAtTime(0, audioCtx.currentTime);
    
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(audioCtx.destination);
    
    osc.start();
    return { osc, filter, gain };
}
let wheelSound = null;

function resize() {
    const rect = canvas.parentElement.getBoundingClientRect();
    width = rect.width;
    height = rect.height;
    canvas.width = width;
    canvas.height = height;
}

window.addEventListener('resize', resize);

function initClay() {
    clayNodes = [];
    isFired = false;
    document.getElementById('materials').style.display = 'none';
    color = '#B47C5A'; // Reset to wet clay
    
    const segmentHeight = (height * 0.7) / NUM_SEGMENTS;
    
    for (let i = 0; i < NUM_SEGMENTS; i++) {
        // Start as a cylinder
        clayNodes.push({
            y: height - (i * segmentHeight) - 20, // Start slightly above bottom
            r: baseRadius,
            targetR: baseRadius,
            velocity: 0
        });
    }
}

// Draw the 3D-looking clay
function drawClay() {
    ctx.clearRect(0, 0, width, height);
    
    const centerX = width / 2;
    
    // Draw from back to front (bottom to top for the back halves, then top to bottom for front)
    // Actually, drawing stacked ellipses from bottom to top works well for 3D illusion
    
    // Slight wobble for spin effect
    const spinWobble = Math.sin(Date.now() * 0.01) * 2;
    
    for (let i = 0; i < clayNodes.length; i++) {
        const node = clayNodes[i];
        
        // Skip rendering if radius is too small (closed)
        if (node.r < 5) continue;
        
        const yOffset = i === clayNodes.length - 1 ? 0 : 0;
        
        ctx.beginPath();
        // Ellipse to simulate 3D cylinder slice
        ctx.ellipse(centerX + (isFired ? 0 : spinWobble * (i/NUM_SEGMENTS)), 
                    node.y, 
                    node.r, 
                    node.r * 0.25, // Perspective squish
                    0, 0, Math.PI * 2);
        
        // Shading based on radius and position
        const gradient = ctx.createLinearGradient(centerX - node.r, 0, centerX + node.r, 0);
        
        if (isFired) {
            // Shiny / Baked look
            gradient.addColorStop(0, adjustColor(color, -40));
            gradient.addColorStop(0.2, color);
            gradient.addColorStop(0.8, adjustColor(color, 30));
            gradient.addColorStop(1, adjustColor(color, -20));
        } else {
            // Wet clay look
            gradient.addColorStop(0, '#5c3a21');
            gradient.addColorStop(0.3, '#B47C5A');
            gradient.addColorStop(0.7, '#d69e7a');
            gradient.addColorStop(1, '#7a4f30');
        }
        
        ctx.fillStyle = gradient;
        ctx.fill();
        
        // Optional stroke for segmentation texture
        if (!isFired) {
            ctx.strokeStyle = 'rgba(0,0,0,0.05)';
            ctx.stroke();
        }
    }
    
    // Draw the hollow inside of the top rim
    const topNode = clayNodes[clayNodes.length - 1];
    if (topNode.r > 5) {
        ctx.beginPath();
        ctx.ellipse(centerX + (isFired ? 0 : spinWobble), 
                    topNode.y, 
                    topNode.r * 0.8, // Inner radius
                    topNode.r * 0.8 * 0.25, 
                    0, 0, Math.PI * 2);
        ctx.fillStyle = isFired ? adjustColor(color, -50) : '#3a2212';
        ctx.fill();
    }
}

// Interaction
let isDragging = false;
let pointerX, pointerY;

function handlePointerDown(e) {
    if (isFired) return;
    if(e.cancelable) e.preventDefault();
    isDragging = true;
    updatePointer(e);
    
    if(!wheelSound) wheelSound = createWheelSound();
    wheelSound.gain.gain.setTargetAtTime(0.2, audioCtx.currentTime, 0.1);
    wheelSound.filter.frequency.setTargetAtTime(600, audioCtx.currentTime, 0.1);
}

function handlePointerMove(e) {
    if (!isDragging || isFired) return;
    if(e.cancelable) e.preventDefault();
    updatePointer(e);
    
    // Shape the clay
    const rect = canvas.getBoundingClientRect();
    const x = pointerX - rect.left;
    const y = pointerY - rect.top;
    
    const centerX = width / 2;
    const distFromCenter = Math.abs(x - centerX);
    
    // Apply deformation to nearby nodes
    clayNodes.forEach((node, i) => {
        const distY = Math.abs(node.y - y);
        if (distY < 40) { // Influence radius
            // Calculate new radius based on pointer distance from center
            // Don't allow it to go too thin or too wide
            let force = 1 - (distY / 40);
            
            // Push or pull
            let targetR = Math.max(10, Math.min(distFromCenter, width/2 - 20));
            
            // Smoothing the transition
            node.targetR = node.targetR * (1 - force * 0.2) + targetR * (force * 0.2);
            
            // Influence neighbors slightly for smooth curves
            if (i > 0) clayNodes[i-1].targetR = clayNodes[i-1].targetR * 0.9 + node.targetR * 0.1;
            if (i < clayNodes.length-1) clayNodes[i+1].targetR = clayNodes[i+1].targetR * 0.9 + node.targetR * 0.1;
        }
    });
}

function handlePointerUp() {
    isDragging = false;
    if(wheelSound) {
        wheelSound.gain.gain.setTargetAtTime(0, audioCtx.currentTime, 0.2);
    }
}

function updatePointer(e) {
    pointerX = e.touches ? e.touches[0].clientX : e.clientX;
    pointerY = e.touches ? e.touches[0].clientY : e.clientY;
}

canvas.addEventListener('mousedown', handlePointerDown);
window.addEventListener('mousemove', handlePointerMove);
window.addEventListener('mouseup', handlePointerUp);

canvas.addEventListener('touchstart', handlePointerDown, {passive: false});
window.addEventListener('touchmove', handlePointerMove, {passive: false});
window.addEventListener('touchend', handlePointerUp);

// Simulation physics
function updateClay() {
    if (isFired) return;
    
    // Physics properties
    const stiffness = 0.1;
    const dampening = 0.8;
    const spinCentrifugal = 0.5; // Clay wants to push outwards slightly while spinning
    
    clayNodes.forEach((node, i) => {
        // Move towards target
        const force = (node.targetR - node.r) * stiffness;
        node.velocity += force;
        
        // Centrifugal force pushing outwards slowly if untouched
        if (!isDragging) {
            node.velocity += spinCentrifugal * (node.r / 100);
        }
        
        // Gravity / Sagging - bottom nodes get wider
        if (i < clayNodes.length / 2 && !isDragging) {
            node.velocity += 0.1;
        }
        
        node.velocity *= dampening;
        node.r += node.velocity;
        
        // Hard limits
        if (node.r < 10) node.r = 10;
        if (node.r > width/2 - 10) node.r = width/2 - 10;
    });
}

function loop() {
    updateClay();
    drawClay();
    requestAnimationFrame(loop);
}

// Util
function adjustColor(color, amount) {
    let usePound = false;
    if (color[0] == "#") {
        color = color.slice(1);
        usePound = true;
    }
    let num = parseInt(color, 16);
    let r = (num >> 16) + amount;
    if (r > 255) r = 255; else if (r < 0) r = 0;
    let b = ((num >> 8) & 0x00FF) + amount;
    if (b > 255) b = 255; else if (b < 0) b = 0;
    let g = (num & 0x0000FF) + amount;
    if (g > 255) g = 255; else if (g < 0) g = 0;
    return (usePound ? "#" : "") + (g | (b << 8) | (r << 16)).toString(16).padStart(6, '0');
}

// Buttons
document.getElementById('btn-reset').addEventListener('click', () => {
    initClay();
});

document.getElementById('btn-fire').addEventListener('click', () => {
    isFired = true;
    document.getElementById('materials').style.display = 'flex';
    document.querySelector('.wheel-plate').style.animationPlayState = 'paused';
    
    // Snap sound
    if(audioCtx.state === 'suspended') audioCtx.resume();
    const osc = audioCtx.createOscillator();
    osc.frequency.setValueAtTime(800, audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(100, audioCtx.currentTime + 0.5);
    osc.connect(audioCtx.destination);
    osc.start(); osc.stop(audioCtx.currentTime + 0.5);
});

document.querySelectorAll('.mat-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.mat-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        color = btn.dataset.color;
    });
});

// Start
resize();
initClay();
loop();
