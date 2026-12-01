

// Setting up: find the canvas (the drawing area) on the web page
const canvas = document.getElementById("renderCanvas");

// Create the Babylon engine. It draws our scene onto the canvas.
const engine = new BABYLON.Engine(canvas, true);


// Creating scene 4
const createScene = function () {

    // The scene is the "world" that holds everything we create.
    const scene = new BABYLON.Scene(engine);
    scene.clearColor = new BABYLON.Color4(0, 0, 0, 1);


    // The numbers that control how the scene feels. Change these to tune it.
    const tonSize = 80;
    const tonPosition = new BABYLON.Vector3(0, 0, 400);
    const horizon = tonSize / 2;                         
    const startPosition = new BABYLON.Vector3(0, 0, 0);   
    const driftSpeed = 1.2;       
    const oxygenDrain = 0.5;      
    const oxygenBoost = 30;       
    const kmPerUnit = 250;      
    const lookLimit = 0.8;        
    const startDistance = BABYLON.Vector3.Distance(startPosition, tonPosition) - horizon;
    const shuttleStart = new BABYLON.Vector3(14, -3, -4); // NEW: off to the right and a little behind us
    const shuttleDrift = 0.75;                             // NEW: the shuttle falls at 75% of our speed, so we leave it behind

    const head = new BABYLON.TransformNode("head", scene);
    head.position = startPosition.clone();

    // A UniversalCamera is a first-person camera. It starts facing straight ahead, towards TON 618.
    const camera = new BABYLON.UniversalCamera("camera", BABYLON.Vector3.Zero(), scene);
    camera.parent = head;
    camera.minZ = 0.05;     
    camera.fov = 0.9;               
    camera.angularSensibility = 3000; 
    camera.attachControl(canvas, true);

    // Remove the keyboard and scroll-wheel controls: you can look around, but not walk.
    // (The astronaut has no say in where they go; TON 618 decides that.)
    camera.inputs.removeByType("FreeCameraKeyboardMoveInput");
    camera.inputs.removeByType("FreeCameraMouseWheelInput");

    // Darken the edges of the view, like looking out through a helmet
    scene.imageProcessingConfiguration.vignetteEnabled = true;
    scene.imageProcessingConfiguration.vignetteWeight = 2.5;
    scene.imageProcessingConfiguration.vignetteColor = new BABYLON.Color4(0, 0, 0, 0);
    scene.imageProcessingConfiguration.vignetteBlendMode = BABYLON.ImageProcessingConfiguration.VIGNETTEMODE_MULTIPLY;


    // Draws a starfield using code, then wraps it around the scene (the same idea as Scene 2)
    function drawStarfield() {
        const W = 4096;
        const H = 2048;
        const starCanvas = document.createElement("canvas");
        starCanvas.width = W;
        starCanvas.height = H;
        const paint = starCanvas.getContext("2d");

        paint.fillStyle = "#000003";
        paint.fillRect(0, 0, W, H);

        // Nebula clouds, drawn three times so they join up where the image wraps around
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

        // Thousands of tiny stars of different brightness
        for (let i = 0; i < 6000; i++) {
            const size = Math.random() < 0.95 ? 1 : 2;
            paint.fillStyle = `rgba(255, 255, 255, ${0.3 + Math.random() * 0.7})`;
            paint.fillRect(Math.random() * W, Math.random() * H, size, size);
        }

        return starCanvas.toDataURL();
    }

    const skybox = BABYLON.MeshBuilder.CreateBox("skyBox", { size: 2000 }, scene);
    const skyMat = new BABYLON.StandardMaterial("skyMat", scene);
    skyMat.backFaceCulling = false;
    skyMat.reflectionTexture = new BABYLON.EquiRectangularCubeTexture(drawStarfield(), scene, 1024);
    skyMat.reflectionTexture.coordinatesMode = BABYLON.Texture.SKYBOX_MODE;
    skyMat.diffuseColor = new BABYLON.Color3(0, 0, 0);
    skyMat.specularColor = new BABYLON.Color3(0, 0, 0);
    skybox.material = skyMat;
    skybox.infiniteDistance = true;


    // LIGHTS: a faint blue fill, and warm light coming from TON 618 ahead
    const ambient = new BABYLON.HemisphericLight("ambient", new BABYLON.Vector3(0, 1, 0), scene);
    ambient.intensity = 0.2;
    ambient.diffuse = new BABYLON.Color3(0.5, 0.6, 1);
    ambient.groundColor = new BABYLON.Color3(0.05, 0.05, 0.1);
    ambient.specular = new BABYLON.Color3(0, 0, 0);

    const diskLight = new BABYLON.DirectionalLight("diskLight", new BABYLON.Vector3(0, -0.2, -1), scene);
    diskLight.diffuse = new BABYLON.Color3(1, 0.75, 0.45);
    diskLight.intensity = 1.2;

    // Grey metal, for the floating debris
    const metalMat = new BABYLON.StandardMaterial("metalMat", scene);
    metalMat.diffuseColor = new BABYLON.Color3(0.45, 0.45, 0.5);

    const torchMount = new BABYLON.TransformNode("torchMount", scene);
    torchMount.parent = camera;
    torchMount.position = new BABYLON.Vector3(0.4, -0.35, 0);

    // The light itself, pointing straight ahead (+z is forwards for this camera)
    const torchLight = new BABYLON.SpotLight("torchLight", new BABYLON.Vector3(0, 0, 0.3), new BABYLON.Vector3(0, 0, 1), Math.PI / 4, 2, scene);
    torchLight.parent = torchMount;
    torchLight.diffuse = new BABYLON.Color3(0.9, 0.95, 1);
    torchLight.intensity = 3;
    torchLight.range = 40;
    torchLight.setEnabled(false); // starts switched off

    // The faint, see-through cone of light in the air, narrow at the torch and wide far away
    const beamMat = new BABYLON.StandardMaterial("beamMat", scene);
    beamMat.diffuseColor = new BABYLON.Color3(0, 0, 0);
    beamMat.emissiveColor = new BABYLON.Color3(0.9, 0.95, 1);
    beamMat.alpha = 0.06;
    beamMat.disableLighting = true;
    beamMat.backFaceCulling = false;

    const beamLength = 14;
    const beam = BABYLON.MeshBuilder.CreateCylinder("beam", { height: beamLength, diameterTop: 0.15, diameterBottom: 8, tessellation: 32 }, scene);
    beam.rotation.x = -Math.PI / 2;           // lay it down so the narrow end is at the torch, pointing forwards
    beam.position.z = beamLength / 2 + 0.3;   // push it out in front of the torch
    beam.material = beamMat;
    beam.isPickable = false;
    beam.parent = torchMount;
    beam.setEnabled(false);


    const debrisField = new BABYLON.TransformNode("debrisField", scene); // follows the astronaut around
    const debrisPieces = [];

    // Puts a piece somewhere random in front of us
    function placeDebris(piece, nearby) {
        piece.position.x = (Math.random() - 0.5) * 16;
        piece.position.y = (Math.random() - 0.5) * 8;
        piece.position.z = nearby ? 3 + Math.random() * 3 : 4 + Math.random() * 20;
    }

    for (let i = 0; i < 10; i++) {
        const piece = BABYLON.MeshBuilder.CreateBox("debris" + i, { width: 0.4 + Math.random() * 0.8, height: 0.08, depth: 0.4 + Math.random() * 0.6 }, scene);
        piece.material = metalMat;
        piece.parent = debrisField;
        piece.rotation = new BABYLON.Vector3(Math.random() * Math.PI, Math.random() * Math.PI, 0);
        placeDebris(piece, false);

        // Each piece tumbles at its own speed
        const spin = new BABYLON.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).scale(0.8);
        debrisPieces.push({ mesh: piece, spin: spin });
    }


    // NEW: THE SHUTTLE, copied exactly from Scene 2.
    // It floats off to our right, nose pointing towards TON 618, being pulled in more slowly than us.

    // Off-white shuttle panels
    const shuttleMat = new BABYLON.StandardMaterial("shuttleMat", scene);
    shuttleMat.diffuseColor = new BABYLON.Color3(0.85, 0.85, 0.85);
    shuttleMat.specularColor = new BABYLON.Color3(0.1, 0.1, 0.1);

    // Dark grey metal for the engines (the same as Scene 2)
    const shuttleEngineMat = new BABYLON.StandardMaterial("shuttleEngineMat", scene);
    shuttleEngineMat.diffuseColor = new BABYLON.Color3(0.35, 0.35, 0.38);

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
        engineNozzle.material = shuttleEngineMat;
        engineNozzle.parent = shuttle;
    });

    // Place it: off to the right, turned so its nose points towards TON 618, tilted slightly
    shuttle.position = shuttleStart.clone();
    shuttle.rotation = new BABYLON.Vector3(0.1, -Math.PI / 2 + 0.25, 0.1);
    shuttle.scaling = new BABYLON.Vector3(1.6, 1.6, 1.6);


    // TON 618 (the same Gargantua-inspired look as Scenes 2 and 3)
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

    // A material that shows a painted, see-through, glowing picture
    function glowingMaterial(name, texture) {
        const material = new BABYLON.StandardMaterial(name, scene);
        material.diffuseColor = new BABYLON.Color3(0, 0, 0);
        material.specularColor = new BABYLON.Color3(0, 0, 0);
        material.emissiveTexture = texture;
        material.opacityTexture = texture;
        material.disableLighting = true;
        material.backFaceCulling = false;
        return material;
    }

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
    disk.material = glowingMaterial("diskMat", drawDiskTexture());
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
    lensingRing.material = glowingMaterial("lensingMat", drawRingTexture());
    lensingRing.alphaIndex = 1;

    const glowLayer = new BABYLON.GlowLayer("glow", scene, { blurKernelSize: 64 });
    glowLayer.intensity = 1.0;
    glowLayer.addExcludedMesh(skybox);
    glowLayer.addExcludedMesh(blackHole);
    glowLayer.addExcludedMesh(beam);


    let audio = null;       
    let masterVolume = null;  
    let volumeSetting = 0.6;   
    const humOscillators = []; 

    // Switches the sound engine on. Must be called from a click.
    function startAudio() {
        audio = new (window.AudioContext || window.webkitAudioContext)();
        masterVolume = audio.createGain();
        masterVolume.gain.value = volumeSetting;
        masterVolume.connect(audio.destination);
        startHum();
    }

    function beep(frequency, duration, type = "sine", volume = 0.15) {
        if (!audio) return;
        const now = audio.currentTime;
        const oscillator = audio.createOscillator();
        const gain = audio.createGain();
        oscillator.type = type;
        oscillator.frequency.value = frequency;

        // Fade in very quickly and fade out smoothly, so the beep doesn't "click"
        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(volume, now + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

        oscillator.connect(gain);
        gain.connect(masterVolume);
        oscillator.start(now);
        oscillator.stop(now + duration + 0.05);
    }

    // Makes a short clip of noise (random hiss). Noise is just random values.
    //   crackly - true adds random pops, like a weak radio signal
    function makeNoise(duration, crackly) {
        const length = Math.floor(audio.sampleRate * duration);
        const buffer = audio.createBuffer(1, length, audio.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < length; i++) {
            const pop = crackly && Math.random() < 0.003 ? 4 : 1; // the odd loud pop
            data[i] = (Math.random() * 2 - 1) * (crackly ? 0.35 : 1) * pop;
        }
        const source = audio.createBufferSource();
        source.buffer = buffer;
        return source;
    }

    // Plays a burst of noise, shaped by a filter.
    // Used for the oxygen valve hiss and the radio crackle.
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

    // One breath inside the helmet: soft, muffled noise that swells in (inhale),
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

    // The background hum: two low tones, very slightly out of tune with each other.
    // Being slightly apart makes them "beat", giving a slow, uneasy pulse.
    function startHum() {
        const filter = audio.createBiquadFilter();
        filter.type = "lowpass";       
        filter.frequency.value = 300;

        const gain = audio.createGain();
        gain.gain.value = 0.12;

        filter.connect(gain);
        gain.connect(masterVolume);

        [55, 55.7].forEach(frequency => {
            const oscillator = audio.createOscillator();
            oscillator.type = "sawtooth";
            oscillator.frequency.value = frequency;
            oscillator.connect(filter);
            oscillator.start();
            humOscillators.push(oscillator);
        });
    }

    // Makes the hum deeper the closer we get to TON 618.
    // "closeness" goes from 0 (at the start) to 1 (at the event horizon).
    function updateHum(closeness) {
        if (!audio) return;
        humOscillators.forEach((oscillator, i) => {
            const pitch = 55 - closeness * 25 + i * 0.7;
            
            // Glide to the new pitch over half a second, rather than jumping
            oscillator.frequency.setTargetAtTime(pitch, audio.currentTime, 0.5);
        });
    }

    const ui = BABYLON.GUI.AdvancedDynamicTexture.CreateFullscreenUI("suitHUD", true, scene);

    // The HUD's colours and font
    const hudColour = "#7fe3ff";       
    const warnColour = "#ff5a4f";                     
    const panelColour = "rgba(10, 30, 45, 0.75)";     
    const hoverColour = "rgba(127, 227, 255, 0.25)";    
    const hudFont = "Consolas, 'Courier New', monospace";

    // Shortcuts for lining things up
    const LEFT = BABYLON.GUI.Control.HORIZONTAL_ALIGNMENT_LEFT;
    const RIGHT = BABYLON.GUI.Control.HORIZONTAL_ALIGNMENT_RIGHT;
    const TOP = BABYLON.GUI.Control.VERTICAL_ALIGNMENT_TOP;
    const BOTTOM = BABYLON.GUI.Control.VERTICAL_ALIGNMENT_BOTTOM;

    // Helper: makes a piece of HUD text
    function makeText(name, text, size, colour) {
        const textBlock = new BABYLON.GUI.TextBlock(name, text);
        textBlock.color = colour;
        textBlock.fontSize = size;
        textBlock.fontFamily = hudFont;
        textBlock.resizeToFit = true; // the box grows to fit the text
        return textBlock;
    }


    function makeButton(name, label, onClick) {
        const button = BABYLON.GUI.Button.CreateSimpleButton(name, label);
        button.width = "150px";
        button.height = "40px";
        button.color = hudColour;
        button.background = panelColour;
        button.cornerRadius = 4;
        button.thickness = 1;
        button.paddingLeft = "5px";
        button.paddingRight = "5px";
        button.textBlock.fontFamily = hudFont;
        button.textBlock.fontSize = 14;

        // Response 1: light up, with a tiny tick, when the mouse moves over it
        button.onPointerEnterObservable.add(() => {
            button.background = hoverColour;
            beep(1800, 0.03, "sine", 0.04);
        });
        button.onPointerOutObservable.add(() => {
            button.background = panelColour;
        });

        // Response 2: squash slightly while pressed, like a physical button
        button.onPointerDownObservable.add(() => {
            button.scaleX = 0.95;
            button.scaleY = 0.95;
        });
        button.onPointerUpObservable.add(() => {
            button.scaleX = 1;
            button.scaleY = 1;
        });

        // Response 3: beep, then do the button's job
        button.onPointerClickObservable.add(() => {
            beep(880, 0.08, "square", 0.08);
            onClick(button);
        });

        return button;
    }


    // A see-through gold layer over the whole view, like looking through the real visor
    const visorTint = new BABYLON.GUI.Rectangle("visorTint");
    visorTint.background = "rgba(255, 170, 60, 0.12)";
    visorTint.thickness = 0;
    visorTint.isPointerBlocker = false; // clicks pass straight through it
    visorTint.isVisible = false;
    ui.addControl(visorTint);



    // A picture painted by code: see-through in the middle, darkening to the edges,
    // so the view looks round, as if seen through the helmet's glass.
    function drawHelmetRim() {
        const size = 512;
        const rimCanvas = document.createElement("canvas");
        rimCanvas.width = size;
        rimCanvas.height = size;
        const paint = rimCanvas.getContext("2d");
        const centre = size / 2;

        const shade = paint.createRadialGradient(centre, centre, 150, centre, centre, 340);
        shade.addColorStop(0, "rgba(4, 6, 10, 0)");     
        shade.addColorStop(0.5, "rgba(4, 6, 10, 0.35)");
        shade.addColorStop(0.8, "rgba(4, 6, 10, 0.85)");
        shade.addColorStop(1, "rgba(4, 6, 10, 1)");     
        paint.fillStyle = shade;
        paint.fillRect(0, 0, size, size);

        // The reflection on the glass
        paint.strokeStyle = "rgba(255, 255, 255, 0.06)";
        paint.lineWidth = 14;
        paint.beginPath();
        paint.arc(centre, centre, 200, Math.PI * 1.08, Math.PI * 1.38);
        paint.stroke();

        return rimCanvas.toDataURL();
    }

    const helmetRim = new BABYLON.GUI.Image("helmetRim", drawHelmetRim());
    helmetRim.stretch = BABYLON.GUI.Image.STRETCH_FILL; 
    helmetRim.isPointerBlocker = false;
    ui.addControl(helmetRim);


    // THE HUD (hidden until the suit powers on)
    const hud = new BABYLON.GUI.Rectangle("hud");
    hud.thickness = 0;
    hud.isPointerBlocker = false;
    hud.isVisible = false;
    ui.addControl(hud);

    // Oxygen readout, top left: a label and a bar that empties
    const oxygenPanel = new BABYLON.GUI.StackPanel("oxygenPanel");
    oxygenPanel.width = "260px";
    oxygenPanel.horizontalAlignment = LEFT;
    oxygenPanel.verticalAlignment = TOP;
    oxygenPanel.left = "30px";
    oxygenPanel.top = "30px";
    hud.addControl(oxygenPanel);

    const oxygenLabel = makeText("oxygenLabel", "OXYGEN 100%", 16, hudColour);
    oxygenLabel.horizontalAlignment = LEFT;
    oxygenPanel.addControl(oxygenLabel);

    const oxygenBarBack = new BABYLON.GUI.Rectangle("oxygenBarBack");
    oxygenBarBack.width = "240px";
    oxygenBarBack.height = "14px";
    oxygenBarBack.color = hudColour;
    oxygenBarBack.thickness = 1;
    oxygenBarBack.background = "rgba(0, 0, 0, 0.4)";
    oxygenBarBack.horizontalAlignment = LEFT;
    oxygenBarBack.paddingTop = "4px";
    oxygenPanel.addControl(oxygenBarBack);

    const oxygenBarFill = new BABYLON.GUI.Rectangle("oxygenBarFill");
    oxygenBarFill.width = "100%";
    oxygenBarFill.thickness = 0;
    oxygenBarFill.background = hudColour;
    oxygenBarFill.horizontalAlignment = LEFT; // empties from the right
    oxygenBarBack.addControl(oxygenBarFill);

    // Distance readout, top right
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

    // Status line, top centre: tells the player what just happened
    const statusText = makeText("statusText", "", 15, hudColour);
    statusText.verticalAlignment = TOP;
    statusText.top = "34px";
    hud.addControl(statusText);

    let statusTimer = 0;
    function setStatus(text, colour = hudColour) {
        statusText.text = text;
        statusText.color = colour;
        statusTimer = 4; // show it for 4 seconds
    }

    // Comms box, above the buttons: incoming messages type out here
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

    // The button bar, bottom centre. "isVertical = false" lines the buttons up side by side
    const buttonBar = new BABYLON.GUI.StackPanel("buttonBar");
    buttonBar.isVertical = false;
    buttonBar.height = "40px";
    buttonBar.verticalAlignment = BOTTOM;
    buttonBar.top = "-30px";
    hud.addControl(buttonBar);



    let torchOn = false;
    const torchButton = makeButton("torchButton", "TORCH: OFF", (button) => {
        torchOn = !torchOn;
        torchLight.setEnabled(torchOn);
        beam.setEnabled(torchOn);
        button.textBlock.text = torchOn ? "TORCH: ON" : "TORCH: OFF";
        setStatus(torchOn ? "SHOULDER LAMP ON" : "SHOULDER LAMP OFF");
    });
    buttonBar.addControl(torchButton);


  
    const messages = [
        "MISSION CONTROL: ...do you read? Your beacon is drifting towards the anomaly...",
        "MISSION CONTROL: ...telemetry shows a gravity well like nothing on record...",
        "MISSION CONTROL: ...fire your thrusters, we can't reach y— [SIGNAL LOST]",
        "UNKNOWN: ...the light here bends. Time feels... slower. Keep falling."
    ];
    let messageIndex = 0;
    let commsBusy = false;   
    let commsTarget = "";      
    let commsShown = 0;       
    let commsLastShown = 0;
    let commsHideTimer = 0;

    const commsButton = makeButton("commsButton", "COMMS", () => {
        if (commsBusy) return; // one message at a time
        commsBusy = true;
        commsTarget = messages[messageIndex % messages.length];
        messageIndex++;
        commsShown = 0;
        commsLastShown = 0;
        commsHideTimer = 0;
        commsText.text = "";
        commsBox.isVisible = true;

        // A burst of radio crackle as the signal comes in
        noiseBurst(1.2, "bandpass", 1500, 0.25, true);
        setStatus("INCOMING TRANSMISSION");
    });
    buttonBar.addControl(commsButton);



    let oxygen = 100;
    let canisters = 3;
    const oxygenButton = makeButton("oxygenButton", "BOOST O2 (3)", (button) => {
        if (canisters <= 0) return;
        canisters--;
        oxygen = Math.min(100, oxygen + oxygenBoost);

        // A hiss of gas from the valve
        noiseBurst(0.6, "highpass", 3000, 0.15, false);
        setStatus("O2 RESERVE RELEASED");

        button.textBlock.text = "BOOST O2 (" + canisters + ")";
        if (canisters === 0) {
            button.isEnabled = false; // greyed out: no canisters left
            button.alpha = 0.4;
        }
    });
    buttonBar.addControl(oxygenButton);



    const menuButton = makeButton("menuButton", "MENU", () => {
        settingsPanel.isVisible = !settingsPanel.isVisible;
    });
    buttonBar.addControl(menuButton);

    const settingsPanel = new BABYLON.GUI.Rectangle("settingsPanel");
    settingsPanel.width = "340px";
    settingsPanel.height = "280px";
    settingsPanel.background = "rgba(5, 15, 25, 0.92)";
    settingsPanel.color = hudColour;
    settingsPanel.thickness = 1;
    settingsPanel.cornerRadius = 6;
    settingsPanel.isVisible = false;
    hud.addControl(settingsPanel);

    const settingsStack = new BABYLON.GUI.StackPanel("settingsStack");
    settingsStack.paddingTop = "18px";
    settingsStack.verticalAlignment = TOP;
    settingsPanel.addControl(settingsStack);

    settingsStack.addControl(makeText("settingsTitle", "SUIT SETTINGS", 18, hudColour));

    // Volume slider
    const volumeLabel = makeText("volumeLabel", "VOLUME 60%", 14, "#ffffff");
    volumeLabel.paddingTop = "14px";
    settingsStack.addControl(volumeLabel);

    const volumeSlider = new BABYLON.GUI.Slider("volumeSlider");
    volumeSlider.minimum = 0;
    volumeSlider.maximum = 1;
    volumeSlider.value = volumeSetting;
    volumeSlider.width = "260px";
    volumeSlider.height = "24px";
    volumeSlider.paddingTop = "6px";
    volumeSlider.color = hudColour;
    volumeSlider.background = "rgba(127, 227, 255, 0.2)";
    volumeSlider.onValueChangedObservable.add(value => {
        volumeSetting = value;
        if (masterVolume) masterVolume.gain.value = value;
        volumeLabel.text = "VOLUME " + Math.round(value * 100) + "%";
    });
    settingsStack.addControl(volumeSlider);

    
    // onChange - what happens when it's ticked or unticked
    function makeCheckbox(name, label, startTicked, onChange) {
        const row = new BABYLON.GUI.StackPanel(name + "Row");
        row.isVertical = false;
        row.height = "34px";
        row.paddingTop = "10px";

        const checkbox = new BABYLON.GUI.Checkbox(name);
        checkbox.width = "20px";
        checkbox.height = "20px";
        checkbox.color = hudColour;
        checkbox.background = "rgba(0, 0, 0, 0.5)";
        checkbox.isChecked = startTicked;
        checkbox.onIsCheckedChangedObservable.add(ticked => {
            beep(ticked ? 1200 : 700, 0.06, "square", 0.06);
            onChange(ticked);
        });
        row.addControl(checkbox);

        const text = new BABYLON.GUI.TextBlock(name + "Text", label);
        text.width = "200px";
        text.color = "#ffffff";
        text.fontFamily = hudFont;
        text.fontSize = 14;
        text.textHorizontalAlignment = LEFT;
        text.paddingLeft = "10px";
        row.addControl(text);

        settingsStack.addControl(row);
    }

    makeCheckbox("visorCheckbox", "GOLD VISOR TINT", false, ticked => {
        visorTint.isVisible = ticked;
    });

    makeCheckbox("readoutsCheckbox", "SHOW READOUTS", true, ticked => {
        oxygenPanel.isVisible = ticked;
        distancePanel.isVisible = ticked;
    });

    const closeButton = makeButton("closeButton", "CLOSE", () => {
        settingsPanel.isVisible = false;
    });
    closeButton.paddingTop = "16px";
    closeButton.height = "56px";
    settingsStack.addControl(closeButton);


    // ----- THE START SCREEN -----
    let suitOn = false;

    const startScreen = new BABYLON.GUI.Rectangle("startScreen");
    startScreen.background = "rgba(0, 0, 0, 0.85)";
    startScreen.thickness = 0;
    ui.addControl(startScreen);

    const startStack = new BABYLON.GUI.StackPanel("startStack");
    startScreen.addControl(startStack);

    startStack.addControl(makeText("startTitle", "SUIT SYSTEMS OFFLINE", 24, hudColour));

    const startHint = makeText("startHint", "Power on the helmet display (sound on)", 14, "#aab4c0");
    startHint.paddingTop = "8px";
    startHint.paddingBottom = "18px";
    startStack.addControl(startHint);

    const powerButton = makeButton("powerButton", "POWER ON", () => {
        startAudio(); // allowed now, because the user just clicked
        startScreen.isVisible = false;
        hud.isVisible = true;
        suitOn = true;

        // A rising three-note boot-up chime
        [440, 660, 880].forEach((frequency, i) => {
            setTimeout(() => beep(frequency, 0.15, "sine", 0.12), i * 150);
        });
        setStatus("SUIT ONLINE");
    });
    startStack.addControl(powerButton);


    let time = 0;
    let alarmTimer = 0;
    let breathTimer = 0;

    scene.onBeforeRenderObservable.add(() => {
        const delta = Math.min(engine.getDeltaTime() / 1000, 0.05);
        time += delta;

        // TON 618 turns slowly
        disk.rotation.y += 0.05 * delta;
        lensingSpinner.rotation.z += 0.05 * delta;

        // Stop the view tipping too far up or down, like turning your head inside a helmet
        camera.rotation.x = BABYLON.Scalar.Clamp(camera.rotation.x, -lookLimit, lookLimit);

        // The view rises and falls very slightly with each breath
        camera.position.y = Math.sin(time * 1.4) * 0.02;

        // The debris travels with us, tumbling, and creeps slowly away as TON 618 pulls it in faster.
        // Pieces that get too far ahead reappear close by.
        debrisField.position.copyFrom(head.position);
        debrisPieces.forEach(piece => {
            piece.mesh.rotation.addInPlace(piece.spin.scale(delta));
            if (suitOn) piece.mesh.position.z += 0.3 * delta;
            if (piece.mesh.position.z > 26) placeDebris(piece.mesh, true);
        });

        // NEW: the shuttle sways gently, like it does in Scene 2
        shuttle.rotation.x = 0.1 + Math.sin(time * 0.15) * 0.05;
        shuttle.rotation.z = 0.1 + Math.sin(time * 0.1) * 0.08;

        // Nothing else happens until the suit is powered on
        if (!suitOn) return;

        // TON 618 drags the astronaut (and so the camera) closer
        head.position.z += driftSpeed * delta;

        // NEW: TON 618 pulls the shuttle in too, but more slowly, so we leave it behind
        shuttle.position.z += driftSpeed * shuttleDrift * delta;

        // Distance to the event horizon, shown in kilometres
        const distance = BABYLON.Vector3.Distance(head.position, tonPosition) - horizon;
        distanceText.text = Math.max(0, Math.round(distance * kmPerUnit)).toLocaleString() + " km";

        // The hum deepens as we get closer
        const closeness = BABYLON.Scalar.Clamp(1 - distance / startDistance, 0, 1);
        updateHum(closeness);

        // Oxygen drains, and the bar shrinks to match
        oxygen = Math.max(0, oxygen - oxygenDrain * delta);
        oxygenLabel.text = "OXYGEN " + Math.ceil(oxygen) + "%";
        oxygenBarFill.width = oxygen + "%";

        // Below 25%: everything turns red, and an alarm beeps once a second
        const oxygenLow = oxygen < 25;
        oxygenBarFill.background = oxygenLow ? warnColour : hudColour;
        oxygenLabel.color = oxygenLow ? warnColour : hudColour;
        if (oxygenLow) {
            alarmTimer += delta;
            if (alarmTimer > 1) {
                beep(660, 0.15, "square", 0.08);
                alarmTimer = 0;
                if (statusTimer <= 0) setStatus("WARNING: OXYGEN LOW", warnColour);
            }
        }

        // Breathing: slow and calm normally, quick and shallow when oxygen is low
        breathTimer += delta;
        const breathGap = oxygenLow ? 2 : 4.5;
        if (breathTimer >= breathGap) {
            breath(oxygenLow ? 0.09 : 0.06, oxygenLow ? 1.8 : 2.8);
            breathTimer = 0;
        }

        // Out of oxygen: the suit's emergency reserve kicks in and refills everything
        if (oxygen <= 0) {
            oxygen = 100;
            canisters = 3;
            oxygenButton.isEnabled = true;
            oxygenButton.alpha = 1;
            oxygenButton.textBlock.text = "BOOST O2 (3)";
            noiseBurst(1, "highpass", 3000, 0.2, false);
            setStatus("EMERGENCY RESERVE ENGAGED", warnColour);
        }

        // The status line clears itself after a few seconds
        if (statusTimer > 0) {
            statusTimer -= delta;
            if (statusTimer <= 0) statusText.text = "";
        }

        // Comms: type the message out letter by letter, with little "voice" blips
        if (commsBusy) {
            commsShown += 30 * delta; // 30 letters a second
            const shown = Math.min(commsTarget.length, Math.floor(commsShown));
            if (shown > commsLastShown && shown % 3 === 0) {
                beep(300 + Math.random() * 200, 0.04, "square", 0.03);
            }
            commsLastShown = shown;
            commsText.text = commsTarget.slice(0, shown);

            // Once fully typed, leave it up for 5 seconds, then hide it
            if (shown >= commsTarget.length) {
                commsHideTimer += delta;
                if (commsHideTimer > 5) {
                    commsBox.isVisible = false;
                    commsBusy = false;
                }
            }
        }

        // Reached the event horizon: the signal is lost, and the telemetry resets.
        // (In Scene 5, this is where we fall through into the other side.)
        if (distance < 5) {
            head.position.copyFrom(startPosition);
            shuttle.position.copyFrom(shuttleStart); // NEW: the shuttle goes back to its starting spot too
            noiseBurst(1.5, "bandpass", 1500, 0.3, true);
            setStatus("SIGNAL LOST: TELEMETRY RESET", warnColour);
        }
    });


    // Hand the finished scene back so it can be drawn
    return scene;
};


// Build the scene
const scene = createScene();

// Draw the scene over and over, around 60 times a second, so it moves
engine.runRenderLoop(() => {
    scene.render();
});

// If the browser window changes size, resize the scene to fit
window.addEventListener("resize", () => {
    engine.resize();
});