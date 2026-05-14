function switchTab(tabId) {
    document.querySelectorAll('.tab-content').forEach(el => el.classList.remove('active'));
    document.querySelectorAll('nav button').forEach(el => el.classList.remove('active'));
    document.getElementById(tabId).classList.add('active');
    
    // Знаходимо кнопку в навігації, щоб підсвітити її
    document.querySelectorAll('nav button').forEach(btn => {
        if(btn.getAttribute('onclick').includes(tabId)) btn.classList.add('active');
    });

    if(tabId === 'macro') window.dispatchEvent(new Event('resize'));
}

/* =========================================================
   РІВЕНЬ 1: 3D МОДЕЛЬ
   ========================================================= */
let scene, camera, renderer, controls;
let cpuLid, cpuDie, cpuSubstrate, dieInternalsGroup;
let lidRemoved = false;
const raycaster = new THREE.Raycaster();
const mouse = new THREE.Vector2();
let interactableObjects = [];

const cpuInfoData = {
    "lid": { title: "Кришка (Heat Spreader)", desc: "Захищає кристал і забирає тепло." },
    "substrate": { title: "Підкладка (Substrate)", desc: "З'єднує контакти кристала з материнською платою." },
    "pins": { title: "Контакти (Pins / Pads)", desc: "Золоті контакти для живлення та обміну даними." },
    "die_base": { title: "Кремнієва основа", desc: "Фундамент з надчистого кремнію." },
    
    // ДОДАНО КНОПКУ ПЕРЕХОДУ НА МІКРО-РІВЕНЬ У ЯДРО!
    "core": { 
        title: "Обчислювальне Ядро (Core)", 
        desc: "Незалежний 'мозок' процесора. Воно складається з мільйонів мікроскопічних перемикачів — транзисторів.<br><br><button class='action-btn-inline' onclick='switchTab(\"micro\")'>🔬 Дослідити транзистори</button>" 
    },
    
    "alu": { title: "АЛП (ALU)", desc: "Арифметико-логічний пристрій. Виконує прості цілочисельні операції (+, -, AND, OR)." },
    "fpu": { title: "Блок рухомої коми (FPU)", desc: "Виконує математику з дробами для 3D-ігор та фізики." },
    "predictor": { title: "Блок передбачення (Branch Predictor)", desc: "Вгадує наступну команду програми." },
    "l1": { title: "L1 Кеш", desc: "Найшвидша пам'ять прямо біля обчислювальних блоків." },
    "l2": { title: "L2 Кеш", desc: "Більший буфер пам'яті для конкретного ядра." },
    "l3": { title: "Спільний L3 Кеш", desc: "Спільна пам'ять для обміну даними між усіма ядрами." },
    "ringbus": { title: "Кільцева Шина (Ring Bus)", desc: "Високошвидкісне шосе всередині процесора." },
    "igpu": { title: "Вбудована графіка (iGPU)", desc: "Міні-відеокарта всередині процесора." },
    "mem_ctrl": { title: "Контролер пам'яті", desc: "Керує обміном даними з RAM." },
    "pcie": { title: "Контролер PCIe", desc: "Зв'язок із дискретною відеокартою." }
};

function init3D() {
    const container = document.getElementById('canvas-container');
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0a0a0a);

    camera = new THREE.PerspectiveCamera(45, container.clientWidth / container.clientHeight, 0.1, 1000);
    camera.position.set(0, 15, 15);

    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(container.clientWidth, container.clientHeight);
    container.appendChild(renderer.domElement);

    controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.maxDistance = 30;
    controls.minDistance = 2;

    scene.add(new THREE.AmbientLight(0xffffff, 0.5));
    const dirLight = new THREE.DirectionalLight(0xffffff, 0.9);
    dirLight.position.set(5, 20, 10);
    scene.add(dirLight);

    const cpuGroup = new THREE.Group();

    const subGeo = new THREE.BoxGeometry(11, 0.4, 11);
    const subMat = new THREE.MeshStandardMaterial({ color: 0x003311, roughness: 0.8 });
    cpuSubstrate = new THREE.Mesh(subGeo, subMat);
    cpuSubstrate.name = "substrate"; 
    cpuGroup.add(cpuSubstrate);
    interactableObjects.push(cpuSubstrate);

    const cpuPinsGroup = new THREE.Group();
    const pinMat = new THREE.MeshStandardMaterial({ color: 0xffd700, metalness: 0.8, roughness: 0.2 });
    for (let x = -5.0; x <= 5.0; x += 0.6) {
        for (let z = -5.0; z <= 5.0; z += 0.6) {
            if(Math.abs(x) < 2.0 && Math.abs(z) < 2.0) continue; 
            const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.4, 8), pinMat);
            pin.position.set(x, -0.3, z);
            cpuPinsGroup.add(pin);
        }
    }
    cpuGroup.add(cpuPinsGroup);
    
    const pinsHitbox = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.5, 10.5), new THREE.MeshBasicMaterial({ visible: false }));
    pinsHitbox.position.y = -0.3;
    pinsHitbox.name = "pins";
    cpuGroup.add(pinsHitbox);
    interactableObjects.push(pinsHitbox);

    const dieGeo = new THREE.BoxGeometry(6.4, 0.2, 7.0); 
    const dieMat = new THREE.MeshStandardMaterial({ color: 0x111111, metalness: 0.9, roughness: 0.2 });
    cpuDie = new THREE.Mesh(dieGeo, dieMat);
    cpuDie.position.y = 0.3;
    cpuDie.name = "die_base";
    interactableObjects.push(cpuDie);
    
    dieInternalsGroup = new THREE.Group();
    dieInternalsGroup.position.y = 0.1; 
    dieInternalsGroup.visible = false; 

    function createBlock(w, d, x, z, color, nameKey, height = 0.08, posY = 0.04) {
        const geo = new THREE.BoxGeometry(w, height, d);
        const mat = new THREE.MeshStandardMaterial({ 
            color: color, metalness: 0.3, roughness: 0.6,
            emissive: color, emissiveIntensity: 0.15 
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(x, posY, z);
        mesh.userData = { key: nameKey };
        
        const edges = new THREE.EdgesGeometry(geo);
        const line = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3 }));
        mesh.add(line);
        dieInternalsGroup.add(mesh);
        interactableObjects.push(mesh);
        return mesh;
    }

    function buildCore(offsetX, offsetZ) {
        createBlock(1.8, 1.8, offsetX, offsetZ, 0x222222, "core", 0.04, 0.02);
        createBlock(0.8, 0.6, offsetX - 0.45, offsetZ - 0.5, 0x9c27b0, "alu", 0.1, 0.09); 
        createBlock(0.8, 0.6, offsetX + 0.45, offsetZ - 0.5, 0xe64a19, "fpu", 0.1, 0.09); 
        createBlock(0.8, 0.4, offsetX - 0.45, offsetZ + 0.1, 0x00bcd4, "l1", 0.1, 0.09); 
        createBlock(0.8, 0.4, offsetX + 0.45, offsetZ + 0.1, 0xffeb3b, "predictor", 0.1, 0.09); 
        createBlock(1.7, 0.4, offsetX, offsetZ + 0.6, 0x1976d2, "l2", 0.1, 0.09);
    }

    buildCore(-1.4, -1.2); buildCore( 1.4, -1.2); 
    buildCore(-1.4,  0.8); buildCore( 1.4,  0.8);

    createBlock(0.6, 3.8, 0, -0.2, 0xffffff, "ringbus", 0.06, 0.03); 
    createBlock(4.6, 0.4, 0, -0.2, 0xffffff, "ringbus", 0.06, 0.03); 
    createBlock(4.6, 1.2, 0, 2.3, 0x0d47a1, "l3", 0.1, 0.05); 
    createBlock(0.8, 4.7, -2.7, 0.35, 0x4caf50, "igpu", 0.1, 0.05);
    createBlock(2.2, 0.6, -1.2, -2.7, 0xd32f2f, "mem_ctrl", 0.1, 0.05); 
    createBlock(2.2, 0.6,  1.2, -2.7, 0xf57c00, "pcie", 0.1, 0.05);     

    cpuDie.add(dieInternalsGroup);
    cpuGroup.add(cpuDie);

    const lidGeo = new THREE.BoxGeometry(8.5, 0.8, 8.5);
    const lidMat = new THREE.MeshStandardMaterial({ color: 0xa0a0a0, metalness: 0.7, roughness: 0.4 });
    cpuLid = new THREE.Mesh(lidGeo, lidMat);
    cpuLid.position.y = 0.7;
    cpuLid.name = "lid";
    cpuGroup.add(cpuLid);
    interactableObjects.push(cpuLid);

    scene.add(cpuGroup);

    renderer.domElement.addEventListener('mousemove', (event) => {
        const rect = renderer.domElement.getBoundingClientRect();
        mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
        mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(mouse, camera);
        const visibleInteracts = interactableObjects.filter(obj => obj.visible && (obj.parent.visible !== false));
        const intersects = raycaster.intersectObjects(visibleInteracts);
        document.body.style.cursor = intersects.length > 0 ? 'pointer' : 'default';
    });

    renderer.domElement.addEventListener('click', (event) => {
        raycaster.setFromCamera(mouse, camera);
        const visibleInteracts = interactableObjects.filter(obj => obj.visible && (obj.parent.visible !== false));
        const intersects = raycaster.intersectObjects(visibleInteracts);

        if (intersects.length > 0) {
            const object = intersects[0].object;
            const key = object.userData.key || object.name;
            const info = cpuInfoData[key];
            
            if(info) {
                document.getElementById('info-title').innerText = info.title;
                // ВИКОРИСТОВУЄМО innerHTML для відтворення кнопок у тексті!
                document.getElementById('info-desc').innerHTML = info.desc;
                
                if(key !== "pins") {
                    const origHex = object.material.color.getHex();
                    object.material.color.setHex(0xffffff); 
                    setTimeout(() => object.material.color.setHex(origHex), 250);
                }
            }
        }
    });

    function animate() { requestAnimationFrame(animate); controls.update(); renderer.render(scene, camera); }
    animate();

    window.addEventListener('resize', () => {
        camera.aspect = container.clientWidth / container.clientHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(container.clientWidth, container.clientHeight);
    });

    document.getElementById('toggle-lid-btn').addEventListener('click', function() {
        lidRemoved = !lidRemoved;
        this.innerText = lidRemoved ? "Одягнути кришку" : "Зняти кришку";
        
        if(lidRemoved) {
            document.getElementById('info-title').innerText = "Топологія кристала";
            document.getElementById('info-desc').innerHTML = "Клікайте на блоки. Знайдіть <b>Обчислювальне ядро</b>, щоб перейти до вивчення транзисторів!";
            dieInternalsGroup.visible = true; 
        } else {
            document.getElementById('info-title').innerText = cpuInfoData["lid"].title;
            document.getElementById('info-desc').innerHTML = cpuInfoData["lid"].desc;
            dieInternalsGroup.visible = false; 
        }
        
        let t = 0;
        let interval = setInterval(() => {
            t += 0.05;
            if(lidRemoved) {
                cpuLid.position.y += 0.2; cpuLid.material.opacity -= 0.05; cpuLid.material.transparent = true;
            } else {
                cpuLid.visible = true; cpuLid.position.y -= 0.2; cpuLid.material.opacity += 0.05;
            }
            if(t >= 1) {
                clearInterval(interval);
                cpuLid.position.y = lidRemoved ? 6 : 0.7;
                if(lidRemoved) cpuLid.visible = false; 
                if(!lidRemoved) cpuLid.material.transparent = false;
            }
        }, 30);
    });
}

/* =========================================================
   РІВЕНЬ 2: СИМУЛЯЦІЯ АРХІТЕКТУРИ (Без змін)
   ========================================================= */
let step = 0; let r1 = 0, r2 = 0, out = 0;
const instructions = [
    { text: "Вибірка: MOV R1, 5", phase: "FETCH", active: "block-cu", desc: "Зчитування команди з RAM." },
    { text: "Виконання: MOV R1, 5", phase: "EXECUTE", active: "reg-r1", desc: "5 записується в R1.", action: () => { r1 = 5; updateRegs(); } },
    { text: "Вибірка: MOV R2, 3", phase: "FETCH", active: "block-cu", desc: "Зчитування команди." },
    { text: "Виконання: MOV R2, 3", phase: "EXECUTE", active: "reg-r2", desc: "3 записується в R2.", action: () => { r2 = 3; updateRegs(); } },
    { text: "Вибірка: ADD R1, R2", phase: "FETCH", active: "block-cu", desc: "Зчитування команди додавання." },
    { text: "Декодування: ADD R1, R2", phase: "DECODE", active: "block-alu", desc: "АЛП налаштовується на +." },
    { text: "Виконання: ADD R1, R2", phase: "EXECUTE", active: "block-alu", desc: "АЛП додає. 8 йде в R1.", action: () => { r1 = r1 + r2; updateRegs(); } },
    { text: "Вибірка: OUT R1", phase: "FETCH", active: "block-cu", desc: "Зчитування команди виводу." },
    { text: "Виконання: OUT R1", phase: "EXECUTE", active: "reg-out", desc: "Вивід результату.", action: () => { out = r1; updateRegs(); } },
];
function updateRegs() {
    document.querySelector('#reg-r1 span').innerText = r1;
    document.querySelector('#reg-r2 span').innerText = r2;
    document.querySelector('#reg-out span').innerText = out;
}
function initArch() {
    document.getElementById('step-btn').addEventListener('click', () => {
        if (step >= instructions.length) return alert("Програму завершено!");
        document.querySelectorAll('.block, .reg').forEach(el => el.classList.remove('glow'));
        document.querySelectorAll('#ram-list li').forEach(el => el.classList.remove('active-inst'));
        const inst = instructions[step];
        document.getElementById('phase-text').innerText = `${inst.phase} (${inst.desc})`;
        document.getElementById(inst.active).classList.add('glow');
        let idx = Math.floor(step / 2); if(idx > 3) idx = 3;
        document.querySelectorAll('#ram-list li')[idx].classList.add('active-inst');
        if(inst.action) inst.action();
        step++;
    });
    document.getElementById('reset-btn').addEventListener('click', () => {
        step = 0; r1 = 0; r2 = 0; out = 0; updateRegs();
        document.getElementById('phase-text').innerText = "Очікування";
        document.querySelectorAll('.block, .reg').forEach(el => el.classList.remove('glow'));
    });
}

/* =========================================================
   РІВЕНЬ 3: ТРАНЗИСТОРИ ТА ЛОГІЧНІ ВЕНТИЛІ
   ========================================================= */
// Глобальна функція для перемикання вентилів з HTML
window.setGate = function(gateType) {
    document.querySelectorAll('.gate-selector button').forEach(btn => btn.classList.remove('active'));
    event.currentTarget.classList.add('active');
    
    document.querySelectorAll('.logic-group').forEach(el => el.classList.remove('active'));
    document.getElementById('svg-' + gateType.toLowerCase()).classList.add('active');

    const desc = document.getElementById('gate-desc');
    const controlB = document.getElementById('control-b');
    const outBulb = document.getElementById('out-bulb');
    const outText = document.getElementById('out-text');

    // Скидаємо лампочку за замовчуванням
    outBulb.style.display = gateType === 'NOT' ? 'none' : 'block';
    outText.style.display = gateType === 'NOT' ? 'none' : 'block';

    if(gateType === 'AND') {
        desc.innerHTML = "<b>Вентиль AND (І):</b> Послідовне з'єднання. Струм дійде до кінця тільки якщо Транзистор А <b>І</b> Транзистор В увімкнені (1).";
        controlB.style.display = 'block';
    } else if(gateType === 'OR') {
        desc.innerHTML = "<b>Вентиль OR (АБО):</b> Паралельне з'єднання. Струм пройде, якщо увімкнутий Транзистор А <b>АБО</b> Транзистор В (або обидва).";
        controlB.style.display = 'block';
    } else if(gateType === 'NOT') {
        desc.innerHTML = "<b>Вентиль NOT (НІ / Інвертор):</b> Струм за замовчуванням йде до виходу. Але якщо увімкнути транзистор, він створює коротке замикання на Землю (GND), і на виході стає 0.";
        controlB.style.display = 'none'; // NOT має тільки 1 вхід
    }
    
    window.currentGateType = gateType;
    window.updateGateLogic(); // Перераховуємо логіку після перемикання
};

function initMicro() {
    // --- Експеримент 1: Аналоговий слайдер ---
    const slider = document.getElementById('voltage-slider');
    const voltText = document.getElementById('volt-val');
    const ampText = document.getElementById('amp-val');
    const stateText = document.getElementById('state-val');
    const channel = document.getElementById('electrons-channel');
    const electrons = document.querySelectorAll('.el-analog');
    
    let elPos = 100;
    function animateAnalog() {
        let voltage = parseFloat(slider.value);
        if (voltage > 0.5) { 
            let speed = voltage * 1.5; 
            elPos += speed;
            if (elPos > 400) elPos = 80;
            electrons[0].setAttribute("cx", elPos);
            electrons[1].setAttribute("cx", (elPos - 100 < 80) ? 400 : elPos - 100);
            electrons[2].setAttribute("cx", (elPos - 200 < 80) ? 400 : elPos - 200);
        }
        requestAnimationFrame(animateAnalog);
    }
    requestAnimationFrame(animateAnalog);

    slider.addEventListener('input', (e) => {
        let v = parseFloat(e.target.value);
        voltText.innerText = v.toFixed(1) + " V";
        
        if (v < 0.6) {
            channel.setAttribute("height", "0");
            channel.setAttribute("opacity", "0");
            electrons.forEach(el => el.setAttribute("opacity", "0"));
            ampText.innerText = "0.0 мА";
            ampText.className = "highlight-red";
            stateText.innerText = "ВИМКНЕНИЙ";
            stateText.style.color = "#ff5252";
        } else {
            let current = (v - 0.5) * 20; 
            let thickness = Math.min(20, (v / 5) * 20); 
            channel.setAttribute("height", thickness);
            channel.setAttribute("y", 150 + (20 - thickness)/2); 
            channel.setAttribute("opacity", v / 5 + 0.2);
            electrons.forEach(el => el.setAttribute("opacity", "1"));
            ampText.innerText = current.toFixed(1) + " мА";
            ampText.className = "highlight-green";
            stateText.innerText = "УВІМКНЕНИЙ";
            stateText.style.color = "#4caf50";
        }
    });

    // --- Експеримент 2: Цифрова логіка ---
    window.stateA = false; 
    window.stateB = false;
    window.currentGateType = 'AND';

    const btnA = document.getElementById('btn-ta');
    const btnB = document.getElementById('btn-tb');

    window.updateGateLogic = function() {
        // Оновлюємо кнопки
        btnA.className = window.stateA ? "btn-on" : "btn-off";
        btnA.innerText = window.stateA ? "1 (Увімк)" : "0 (Вимк)";
        btnB.className = window.stateB ? "btn-on" : "btn-off";
        btnB.innerText = window.stateB ? "1 (Увімк)" : "0 (Вимк)";

        // Візуал транзисторів (Світяться, якщо увімкнені)
        document.querySelectorAll('.transistor-box').forEach(el => el.classList.remove('on'));
        if(window.stateA) {
            document.getElementById('and-ta').classList.add('on');
            document.getElementById('or-ta').classList.add('on');
            document.getElementById('not-ta').classList.add('on');
        }
        if(window.stateB) {
            document.getElementById('and-tb').classList.add('on');
            document.getElementById('or-tb').classList.add('on');
        }

        let out = false;

        // ЛОГІКА ВЕНТИЛІВ
        if(window.currentGateType === 'AND') {
            document.getElementById('flow-and-2').classList.toggle('active', window.stateA);
            document.getElementById('flow-and-3').classList.toggle('active', window.stateA && window.stateB);
            out = window.stateA && window.stateB;
        } 
        else if(window.currentGateType === 'OR') {
            document.getElementById('flow-or-a').classList.toggle('active', window.stateA);
            document.getElementById('flow-or-b').classList.toggle('active', window.stateB);
            document.getElementById('flow-or-out').classList.toggle('active', window.stateA || window.stateB);
            out = window.stateA || window.stateB;
        }
        else if(window.currentGateType === 'NOT') {
            // NOT працює навпаки: якщо транзистор УВІМКНЕНИЙ (1), струм йде в землю (GND), і на виході 0.
            document.getElementById('flow-not-gnd').classList.toggle('active', window.stateA); // Струм стікає
            document.getElementById('flow-not-out').classList.toggle('active', !window.stateA); // Струм йде на вихід
            out = !window.stateA;
        }

        // Оновлюємо лампочку
        const bulbId = window.currentGateType === 'NOT' ? 'out-bulb-not' : 'out-bulb';
        const textId = window.currentGateType === 'NOT' ? 'out-text-not' : 'out-text';
        const outBulb = document.getElementById(bulbId);
        const outText = document.getElementById(textId);

        if (out) {
            outBulb.setAttribute("fill", "#ffff00");
            outBulb.setAttribute("stroke", "#ff9800");
            outText.innerText = "1"; outText.setAttribute("fill", "#000");
        } else {
            outBulb.setAttribute("fill", "#333");
            outBulb.setAttribute("stroke", "#fff");
            outText.innerText = "0"; outText.setAttribute("fill", "#fff");
        }
    };

    btnA.addEventListener('click', () => { window.stateA = !window.stateA; window.updateGateLogic(); });
    btnB.addEventListener('click', () => { window.stateB = !window.stateB; window.updateGateLogic(); });
    
    window.updateGateLogic(); // Ініціалізація стану
}




window.onload = () => {
    init3D();
    initArch();
    initMicro();
};