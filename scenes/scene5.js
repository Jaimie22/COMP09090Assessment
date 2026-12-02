
// Setting up: find the canvas (the drawing area) on the web page
const canvas = document.getElementById("renderCanvas");

// Create the Babylon engine. Both scenes share this one engine and canvas.
const engine = new BABYLON.Engine(canvas, true);

const tonSize = 80;
const tonPosition = new BABYLON.Vector3(0, 0, 400);
const horizon = tonSize / 2;   
const kmPerUnit = 250;         

// The HUD's look
const hudColour = "#7fe3ff";
const warnColour = "#ff5a4f";
const panelColour = "rgba(10, 30, 45, 0.75)";
const hoverColour = "rgba(127, 227, 255, 0.25)";
const hudFont = "Consolas, 'Courier New', monospace";

let audio = null;          
let masterVolume = null;   
let humGain = null;        
const humOscillators = []; 
let droneGain = null;      
let droneOscillators = [];

// Switches the sound engine on. Must be called from a click.
function startAudio() {
    if (audio) return;
    audio = new (window.AudioContext || window.webkitAudioContext)();
    masterVolume = audio.createGain();
    masterVolume.gain.value = 0.6;
    masterVolume.connect(audio.destination);
    startHum();
}

// Smoothly changes the overall volume over a number of seconds (used to fade to silence when crossing)
function fadeMasterVolume(volume, seconds) {
    if (!audio) return;
    masterVolume.gain.setTargetAtTime(volume, audio.currentTime, seconds / 3);
}

// A short tone: pitch in Hz, length in seconds, wave shape, and volume
function beep(frequency, duration, type = "sine", volume = 0.15) {
    if (!audio) return;
    const now = audio.currentTime;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = type;
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscillator.connect(gain);
    gain.connect(masterVolume);
    oscillator.start(now);
    oscillator.stop(now + duration + 0.05);
}

// A short clip of noise (random hiss). "crackly" adds random pops, like a weak radio signal.
function makeNoise(duration, crackly) {
    const length = Math.floor(audio.sampleRate * duration);
    const buffer = audio.createBuffer(1, length, audio.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
        const pop = crackly && Math.random() < 0.003 ? 4 : 1;
        data[i] = (Math.random() * 2 - 1) * (crackly ? 0.35 : 1) * pop;
    }
    const source = audio.createBufferSource();
    source.buffer = buffer;
    return source;
}

// A burst of filtered noise (radio crackle, gas hiss)
function noiseBurst(duration, filterType, filterFrequency, volume, crackly) {
    if (!audio) return;
    const now = audio.currentTime;
    const source = makeNoise(duration, crackly);
    const filter = audio.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = filterFrequency;
    const gain = audio.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(masterVolume);
    source.start(now);
}

// One muffled breath inside the helmet: in, pause, out
function breath(volume, duration) {
    if (!audio) return;
    const now = audio.currentTime;
    const source = makeNoise(duration, false);
    const filter = audio.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 900;
    const gain = audio.createGain();
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(volume, now + duration * 0.38);
    gain.gain.linearRampToValueAtTime(volume * 0.3, now + duration * 0.5);
    gain.gain.linearRampToValueAtTime(volume * 0.8, now + duration * 0.65);
    gain.gain.linearRampToValueAtTime(0, now + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(masterVolume);
    source.start(now);
}

// One HEAVY, frightened breath inside the helmet: a sharp gasp in, a tiny catch,
// then a long, shaky breath out. Made from two layers of hiss played together:
// a bright "air rushing past teeth" layer and a deep "chest" layer.
function heavyBreath(volume, inhaleTime, exhaleTime) {
    if (!audio) return;
    const now = audio.currentTime;
    const outStart = now + inhaleTime + 0.1;   // when the breath out begins (after the catch)
    const end = outStart + exhaleTime;

    // Each layer: [the pitch of the hiss, how narrow it is, how loud it is]
    const layers = [
        [1400, 2, 1],    // bright air
        [450, 1, 0.8]    // deep chest
    ];

    layers.forEach(([frequency, narrowness, loudness]) => {
        const source = makeNoise(end - now + 0.1, false);

        // The filter shapes the hiss. Its pitch rises on the way in, and falls on the way out,
        // which is what makes it sound like a breath rather than static.
        const filter = audio.createBiquadFilter();
        filter.type = "bandpass";
        filter.Q.value = narrowness;
        filter.frequency.setValueAtTime(frequency, now);
        filter.frequency.linearRampToValueAtTime(frequency * 1.3, now + inhaleTime);
        filter.frequency.linearRampToValueAtTime(frequency * 0.75, end);

        // The volume shape of the breath
        const level = volume * loudness;
        const gain = audio.createGain();
        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(level * 0.9, now + inhaleTime);          // gasp in
        gain.gain.linearRampToValueAtTime(level * 0.15, now + inhaleTime + 0.1);   // the catch
        gain.gain.linearRampToValueAtTime(level, outStart + exhaleTime * 0.15);    // breath out...

        // ...which shakes as it fades: the volume wobbles up and down a few times
        for (let i = 1; i <= 4; i++) {
            const wobble = i % 2 === 1 ? 0.55 : 0.85;
            gain.gain.linearRampToValueAtTime(level * wobble * (1 - i / 5), outStart + exhaleTime * (0.15 + i * 0.19));
        }
        gain.gain.linearRampToValueAtTime(0, end);

        source.connect(filter);
        filter.connect(gain);
        gain.connect(masterVolume);
        source.start(now);
    });
}

// A deep groan that slides up in pitch and swells louder, then cuts off (the door opening, gravity returning)
function swell(fromFrequency, toFrequency, duration, volume) {
    if (!audio) return;
    const now = audio.currentTime;
    const oscillator = audio.createOscillator();
    oscillator.type = "sawtooth";
    oscillator.frequency.setValueAtTime(fromFrequency, now);
    oscillator.frequency.exponentialRampToValueAtTime(toFrequency, now + duration);
    const filter = audio.createBiquadFilter();
    filter.type = "lowpass";      // muffles the harsh buzz into a deep rumble
    filter.frequency.value = 400;
    const gain = audio.createGain();
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(volume, now + duration * 0.85);
    gain.gain.linearRampToValueAtTime(0, now + duration);
    oscillator.connect(filter);
    filter.connect(gain);
    gain.connect(masterVolume);
    oscillator.start(now);
    oscillator.stop(now + duration + 0.05);
}

// The background hum: two low tones slightly out of tune, which "beat" into a slow, uneasy pulse
function startHum() {
    const filter = audio.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 300;
    humGain = audio.createGain();
    humGain.gain.value = 0.12;
    filter.connect(humGain);
    humGain.connect(masterVolume);
    [55, 55.7].forEach(frequency => {
        const oscillator = audio.createOscillator();
        oscillator.type = "sawtooth";
        oscillator.frequency.value = frequency;
        oscillator.connect(filter);
        oscillator.start();
        humOscillators.push(oscillator);
    });
}

// Changes the hum's pitch (it glides there over half a second)
function setHumPitch(pitch) {
    if (!audio) return;
    humOscillators.forEach((oscillator, i) => {
        oscillator.frequency.setTargetAtTime(pitch + i * 0.7, audio.currentTime, 0.5);
    });
}

// Fades the hum in or out
function setHumVolume(volume) {
    if (!audio) return;
    humGain.gain.setTargetAtTime(volume, audio.currentTime, 0.5);
}

// The void's haunting chord: four soft, pure tones (an A minor chord) that swell in slowly
function startVoidDrone() {
    if (!audio || droneGain) return; // don't start a second chord on top of the first
    const now = audio.currentTime;
    droneGain = audio.createGain();
    droneGain.gain.setValueAtTime(0, now);
    droneGain.gain.linearRampToValueAtTime(0.07, now + 4); // swell in over 4 seconds
    droneGain.connect(masterVolume);
    [110, 130.81, 164.81, 220.5].forEach(frequency => {
        const oscillator = audio.createOscillator();
        oscillator.type = "sine";
        oscillator.frequency.value = frequency;
        oscillator.connect(droneGain);
        oscillator.start();
        droneOscillators.push(oscillator);
    });
}

// Fades the chord away and stops it
function stopVoidDrone() {
    if (!audio || !droneGain) return;
    const now = audio.currentTime;
    droneGain.gain.setTargetAtTime(0, now, 0.4);
    droneOscillators.forEach(oscillator => oscillator.stop(now + 2));
    droneOscillators = [];
    droneGain = null;
}


// Draws a starfield picture using code (the same idea as Scene 2)
function drawStarfield() {
    const W = 4096;
    const H = 2048;
    const starCanvas = document.createElement("canvas");
    starCanvas.width = W;
    starCanvas.height = H;
    const paint = starCanvas.getContext("2d");
    paint.fillStyle = "#000003";
    paint.fillRect(0, 0, W, H);

    const nebulaColours = ["rgba(90, 40, 140, 0.25)", "rgba(30, 60, 140, 0.2)", "rgba(160, 70, 40, 0.15)"];
    for (let i = 0; i < 14; i++) {
        const x = Math.random() * W;
        const y = H * 0.2 + Math.random() * H * 0.6;
        const radius = 200 + Math.random() * 500;
        [-W, 0, W].forEach(offset => {
            const cloud = paint.createRadialGradient(x + offset, y, 0, x + offset, y, radius);
            cloud.addColorStop(0, nebulaColours[i % 3]);
            cloud.addColorStop(1, "rgba(0, 0, 0, 0)");
            paint.fillStyle = cloud;
            paint.fillRect(x + offset - radius, y - radius, radius * 2, radius * 2);
        });
    }

    for (let i = 0; i < 6000; i++) {
        const size = Math.random() < 0.95 ? 1 : 2;
        paint.fillStyle = `rgba(255, 255, 255, ${0.3 + Math.random() * 0.7})`;
        paint.fillRect(Math.random() * W, Math.random() * H, size, size);
    }
    return starCanvas.toDataURL();
}

// A material that shows a painted, see-through, glowing picture
function glowingMaterial(name, texture, scene) {
    const material = new BABYLON.StandardMaterial(name, scene);
    material.diffuseColor = new BABYLON.Color3(0, 0, 0);
    material.specularColor = new BABYLON.Color3(0, 0, 0);
    material.emissiveTexture = texture;
    material.opacityTexture = texture;
    material.disableLighting = true;
    material.backFaceCulling = false;
    return material;
}

// A plain, solid-coloured material (used for the debris)
function makeMaterial(name, colour, scene) {
    const material = new BABYLON.StandardMaterial(name, scene);
    material.diffuseColor = colour;
    material.specularColor = new BABYLON.Color3(0.15, 0.15, 0.15);
    return material;
}

// A third-person camera that orbits around the astronaut.
// Drag to swing around him, scroll to zoom in or out.
function createFollowCamera(name, scene) {

    // Starts behind the astronaut (alpha), a little above him (beta), 12 units away (radius)
    const camera = new BABYLON.ArcRotateCamera(name, -Math.PI / 2, 1.35, 12, BABYLON.Vector3.Zero(), scene);
    camera.lowerRadiusLimit = 6;    
    camera.upperRadiusLimit = 24;   
    camera.lowerBetaLimit = 0.25;   
    camera.upperBetaLimit = 2.9;    
    camera.wheelPrecision = 25;     
    camera.panningSensibility = 0;  
    camera.minZ = 0.1;
    camera.maxZ = 5000;

    // The keyboard is for the jetpack and torch, not the camera
    camera.inputs.removeByType("ArcRotateCameraKeyboardMoveInput");
    return camera;
}

function buildAstronaut(name, scene) {

    // White spacesuit fabric
    const suitMat = new BABYLON.StandardMaterial(name + "SuitMat", scene);
    suitMat.diffuseColor = new BABYLON.Color3(0.9, 0.9, 0.92);
    suitMat.specularColor = new BABYLON.Color3(0.2, 0.2, 0.2);

    // Gold, shiny helmet visor
    const visorMat = new BABYLON.StandardMaterial(name + "VisorMat", scene);
    visorMat.diffuseColor = new BABYLON.Color3(0.75, 0.55, 0.15);
    visorMat.specularColor = new BABYLON.Color3(1, 0.9, 0.6);
    visorMat.specularPower = 64; // a small, sharp highlight, like polished metal

    // Grey metal for the backpack and torch
    const metalMat = new BABYLON.StandardMaterial(name + "MetalMat", scene);
    metalMat.diffuseColor = new BABYLON.Color3(0.35, 0.35, 0.38);

    // The root is what we move and tip over. The model inside it is turned round to face TON 618.
    const root = new BABYLON.TransformNode(name + "Astronaut", scene);
    const model = new BABYLON.TransformNode(name + "Model", scene);
    model.parent = root;
    model.rotation.y = Math.PI;

    const body = BABYLON.MeshBuilder.CreateCapsule(name + "Body", { height: 2, radius: 0.5 }, scene);
    body.material = suitMat;
    body.parent = model;

    const helmet = BABYLON.MeshBuilder.CreateSphere(name + "Helmet", { diameter: 1.1 }, scene);
    helmet.position.y = 1.3;
    helmet.material = suitMat;
    helmet.parent = model;

    // Visor: a squashed sphere on the front of the helmet
    const visor = BABYLON.MeshBuilder.CreateSphere(name + "Visor", { diameter: 0.85 }, scene);
    visor.scaling = new BABYLON.Vector3(1, 0.8, 0.6);
    visor.position = new BABYLON.Vector3(0, 1.32, -0.33);
    visor.material = visorMat;
    visor.parent = model;

    const backpack = BABYLON.MeshBuilder.CreateBox(name + "Backpack", { width: 0.8, height: 1, depth: 0.4 }, scene);
    backpack.position = new BABYLON.Vector3(0, 0.2, 0.45);
    backpack.material = metalMat;
    backpack.parent = model;

    // Arms and legs (-1 = one side, 1 = the other side).
    // Each joint sits at the top of the limb, tilted at the same angle as Scene 2,
    // and the limb hangs half its length below the joint.
    const limbs = {};
    [-1, 1].forEach(side => {
        const label = side === -1 ? "left" : "right";

        const shoulder = new BABYLON.TransformNode(name + label + "Shoulder", scene);
        shoulder.parent = model;
        shoulder.position = new BABYLON.Vector3(0.51 * side, 0.71, 0);
        shoulder.rotation.z = 0.35 * side;
        const arm = BABYLON.MeshBuilder.CreateCapsule(name + label + "Arm", { height: 1.4, radius: 0.18 }, scene);
        arm.position.y = -0.7;
        arm.material = suitMat;
        arm.parent = shoulder;
        limbs[label + "Arm"] = shoulder;

        const hip = new BABYLON.TransformNode(name + label + "Hip", scene);
        hip.parent = model;
        hip.position = new BABYLON.Vector3(0.19 * side, -0.705, 0);
        hip.rotation.z = 0.12 * side;
        const leg = BABYLON.MeshBuilder.CreateCapsule(name + label + "Leg", { height: 1.5, radius: 0.22 }, scene);
        leg.position.y = -0.75;
        leg.material = suitMat;
        leg.parent = hip;
        limbs[label + "Leg"] = hip;
    });

    // The shoulder torch, exactly as in Scene 2
    const torchMount = new BABYLON.TransformNode(name + "TorchMount", scene);
    torchMount.parent = model;
    torchMount.position = new BABYLON.Vector3(0.5, 0.85, -0.15); // on top of the shoulder
    torchMount.rotation.x = -0.1; // tipped very slightly downwards

    // The torch body: a short metal tube, lying along the direction it points
    const torchBody = BABYLON.MeshBuilder.CreateCylinder(name + "TorchBody", { height: 0.5, diameter: 0.2 }, scene);
    torchBody.rotation.x = Math.PI / 2;
    torchBody.material = metalMat;
    torchBody.parent = torchMount;

    // The lens: a thin disc on the front of the torch that glows when it's on
    const lensMat = new BABYLON.StandardMaterial(name + "LensMat", scene);
    lensMat.diffuseColor = new BABYLON.Color3(0, 0, 0);
    const lensOnColour = new BABYLON.Color3(0.9, 0.95, 1);      // bright blue-white
    const lensOffColour = new BABYLON.Color3(0.05, 0.05, 0.05); // nearly black
    lensMat.emissiveColor = lensOnColour;

    const lens = BABYLON.MeshBuilder.CreateCylinder(name + "Lens", { height: 0.04, diameter: 0.2 }, scene);
    lens.rotation.x = Math.PI / 2;
    lens.position.z = -0.26;
    lens.material = lensMat;
    lens.parent = torchMount;

    // The light itself: a spotlight shining straight out of the front of the torch
    const torchLight = new BABYLON.SpotLight(name + "TorchLight", new BABYLON.Vector3(0, 0, -0.3), new BABYLON.Vector3(0, 0, -1), Math.PI / 4, 2, scene);
    torchLight.parent = torchMount;
    torchLight.diffuse = new BABYLON.Color3(0.9, 0.95, 1);
    torchLight.intensity = 3;
    torchLight.range = 40;

    // A faint, see-through cone of light in the air, so you can see the beam itself
    const beamMat = new BABYLON.StandardMaterial(name + "BeamMat", scene);
    beamMat.diffuseColor = new BABYLON.Color3(0, 0, 0);
    beamMat.emissiveColor = new BABYLON.Color3(0.9, 0.95, 1);
    beamMat.alpha = 0.07;
    beamMat.disableLighting = true;
    beamMat.backFaceCulling = false;

    const beamLength = 10;
    const beam = BABYLON.MeshBuilder.CreateCylinder(name + "Beam", { height: beamLength, diameterTop: 0.15, diameterBottom: 6, tessellation: 32 }, scene);
    beam.rotation.x = Math.PI / 2;
    beam.position.z = -(beamLength / 2 + 0.3);
    beam.material = beamMat;
    beam.isPickable = false;
    beam.parent = torchMount;

    return {
        root: root,
        leftArm: limbs.leftArm,
        rightArm: limbs.rightArm,
        leftLeg: limbs.leftLeg,
        rightLeg: limbs.rightLeg,

        // Switches the light, the visible beam, and the glowing lens together (the L key)
        setTorch(on) {
            torchLight.setEnabled(on);
            beam.setEnabled(on);
            lensMat.emissiveColor = on ? lensOnColour : lensOffColour;
        }
    };
}

// Moves the astronaut's arms and legs. "flail" is 0 for a gentle float, up to 1 for panicked thrashing.
// The numbers 0.35 and 0.12 are the resting angles of the arms and legs from Scene 2.
function poseAstronaut(astronaut, time, flail) {
    const sway = Math.sin(time * 0.9) * 0.1;   // a slow, gentle drift
    astronaut.leftArm.rotation.z = -(0.35 + sway + flail * Math.sin(time * 5) * 0.5);
    astronaut.rightArm.rotation.z = 0.35 + sway + flail * Math.sin(time * 5 + 1.3) * 0.5;
    astronaut.leftArm.rotation.x = Math.sin(time * 0.7) * 0.15 + flail * Math.sin(time * 4) * 0.6;
    astronaut.rightArm.rotation.x = Math.sin(time * 0.7 + 1) * 0.15 + flail * Math.sin(time * 4 + 2) * 0.6;
    astronaut.leftLeg.rotation.z = -(0.12 + sway * 0.4);
    astronaut.rightLeg.rotation.z = 0.12 + sway * 0.4;
    astronaut.leftLeg.rotation.x = Math.sin(time * 0.6) * 0.12 + flail * Math.sin(time * 3.5) * 0.4;
    astronaut.rightLeg.rotation.x = Math.sin(time * 0.6 + 1.5) * 0.12 + flail * Math.sin(time * 3.5 + 1.5) * 0.4;
}

// The shuttle, copied exactly from Scene 2
function buildShuttle(scene) {

    // Off-white shuttle panels
    const shuttleMat = new BABYLON.StandardMaterial("shuttleMat", scene);
    shuttleMat.diffuseColor = new BABYLON.Color3(0.85, 0.85, 0.85);
    shuttleMat.specularColor = new BABYLON.Color3(0.1, 0.1, 0.1);

    // Grey metal for the engines
    const engineMat = new BABYLON.StandardMaterial("shuttleEngineMat", scene);
    engineMat.diffuseColor = new BABYLON.Color3(0.35, 0.35, 0.38);

    const shuttle = new BABYLON.TransformNode("shuttle", scene);

    const fuselage = BABYLON.MeshBuilder.CreateCylinder("fuselage", { height: 10, diameter: 2 }, scene);
    fuselage.rotation.z = Math.PI / 2;
    fuselage.parent = shuttle;

    const nose = BABYLON.MeshBuilder.CreateCylinder("nose", { height: 2, diameterTop: 0, diameterBottom: 2 }, scene);
    nose.rotation.z = -Math.PI / 2;
    nose.position.x = 6;
    nose.parent = shuttle;

    const wings = BABYLON.MeshBuilder.CreateBox("wings", { width: 4, height: 0.2, depth: 9 }, scene);
    wings.position = new BABYLON.Vector3(-1.5, -0.6, 0);
    wings.parent = shuttle;

    const tailFin = BABYLON.MeshBuilder.CreateBox("tailFin", { width: 2.5, height: 2.5, depth: 0.2 }, scene);
    tailFin.position = new BABYLON.Vector3(-4, 1.8, 0);
    tailFin.rotation.z = 0.3;
    tailFin.parent = shuttle;

    const cargoBay = BABYLON.MeshBuilder.CreateBox("cargoBay", { width: 6, height: 0.3, depth: 1.4 }, scene);
    cargoBay.position = new BABYLON.Vector3(0.5, 1, 0);
    cargoBay.parent = shuttle;

    // Paint the shuttle's panels off-white
    shuttle.getChildMeshes().forEach(part => part.material = shuttleMat);

    // Engines in dark metal
    [new BABYLON.Vector3(-5.5, 0.4, 0.5), new BABYLON.Vector3(-5.5, 0.4, -0.5), new BABYLON.Vector3(-5.5, -0.3, 0)].forEach((position, index) => {
        const engineNozzle = BABYLON.MeshBuilder.CreateCylinder("engine" + index, { height: 1, diameter: 0.7 }, scene);
        engineNozzle.rotation.z = Math.PI / 2;
        engineNozzle.position = position;
        engineNozzle.material = engineMat;
        engineNozzle.parent = shuttle;
    });

    shuttle.scaling = new BABYLON.Vector3(1.6, 1.6, 1.6);
    return shuttle;
}

// Makes a field of debris: rocks and broken hull panels. Each piece falls at its own speed and tumbles.
function createDebrisField(scene, count) {
    const rockMat = makeMaterial("rockMat", new BABYLON.Color3(0.35, 0.33, 0.32), scene);
    const metalMat = makeMaterial("debrisMetalMat", new BABYLON.Color3(0.6, 0.62, 0.66), scene);
    metalMat.specularColor = new BABYLON.Color3(0.4, 0.4, 0.4);

    const pieces = [];
    for (let i = 0; i < count; i++) {
        let mesh;
        if (i % 3 === 0) {
            // A flat, bent hull panel
            mesh = BABYLON.MeshBuilder.CreateBox("panel" + i, { width: 0.6 + Math.random() * 1.8, height: 0.08, depth: 0.4 + Math.random() * 1.2 }, scene);
            mesh.material = metalMat;
        } else {
            // A lumpy rock (a "polyhedron" is a many-sided shape)
            mesh = BABYLON.MeshBuilder.CreatePolyhedron("rock" + i, { type: i % 4, size: 0.2 + Math.random() * 0.8 }, scene);
            mesh.scaling.set(1, 0.6 + Math.random() * 0.6, 0.8 + Math.random() * 0.5);
            mesh.material = rockMat;
        }
        pieces.push({
            mesh: mesh,
            fallFactor: 0.55 + Math.random() * 0.3, // falls a bit slower than the astronaut, so it drifts past
            spin: new BABYLON.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).scale(1.2)
        });
    }
    return pieces;
}

// Puts a piece of debris somewhere around the astronaut's path (never right on it)
function placeDebris(piece, aroundZ, aheadOnly) {
    const angle = Math.random() * Math.PI * 2;
    const radius = 5 + Math.random() * 25;
    piece.mesh.position.x = Math.cos(angle) * radius;
    piece.mesh.position.y = Math.sin(angle) * radius;
    piece.mesh.position.z = aheadOnly ? aroundZ + 60 + Math.random() * 30 : aroundZ - 30 + Math.random() * 110;
}

// HUD text
function makeText(name, text, size, colour) {
    const textBlock = new BABYLON.GUI.TextBlock(name, text);
    textBlock.color = colour;
    textBlock.fontSize = size;
    textBlock.fontFamily = hudFont;
    textBlock.resizeToFit = true;
    return textBlock;
}

// A HUD button that lights up on hover, squashes when pressed, and beeps when clicked
function makeButton(name, label, width, onClick) {
    const button = BABYLON.GUI.Button.CreateSimpleButton(name, label);
    button.width = width;
    button.height = "40px";
    button.color = hudColour;
    button.background = panelColour;
    button.cornerRadius = 4;
    button.thickness = 1;
    button.paddingLeft = "5px";
    button.paddingRight = "5px";
    button.textBlock.fontFamily = hudFont;
    button.textBlock.fontSize = 14;
    button.onPointerEnterObservable.add(() => {
        button.background = hoverColour;
        beep(1800, 0.03, "sine", 0.04);
    });
    button.onPointerOutObservable.add(() => { button.background = panelColour; });
    button.onPointerDownObservable.add(() => { button.scaleX = 0.95; button.scaleY = 0.95; });
    button.onPointerUpObservable.add(() => { button.scaleX = 1; button.scaleY = 1; });
    button.onPointerClickObservable.add(() => {
        beep(880, 0.08, "square", 0.08);
        onClick(button);
    });
    return button;
}

// A full-screen colour that fades in or out, used for the white-out and fade-to-black between scenes.
function createFader(ui) {
    const rect = new BABYLON.GUI.Rectangle("fader");
    rect.thickness = 0;
    rect.background = "#ffffff";
    rect.alpha = 0;
    rect.isPointerBlocker = false;

    // the fader covers the whole screen, on top of the buttons. Even when it's completely
    // see-through, the GUI still counts it as "the thing that was clicked", so the buttons
    // underneath never hear the click. This makes clicks pass straight through it.
    rect.isHitTestVisible = false;

    ui.addControl(rect);

    let target = 0;
    let speed = 1;
    let whenDone = null;

    return {
        fadeTo(colour, amount, seconds, onDone) {
            rect.background = colour;
            target = amount;
            speed = 1 / Math.max(seconds, 0.01);
            whenDone = onDone || null;
        },
        set(colour, amount) {
            rect.background = colour;
            rect.alpha = amount;
            target = amount;
            whenDone = null;
        },
        update(delta) {
            if (rect.alpha < target) rect.alpha = Math.min(target, rect.alpha + speed * delta);
            if (rect.alpha > target) rect.alpha = Math.max(target, rect.alpha - speed * delta);
            if (rect.alpha === target && whenDone) {
                const callback = whenDone;
                whenDone = null;
                callback();
            }
        }
    };
}

// Turns seconds into a clock reading: minutes:seconds.hundredths
function formatClock(seconds) {
    const minutes = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    const hundredths = Math.floor((seconds % 1) * 100);
    return String(minutes).padStart(2, "0") + ":" + String(secs).padStart(2, "0") + "." + String(hundredths).padStart(2, "0");
}


// This create a lensing shader that bends light around TON 618, like a gravitational lens. It is applied to the camera's picture every frame. The shader is written in GLSL, a C-like language for graphics cards.
BABYLON.Effect.ShadersStore["lensingFragmentShader"] = `
    precision highp float;

    varying vec2 vUV;                  // this pixel's position on the screen (0 to 1)
    uniform sampler2D textureSampler;  // the finished picture of the scene
    uniform vec2 centre;               // where TON 618 is on the screen
    uniform float radius;              // how big its edge looks on the screen
    uniform float aspect;              // the screen's width divided by its height
    uniform float strength;            // how strongly light is bent (0 = not at all)

    void main(void) {
        // How far this pixel is from TON 618 (stretched sideways so the circle stays round)
        vec2 offset = vUV - centre;
        offset.x *= aspect;
        float dist = length(offset);

        // Inside the black hole's shadow, or lensing switched off: leave the pixel alone
        if (dist < radius || strength <= 0.0) {
            gl_FragColor = texture2D(textureSampler, vUV);
            return;
        }

        // Light passing close to TON 618 gets bent towards it. So this pixel actually shows
        // something a little closer to the centre. The bend is strongest at the edge and
        // fades the further away you look (divided by the distance), like gravity.
        float bentDist = max(dist - strength * radius * radius / dist, 0.0);
        vec2 bentOffset = offset / dist * bentDist;
        bentOffset.x /= aspect;

        gl_FragColor = texture2D(textureSampler, centre + bentOffset);
    }
`;

// This is the fall scene (Scene A), seen in third person. The astronaut drifts towards TON 618, over the
// shuttle and through the debris. The HUD shows the mission clock and distance. The scene switches to the
// Door scene (Scene B) when the event horizon is crossed.
function createFallScene(onCross) {

    const scene = new BABYLON.Scene(engine);
    scene.clearColor = new BABYLON.Color4(0, 0, 0, 1);

    // Settings for this scene
    const startPosition = new BABYLON.Vector3(0, 0, 0);
    const startDistance = BABYLON.Vector3.Distance(startPosition, tonPosition) - horizon;
    const shuttleStart = new BABYLON.Vector3(0, -8, 14); // ahead and below: we fly over it as we fall
    const debrisCount = 60;

    // Lights, the same as Scene 2:
    // A very faint, cold blue light everywhere, so shadows are never fully black
    const ambient = new BABYLON.HemisphericLight("ambient", new BABYLON.Vector3(0, 1, 0), scene);
    ambient.intensity = 0.15;
    ambient.diffuse = new BABYLON.Color3(0.5, 0.6, 1);
    ambient.groundColor = new BABYLON.Color3(0.05, 0.05, 0.1);
    ambient.specular = new BABYLON.Color3(0, 0, 0);

    // The main light: warm orange, shining from TON 618's direction towards us
    const diskLight = new BABYLON.DirectionalLight("diskLight", new BABYLON.Vector3(0, -0.25, -1), scene);
    diskLight.diffuse = new BABYLON.Color3(1, 0.55, 0.2);
    diskLight.intensity = 1.4;

    // A weaker, cold blue "starlight" from the other side
    const starLight = new BABYLON.DirectionalLight("starLight", new BABYLON.Vector3(0.6, -0.6, 1), scene);
    starLight.diffuse = new BABYLON.Color3(0.4, 0.5, 0.9);
    starLight.intensity = 0.5;

    // The astronaut (from Scene 2), and the third-person camera that follows him
    const astronaut = buildAstronaut("fall", scene);
    const player = astronaut.root;
    player.position = startPosition.clone();
    player.rotation.x = 0.3;
    const camera = createFollowCamera("fallCamera", scene);
    const cameraTarget = startPosition.clone(); // the spot the camera looks at, which trails the astronaut slightly

    // The shuttle (from Scene 2), and the debris field
    const shuttle = buildShuttle(scene);
    shuttle.position = shuttleStart.clone();
    shuttle.rotation = new BABYLON.Vector3(0, 0.2, 0.15);

    const debris = createDebrisField(scene, debrisCount);
    debris.forEach(piece => placeDebris(piece, startPosition.z, false));

    // L switches the shoulder torch on and off, just like Scene 2
    let torchOn = true;
    scene.onKeyboardObservable.add(info => {
        if (info.type === BABYLON.KeyboardEventTypes.KEYDOWN && info.event.code === "KeyL") {
            torchOn = !torchOn;
            astronaut.setTorch(torchOn);
        }
    });

    // The stars
    const skybox = BABYLON.MeshBuilder.CreateBox("skyBox", { size: 2000 }, scene);
    const skyMat = new BABYLON.StandardMaterial("skyMat", scene);
    skyMat.backFaceCulling = false;
    skyMat.reflectionTexture = new BABYLON.EquiRectangularCubeTexture(drawStarfield(), scene, 1024);
    skyMat.reflectionTexture.coordinatesMode = BABYLON.Texture.SKYBOX_MODE;
    skyMat.diffuseColor = new BABYLON.Color3(0, 0, 0);
    skyMat.specularColor = new BABYLON.Color3(0, 0, 0);
    skyMat.disableLighting = true;
    skybox.material = skyMat;
    skybox.infiniteDistance = true;


    // TON 618 (the Gargantua-inspired look from Scenes 2 to 4)
    const tonTilt = new BABYLON.TransformNode("tonTilt", scene);
    tonTilt.position = tonPosition.clone();
    tonTilt.rotation.x = 0.08;

    const blackHoleMat = new BABYLON.StandardMaterial("blackHoleMat", scene);
    blackHoleMat.diffuseColor = new BABYLON.Color3(0, 0, 0);
    blackHoleMat.specularColor = new BABYLON.Color3(0, 0, 0);
    blackHoleMat.emissiveColor = new BABYLON.Color3(0.012, 0.018, 0.045);
    const blackHole = BABYLON.MeshBuilder.CreateSphere("blackHole", { diameter: tonSize, segments: 48 }, scene);
    blackHole.position = tonPosition.clone();
    blackHole.material = blackHoleMat;

    // Paints the disk: white-hot near the black hole, cooling to gold then orange
    const diskWorldSize = tonSize * 4;
    function drawDiskTexture() {
        const S = 1024;
        const centre = S / 2;
        const inner = horizon * (S / diskWorldSize);
        const outer = centre;
        const texture = new BABYLON.DynamicTexture("diskTexture", { width: S, height: S }, scene, true);
        const paint = texture.getContext();
        paint.clearRect(0, 0, S, S);
        const glow = paint.createRadialGradient(centre, centre, inner, centre, centre, outer);
        glow.addColorStop(0, "rgba(255, 255, 255, 0)");
        glow.addColorStop(0.02, "rgba(255, 255, 255, 1)");
        glow.addColorStop(0.15, "rgba(255, 246, 225, 1)");
        glow.addColorStop(0.35, "rgba(255, 205, 120, 0.9)");
        glow.addColorStop(0.6, "rgba(235, 140, 60, 0.55)");
        glow.addColorStop(0.85, "rgba(170, 85, 35, 0.2)");
        glow.addColorStop(1, "rgba(0, 0, 0, 0)");
        paint.fillStyle = glow;
        paint.fillRect(0, 0, S, S);
        for (let i = 0; i < 350; i++) {
            const radius = inner + 6 + Math.random() * (outer - inner - 20);
            const start = Math.random() * Math.PI * 2;
            const fade = 1 - (radius - inner) / (outer - inner);
            paint.strokeStyle = `rgba(255, 240, 215, ${(0.15 + Math.random() * 0.5) * fade})`;
            paint.lineWidth = 1 + Math.random() * 2;
            paint.beginPath();
            paint.arc(centre, centre, radius, start, start + 0.2 + Math.random() * 0.8);
            paint.stroke();
        }
        texture.hasAlpha = true;
        texture.update();
        return texture;
    }

    const disk = BABYLON.MeshBuilder.CreateGround("disk", { width: diskWorldSize, height: diskWorldSize }, scene);
    disk.parent = tonTilt;
    disk.material = glowingMaterial("diskMat", drawDiskTexture(), scene);
    disk.material.emissiveTexture.level = 1.3; // a little brighter than 1, so the bloom catches it
    disk.alphaIndex = 2;

    // Paints the ring: a thick, soft, white-hot band hugging the black hole
    const ringWorldSize = tonSize * 1.8;
    function drawRingTexture() {
        const S = 1024;
        const centre = S / 2;
        const inner = horizon * (S / ringWorldSize) * 0.97;
        const outer = centre * 0.98;
        const texture = new BABYLON.DynamicTexture("ringTexture", { width: S, height: S }, scene, true);
        const paint = texture.getContext();
        paint.clearRect(0, 0, S, S);
        const glow = paint.createRadialGradient(centre, centre, inner, centre, centre, outer);
        glow.addColorStop(0, "rgba(255, 255, 255, 0)");
        glow.addColorStop(0.04, "rgba(255, 255, 255, 1)");
        glow.addColorStop(0.3, "rgba(255, 250, 240, 0.95)");
        glow.addColorStop(0.55, "rgba(255, 238, 215, 0.55)");
        glow.addColorStop(0.8, "rgba(210, 205, 240, 0.15)");
        glow.addColorStop(1, "rgba(0, 0, 0, 0)");
        paint.fillStyle = glow;
        paint.fillRect(0, 0, S, S);
        texture.hasAlpha = true;
        texture.update();
        return texture;
    }

    const lensingHolder = new BABYLON.TransformNode("lensingHolder", scene);
    lensingHolder.position = tonPosition.clone();
    lensingHolder.billboardMode = BABYLON.TransformNode.BILLBOARDMODE_ALL;
    const lensingSpinner = new BABYLON.TransformNode("lensingSpinner", scene);
    lensingSpinner.parent = lensingHolder;
    const lensingRing = BABYLON.MeshBuilder.CreatePlane("lensingRing", { size: ringWorldSize }, scene);
    lensingRing.parent = lensingSpinner;
    lensingRing.material = glowingMaterial("lensingMat", drawRingTexture(), scene);
    lensingRing.material.emissiveTexture.level = 1.5;
    lensingRing.alphaIndex = 1;


    // Babylon's "default rendering pipeline" adds film-like effects to the camera.
    const pipeline = new BABYLON.DefaultRenderingPipeline("fallPipeline", true, scene, [camera]);

    // Bloom: the brightest parts of the picture glow and bleed light into their surroundings
    pipeline.bloomEnabled = true;
    pipeline.bloomThreshold = 0.8; // how bright something must be before it glows (high, so the white suit doesn't glow)
    pipeline.bloomWeight = 0.7;    // how strong the glow is
    pipeline.bloomKernel = 64;     // how far the glow spreads
    pipeline.bloomScale = 0.5;

    // Film grain: a faint, moving speckle, like old footage
    pipeline.grainEnabled = true;
    pipeline.grain.intensity = 6;
    pipeline.grain.animated = true;

    // Chromatic aberration: colours split apart at the edges. Starts at zero and grows near the horizon.
    pipeline.chromaticAberrationEnabled = true;
    pipeline.chromaticAberration.aberrationAmount = 0;

    // The lensing shader, applied to the camera's picture every frame
    const lensing = new BABYLON.PostProcess("lensing", "lensing", ["centre", "radius", "aspect", "strength"], null, 1.0, camera);
    const lensCentre = new BABYLON.Vector2(0.5, 0.5);
    let lensRadius = 0;
    let lensStrength = 0.8;
    lensing.onApply = effect => {
        effect.setFloat2("centre", lensCentre.x, lensCentre.y);
        effect.setFloat("radius", lensRadius);
        effect.setFloat("aspect", engine.getAspectRatio(camera));
        effect.setFloat("strength", lensStrength);
    };

    // Works out where TON 618 is on the screen and how big it looks, for the lensing shader
    function updateLensing() {
        const width = engine.getRenderWidth();
        const height = engine.getRenderHeight();

        // If TON 618 is behind us, switch the lensing off
        const towardsTON = tonPosition.subtract(camera.globalPosition);
        const lookingDirection = camera.getDirection(BABYLON.Axis.Z);
        if (BABYLON.Vector3.Dot(towardsTON, lookingDirection) <= 0) {
            lensStrength = 0;
            return;
        }

        // Turn TON 618's 3D position into a 2D spot on the screen
        const onScreen = BABYLON.Vector3.Project(tonPosition, BABYLON.Matrix.IdentityReadOnly, scene.getTransformMatrix(), camera.viewport.toGlobal(width, height));
        lensCentre.set(onScreen.x / width, 1 - onScreen.y / height);

        // How big its edge looks: its real size divided by distance, compared with how much the camera can see
        const distance = towardsTON.length();
        lensRadius = (horizon / distance) / (2 * Math.tan(camera.fov / 2));
        lensStrength = 0.8;
    }

    const ui = BABYLON.GUI.AdvancedDynamicTexture.CreateFullscreenUI("fallHUD", true, scene);
    const LEFT = BABYLON.GUI.Control.HORIZONTAL_ALIGNMENT_LEFT;
    const RIGHT = BABYLON.GUI.Control.HORIZONTAL_ALIGNMENT_RIGHT;
    const TOP = BABYLON.GUI.Control.VERTICAL_ALIGNMENT_TOP;
    const BOTTOM = BABYLON.GUI.Control.VERTICAL_ALIGNMENT_BOTTOM;

    // Redshift: a red layer that grows stronger near the horizon, as light is stretched to longer, redder waves
    const redshift = new BABYLON.GUI.Rectangle("redshift");
    redshift.thickness = 0;
    redshift.background = "rgb(255, 40, 20)";
    redshift.alpha = 0;
    redshift.isPointerBlocker = false;
    redshift.isHitTestVisible = false; // FIX: clicks pass straight through it
    ui.addControl(redshift);

    const hud = new BABYLON.GUI.Rectangle("hud");
    hud.thickness = 0;
    hud.isPointerBlocker = false;
    hud.isVisible = false;
    ui.addControl(hud);

    // Top left: the mission clock and how fast time is passing
    const clockPanel = new BABYLON.GUI.StackPanel("clockPanel");
    clockPanel.width = "280px";
    clockPanel.horizontalAlignment = LEFT;
    clockPanel.verticalAlignment = TOP;
    clockPanel.left = "30px";
    clockPanel.top = "30px";
    hud.addControl(clockPanel);

    const clockTitle = makeText("clockTitle", "MISSION CLOCK", 13, hudColour);
    clockTitle.horizontalAlignment = LEFT;
    clockPanel.addControl(clockTitle);

    const clockText = makeText("clockText", "00:00.00", 26, "#ffffff");
    clockText.horizontalAlignment = LEFT;
    clockPanel.addControl(clockText);

    const timeRateText = makeText("timeRateText", "TIME RATE 100%", 14, hudColour);
    timeRateText.horizontalAlignment = LEFT;
    clockPanel.addControl(timeRateText);

    // Top right: distance to the event horizon
    const distancePanel = new BABYLON.GUI.StackPanel("distancePanel");
    distancePanel.width = "320px";
    distancePanel.horizontalAlignment = RIGHT;
    distancePanel.verticalAlignment = TOP;
    distancePanel.left = "-30px";
    distancePanel.top = "30px";
    hud.addControl(distancePanel);

    const distanceTitle = makeText("distanceTitle", "DISTANCE TO EVENT HORIZON", 13, hudColour);
    distanceTitle.horizontalAlignment = RIGHT;
    distancePanel.addControl(distanceTitle);

    const distanceText = makeText("distanceText", "", 26, "#ffffff");
    distanceText.horizontalAlignment = RIGHT;
    distancePanel.addControl(distanceText);

    // Top centre: the status line
    const statusText = makeText("statusText", "", 15, hudColour);
    statusText.verticalAlignment = TOP;
    statusText.top = "34px";
    hud.addControl(statusText);

    let statusTimer = 0;
    function setStatus(text, colour = hudColour) {
        statusText.text = text;
        statusText.color = colour;
        statusTimer = 4;
    }

    // Comms box, where messages type out
    const commsBox = new BABYLON.GUI.Rectangle("commsBox");
    commsBox.width = "460px";
    commsBox.height = "90px";
    commsBox.verticalAlignment = BOTTOM;
    commsBox.top = "-90px";
    commsBox.background = panelColour;
    commsBox.color = hudColour;
    commsBox.thickness = 1;
    commsBox.cornerRadius = 4;
    commsBox.isVisible = false;
    hud.addControl(commsBox);

    const commsText = new BABYLON.GUI.TextBlock("commsText", "");
    commsText.color = "#ffffff";
    commsText.fontFamily = hudFont;
    commsText.fontSize = 14;
    commsText.textWrapping = true;
    commsText.textHorizontalAlignment = LEFT;
    commsText.textVerticalAlignment = TOP;
    commsText.paddingLeft = "12px";
    commsText.paddingRight = "12px";
    commsText.paddingTop = "10px";
    commsBox.addControl(commsText);

    // The button bar
    const buttonBar = new BABYLON.GUI.StackPanel("buttonBar");
    buttonBar.isVertical = false;
    buttonBar.height = "40px";
    buttonBar.verticalAlignment = BOTTOM;
    buttonBar.top = "-30px";
    hud.addControl(buttonBar);

    // COMMS: Mission Control watching you freeze, from far away
    const messages = [
        "MISSION CONTROL: ...your clock is running slow. We're seeing seconds stretch into minutes...",
        "MISSION CONTROL: ...from here, you look frozen. Your image is fading into red...",
        "MISSION CONTROL: ...we'll keep watching. To us, you'll never quite reach it."
    ];

    // The comms button: when pressed, it types out the next message in the list
    let messageIndex = 0;
    // commsBusy: a message is currently typing out, so don't start another one
    let commsBusy = false;
    // commsTarget: the full text of the message we're typing out
    let commsTarget = "";
    // commsShown: how many characters of the message have been typed out so far
    let commsShown = 0;
    let commsLastShown = 0;
    let commsHideTimer = 0;

    buttonBar.addControl(makeButton("commsButton", "COMMS", "150px", () => {
        if (commsBusy || crossing) return;
        commsBusy = true;
        commsTarget = messages[messageIndex % messages.length];
        messageIndex++;
        commsShown = 0;
        commsLastShown = 0;
        commsHideTimer = 0;
        commsText.text = "";
        commsBox.isVisible = true;
        noiseBurst(1.2, "bandpass", 1500, 0.25, true);
        setStatus("INCOMING TRANSMISSION");
    }));

    // CROSS THE HORIZON: switches scenes from the GUI
    buttonBar.addControl(makeButton("crossButton", "CROSS THE HORIZON", "210px", () => {
        beginCrossing();
    }));

    // The fader, for the white-out and fade from black
    const fader = createFader(ui);

    // The start screen
    const startScreen = new BABYLON.GUI.Rectangle("startScreen");
    startScreen.background = "rgba(0, 0, 0, 0.85)";
    startScreen.thickness = 0;
    ui.addControl(startScreen);

    // The title and start button
    const startStack = new BABYLON.GUI.StackPanel("startStack");
    startScreen.addControl(startStack);
    startStack.addControl(makeText("startTitle", "FINAL APPROACH", 24, hudColour));

    // The start hint: sound must be on to begin, so we tell the player to turn it on
    const startHint = makeText("startHint", "Sound on. Drag to orbit, scroll to zoom, L for the torch.", 14, "#aab4c0");
    startHint.paddingTop = "8px";
    startHint.paddingBottom = "18px";
    startStack.addControl(startHint);

    // The start button: when pressed, the suit comes online and the fall begins
    // The button is disabled until the player has clicked to start audio, because browsers block sound until the user interacts with the page.
    let suitOn = false;
    startStack.addControl(makeButton("powerButton", "BEGIN THE FALL", "200px", () => {
        startAudio();
        startScreen.isVisible = false;
        hud.isVisible = true;
        suitOn = true;
        [440, 660, 880].forEach((frequency, i) => {
            setTimeout(() => beep(frequency, 0.15, "sine", 0.12), i * 150);
        });
        setStatus("SUIT ONLINE");
    }));


    let crossing = false;

    // Starts the crossing: the clock freezes, the sound dies, and the view whites out
    function beginCrossing() {
        if (crossing) return;
        crossing = true;
        commsBox.isVisible = false;
        commsBusy = false;
        setStatus("SIGNAL LOST", warnColour);
        noiseBurst(1.5, "bandpass", 1500, 0.3, true);
        fadeMasterVolume(0, 2);

        // Once the screen is fully white, hand over to Scene B
        fader.fadeTo("#ffffff", 1, 2, () => onCross());
    }

    let time = 0;
    let missionTime = 0;
    let breathTimer = 0;

    scene.onBeforeRenderObservable.add(() => {
        const delta = Math.min(engine.getDeltaTime() / 1000, 0.05);
        time += delta;

        fader.update(delta);

        // TON 618 turns slowly, and the lensing follows it across the screen
        disk.rotation.y += 0.05 * delta;
        lensingSpinner.rotation.z += 0.05 * delta;
        updateLensing();

        // The camera follows the astronaut, trailing slightly behind for a smooth feel
        BABYLON.Vector3.LerpToRef(cameraTarget, player.position, 0.15, cameraTarget);
        camera.setTarget(cameraTarget, false, false, true);

        // The debris tumbles, and the shuttle sways gently (as in Scene 2)
        debris.forEach(piece => piece.mesh.rotation.addInPlace(piece.spin.scale(delta)));
        shuttle.rotation.y = 0.2 + Math.sin(time * 0.1) * 0.1;

        if (!suitOn) {
            poseAstronaut(astronaut, time, 0); // floating gently while we wait
            return;
        }

        // How close we are: 0 at the start, 1 at the event horizon
        const distance = BABYLON.Vector3.Distance(player.position, tonPosition) - horizon;
        const closeness = BABYLON.Scalar.Clamp(1 - distance / startDistance, 0, 1);

        // Gravity gets stronger as we get closer, so we fall faster and faster
        const fallSpeed = 2 + 10 * closeness * closeness;
        player.position.z += fallSpeed * delta;

        // The shuttle and the debris fall too, but more slowly, so we leave them behind
        shuttle.position.z += fallSpeed * 0.6 * delta;
        debris.forEach(piece => {
            piece.mesh.position.z += fallSpeed * piece.fallFactor * delta;
            // Once a piece is far behind us, recycle it: move it back out ahead
            if (piece.mesh.position.z < player.position.z - 40) {
                placeDebris(piece, player.position.z, true);
            }
        });

        // Gravity tips the astronaut over head-first, and he starts to panic
        player.rotation.x = 0.3 + 0.9 * closeness;
        player.rotation.z = Math.sin(time * 0.3) * 0.1;
        poseAstronaut(astronaut, time, closeness * closeness);

        // SPAGHETTIFICATION. Right at the end, gravity pulls harder on his head than his feet,
        // stretching him long and thin towards the black hole.
        const stretch = Math.pow(closeness, 4);
        player.scaling.set(1 - 0.35 * stretch, 1 + 1.5 * stretch, 1 - 0.35 * stretch);

        // TIME DILATION: the closer we get, the slower our clock runs compared with the outside universe.
        // At the horizon it almost stops. (During the crossing it stops completely.)
        const timeRate = crossing ? 0 : 1 - 0.95 * closeness * closeness;
        missionTime += delta * timeRate;
        clockText.text = formatClock(missionTime);
        timeRateText.text = "TIME RATE " + Math.round(timeRate * 100) + "%";
        timeRateText.color = timeRate < 0.5 ? warnColour : hudColour;

        distanceText.text = Math.max(0, Math.round(distance * kmPerUnit)).toLocaleString() + " km";

        // The world reacts: redder light, colours splitting apart, a deeper hum
        redshift.alpha = closeness * closeness * 0.25;
        pipeline.chromaticAberration.aberrationAmount = closeness * closeness * 60;
        setHumPitch(55 * (0.5 + 0.5 * timeRate));

        // Breathing slows and stretches out, as time stretches
        breathTimer += delta;
        const slowness = Math.max(timeRate, 0.35);
        if (breathTimer >= 4.5 / slowness && !crossing) {
            breath(0.06, 2.8 / slowness);
            breathTimer = 0;
        }

        // The status line clears itself
        if (statusTimer > 0) {
            statusTimer -= delta;
            if (statusTimer <= 0 && !crossing) statusText.text = "";
        }

        // Comms: type out letter by letter, with little "voice" blips
        if (commsBusy) {
            commsShown += 30 * delta;
            const shown = Math.min(commsTarget.length, Math.floor(commsShown));
            if (shown > commsLastShown && shown % 3 === 0) {
                beep(300 + Math.random() * 200, 0.04, "square", 0.03);
            }
            commsLastShown = shown;
            commsText.text = commsTarget.slice(0, shown);
            if (shown >= commsTarget.length) {
                commsHideTimer += delta;
                if (commsHideTimer > 5) {
                    commsBox.isVisible = false;
                    commsBusy = false;
                }
            }
        }

        // THE EVENT: reaching the event horizon starts the crossing automatically
        if (distance < 3) {
            beginCrossing();
        }
    });


    // Puts Scene A back to the start of the fall (used when returning from Scene B)
    function reset() {
        player.position.copyFrom(startPosition);
        player.rotation.set(0.3, 0, 0);
        player.scaling.setAll(1);
        cameraTarget.copyFrom(startPosition);
        camera.alpha = -Math.PI / 2;
        camera.beta = 1.35;
        camera.radius = 12;
        shuttle.position.copyFrom(shuttleStart);
        debris.forEach(piece => placeDebris(piece, startPosition.z, false));
        redshift.alpha = 0;
        pipeline.chromaticAberration.aberrationAmount = 0;
        missionTime = 0;
        crossing = false;
        statusText.text = "";
        commsBox.isVisible = false;
        commsBusy = false;
    }

    // Called when Scene A becomes the active scene again: fade in from black, sound back on
    function enter() {
        reset();
        fader.set("#000000", 1);
        fader.fadeTo("#000000", 0, 1.5);
        fadeMasterVolume(0.6, 1.5);
        setHumVolume(0.12);
        setStatus("TELEMETRY RESTORED");
    }

    return { scene, camera, enter };
}


// This creates the Door scene (Scene B): the other side of the event horizon. Total darkness,
// except for a black door ahead with light leaking around its edges. The player has 30 seconds
// to fly around with the jetpack, then gravity returns and drags them to the door. It swings
// open, the light floods out, and the story ends.
function createDoorScene(onReturn) {

    const scene = new BABYLON.Scene(engine);
    scene.clearColor = new BABYLON.Color4(0, 0, 0, 1); // pure black: nothing at all

    // SETTINGS (change these to tune the scene)
    const doorDistance = 40;   
    const doorWidth = 6;
    const doorHeight = 12;
    const glowWidth = 16;     
    const glowHeight = 22;     
    const freeTime = 30;       
    const thrustPower = 4;     
    const maxSpeed = 6;        
    const pullStrength = 2.5;  
    const maxPullSpeed = 9;    
    const driftSpeed = 1.5;    
    const openDistance = 14;   
    const openTime = 3;        
    const openAngle = 1.9;     
    const breathVolume = 0.12; 

    const doorPoint = new BABYLON.Vector3(0, 0, doorDistance);

    // Lights. Almost nothing, just the warm light spilling from behind the door,
    // so the astronaut is a dark shape, edged in gold.
    const ambient = new BABYLON.HemisphericLight("doorAmbient", new BABYLON.Vector3(0, 1, 0), scene);
    ambient.intensity = 0.06;

    const doorLight = new BABYLON.PointLight("doorLight", new BABYLON.Vector3(0, 0, doorDistance - 1), scene);
    doorLight.diffuse = new BABYLON.Color3(1, 0.85, 0.65);
    doorLight.intensity = 0.6;
    doorLight.range = 120;

    // The astronaut (from Scene 2), and the third-person camera that follows him
    const astronaut = buildAstronaut("door", scene);
    const player = astronaut.root;
    const camera = createFollowCamera("doorCamera", scene);
    const cameraTarget = BABYLON.Vector3.Zero();
    const velocity = BABYLON.Vector3.Zero(); // how fast, and which way, the astronaut is moving
    let torchOn = true;

    // Paints the light behind the door: a white doorway shape with a soft golden glow around it.
    // The black door sits in front and hides the white middle, so at first only the edges glow.
    function drawDoorGlow() {
        const W = 512;
        const H = 704; // same shape as glowWidth : glowHeight
        const texture = new BABYLON.DynamicTexture("doorGlowTexture", { width: W, height: H }, scene, true);
        const paint = texture.getContext();
        paint.clearRect(0, 0, W, H);

        // The doorway's size and position on the painting
        const doorW = W * (doorWidth / glowWidth);
        const doorH = H * (doorHeight / glowHeight);
        const x = (W - doorW) / 2;
        const y = (H - doorH) / 2;

        // Draw the white doorway three times with different blurs, which builds up a soft glow
        paint.fillStyle = "#ffffff";
        paint.shadowColor = "rgba(255, 215, 160, 1)";
        [120, 60, 25].forEach(blur => {
            paint.shadowBlur = blur;
            paint.fillRect(x, y, doorW, doorH);
        });

        texture.hasAlpha = true;
        texture.update();
        return texture;
    }

    const glow = BABYLON.MeshBuilder.CreatePlane("doorGlow", { width: glowWidth, height: glowHeight }, scene);
    glow.position.z = doorDistance + 0.3; // just behind the door
    const glowMat = glowingMaterial("doorGlowMat", drawDoorGlow(), scene);
    glowMat.emissiveTexture.level = 1.4; // brighter than 1, so the bloom catches it
    glow.material = glowMat;

    // The door: a plain black slab. It hangs from a hinge on its left edge, so it swings like a real door.
    const hinge = new BABYLON.TransformNode("hinge", scene);
    hinge.position = new BABYLON.Vector3(-doorWidth / 2, 0, doorDistance);

    const doorMat = new BABYLON.StandardMaterial("doorMat", scene);
    doorMat.diffuseColor = new BABYLON.Color3(0, 0, 0);
    doorMat.specularColor = new BABYLON.Color3(0, 0, 0);
    doorMat.disableLighting = true; // pure black, a silhouette against the light

    const door = BABYLON.MeshBuilder.CreateBox("door", { width: doorWidth, height: doorHeight, depth: 0.3 }, scene);
    door.parent = hinge;
    door.position.x = doorWidth / 2; // move the door so its left edge sits on the hinge
    door.material = doorMat;

    // Bloom, so the light around the door glows and bleeds into the dark
    const pipeline = new BABYLON.DefaultRenderingPipeline("doorPipeline", true, scene, [camera]);
    pipeline.bloomEnabled = true;
    pipeline.bloomThreshold = 0.5;
    pipeline.bloomWeight = 1;
    pipeline.bloomKernel = 128;
    pipeline.grainEnabled = true;
    pipeline.grain.intensity = 8;
    pipeline.grain.animated = true;


    // THE KEYBOARD 
    // Remembers which keys are held down (for the jetpack), and toggles the torch on L.
    // This only listens while this scene is active.
    const keys = {};
    scene.onKeyboardObservable.add(info => {
        const pressed = info.type === BABYLON.KeyboardEventTypes.KEYDOWN;
        keys[info.event.code] = pressed;
        if (pressed && info.event.code === "KeyL") {
            torchOn = !torchOn;
            astronaut.setTorch(torchOn);
        }
    });


    // THE HUD 
    const ui = BABYLON.GUI.AdvancedDynamicTexture.CreateFullscreenUI("doorHUD", true, scene);
    const LEFT = BABYLON.GUI.Control.HORIZONTAL_ALIGNMENT_LEFT;
    const TOP = BABYLON.GUI.Control.VERTICAL_ALIGNMENT_TOP;
    const BOTTOM = BABYLON.GUI.Control.VERTICAL_ALIGNMENT_BOTTOM;

    // The suit has nothing left to measure out here
    const statusText = makeText("doorStatus", "NO SIGNAL  ·  NO STARS  ·  NO TIME", 14, hudColour);
    statusText.verticalAlignment = TOP;
    statusText.top = "40px";
    statusText.isHitTestVisible = false;
    ui.addControl(statusText);

    // The countdown until gravity returns
    const countdownPanel = new BABYLON.GUI.StackPanel("countdownPanel");
    countdownPanel.verticalAlignment = TOP;
    countdownPanel.top = "72px";
    countdownPanel.isHitTestVisible = false;
    ui.addControl(countdownPanel);
    countdownPanel.addControl(makeText("countdownTitle", "GRAVITY RETURNS IN", 13, hudColour));
    const countdownText = makeText("countdownText", "30", 34, "#ffffff");
    countdownPanel.addControl(countdownText);

    // A reminder of the controls, bottom left
    const controlsHint = makeText("controlsHint", "W/S UP·DOWN   A/D LEFT·RIGHT   SPACE/SHIFT FORWARD·BACK   L TORCH", 12, "#aab4c0");
    controlsHint.horizontalAlignment = LEFT;
    controlsHint.verticalAlignment = BOTTOM;
    controlsHint.left = "30px";
    controlsHint.top = "-90px";
    controlsHint.isHitTestVisible = false;
    ui.addControl(controlsHint);

    // opens it from the GUI, without waiting
    const openButton = makeButton("openButton", "OPEN THE DOOR", "200px", () => {
        openDoor();
    });
    openButton.verticalAlignment = BOTTOM;
    openButton.top = "-30px";
    ui.addControl(openButton);

    // black, with the closing lines that fade in one by one
    const endScreen = new BABYLON.GUI.Rectangle("endScreen");
    endScreen.background = "#000000";
    endScreen.thickness = 0;
    endScreen.isVisible = false;
    ui.addControl(endScreen);

    const endStack = new BABYLON.GUI.StackPanel("endStack");
    endScreen.addControl(endStack);

    const endLines = [
        makeText("endTitle", "THE END", 34, "#ffffff"),
        makeText("endLine1", "No one knows what lies beyond a black hole.", 17, "#c8d2e0"),
        makeText("endLine2", "Does time become a place?", 17, "#c8d2e0"),
        makeText("endLine3", "Do we see in five dimensions?", 17, "#c8d2e0")
    ];
    endLines.forEach((line, i) => {
        line.paddingTop = i === 0 ? "0px" : "16px";
        if (i === 0) line.paddingBottom = "14px";
        line.alpha = 0; // hidden until it's their turn
        endStack.addControl(line);
    });

    // switches back to Scene A from the GUI
    let leaving = false;
    const fallAgainButton = makeButton("fallAgainButton", "FALL AGAIN", "200px", () => {
        if (leaving) return;
        leaving = true;
        fader.fadeTo("#000000", 1, 1.2, () => onReturn());
    });
    fallAgainButton.paddingTop = "36px";
    fallAgainButton.height = "76px";
    fallAgainButton.isVisible = false;
    endStack.addControl(fallAgainButton);

    // The fader goes last, so it sits on top of everything (it lets clicks through)
    const fader = createFader(ui);


    // WHAT HAPPENS, IN ORDER
    // "free"     → 30 seconds to fly around
    // "pulled"   → gravity returns and drags you to the door
    // "opening"  → the door swings open
    // "flash"    → the white flash
    // "end"      → THE END screen
    let state = "free";
    let freeTimer = freeTime;
    let lastWholeSecond = freeTime;
    let pullSpeed = 0;
    let pullStartDistance = doorDistance;
    let openTimer = 0;
    let endTimer = 0;
    let linesShown = 0;
    let breathTimer = 0;
    let thrustSoundTimer = 0;

    // Time's up. Gravity grabs you, and the jetpack is useless.
    function startPull() {
        state = "pulled";
        pullSpeed = 0;
        pullStartDistance = BABYLON.Vector3.Distance(player.position, doorPoint);
        countdownPanel.isVisible = false;
        controlsHint.isVisible = false;
        statusText.text = "GRAVITY HAS RETURNED";
        statusText.color = warnColour;
        statusText.alpha = 1;
        swell(30, 70, 2.5, 0.25);                       // a deep lurch
        noiseBurst(2.5, "lowpass", 200, 0.35, false);   // and a rumble
        heavyBreath(breathVolume * 1.8, 0.35, 0.5);     // a gasp
        breathTimer = 0;
    }

    // Starts the door opening (called by the button, or by getting close enough)
    function openDoor() {
        if (state !== "free" && state !== "pulled") return;
        state = "opening";
        openTimer = 0;
        openButton.isVisible = false;
        countdownPanel.isVisible = false;
        controlsHint.isVisible = false;
        statusText.text = "";
        swell(40, 120, openTime, 0.25);
        noiseBurst(openTime, "lowpass", 250, 0.3, false);     
        heavyBreath(breathVolume * 1.6, 0.4, 0.6);             
        breathTimer = 0;
    }

    // The flash: the light swallows everything, then THE END appears
    function flash() {
        state = "flash";
        stopVoidDrone();
        heavyBreath(breathVolume * 2, 0.35, 0.3);
        noiseBurst(2.5, "highpass", 2000, 0.35, false); 
        beep(1760, 2.5, "sine", 0.1);                    
        fader.fadeTo("#ffffff", 1, 0.6, () => {
            // The screen is fully white: swap in THE END screen behind the white, then fade the white away
            endScreen.isVisible = true;
            state = "end";
            endTimer = 0;
            linesShown = 0;
            fader.fadeTo("#ffffff", 0, 2.5);
        });
    }

    let time = 0;
    let chimeTimer = 0;

    // The main loop: runs every frame, and updates the astronaut, the HUD, and the scene's state
    // The astronaut can be in one of five states: free, pulled, opening, flash, or end.
    scene.onBeforeRenderObservable.add(() => {
        const delta = Math.min(engine.getDeltaTime() / 1000, 0.05);
        time += delta;
        fader.update(delta);

        // Which way, and how far, to the door
        const toDoor = doorPoint.subtract(player.position);
        const distance = toDoor.length();
        const towardsDoor = toDoor.scale(1 / Math.max(distance, 0.001));

        // fly around with the jetpack
        if (state === "free") {
            freeTimer -= delta;

            // The countdown, with a tick for each of the last five seconds
            const whole = Math.ceil(Math.max(freeTimer, 0));
            countdownText.text = String(whole);
            countdownText.color = whole <= 10 ? warnColour : "#ffffff";
            if (whole !== lastWholeSecond) {
                lastWholeSecond = whole;
                if (whole <= 5 && whole > 0) beep(660, 0.1, "square", 0.06);
            }

            // The jetpack pushes in the direction of the keys, relative to where the camera is looking
            const forward = camera.getDirection(BABYLON.Axis.Z);
            const right = camera.getDirection(BABYLON.Axis.X);
            const thrust = BABYLON.Vector3.Zero();
            if (keys["KeyW"]) thrust.y += 1;
            if (keys["KeyS"]) thrust.y -= 1;
            if (keys["KeyD"]) thrust.addInPlace(right);
            if (keys["KeyA"]) thrust.subtractInPlace(right);
            if (keys["Space"]) thrust.addInPlace(forward);
            if (keys["ShiftLeft"] || keys["ShiftRight"]) thrust.subtractInPlace(forward);

            if (thrust.lengthSquared() > 0) {
                thrust.normalize();
                velocity.addInPlace(thrust.scale(thrustPower * delta));

                // A little hiss of gas while the jetpack fires
                thrustSoundTimer -= delta;
                if (thrustSoundTimer <= 0) {
                    noiseBurst(0.18, "highpass", 3000, 0.04, false);
                    thrustSoundTimer = 0.15;
                }
            }

            // The suit's stabilisers slowly bring you to a stop, and there's a top speed
            velocity.scaleInPlace(1 - 0.5 * delta);
            if (velocity.length() > maxSpeed) velocity.normalize().scaleInPlace(maxSpeed);

            // The astronaut turns to face where the camera is looking, and leans into his thrust
            const facing = Math.atan2(forward.x, forward.z);
            player.rotation.y = BABYLON.Scalar.LerpAngle(player.rotation.y, facing, 3 * delta);
            const lean = (keys["Space"] ? 0.3 : 0) - (keys["ShiftLeft"] || keys["ShiftRight"] ? 0.3 : 0);
            player.rotation.x = BABYLON.Scalar.Lerp(player.rotation.x, lean, 3 * delta);

            poseAstronaut(astronaut, time, 0);

            // The status line pulses faintly, like the suit is struggling
            statusText.alpha = 0.5 + Math.sin(time * 1.5) * 0.3;

            // Every few seconds, a soft, high chime rings out and fades away
            chimeTimer += delta;
            if (chimeTimer > 5 + Math.random() * 3) {
                const notes = [440, 523.25, 659.25, 880];
                beep(notes[Math.floor(Math.random() * notes.length)], 3, "sine", 0.04);
                chimeTimer = 0;
            }

            if (freeTimer <= 0) startPull();
        }

        // dragged towards the door, faster and faster
        else if (state === "pulled") {
            pullSpeed = Math.min(pullSpeed + pullStrength * delta, maxPullSpeed);

            // Steer the astronaut's movement round towards the door
            BABYLON.Vector3.LerpToRef(velocity, towardsDoor.scale(pullSpeed), 2 * delta, velocity);

            // He turns to face the door, tips forwards, and thrashes
            const facing = Math.atan2(towardsDoor.x, towardsDoor.z);
            player.rotation.y = BABYLON.Scalar.LerpAngle(player.rotation.y, facing, 2 * delta);
            player.rotation.x = BABYLON.Scalar.Lerp(player.rotation.x, 0.5, 2 * delta);
            poseAstronaut(astronaut, time, 0.8);
        }

        // Moving (free or pulled), with breathing that gets heavier and faster with fear
        if (state === "free" || state === "pulled") {
            player.position.addInPlace(velocity.scale(delta));

            // "fear": a little during the countdown, then much more while being dragged to the door
            let fear;
            if (state === "free") {
                fear = 0.3 * (1 - freeTimer / freeTime);
            } else {
                fear = 0.4 + 0.6 * BABYLON.Scalar.Clamp(1 - (distance - openDistance) / Math.max(pullStartDistance - openDistance, 1), 0, 1);
            }
            breathTimer += delta;
            const timeBetweenBreaths = 3.6 - 1.8 * fear;   // 3.6 seconds apart, down to 1.8
            if (breathTimer >= timeBetweenBreaths) {
                heavyBreath(breathVolume * (1 + 0.7 * fear), 0.9 - 0.4 * fear, 1.6 - 0.6 * fear);
                breathTimer = 0;
            }

            // THE EVENT: get close enough and the door opens by itself
            if (distance < openDistance) {
                openDoor();
            }
        }

        if (state === "opening") {
            openTimer += delta;
            const progress = Math.min(openTimer / openTime, 1);

            // "Smoothstep": the door starts slowly, speeds up, then slows to a stop, like a heavy door
            const eased = progress * progress * (3 - 2 * progress);
            hinge.rotation.y = openAngle * eased;

            // The light behind gets brighter and brighter as the door opens, and lights up the astronaut
            glowMat.emissiveTexture.level = 1.4 + 2.6 * eased;
            doorLight.intensity = 0.6 + 2.4 * eased;

            // Keep drifting, slower now, towards the light
            player.position.addInPlace(towardsDoor.scale(driftSpeed * 0.5 * delta));
            poseAstronaut(astronaut, time, 0.5);

            // Panting: short, fast, loud breaths while the door swings open
            breathTimer += delta;
            if (breathTimer >= 0.9) {
                heavyBreath(breathVolume * 1.8, 0.3, 0.45);
                breathTimer = 0;
            }

            if (progress >= 1) {
                flash();
            }
        }

        if (state === "flash") {
            player.position.addInPlace(towardsDoor.scale(driftSpeed * delta)); // pulled into the light
        }

        // The camera follows the astronaut, trailing slightly behind
        BABYLON.Vector3.LerpToRef(cameraTarget, player.position, 0.15, cameraTarget);
        camera.setTarget(cameraTarget, false, false, true);

        if (state === "end") {
            endTimer += delta;

            // Each line fades in over 1.5 seconds, 2.5 seconds after the one before
            endLines.forEach((line, i) => {
                const start = 1 + i * 2.5;
                line.alpha = BABYLON.Scalar.Clamp((endTimer - start) / 1.5, 0, 1);

                // A soft chime as each new line appears
                if (endTimer >= start && linesShown <= i) {
                    linesShown = i + 1;
                    beep(i === 0 ? 220 : 440 + i * 110, 3, "sine", 0.05);
                }
            });

            // After the last line, the FALL AGAIN button fades in
            const buttonStart = 1 + endLines.length * 2.5;
            if (endTimer >= buttonStart) {
                fallAgainButton.isVisible = true;
                fallAgainButton.alpha = BABYLON.Scalar.Clamp((endTimer - buttonStart) / 1.5, 0, 1);
            }
        }
    });

    // Called when Scene B becomes the active scene: everything back to the start, fade in from white
    function enter() {
        state = "free";
        leaving = false;
        freeTimer = freeTime;
        lastWholeSecond = freeTime;
        pullSpeed = 0;
        openTimer = 0;
        endTimer = 0;
        linesShown = 0;
        chimeTimer = 0;
        breathTimer = 2; // the first breath comes about a second and a half after arriving
        for (const key in keys) keys[key] = false; // forget any keys that were held

        player.position.set(0, 0, 0);
        player.rotation.set(0, 0, 0);
        velocity.set(0, 0, 0);
        cameraTarget.set(0, 0, 0);
        camera.alpha = -Math.PI / 2;
        camera.beta = 1.35;
        camera.radius = 12;
        hinge.rotation.y = 0;
        glowMat.emissiveTexture.level = 1.4;
        doorLight.intensity = 0.6;

        endScreen.isVisible = false;
        endLines.forEach(line => { line.alpha = 0; });
        fallAgainButton.isVisible = false;
        fallAgainButton.alpha = 0;
        openButton.isVisible = true;
        countdownPanel.isVisible = true;
        countdownText.text = String(freeTime);
        controlsHint.isVisible = true;
        statusText.text = "NO SIGNAL  ·  NO STARS  ·  NO TIME";
        statusText.color = hudColour;

        fader.set("#ffffff", 1);
        fader.fadeTo("#ffffff", 0, 2.5);
        setHumVolume(0);          // the hum is gone: total stillness
        fadeMasterVolume(0.6, 1);
        startVoidDrone();

        canvas.focus(); // so the keyboard works straight away, without clicking first
    }

    return { scene, camera, enter };
}


let activeScene = null;

// Makes one scene the active scene, and quietens the other
function activate(next, previous) {
    if (previous) {
        previous.scene.detachControl();  // stop it listening to the mouse and keyboard
        previous.camera.detachControl();
    }
    next.scene.attachControl();
    next.camera.attachControl(canvas, true);
    activeScene = next.scene;
    next.enter();
}

// Build both scenes. Each is told what to do when it wants to switch to the other.
const fall = createFallScene(() => activate(beyond, fall));
const beyond = createDoorScene(() => activate(fall, beyond));

// Start in Scene A. Scene B waits, quietly, until it's needed.
beyond.scene.detachControl();
fall.camera.attachControl(canvas, true);
activeScene = fall.scene;

// Draw whichever scene is active, around 60 times a second
engine.runRenderLoop(() => {
    activeScene.render();
});

// If the browser window changes size, resize the scene to fit
window.addEventListener("resize", () => {
    engine.resize();
});