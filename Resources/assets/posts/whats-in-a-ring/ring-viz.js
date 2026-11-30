/*
 * Ciechanowski-inspired interactive visualisations for "What's in a ring?"
 * Zero dependencies: HTML5 Canvas (Retina DPI), Web Audio API, CSS custom properties.
 * Adapts live to Day / Night edition via MutationObserver on data-edition.
 */
(function () {
    "use strict";

    // ── Shared Theme & Canvas Utilities ─────────────────────────────────────

    function isNight() {
        return document.documentElement.dataset.edition === "night";
    }

    function getTheme() {
        if (isNight()) {
            return {
                night: true,
                bg: "#13181c",
                surface: "#1b2227",
                elev: "#232c33",
                elevHi: "#2c3740",
                border: "rgba(230, 222, 207, 0.16)",
                borderStrong: "rgba(230, 222, 207, 0.30)",
                ink: "#e6decf",
                inkSoft: "rgba(230, 222, 207, 0.68)",
                inkFaint: "rgba(230, 222, 207, 0.36)",
                grid: "rgba(230, 222, 207, 0.08)",
                teal: "#7ec4dc",
                tealFill: "rgba(126, 196, 220, 0.16)",
                tealGlow: "rgba(126, 196, 220, 0.34)",
                amber: "#e8ad5c",
                amberFill: "rgba(232, 173, 92, 0.18)",
                green: "#58b994",
                greenFill: "rgba(88, 185, 148, 0.18)",
                coral: "#e8725f",
                coralFill: "rgba(232, 114, 95, 0.18)",
                purple: "#b194e3",
                purpleFill: "rgba(177, 148, 227, 0.18)",
                pcb: "#14353d",
                pcbStroke: "#2b6270",
                shield: "#36444e",
                gold: "#e0b354",
                screenBg: "#0d1115",
                shadow: "rgba(0, 0, 0, 0.38)",
            };
        }
        return {
            night: false,
            bg: "#f2ebe0",
            surface: "#fbf7ef",
            elev: "#ffffff",
            elevHi: "#fffdf9",
            border: "rgba(91, 79, 67, 0.22)",
            borderStrong: "rgba(91, 79, 67, 0.38)",
            ink: "#39332e",
            inkSoft: "rgba(57, 51, 46, 0.70)",
            inkFaint: "rgba(91, 79, 67, 0.42)",
            grid: "rgba(91, 79, 67, 0.09)",
            teal: "#1a5b74",
            tealFill: "rgba(26, 91, 116, 0.12)",
            tealGlow: "rgba(26, 91, 116, 0.25)",
            amber: "#c97d1d",
            amberFill: "rgba(201, 125, 29, 0.15)",
            green: "#24785a",
            greenFill: "rgba(36, 120, 90, 0.14)",
            coral: "#c24634",
            coralFill: "rgba(194, 70, 52, 0.14)",
            purple: "#6b4e96",
            purpleFill: "rgba(107, 78, 150, 0.14)",
            pcb: "#1d4e5c",
            pcbStroke: "#143843",
            shield: "#d4cdc2",
            gold: "#d49b35",
            screenBg: "#1b242b",
            shadow: "rgba(57, 51, 46, 0.10)",
        };
    }

    const themeListeners = [];
    const themeObserver = new MutationObserver(function () {
        for (let i = 0; i < themeListeners.length; i++) themeListeners[i]();
    });
    themeObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["data-edition"],
    });

    function onThemeChange(fn) {
        themeListeners.push(fn);
    }

    function clamp(v, lo, hi) {
        return v < lo ? lo : v > hi ? hi : v;
    }

    function lerp(a, b, t) {
        return a + (b - a) * t;
    }

    function easeInOut(t) {
        t = clamp(t, 0, 1);
        return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    }

    function setupRetinaCanvas(canvas, logicalW, logicalH, onResize) {
        const ctx = canvas.getContext("2d");
        canvas.style.aspectRatio = logicalW + " / " + logicalH;

        function resize(initial) {
            const rect = canvas.getBoundingClientRect();
            const cssW = Math.max(240, rect.width || logicalW);
            const cssH = (cssW * logicalH) / logicalW;
            const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
            const pxW = Math.round(cssW * dpr);
            const pxH = Math.round(cssH * dpr);
            if (canvas.width !== pxW || canvas.height !== pxH) {
                canvas.width = pxW;
                canvas.height = pxH;
            }
            ctx.setTransform(pxW / logicalW, 0, 0, pxH / logicalH, 0, 0);
            if (!initial && onResize) onResize();
        }

        resize(true);
        if (window.ResizeObserver) {
            const ro = new ResizeObserver(function () {
                resize(false);
            });
            ro.observe(canvas);
        } else {
            window.addEventListener("resize", function () {
                resize(false);
            });
        }
        return { ctx: ctx, resize: resize };
    }

    function createVisibilityGate(el, onChange) {
        let visible = true;
        if (window.IntersectionObserver) {
            const io = new IntersectionObserver(
                function (entries) {
                    visible = entries[0] ? entries[0].isIntersecting : true;
                    if (onChange) onChange(visible);
                },
                { rootMargin: "120px 0px" }
            );
            io.observe(el);
        }
        return function () {
            return visible && !document.hidden;
        };
    }

    function roundRect(ctx, x, y, w, h, r) {
        r = Math.min(r, w / 2, h / 2);
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.arcTo(x + w, y, x + w, y + h, r);
        ctx.arcTo(x + w, y + h, x, y + h, r);
        ctx.arcTo(x, y + h, x, y, r);
        ctx.arcTo(x, y, x + w, y, r);
        ctx.closePath();
    }

    function drawCard(ctx, x, y, w, h, r, T, opts) {
        opts = opts || {};
        ctx.save();
        if (!opts.flat) {
            ctx.shadowColor = T.shadow;
            ctx.shadowBlur = 8;
            ctx.shadowOffsetY = 2;
        }
        roundRect(ctx, x, y, w, h, r);
        ctx.fillStyle = opts.fill || T.elev;
        ctx.fill();
        ctx.shadowColor = "transparent";
        ctx.lineWidth = opts.lineWidth || 1;
        ctx.strokeStyle = opts.stroke || T.border;
        ctx.stroke();
        ctx.restore();
    }

    function drawLed(ctx, x, y, r, color, on, glow) {
        ctx.save();
        if (on && glow) {
            const g = ctx.createRadialGradient(x, y, 0.5, x, y, r * 3.4);
            g.addColorStop(0, color);
            g.addColorStop(1, "rgba(0,0,0,0)");
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(x, y, r * 3.4, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fillStyle = on ? color : "rgba(128,128,128,0.28)";
        ctx.fill();
        ctx.restore();
    }

    function drawModemPCB(ctx, x, y, w, h, T, opts) {
        opts = opts || {};
        ctx.save();
        // USB-A plug on right or bottom
        if (opts.usbRight) {
            roundRect(ctx, x + w - 2, y + h * 0.35, 13, h * 0.3, 2);
            ctx.fillStyle = T.night ? "#7d8890" : "#b8b0a4";
            ctx.fill();
            ctx.strokeStyle = T.borderStrong;
            ctx.lineWidth = 1;
            ctx.stroke();
        }
        // Brass SMA antenna jack on left
        if (opts.smaLeft) {
            ctx.fillStyle = T.gold;
            roundRect(ctx, x - 11, y + h * 0.25, 12, 10, 2);
            ctx.fill();
            // Small whip antenna going up
            ctx.strokeStyle = T.night ? "#9aa6ae" : "#4b4640";
            ctx.lineWidth = 3;
            ctx.lineCap = "round";
            ctx.beginPath();
            ctx.moveTo(x - 6, y + h * 0.25);
            ctx.lineTo(x - 6, y - 16);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(x - 6, y - 18, 3.2, 0, Math.PI * 2);
            ctx.fillStyle = opts.rfActive ? T.teal : T.inkFaint;
            ctx.fill();
        }

        // Main PCB body
        ctx.shadowColor = T.shadow;
        ctx.shadowBlur = 10;
        ctx.shadowOffsetY = 3;
        roundRect(ctx, x, y, w, h, 8);
        ctx.fillStyle = T.pcb;
        ctx.fill();
        ctx.shadowColor = "transparent";
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = opts.active ? T.teal : T.pcbStroke;
        ctx.stroke();

        // Subtle copper traces
        ctx.strokeStyle = "rgba(255,255,255,0.09)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x + 10, y + 12);
        ctx.lineTo(x + w - 12, y + 12);
        ctx.moveTo(x + 10, y + h - 10);
        ctx.lineTo(x + w - 12, y + h - 10);
        ctx.stroke();

        // Metal RF shield (SIM7600G-H)
        const sx = x + 10;
        const sy = y + 14;
        const sw = w * 0.54;
        const sh = h - 28;
        roundRect(ctx, sx, sy, sw, sh, 4);
        ctx.fillStyle = T.shield;
        ctx.fill();
        ctx.strokeStyle = "rgba(0,0,0,0.22)";
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = T.night ? "#d9e1e6" : "#3a352f";
        ctx.font = "700 8.5px ui-monospace, Menlo, monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("SIM7600", sx + sw / 2, sy + sh / 2 - 5);
        ctx.font = "600 7.5px ui-monospace, Menlo, monospace";
        ctx.fillStyle = T.night ? "#9cb0bc" : "#5e564d";
        ctx.fillText("G-H LTE", sx + sw / 2, sy + sh / 2 + 6);

        // Tello SIM card slot with gold contacts
        const simX = sx + sw + 7;
        const simY = y + 17;
        const simW = w - (simX - x) - 9;
        const simH = h - 38;
        if (simW > 18 && simH > 18) {
            roundRect(ctx, simX, simY, simW, simH, 3);
            ctx.fillStyle = opts.simPulse ? T.amber : "#f0e7d8";
            ctx.fill();
            ctx.strokeStyle = "rgba(0,0,0,0.25)";
            ctx.lineWidth = 0.8;
            ctx.stroke();
            // Gold contact pad
            roundRect(ctx, simX + 4, simY + 5, simW - 8, simH - 10, 2);
            ctx.fillStyle = T.gold;
            ctx.fill();
            ctx.strokeStyle = "rgba(0,0,0,0.22)";
            ctx.beginPath();
            ctx.moveTo(simX + simW / 2, simY + 5);
            ctx.lineTo(simX + simW / 2, simY + simH - 5);
            ctx.moveTo(simX + 4, simY + simH / 2);
            ctx.lineTo(simX + simW - 4, simY + simH / 2);
            ctx.stroke();
        }

        // Status LEDs (PWR + NET)
        drawLed(ctx, x + w - 22, y + h - 10, 2.6, T.green, true, false);
        drawLed(ctx, x + w - 12, y + h - 10, 2.6, T.amber, !!opts.netBlink, !!opts.netBlink);

        ctx.restore();
    }

    function drawCellTower(ctx, cx, bottomY, height, T, active) {
        ctx.save();
        const topY = bottomY - height;
        const baseHalf = height * 0.24;
        const topHalf = 4;

        ctx.strokeStyle = active ? T.teal : T.inkSoft;
        ctx.lineWidth = 1.6;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";

        // Outer legs
        ctx.beginPath();
        ctx.moveTo(cx - baseHalf, bottomY);
        ctx.lineTo(cx - topHalf, topY + 10);
        ctx.moveTo(cx + baseHalf, bottomY);
        ctx.lineTo(cx + topHalf, topY + 10);
        // Mast tip
        ctx.moveTo(cx, topY);
        ctx.lineTo(cx, topY + 14);
        ctx.stroke();

        // Cross bracing
        ctx.lineWidth = 1.1;
        const rungs = 4;
        for (let i = 0; i < rungs; i++) {
            const f0 = i / rungs;
            const f1 = (i + 1) / rungs;
            const y0 = lerp(topY + 12, bottomY, f0);
            const y1 = lerp(topY + 12, bottomY, f1);
            const w0 = lerp(topHalf, baseHalf, f0);
            const w1 = lerp(topHalf, baseHalf, f1);
            ctx.beginPath();
            ctx.moveTo(cx - w0, y0);
            ctx.lineTo(cx + w1, y1);
            ctx.moveTo(cx + w0, y0);
            ctx.lineTo(cx - w1, y1);
            ctx.stroke();
        }

        // Sector antennas at top
        ctx.fillStyle = active ? T.teal : T.inkSoft;
        roundRect(ctx, cx - 10, topY + 4, 3.5, 14, 1.5);
        ctx.fill();
        roundRect(ctx, cx + 6.5, topY + 4, 3.5, 14, 1.5);
        ctx.fill();

        // Beacon tip
        drawLed(ctx, cx, topY, 3.2, active ? T.teal : T.amber, active, active);
        ctx.restore();
    }

    // ════════════════════════════════════════════════════════════════════════
    // VIZ 1: ANATOMY OF A RING (MVNO → Tower RF Paging → Modem → Serial RING)
    // ════════════════════════════════════════════════════════════════════════

    function initPagingViz(root) {
        const W = 680;
        const H = 285;
        const TOTAL_MS = 1850;

        const PHASES = [
            {
                id: 0,
                t: 0.1,
                end: 0.22,
                label: "1. Dial",
                tag: "SIP INVITE",
                color: "teal",
                desc: "Caller dials +1 720-345-4122. Originating network routes the call toward the Tello/T-Mobile core.",
            },
            {
                id: 1,
                t: 0.34,
                end: 0.44,
                label: "2. MVNO Lookup",
                tag: "Tello → T-Mobile HSS",
                color: "amber",
                desc: "Tello is an MVNO on T-Mobile’s towers. The HSS verifies the SIM, and the MME locates the serving cell tower.",
            },
            {
                id: 2,
                t: 0.58,
                end: 0.70,
                label: "3. RF Paging",
                tag: "LTE Paging · 0 B on server",
                color: "teal",
                desc: "The cell tower broadcasts a radio paging frame. The SIM7600’s baseband wakes up — the home server still hears nothing.",
            },
            {
                id: 3,
                t: 0.78,
                end: 0.87,
                label: "4. VoLTE Bearer",
                tag: "QCI-1 IP Voice",
                color: "green",
                desc: "Modem replies over radio to negotiate an all-IP VoLTE voice bearer (no legacy circuit-switched voice channel).",
            },
            {
                id: 4,
                t: 0.96,
                end: 1.0,
                label: "5. Serial RING",
                tag: "/dev/ttyUSB2",
                color: "green",
                desc: "Only now does the modem emit plain-text RING and +CLIP over USB serial into Asterisk’s chan_quectel.",
            },
        ];

        root.innerHTML =
            '<div class="rv-head">' +
            '  <div class="rv-title">Anatomy of a Ring</div>' +
            '  <div class="rv-subtitle rv-mono" data-el="clock">t = 0 ms · 0 bytes on server</div>' +
            "</div>" +
            '<div class="rv-stage is-interactive"><canvas></canvas></div>' +
            '<div class="rv-controls">' +
            '  <button type="button" class="rv-btn is-primary" data-el="play">Ring Modem</button>' +
            '  <div class="rv-slider-wrap">' +
            '    <span class="rv-slider-label">Scrub time</span>' +
            '    <input type="range" class="rv-slider" min="0" max="1000" value="620" data-el="scrub" aria-label="Scrub call setup timeline">' +
            "  </div>" +
            "</div>" +
            '<div class="rv-steps" data-el="steps"></div>' +
            '<div class="rv-readout" data-el="readout"></div>';

        const canvas = root.querySelector("canvas");
        const clockEl = root.querySelector('[data-el="clock"]');
        const playBtn = root.querySelector('[data-el="play"]');
        const scrub = root.querySelector('[data-el="scrub"]');
        const stepsEl = root.querySelector('[data-el="steps"]');
        const readoutEl = root.querySelector('[data-el="readout"]');

        let progress = 0.62; // Start mid-RF-paging so first paint looks alive and legible
        let targetProgress = null;
        let playing = false;
        let lastTs = 0;

        PHASES.forEach(function (ph) {
            const b = document.createElement("button");
            b.type = "button";
            b.className = "rv-step-pill";
            b.textContent = ph.label;
            b.addEventListener("click", function () {
                playing = false;
                playBtn.textContent = "Ring Modem";
                targetProgress = ph.t;
                ensureLoop();
            });
            stepsEl.appendChild(b);
        });
        const stepBtns = stepsEl.querySelectorAll(".rv-step-pill");

        function currentPhase(p) {
            for (let i = 0; i < PHASES.length; i++) {
                if (p <= PHASES[i].end) return PHASES[i];
            }
            return PHASES[PHASES.length - 1];
        }

        function updateUI() {
            const ms = Math.round(progress * TOTAL_MS);
            const serverBytes = progress < 0.87 ? 0 : Math.round(((progress - 0.87) / 0.13) * 34);
            clockEl.textContent = "t = " + ms + " ms · " + serverBytes + " bytes on server";
            scrub.value = String(Math.round(progress * 1000));

            const ph = currentPhase(progress);
            for (let i = 0; i < stepBtns.length; i++) {
                stepBtns[i].classList.toggle("is-active", i === ph.id);
            }
            const tagCls =
                ph.color === "amber" ? " is-amber" : ph.color === "green" ? " is-green" : "";
            readoutEl.innerHTML =
                '<div><span class="rv-readout-tag' +
                tagCls +
                '">' +
                ph.tag +
                "</span>" +
                ph.desc +
                "</div>";
        }

        const { ctx } = setupRetinaCanvas(canvas, W, H, function () {
            draw();
        });

        function draw() {
            const T = getTheme();
            ctx.clearRect(0, 0, W, H);

            // Subtle technical blueprint grid
            ctx.strokeStyle = T.grid;
            ctx.lineWidth = 1;
            for (let gx = 20; gx < W; gx += 28) {
                ctx.beginPath();
                ctx.moveTo(gx, 0);
                ctx.lineTo(gx, H);
                ctx.stroke();
            }
            for (let gy = 20; gy < H; gy += 28) {
                ctx.beginPath();
                ctx.moveTo(0, gy);
                ctx.lineTo(W, gy);
                ctx.stroke();
            }

            // Domain dividers: Carrier Network | Radio Air Gap | Home Rack
            ctx.save();
            ctx.setLineDash([4, 4]);
            ctx.strokeStyle = T.border;
            ctx.beginPath();
            ctx.moveTo(312, 16);
            ctx.lineTo(312, H - 34);
            ctx.moveTo(418, 16);
            ctx.lineTo(418, H - 34);
            ctx.stroke();
            ctx.setLineDash([]);

            ctx.font = "700 9.5px 'PT Sans', sans-serif";
            ctx.fillStyle = T.inkFaint;
            ctx.textAlign = "center";
            ctx.fillText("CARRIER NETWORK (IP / EPC)", 162, 22);
            ctx.fillText("LTE RADIO", 365, 22);
            ctx.fillText("HOME SERVER", 548, 22);
            ctx.restore();

            // ── 1. Caller Phone (x=22..82, y=95..185) ──
            const phoneActive = progress > 0.01;
            drawCard(ctx, 24, 96, 54, 94, 10, T, {
                stroke: phoneActive ? T.teal : T.border,
                lineWidth: phoneActive ? 1.5 : 1,
            });
            // Phone screen
            roundRect(ctx, 30, 108, 42, 66, 4);
            ctx.fillStyle = T.screenBg;
            ctx.fill();
            // Speaker notch
            roundRect(ctx, 45, 101, 12, 2.5, 1.5);
            ctx.fillStyle = T.inkFaint;
            ctx.fill();
            // Calling indicator on screen
            ctx.fillStyle = "#e6decf";
            ctx.font = "700 7.5px ui-monospace, Menlo, monospace";
            ctx.textAlign = "center";
            ctx.fillText("CALLING", 51, 128);
            ctx.fillStyle = "#7ec4dc";
            ctx.font = "600 6.8px ui-monospace, Menlo, monospace";
            ctx.fillText("720-345", 51, 140);
            ctx.fillText("4122", 51, 149);
            // Green handset pill
            roundRect(ctx, 39, 158, 24, 9, 4.5);
            ctx.fillStyle = T.green;
            ctx.fill();
            // Caption
            ctx.fillStyle = T.inkSoft;
            ctx.font = "700 10.5px 'PT Sans', sans-serif";
            ctx.fillText("Caller", 51, 206);

            // ── Wire: Phone → Carrier Core ──
            const wire1Y = 142;
            ctx.strokeStyle = progress >= 0.02 ? T.teal : T.border;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(78, wire1Y);
            ctx.lineTo(126, wire1Y);
            ctx.stroke();

            if (progress > 0.01 && progress < 0.28) {
                const f = clamp((progress - 0.01) / 0.22, 0, 1);
                const px = lerp(80, 124, f);
                ctx.beginPath();
                ctx.arc(px, wire1Y, 4.5, 0, Math.PI * 2);
                ctx.fillStyle = T.teal;
                ctx.fill();
                ctx.font = "700 8.5px ui-monospace, Menlo, monospace";
                ctx.fillStyle = T.teal;
                ctx.fillText("INVITE", px, wire1Y - 11);
            }

            // ── 2. Carrier Core (T-Mobile EPC + Tello MVNO) ──
            const coreActive = progress >= 0.18 && progress <= 0.88;
            drawCard(ctx, 126, 76, 122, 132, 9, T, {
                stroke: coreActive ? T.amber : T.border,
                lineWidth: coreActive ? 1.5 : 1,
            });
            ctx.fillStyle = T.ink;
            ctx.font = "700 10.5px 'PT Sans', sans-serif";
            ctx.textAlign = "center";
            ctx.fillText("T-Mobile Core", 187, 94);

            // Nested Tello MVNO box
            const mvnoLit = progress >= 0.20 && progress <= 0.48;
            drawCard(ctx, 138, 105, 98, 40, 6, T, {
                flat: true,
                fill: mvnoLit ? T.amberFill : T.bg,
                stroke: mvnoLit ? T.amber : T.border,
            });
            ctx.fillStyle = mvnoLit ? T.amber : T.ink;
            ctx.font = "700 9.5px 'PT Sans', sans-serif";
            ctx.fillText("Tello (MVNO)", 187, 121);
            ctx.font = "600 8px ui-monospace, Menlo, monospace";
            ctx.fillStyle = T.inkSoft;
            ctx.fillText(mvnoLit ? "SIM OK · Wholesale" : "Subscriber HSS", 187, 134);

            // MME / IMS paging block
            const mmeLit = progress >= 0.34 && progress <= 0.86;
            drawCard(ctx, 138, 154, 98, 42, 6, T, {
                flat: true,
                fill: mmeLit ? T.tealFill : T.bg,
                stroke: mmeLit ? T.teal : T.border,
            });
            ctx.fillStyle = mmeLit ? T.teal : T.ink;
            ctx.font = "700 9.5px 'PT Sans', sans-serif";
            ctx.fillText("IMS / MME", 187, 170);
            ctx.font = "600 8px ui-monospace, Menlo, monospace";
            ctx.fillStyle = T.inkSoft;
            ctx.fillText(
                progress >= 0.68
                    ? "QCI-1 VoLTE"
                    : progress >= 0.38
                    ? "S1AP Page → TA"
                    : "Idle Tracking",
                187,
                184
            );

            ctx.fillStyle = T.inkSoft;
            ctx.font = "700 10.5px 'PT Sans', sans-serif";
            ctx.fillText("Carrier Core", 187, 224);

            // ── Backhaul Fiber: Core → Cell Tower ──
            ctx.strokeStyle = progress >= 0.38 ? T.teal : T.border;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(248, 175);
            ctx.lineTo(286, 175);
            ctx.stroke();
            if (progress >= 0.36 && progress <= 0.50) {
                const f = clamp((progress - 0.36) / 0.14, 0, 1);
                const px = lerp(250, 286, f);
                ctx.beginPath();
                ctx.arc(px, 175, 4, 0, Math.PI * 2);
                ctx.fillStyle = T.amber;
                ctx.fill();
            }

            // ── 3. Cell Tower (cx = 294) ──
            const towerActive = progress >= 0.42;
            drawCellTower(ctx, 294, 198, 108, T, towerActive);
            ctx.fillStyle = T.inkSoft;
            ctx.font = "700 10.5px 'PT Sans', sans-serif";
            ctx.textAlign = "center";
            ctx.fillText("Cell Tower", 294, 214);

            // ── RF Electromagnetic Wavefronts across Air Gap (x = 294 → 432) ──
            // Downlink paging arcs (teal) during 0.42..0.78
            if (progress >= 0.42) {
                const rfPhase = clamp((progress - 0.42) / 0.28, 0, 1);
                const originX = 294;
                const originY = 98;
                for (let w = 0; w < 5; w++) {
                    const local = rfPhase * 1.45 - w * 0.22;
                    if (local <= 0 || local >= 1.15) continue;
                    const r = 16 + local * 124;
                    const alpha = Math.sin(clamp(local, 0, 1) * Math.PI) * 0.82;
                    ctx.save();
                    ctx.beginPath();
                    ctx.arc(originX, originY, r, -0.34, 0.42);
                    ctx.strokeStyle = T.teal;
                    ctx.globalAlpha = alpha;
                    ctx.lineWidth = 2.4;
                    ctx.stroke();
                    ctx.restore();
                }
                if (progress < 0.72) {
                    ctx.fillStyle = T.teal;
                    ctx.font = "700 8.5px ui-monospace, Menlo, monospace";
                    ctx.textAlign = "center";
                    ctx.fillText("RF PAGING", 365, 86);
                }
            }

            // Uplink VoLTE QCI-1 response arcs (green) during 0.68..0.90
            if (progress >= 0.68) {
                const ulPhase = clamp((progress - 0.68) / 0.20, 0, 1);
                const originX = 431;
                const originY = 104;
                for (let w = 0; w < 4; w++) {
                    const local = ulPhase * 1.35 - w * 0.24;
                    if (local <= 0 || local >= 1.1) continue;
                    const r = 14 + local * 118;
                    const alpha = Math.sin(clamp(local, 0, 1) * Math.PI) * 0.85;
                    ctx.save();
                    ctx.beginPath();
                    ctx.arc(originX, originY, r, Math.PI - 0.36, Math.PI + 0.32);
                    ctx.strokeStyle = T.green;
                    ctx.globalAlpha = alpha;
                    ctx.lineWidth = 2.2;
                    ctx.stroke();
                    ctx.restore();
                }
                if (progress < 0.90) {
                    ctx.fillStyle = T.green;
                    ctx.font = "700 8.5px ui-monospace, Menlo, monospace";
                    ctx.textAlign = "center";
                    ctx.fillText("VoLTE QCI-1", 365, 178);
                }
            }

            // ── 4. SIM7600G-H USB Modem (x=438..532, y=104..176) ──
            const modemAwake = progress >= 0.60;
            drawModemPCB(ctx, 438, 108, 94, 70, T, {
                smaLeft: true,
                usbRight: true,
                active: modemAwake,
                rfActive: progress >= 0.56,
                simPulse: progress >= 0.62 && progress <= 0.78,
                netBlink: progress >= 0.60 && Math.floor(progress * 24) % 2 === 0,
            });
            ctx.fillStyle = T.inkSoft;
            ctx.font = "700 10.5px 'PT Sans', sans-serif";
            ctx.textAlign = "center";
            ctx.fillText("USB Modem", 485, 196);

            // ── USB Serial Wire: Modem → Server (/dev/ttyUSB2) ──
            const serialLive = progress >= 0.86;
            ctx.strokeStyle = serialLive ? T.green : T.border;
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            ctx.moveTo(543, 143);
            ctx.lineTo(566, 143);
            ctx.stroke();

            if (serialLive && progress < 0.98) {
                const sf = clamp((progress - 0.86) / 0.11, 0, 1);
                ctx.beginPath();
                ctx.arc(lerp(543, 566, sf), 143, 4, 0, Math.PI * 2);
                ctx.fillStyle = T.green;
                ctx.fill();
            }

            // ── 5. Home Server Terminal Card (x=566..662, y=94..192) ──
            drawCard(ctx, 566, 94, 98, 98, 8, T, {
                fill: T.screenBg,
                stroke: serialLive ? T.green : T.border,
                lineWidth: serialLive ? 1.6 : 1,
            });
            ctx.fillStyle = "rgba(230, 222, 207, 0.55)";
            ctx.font = "700 8px ui-monospace, Menlo, monospace";
            ctx.textAlign = "left";
            ctx.fillText("/dev/ttyUSB2", 574, 110);

            if (!serialLive) {
                ctx.fillStyle = "rgba(230, 222, 207, 0.35)";
                ctx.font = "500 8.5px ui-monospace, Menlo, monospace";
                ctx.fillText("(silent)", 574, 134);
                ctx.fillText("0 bytes", 574, 148);
            } else {
                const rev = clamp((progress - 0.86) / 0.12, 0, 1);
                ctx.fillStyle = "#58b994";
                ctx.font = "700 10px ui-monospace, Menlo, monospace";
                ctx.fillText("RING", 574, 132);
                if (rev > 0.35) {
                    ctx.fillStyle = "#e8ad5c";
                    ctx.font = "600 8px ui-monospace, Menlo, monospace";
                    ctx.fillText("+CLIP:", 574, 148);
                    ctx.fillStyle = "#e6decf";
                    ctx.fillText('"+1555123', 574, 160);
                    ctx.fillText('4567",145', 574, 171);
                }
            }
            ctx.fillStyle = T.inkSoft;
            ctx.font = "700 10.5px 'PT Sans', sans-serif";
            ctx.textAlign = "center";
            ctx.fillText("Server", 615, 209);

            // ── Bottom Progress Rail inside Canvas ──
            const railX = 24;
            const railW = W - 48;
            const railY = H - 20;
            ctx.strokeStyle = T.border;
            ctx.lineWidth = 4;
            ctx.lineCap = "round";
            ctx.beginPath();
            ctx.moveTo(railX, railY);
            ctx.lineTo(railX + railW, railY);
            ctx.stroke();

            ctx.strokeStyle = T.teal;
            ctx.beginPath();
            ctx.moveTo(railX, railY);
            ctx.lineTo(railX + railW * progress, railY);
            ctx.stroke();

            // Milestone notches
            for (let i = 0; i < PHASES.length; i++) {
                const mx = railX + railW * PHASES[i].t;
                ctx.beginPath();
                ctx.arc(mx, railY, 3.2, 0, Math.PI * 2);
                ctx.fillStyle = progress >= PHASES[i].t - 0.02 ? T.teal : T.elev;
                ctx.fill();
                ctx.strokeStyle = T.borderStrong;
                ctx.lineWidth = 1;
                ctx.stroke();
            }

            // Scrubber puck
            const px = railX + railW * progress;
            ctx.beginPath();
            ctx.arc(px, railY, 6.5, 0, Math.PI * 2);
            ctx.fillStyle = T.elev;
            ctx.fill();
            ctx.strokeStyle = T.teal;
            ctx.lineWidth = 2.5;
            ctx.stroke();
        }

        const isVisible = createVisibilityGate(root, function (vis) {
            if (vis && (playing || targetProgress !== null)) ensureLoop();
        });

        let rafId = 0;
        function tick(ts) {
            rafId = 0;
            if (!isVisible()) return;
            const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
            lastTs = ts;

            let needMore = false;
            if (playing) {
                progress += dt * 0.22;
                if (progress >= 1) {
                    progress = 1;
                    playing = false;
                    playBtn.textContent = "↻ Replay Ring";
                } else {
                    needMore = true;
                }
            } else if (targetProgress !== null) {
                const diff = targetProgress - progress;
                if (Math.abs(diff) < 0.003) {
                    progress = targetProgress;
                    targetProgress = null;
                } else {
                    progress += diff * Math.min(1, dt * 10);
                    needMore = true;
                }
            }

            updateUI();
            draw();
            if (needMore) rafId = requestAnimationFrame(tick);
        }

        function ensureLoop() {
            if (!rafId) {
                lastTs = 0;
                rafId = requestAnimationFrame(tick);
            }
        }

        playBtn.addEventListener("click", function () {
            if (playing) {
                playing = false;
                playBtn.textContent = "Ring Modem";
                return;
            }
            if (progress >= 0.98) progress = 0;
            targetProgress = null;
            playing = true;
            playBtn.textContent = "❚❚ Pause";
            ensureLoop();
        });

        scrub.addEventListener("input", function () {
            playing = false;
            targetProgress = null;
            playBtn.textContent = "Ring Modem";
            progress = Number(scrub.value) / 1000;
            updateUI();
            draw();
        });

        // Direct canvas drag-to-scrub
        let dragging = false;
        function scrubFromPointer(e) {
            const rect = canvas.getBoundingClientRect();
            const rel = clamp((e.clientX - rect.left - 18) / (rect.width - 36), 0, 1);
            playing = false;
            targetProgress = null;
            playBtn.textContent = "Ring Modem";
            progress = rel;
            updateUI();
            draw();
        }
        canvas.addEventListener("pointerdown", function (e) {
            dragging = true;
            canvas.setPointerCapture(e.pointerId);
            scrubFromPointer(e);
        });
        canvas.addEventListener("pointermove", function (e) {
            if (dragging) scrubFromPointer(e);
        });
        canvas.addEventListener("pointerup", function () {
            dragging = false;
        });

        onThemeChange(draw);
        updateUI();
        draw();
    }

    // ════════════════════════════════════════════════════════════════════════
    // VIZ 2: CALL PIPELINE, WHITELIST GATE & THE AT+CPCMREG=0 TRAP
    // ════════════════════════════════════════════════════════════════════════

    function initPipelineViz(root) {
        const W = 680;
        const H = 350;

        root.innerHTML =
            '<div class="rv-head">' +
            '  <div class="rv-title">Inside the Call Pipeline &amp; the AT+CPCMREG=0 Trap</div>' +
            '  <div class="rv-subtitle rv-mono" data-el="status">Call #1 · Live PCM Audio</div>' +
            "</div>" +
            '<div class="rv-stage"><canvas></canvas></div>' +
            '<div class="rv-controls rv-controls-between">' +
            '  <div class="rv-segmented" data-el="caller">' +
            '    <button type="button" data-val="allowed" class="is-active">+1 555-123-4567 (Whitelisted)</button>' +
            '    <button type="button" data-val="stranger">+1 720-555-0199 (Stranger)</button>' +
            "  </div>" +
            '  <label class="rv-toggle" data-el="cleanup-wrap">' +
            '    <input type="checkbox" checked data-el="cleanup">' +
            '    <span class="rv-toggle-track"></span>' +
            '    <span><code>h</code> exten: <code>AT+CPCMREG=0</code></span>' +
            "  </label>" +
            "</div>" +
            '<div class="rv-controls">' +
            '  <button type="button" class="rv-btn is-primary" data-el="call-action">Hang Up Call #1</button>' +
            '  <button type="button" class="rv-btn" data-el="demo-bug">Simulate Missing AT+CPCMREG=0 Bug</button>' +
            "</div>" +
            '<div class="rv-readout" data-el="readout"></div>' +
            '<div class="rv-latency" data-el="latency"></div>';

        const canvas = root.querySelector("canvas");
        const statusEl = root.querySelector('[data-el="status"]');
        const callerWrap = root.querySelector('[data-el="caller"]');
        const cleanupInput = root.querySelector('[data-el="cleanup"]');
        const callBtn = root.querySelector('[data-el="call-action"]');
        const bugBtn = root.querySelector('[data-el="demo-bug"]');
        const readoutEl = root.querySelector('[data-el="readout"]');
        const latencyEl = root.querySelector('[data-el="latency"]');

        // State
        let caller = "allowed"; // "allowed" | "stranger"
        let gateAngle = 0; // 0 = upper (allowed), 1 = lower (rickroll)
        let callCount = 1;
        let callState = "active"; // "active" | "hungup"
        let pcmStuck = false; // true if previous call hung up without AT+CPCMREG=0
        let cleanupPulse = 0; // 0..1 animation when AT+CPCMREG=0 fires
        let animTime = 0;
        let bugTimer = null;

        function updateUI() {
            const isMutedBug = callState === "active" && pcmStuck;

            if (callState === "active") {
                callBtn.textContent = "Hang Up Call #" + callCount;
                if (isMutedBug) {
                    statusEl.textContent = "Call #" + callCount + " · MUTED (PCM stuck!)";
                } else {
                    statusEl.textContent =
                        "Call #" +
                        callCount +
                        (caller === "allowed"
                            ? " · AudioSocket + GPT-Live"
                            : " · Playback(custom/rickroll)");
                }
            } else {
                callBtn.textContent = "Place Call #" + (callCount + 1);
                statusEl.textContent = pcmStuck
                    ? "Idle · Warning: PCM path still latched!"
                    : "Idle · Modem PCM cleanly reset";
            }

            if (isMutedBug) {
                readoutEl.innerHTML =
                    '<div><span class="rv-readout-tag is-coral">MUTED CALL</span>' +
                    "Call #" +
                    callCount +
                    " answered over <code>/dev/ttyUSB2</code>, but because Call #" +
                    (callCount - 1) +
                    " skipped <code>AT+CPCMREG=0</code> on hangup, the SIM7600’s <code>/dev/ttyUSB4</code> PCM audio path came up dead silent. Re-enable the toggle to reset it.</div>";
            } else if (callState === "hungup") {
                if (pcmStuck) {
                    readoutEl.innerHTML =
                        '<div><span class="rv-readout-tag is-amber">PCM LATCHED</span>' +
                        "Call #" +
                        callCount +
                        " ended without running <code>AT+CPCMREG=0</code>. The modem’s USB PCM interface is stuck open — click <strong>Place Call #" +
                        (callCount + 1) +
                        "</strong> to watch the next call come up muted.</div>";
                } else {
                    readoutEl.innerHTML =
                        '<div><span class="rv-readout-tag is-green">CLEAN TEARDOWN</span>' +
                        "The <code>h</code> hangup extension ran <code>AT+CPCMREG=0</code> over <code>/dev/ttyUSB2</code>, cleanly tearing down the modem’s PCM path so Call #" +
                        (callCount + 1) +
                        " comes up with live audio.</div>";
                }
            } else if (caller === "allowed") {
                readoutEl.innerHTML =
                    '<div><span class="rv-readout-tag">WHITELISTED</span>' +
                    "<code>FILTER(0-9)</code> matches <code>15551234567</code> → Asterisk mints a UUID, POSTs <code>/identify</code>, and streams 16 kHz <code>slin16</code> audio over AudioSocket to GPT-Live.</div>";
            } else {
                readoutEl.innerHTML =
                    '<div><span class="rv-readout-tag is-amber">RICKROLLED</span>' +
                    "<code>17205550199</code> is not on the whitelist → the dialplan gate swings to <code>Playback(custom/rickroll)</code> and hangs up without touching the voice bridge.</div>";
            }

            // Latency breakdown bar
            const T = getTheme();
            if (caller === "allowed") {
                const segs = [
                    { name: "VoLTE RF", ms: 90, color: T.teal },
                    { name: "USB slin16 + Asterisk", ms: 50, color: T.green },
                    { name: "AudioSocket + /identify", ms: 25, color: T.purple },
                    { name: "GPT-Live first token", ms: 480, color: T.amber },
                    { name: "Return audio", ms: 140, color: T.coral },
                ];
                const total = segs.reduce(function (s, x) {
                    return s + x.ms;
                }, 0);
                latencyEl.innerHTML =
                    '<div class="rv-latency-head">' +
                    "<span><strong>Why there’s a pause before the first word</strong> (approx. round-trip budget)</span>" +
                    '<span class="rv-mono">~' +
                    total +
                    " ms</span></div>" +
                    '<div class="rv-latency-bar">' +
                    segs
                        .map(function (s) {
                            return (
                                '<div class="rv-latency-seg" title="' +
                                s.name +
                                ": " +
                                s.ms +
                                ' ms" style="width:' +
                                ((s.ms / total) * 100).toFixed(1) +
                                "%;background:" +
                                s.color +
                                '"></div>'
                            );
                        })
                        .join("") +
                    "</div>" +
                    '<div class="rv-latency-legend">' +
                    segs
                        .map(function (s) {
                            return (
                                '<span><span class="rv-dot" style="background:' +
                                s.color +
                                '"></span>' +
                                s.name +
                                " (" +
                                s.ms +
                                " ms)</span>"
                            );
                        })
                        .join("") +
                    "</div>";
            } else {
                const segs = [
                    { name: "VoLTE RF", ms: 90, color: T.teal },
                    { name: "USB slin16 + Asterisk", ms: 50, color: T.green },
                    { name: "Local Playback(rickroll)", ms: 20, color: T.amber },
                ];
                const total = 160;
                latencyEl.innerHTML =
                    '<div class="rv-latency-head">' +
                    "<span><strong>Local Rickroll path</strong> (never leaves Asterisk)</span>" +
                    '<span class="rv-mono">~' +
                    total +
                    " ms</span></div>" +
                    '<div class="rv-latency-bar">' +
                    segs
                        .map(function (s) {
                            return (
                                '<div class="rv-latency-seg" style="width:' +
                                ((s.ms / 785) * 100).toFixed(1) +
                                "%;background:" +
                                s.color +
                                '"></div>'
                            );
                        })
                        .join("") +
                    "</div>" +
                    '<div class="rv-latency-legend">' +
                    segs
                        .map(function (s) {
                            return (
                                '<span><span class="rv-dot" style="background:' +
                                s.color +
                                '"></span>' +
                                s.name +
                                " (" +
                                s.ms +
                                " ms)</span>"
                            );
                        })
                        .join("") +
                    "</div>";
            }
        }

        const { ctx } = setupRetinaCanvas(canvas, W, H, function () {
            draw();
        });

        function drawSinePipe(x0, y0, x1, y1, color, active, phase, amp) {
            ctx.save();
            ctx.strokeStyle = active ? color : getTheme().border;
            ctx.lineWidth = active ? 2 : 1.5;
            if (!active) {
                ctx.beginPath();
                ctx.moveTo(x0, y0);
                ctx.lineTo(x1, y1);
                ctx.stroke();
                ctx.restore();
                return;
            }
            const dx = x1 - x0;
            const dy = y1 - y0;
            const len = Math.hypot(dx, dy);
            const ux = dx / len;
            const uy = dy / len;
            const nx = -uy;
            const ny = ux;
            ctx.beginPath();
            const steps = Math.max(24, Math.floor(len / 3));
            for (let i = 0; i <= steps; i++) {
                const f = i / steps;
                const env = Math.sin(f * Math.PI);
                const wave = Math.sin(f * len * 0.16 - phase) * amp * (0.35 + 0.65 * env);
                const px = x0 + dx * f + nx * wave;
                const py = y0 + dy * f + ny * wave;
                if (i === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
            }
            ctx.stroke();
            ctx.restore();
        }

        function draw() {
            const T = getTheme();
            ctx.clearRect(0, 0, W, H);

            // Grid
            ctx.strokeStyle = T.grid;
            ctx.lineWidth = 1;
            for (let gx = 20; gx < W; gx += 28) {
                ctx.beginPath();
                ctx.moveTo(gx, 0);
                ctx.lineTo(gx, H);
                ctx.stroke();
            }
            for (let gy = 20; gy < H; gy += 28) {
                ctx.beginPath();
                ctx.moveTo(0, gy);
                ctx.lineTo(W, gy);
                ctx.stroke();
            }

            const isActive = callState === "active";
            const isMuted = isActive && pcmStuck;
            const audioFlowing = isActive && !pcmStuck;

            // ── 1. SIM7600G-H Modem (left) ──
            drawModemPCB(ctx, 20, 128, 96, 86, T, {
                smaLeft: false,
                usbRight: false,
                active: isActive,
                netBlink: isActive && Math.floor(animTime * 3) % 2 === 0,
            });
            ctx.fillStyle = T.ink;
            ctx.font = "700 10.5px 'PT Sans', sans-serif";
            ctx.textAlign = "center";
            ctx.fillText("SIM7600G-H", 68, 232);
            ctx.fillStyle = T.inkFaint;
            ctx.font = "600 8.5px ui-monospace, Menlo, monospace";
            ctx.fillText("USB Cellular Modem", 68, 245);

            // ── 3 USB Serial Pipes: Modem (x=116) → chan_quectel (x=218) ──
            const yAT = 144;
            const yPCM = 172;
            const yPDU = 200;

            // ttyUSB2 (AT Control)
            ctx.strokeStyle = isActive || cleanupPulse > 0 ? T.teal : T.border;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(116, yAT);
            ctx.lineTo(218, yAT);
            ctx.stroke();
            ctx.fillStyle = T.teal;
            ctx.font = "700 8.5px ui-monospace, Menlo, monospace";
            ctx.textAlign = "center";
            ctx.fillText("/dev/ttyUSB2", 167, yAT - 7);

            // Moving AT pulse or AT+CPCMREG=0 teardown pulse
            if (cleanupPulse > 0) {
                const px = lerp(216, 118, cleanupPulse);
                ctx.beginPath();
                ctx.arc(px, yAT, 5, 0, Math.PI * 2);
                ctx.fillStyle = T.green;
                ctx.fill();
                ctx.fillStyle = T.green;
                ctx.font = "700 8px ui-monospace, Menlo, monospace";
                ctx.fillText("AT+CPCMREG=0", 167, yAT - 19);
            } else if (isActive) {
                const f = (animTime * 0.7) % 1;
                ctx.beginPath();
                ctx.arc(lerp(120, 214, f), yAT, 3.3, 0, Math.PI * 2);
                ctx.fillStyle = T.teal;
                ctx.fill();
            }

            // ttyUSB4 (slin16 PCM audio)
            if (isMuted) {
                // Dead flatline in coral
                ctx.strokeStyle = T.coral;
                ctx.lineWidth = 2.2;
                ctx.setLineDash([4, 3]);
                ctx.beginPath();
                ctx.moveTo(116, yPCM);
                ctx.lineTo(218, yPCM);
                ctx.stroke();
                ctx.setLineDash([]);
                // Warning latch pill on modem edge
                roundRect(ctx, 128, yPCM - 9, 78, 17, 4);
                ctx.fillStyle = T.coral;
                ctx.fill();
                ctx.fillStyle = "#fff";
                ctx.font = "700 8px ui-monospace, Menlo, monospace";
                ctx.textAlign = "center";
                ctx.textBaseline = "middle";
                ctx.fillText("PCM MUTED", 167, yPCM - 0.5);
                ctx.textBaseline = "alphabetic";
            } else if (pcmStuck && !isActive) {
                ctx.strokeStyle = T.amber;
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.moveTo(116, yPCM);
                ctx.lineTo(218, yPCM);
                ctx.stroke();
                roundRect(ctx, 124, yPCM - 9, 86, 17, 4);
                ctx.fillStyle = T.amber;
                ctx.fill();
                ctx.fillStyle = "#141414";
                ctx.font = "700 7.8px ui-monospace, Menlo, monospace";
                ctx.textAlign = "center";
                ctx.textBaseline = "middle";
                ctx.fillText("PCM LATCHED!", 167, yPCM - 0.5);
                ctx.textBaseline = "alphabetic";
            } else {
                drawSinePipe(116, yPCM, 218, yPCM, T.green, audioFlowing, animTime * 8, 5.5);
                ctx.fillStyle = audioFlowing ? T.green : T.inkFaint;
                ctx.font = "700 8.5px ui-monospace, Menlo, monospace";
                ctx.textAlign = "center";
                ctx.fillText("/dev/ttyUSB4 (slin16)", 167, yPCM + 15);
            }

            // ttyUSB3 (spare PDU)
            ctx.save();
            ctx.strokeStyle = T.border;
            ctx.setLineDash([3, 3]);
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(116, yPDU);
            ctx.lineTo(218, yPDU);
            ctx.stroke();
            ctx.restore();
            ctx.fillStyle = T.inkFaint;
            ctx.font = "600 8px ui-monospace, Menlo, monospace";
            ctx.textAlign = "center";
            ctx.fillText("/dev/ttyUSB3 (raw PDU)", 167, yPDU + 13);

            // ── 2. chan_quectel box (x=218..304, y=126..214) ──
            drawCard(ctx, 218, 126, 86, 88, 8, T, {
                stroke: isActive ? T.teal : T.border,
                lineWidth: isActive ? 1.5 : 1,
            });
            ctx.fillStyle = T.ink;
            ctx.font = "700 10px ui-monospace, Menlo, monospace";
            ctx.textAlign = "center";
            ctx.fillText("chan_quectel", 261, 152);
            ctx.fillStyle = T.inkSoft;
            ctx.font = "600 8.5px 'PT Sans', sans-serif";
            ctx.fillText("AT ↔ Frames", 261, 169);
            ctx.fillStyle = T.inkFaint;
            ctx.font = "600 8px ui-monospace, Menlo, monospace";
            ctx.fillText("slin16 = yes", 261, 186);
            ctx.fillText("quectel0", 261, 199);

            // Bridge wire chan_quectel → Asterisk
            drawSinePipe(304, 170, 342, 170, T.green, audioFlowing, animTime * 8, 4.5);

            // ── 3. Asterisk [from-dongle] Mechanical Switch Gate (x=342..468, y=94..252) ──
            drawCard(ctx, 342, 92, 128, 162, 10, T, {
                stroke: isActive ? T.teal : T.border,
                lineWidth: isActive ? 1.5 : 1,
            });
            ctx.fillStyle = T.teal;
            ctx.font = "700 9.5px ui-monospace, Menlo, monospace";
            ctx.textAlign = "center";
            ctx.fillText("[from-dongle]", 406, 111);
            ctx.fillStyle = T.inkFaint;
            ctx.font = "600 8px 'PT Sans', sans-serif";
            ctx.fillText("Asterisk 23.1.0", 406, 123);

            // Caller ID chip inside Asterisk
            roundRect(ctx, 354, 132, 104, 22, 5);
            ctx.fillStyle = T.bg;
            ctx.fill();
            ctx.strokeStyle = T.border;
            ctx.lineWidth = 1;
            ctx.stroke();
            ctx.fillStyle = T.ink;
            ctx.font = "700 8.5px ui-monospace, Menlo, monospace";
            ctx.fillText(
                caller === "allowed" ? "CID: 15551234567" : "CID: 17205550199",
                406,
                146
            );

            // Mechanical pivot switch (pivot at 366, 192; upper contact 448, 168; lower contact 448, 220)
            const pivotX = 368;
            const pivotY = 194;
            const upperY = 170;
            const lowerY = 222;
            const tipX = 446;
            const tipY = lerp(upperY, lowerY, gateAngle);

            // Contact terminals
            ctx.beginPath();
            ctx.arc(tipX, upperY, 4.5, 0, Math.PI * 2);
            ctx.fillStyle = gateAngle < 0.2 ? T.teal : T.borderStrong;
            ctx.fill();
            ctx.beginPath();
            ctx.arc(tipX, lowerY, 4.5, 0, Math.PI * 2);
            ctx.fillStyle = gateAngle > 0.8 ? T.amber : T.borderStrong;
            ctx.fill();

            // Labels
            ctx.font = "700 7.8px ui-monospace, Menlo, monospace";
            ctx.textAlign = "right";
            ctx.fillStyle = gateAngle < 0.2 ? T.teal : T.inkFaint;
            ctx.fillText("allowed", tipX - 8, upperY - 4);
            ctx.fillStyle = gateAngle > 0.8 ? T.amber : T.inkFaint;
            ctx.fillText("rickroll", tipX - 8, lowerY + 12);

            // Pivoting brass/teal lever arm
            ctx.strokeStyle = gateAngle < 0.5 ? T.teal : T.amber;
            ctx.lineWidth = 4;
            ctx.lineCap = "round";
            ctx.beginPath();
            ctx.moveTo(pivotX, pivotY);
            ctx.lineTo(tipX, tipY);
            ctx.stroke();

            // Pivot screw
            ctx.beginPath();
            ctx.arc(pivotX, pivotY, 6, 0, Math.PI * 2);
            ctx.fillStyle = T.elev;
            ctx.fill();
            ctx.strokeStyle = T.borderStrong;
            ctx.lineWidth = 1.6;
            ctx.stroke();

            // h-exten footer badge inside Asterisk
            const hOn = cleanupInput.checked;
            roundRect(ctx, 352, 264, 110, 22, 5);
            ctx.fillStyle = hOn ? T.greenFill : T.coralFill;
            ctx.fill();
            ctx.strokeStyle = hOn ? T.green : T.coral;
            ctx.lineWidth = 1;
            ctx.stroke();
            ctx.fillStyle = hOn ? T.green : T.coral;
            ctx.font = "700 8px ui-monospace, Menlo, monospace";
            ctx.textAlign = "center";
            ctx.fillText(hOn ? "h: AT+CPCMREG=0 ✓" : "h: cleanup OFF ✗", 407, 278);

            // ── 4A. Upper Track: AudioSocket + /identify → GPT-Live Bridge ──
            const upperActive = caller === "allowed" && isActive;
            // Side-channel /identify HTTP arc
            ctx.save();
            ctx.strokeStyle = upperActive ? T.purple : T.border;
            ctx.lineWidth = 1.5;
            ctx.setLineDash([4, 3]);
            ctx.beginPath();
            ctx.moveTo(446, 92);
            ctx.quadraticCurveTo(508, 42, 560, 74);
            ctx.stroke();
            ctx.restore();
            ctx.fillStyle = upperActive ? T.purple : T.inkFaint;
            ctx.font = "700 8px ui-monospace, Menlo, monospace";
            ctx.textAlign = "center";
            ctx.fillText("HTTP /identify?uuid&cid", 516, 49);

            // AudioSocket TCP audio pipe (470, 128 → 522, 128)
            drawSinePipe(470, 126, 526, 126, T.teal, upperActive && !isMuted, animTime * 9, 4.5);
            drawSinePipe(526, 144, 470, 144, T.amber, upperActive && !isMuted, animTime * 9, 4.5);
            ctx.fillStyle = upperActive ? T.teal : T.inkFaint;
            ctx.font = "700 7.5px ui-monospace, Menlo, monospace";
            ctx.fillText("TCP :9092", 498, 114);

            // GPT-Live Bridge Card (x=526..660, y=74..176)
            drawCard(ctx, 526, 74, 134, 102, 9, T, {
                fill: upperActive ? T.elevHi : T.elev,
                stroke: upperActive ? T.teal : T.border,
                lineWidth: upperActive ? 1.6 : 1,
            });
            ctx.fillStyle = upperActive ? T.teal : T.inkSoft;
            ctx.font = "700 10.5px 'PT Sans', sans-serif";
            ctx.textAlign = "center";
            ctx.fillText("GPT-Live Bridge", 593, 94);
            ctx.fillStyle = T.inkSoft;
            ctx.font = "600 8.5px ui-monospace, Menlo, monospace";
            ctx.fillText("AudioSocket + Memory", 593, 109);

            // Mini AI voice equalizer bars
            for (let b = 0; b < 9; b++) {
                const bx = 546 + b * 11;
                const bh =
                    upperActive && !isMuted
                        ? 8 + Math.abs(Math.sin(animTime * 6 + b * 0.9)) * 22
                        : 4;
                roundRect(ctx, bx, 142 - bh / 2, 6, bh, 3);
                ctx.fillStyle = upperActive && !isMuted ? T.amber : T.borderStrong;
                ctx.fill();
            }
            ctx.fillStyle = upperActive ? T.amber : T.inkFaint;
            ctx.font = "600 8px ui-monospace, Menlo, monospace";
            ctx.fillText(
                upperActive && !isMuted
                    ? "“Hey Navan! Good to hear...”"
                    : upperActive
                    ? "(caller hears silence)"
                    : "standby",
                593,
                166
            );

            // ── 4B. Lower Track: Rickroll Playback Card (x=526..660, y=206..292) ──
            const lowerActive = caller === "stranger" && isActive;
            drawSinePipe(526, 238, 470, 238, T.amber, lowerActive && !isMuted, animTime * 11, 5);
            drawCard(ctx, 526, 204, 134, 86, 9, T, {
                fill: lowerActive ? T.amberFill : T.elev,
                stroke: lowerActive ? T.amber : T.border,
                lineWidth: lowerActive ? 1.6 : 1,
            });
            ctx.fillStyle = lowerActive ? T.amber : T.inkSoft;
            ctx.font = "700 10.5px 'PT Sans', sans-serif";
            ctx.textAlign = "center";
            ctx.fillText("custom/rickroll", 593, 226);
            ctx.fillStyle = T.inkSoft;
            ctx.font = "600 8.5px ui-monospace, Menlo, monospace";
            ctx.fillText(
                lowerActive && !isMuted
                    ? "Never gonna give..."
                    : lowerActive
                    ? "(playing into muted PCM)"
                    : "Playback() + Hangup()",
                593,
                247
            );
            // Legend hint at bottom left
            ctx.fillStyle = T.inkFaint;
            ctx.font = "600 8.5px 'PT Sans', sans-serif";
            ctx.textAlign = "left";
            ctx.fillText(
                "Tip: toggle AT+CPCMREG=0 off, hang up Call #1, then place Call #2.",
                20,
                H - 12
            );
        }

        const isVisible = createVisibilityGate(root, function (vis) {
            if (vis) ensureLoop();
        });

        let rafId = 0;
        let lastTs = 0;
        function tick(ts) {
            rafId = 0;
            if (!isVisible()) return;
            const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
            lastTs = ts;
            animTime += dt;

            // Smooth mechanical gate pivot
            const targetGate = caller === "allowed" ? 0 : 1;
            gateAngle += (targetGate - gateAngle) * Math.min(1, dt * 11);

            if (cleanupPulse > 0) {
                cleanupPulse += dt * 1.4;
                if (cleanupPulse >= 1) cleanupPulse = 0;
            }

            draw();
            rafId = requestAnimationFrame(tick);
        }

        function ensureLoop() {
            if (!rafId) {
                lastTs = 0;
                rafId = requestAnimationFrame(tick);
            }
        }

        callerWrap.addEventListener("click", function (e) {
            const btn = e.target.closest("button[data-val]");
            if (!btn) return;
            caller = btn.dataset.val;
            callerWrap.querySelectorAll("button").forEach(function (b) {
                b.classList.toggle("is-active", b === btn);
            });
            updateUI();
        });

        cleanupInput.addEventListener("change", function () {
            if (cleanupInput.checked && pcmStuck) {
                pcmStuck = false;
                cleanupPulse = 0.01;
            }
            updateUI();
        });

        callBtn.addEventListener("click", function () {
            if (bugTimer) {
                clearTimeout(bugTimer);
                bugTimer = null;
            }
            if (callState === "active") {
                callState = "hungup";
                if (cleanupInput.checked) {
                    pcmStuck = false;
                    cleanupPulse = 0.01;
                } else {
                    pcmStuck = true;
                }
            } else {
                callCount += 1;
                callState = "active";
            }
            updateUI();
        });

        bugBtn.addEventListener("click", function () {
            if (bugTimer) clearTimeout(bugTimer);
            cleanupInput.checked = false;
            callCount = 1;
            callState = "hungup";
            pcmStuck = true;
            updateUI();
            bugTimer = setTimeout(function () {
                callCount = 2;
                callState = "active";
                updateUI();
                bugTimer = null;
            }, 950);
        });

        // Direct canvas interaction: click Asterisk gate to flip caller, or click h-badge to toggle cleanup
        canvas.style.cursor = "pointer";
        canvas.addEventListener("click", function (e) {
            const rect = canvas.getBoundingClientRect();
            const lx = ((e.clientX - rect.left) / rect.width) * W;
            const ly = ((e.clientY - rect.top) / rect.height) * H;
            if (lx >= 342 && lx <= 470 && ly >= 92 && ly <= 254) {
                caller = caller === "allowed" ? "stranger" : "allowed";
                callerWrap.querySelectorAll("button").forEach(function (b) {
                    b.classList.toggle("is-active", b.dataset.val === caller);
                });
                updateUI();
            } else if (lx >= 352 && lx <= 462 && ly >= 260 && ly <= 290) {
                cleanupInput.checked = !cleanupInput.checked;
                if (cleanupInput.checked && pcmStuck) {
                    pcmStuck = false;
                    cleanupPulse = 0.01;
                }
                updateUI();
            }
        });

        onThemeChange(function () {
            updateUI();
            draw();
        });
        updateUI();
        ensureLoop();
    }

    // ════════════════════════════════════════════════════════════════════════
    // VIZ 3: AUDIOSOCKET BINARY WIRE FRAME & slin16 PCM SAMPLER
    // ════════════════════════════════════════════════════════════════════════

    function initAudioSocketViz(root) {
        const W = 680;
        const H = 265;

        root.innerHTML =
            '<div class="rv-head">' +
            '  <div class="rv-title">Inside the AudioSocket Binary Stream</div>' +
            '  <div class="rv-subtitle rv-mono" data-el="meta">struct.unpack("!BH", header) · 19 bytes</div>' +
            "</div>" +
            '<div class="rv-controls" style="margin-top:0;margin-bottom:0.75rem;">' +
            '  <div class="rv-segmented" data-el="mode">' +
            '    <button type="button" data-mode="uuid" class="is-active">0x01 · UUID Handshake</button>' +
            '    <button type="button" data-mode="audio">0x10 · slin16 Audio Chunk</button>' +
            '    <button type="button" data-mode="hangup">0x00 · Hangup</button>' +
            "  </div>" +
            '  <button type="button" class="rv-btn rv-btn-sm" data-el="regen">↻ New UUID</button>' +
            "</div>" +
            '<div class="rv-stage is-interactive"><canvas></canvas></div>' +
            '<div class="rv-controls" data-el="audio-controls" style="display:none;">' +
            '  <div class="rv-slider-wrap">' +
            '    <span class="rv-slider-label">Pitch <strong class="rv-mono" data-el="freq-val">440 Hz</strong></span>' +
            '    <input type="range" class="rv-slider" min="180" max="1200" step="10" value="440" data-el="freq">' +
            "  </div>" +
            '  <div class="rv-slider-wrap">' +
            '    <span class="rv-slider-label">20 ms Window <strong class="rv-mono" data-el="win-val">t = 4.50 ms</strong></span>' +
            '    <input type="range" class="rv-slider" min="0" max="312" step="1" value="72" data-el="win">' +
            "  </div>" +
            "</div>" +
            '<div class="rv-uuid-banner" data-el="uuid-banner"></div>' +
            '<div class="rv-byte-strip" data-el="bytes"></div>' +
            '<div class="rv-readout" data-el="readout"></div>';

        const canvas = root.querySelector("canvas");
        const metaEl = root.querySelector('[data-el="meta"]');
        const modeWrap = root.querySelector('[data-el="mode"]');
        const regenBtn = root.querySelector('[data-el="regen"]');
        const audioControls = root.querySelector('[data-el="audio-controls"]');
        const freqSlider = root.querySelector('[data-el="freq"]');
        const freqVal = root.querySelector('[data-el="freq-val"]');
        const winSlider = root.querySelector('[data-el="win"]');
        const winVal = root.querySelector('[data-el="win-val"]');
        const uuidBanner = root.querySelector('[data-el="uuid-banner"]');
        const bytesEl = root.querySelector('[data-el="bytes"]');
        const readoutEl = root.querySelector('[data-el="readout"]');

        let mode = "uuid"; // "uuid" | "audio" | "hangup"
        let uuidBytes = makeUuidBytes();
        let hoverByteIdx = -1; // index into current frame bytes
        let freqHz = 440;
        let sampleStart = 72; // 0..312 out of 320 samples (20 ms at 16 kHz)
        let selectedSample = 2; // 0..7 within zoom window

        function makeUuidBytes() {
            const arr = new Uint8Array(16);
            if (window.crypto && crypto.getRandomValues) {
                crypto.getRandomValues(arr);
            } else {
                for (let i = 0; i < 16; i++) arr[i] = Math.floor(Math.random() * 256);
            }
            arr[6] = (arr[6] & 0x0f) | 0x40; // v4
            arr[8] = (arr[8] & 0x3f) | 0x80; // variant
            return arr;
        }

        function hex2(n) {
            return (n & 0xff).toString(16).padStart(2, "0");
        }

        function formatUuidWithSpans(bytes, hotPayloadIdx) {
            const groups = [
                [0, 4],
                [4, 6],
                [6, 8],
                [8, 10],
                [10, 16],
            ];
            return groups
                .map(function (g) {
                    let s = "";
                    for (let i = g[0]; i < g[1]; i++) {
                        const cls = i === hotPayloadIdx ? ' class="is-hot"' : "";
                        s += "<span" + cls + ">" + hex2(bytes[i]) + "</span>";
                    }
                    return s;
                })
                .join("-");
        }

        // Synthesize a realistic speech-like 16 kHz waveform (fundamental + 2nd/3rd harmonics + gentle envelope)
        function sampleWave(sampleIndex) {
            const t = sampleIndex / 16000;
            const env = 0.55 + 0.45 * Math.sin(t * Math.PI * 50); // 20 ms = 0.02s
            const v =
                0.65 * Math.sin(2 * Math.PI * freqHz * t) +
                0.24 * Math.sin(2 * Math.PI * freqHz * 2.0 * t + 0.6) +
                0.11 * Math.sin(2 * Math.PI * freqHz * 3.0 * t + 1.3);
            return clamp(Math.round(v * env * 28500), -32768, 32767);
        }

        function toSigned16Bin(val) {
            const u = val < 0 ? 65536 + val : val;
            const s = u.toString(2).padStart(16, "0");
            return s.slice(0, 4) + " " + s.slice(4, 8) + " " + s.slice(8, 12) + " " + s.slice(12);
        }

        const { ctx } = setupRetinaCanvas(canvas, W, H, function () {
            draw();
        });

        function renderDOM() {
            regenBtn.style.display = mode === "uuid" ? "" : "none";
            audioControls.style.display = mode === "audio" ? "flex" : "none";
            uuidBanner.style.display = mode === "uuid" ? "flex" : "none";

            if (mode === "uuid") {
                metaEl.textContent = 'struct.unpack("!BH", header) · kind=0x01 · len=16 · 19 B total';
                const hotPayload = hoverByteIdx >= 3 ? hoverByteIdx - 3 : -1;
                uuidBanner.innerHTML =
                    '<div><span class="rv-readout-tag">UUID(bytes)</span>' +
                    '<span class="rv-mono rv-uuid-chars">' +
                    formatUuidWithSpans(uuidBytes, hotPayload) +
                    "</span></div>" +
                    '<div class="rv-mono" style="color:var(--rv-green);font-weight:700;">↔ /identify matched +15551234567</div>';

                const allBytes = [0x01, 0x00, 0x10].concat(Array.from(uuidBytes));
                bytesEl.innerHTML = allBytes
                    .map(function (b, idx) {
                        const cls =
                            idx === 0
                                ? "is-kind"
                                : idx < 3
                                ? "is-len"
                                : "is-payload";
                        const hot = idx === hoverByteIdx ? " is-hot" : "";
                        const lbl =
                            idx === 0 ? "kind" : idx === 1 ? "len hi" : idx === 2 ? "len lo" : "b" + (idx - 3);
                        return (
                            '<button type="button" class="rv-byte ' +
                            cls +
                            hot +
                            '" data-bidx="' +
                            idx +
                            '"><span>' +
                            hex2(b) +
                            "</span><small>" +
                            lbl +
                            "</small></button>"
                        );
                    })
                    .join("");

                if (hoverByteIdx === 0) {
                    readoutEl.innerHTML =
                        '<div><span class="rv-readout-tag is-amber">BYTE 0 · KIND</span><code>0x01</code> announces a binary UUID handshake frame (the very first packet Asterisk sends when TCP connects).</div>';
                } else if (hoverByteIdx === 1 || hoverByteIdx === 2) {
                    readoutEl.innerHTML =
                        '<div><span class="rv-readout-tag">BYTES 1–2 · LENGTH</span>Big-endian unsigned 16-bit integer (<code>!H</code>): <code>0x0010</code> = <strong>16 bytes</strong> follow.</div>';
                } else if (hoverByteIdx >= 3) {
                    const p = hoverByteIdx - 3;
                    readoutEl.innerHTML =
                        '<div><span class="rv-readout-tag">UUID BYTE ' +
                        p +
                        "</span>Raw hex <code>0x" +
                        hex2(uuidBytes[p]) +
                        "</code> (binary <code>" +
                        uuidBytes[p].toString(2).padStart(8, "0") +
                        "</code>) maps directly to the highlighted pair in the UUID string above.</div>";
                } else {
                    readoutEl.innerHTML =
                        '<div><span class="rv-readout-tag">HANDSHAKE</span>Hover or click any byte tile to trace how 19 raw TCP bytes map to <code>call_uuid</code> and join with the <code>/identify</code> HTTP lookup.</div>';
                }
            } else if (mode === "audio") {
                metaEl.textContent = "kind=0x10 · len=640 B (320 samples × 2 B @ 16 kHz = 20 ms)";
                freqVal.textContent = freqHz + " Hz";
                winVal.textContent = "t = " + ((sampleStart / 16000) * 1000).toFixed(2) + " ms";

                // Build header + 8 zoomed sample pairs
                let html =
                    '<button type="button" class="rv-byte is-kind" data-sidx="-1"><span>10</span><small>kind</small></button>' +
                    '<button type="button" class="rv-byte is-len" data-sidx="-1"><span>02</span><small>len hi</small></button>' +
                    '<button type="button" class="rv-byte is-len" data-sidx="-1"><span>80</span><small>len lo</small></button>';

                for (let k = 0; k < 8; k++) {
                    const val = sampleWave(sampleStart + k);
                    const u = val < 0 ? 65536 + val : val;
                    const lo = u & 0xff;
                    const hi = (u >> 8) & 0xff;
                    const hot = k === selectedSample ? " is-hot" : "";
                    html +=
                        '<button type="button" class="rv-byte is-payload' +
                        hot +
                        '" data-sidx="' +
                        k +
                        '"><span>' +
                        hex2(lo) +
                        " " +
                        hex2(hi) +
                        "</span><small>s" +
                        (sampleStart + k) +
                        "</small></button>";
                }
                html +=
                    '<span style="align-self:center;padding:0 0.4rem;color:var(--rv-ink-faint);font-size:0.74rem;">… + 312 more samples (640 B total)</span>';
                bytesEl.innerHTML = html;

                const sIdx = sampleStart + selectedSample;
                const sVal = sampleWave(sIdx);
                const u = sVal < 0 ? 65536 + sVal : sVal;
                const lo = hex2(u & 0xff);
                const hi = hex2((u >> 8) & 0xff);
                readoutEl.innerHTML =
                    '<div><span class="rv-readout-tag is-green">SAMPLE #' +
                    sIdx +
                    "</span>int16 = <strong>" +
                    (sVal >= 0 ? "+" : "") +
                    sVal +
                    "</strong> · little-endian bytes <code>" +
                    lo +
                    " " +
                    hi +
                    "</code> · two’s complement <code>" +
                    toSigned16Bin(sVal) +
                    "</code></div>";
            } else {
                metaEl.textContent = "kind=0x00 · len=0 · 3 bytes total";
                bytesEl.innerHTML =
                    '<button type="button" class="rv-byte is-kind"><span>00</span><small>kind</small></button>' +
                    '<button type="button" class="rv-byte is-len"><span>00</span><small>len hi</small></button>' +
                    '<button type="button" class="rv-byte is-len"><span>00</span><small>len lo</small></button>';
                readoutEl.innerHTML =
                    '<div><span class="rv-readout-tag is-coral">HANGUP</span>A 3-byte zero-payload frame tells the bridge Asterisk ended the call, triggering transcript + memory persistence.</div>';
            }
        }

        function draw() {
            const T = getTheme();
            ctx.clearRect(0, 0, W, H);

            // Grid
            ctx.strokeStyle = T.grid;
            ctx.lineWidth = 1;
            for (let gx = 20; gx < W; gx += 28) {
                ctx.beginPath();
                ctx.moveTo(gx, 0);
                ctx.lineTo(gx, H);
                ctx.stroke();
            }

            if (mode === "uuid") {
                // Draw packet layout bars on top + side-channel correlation on bottom
                const px = 28;
                const py = 46;
                const bh = 66;
                const kindW = 64;
                const lenW = 92;
                const payW = W - 56 - kindW - lenW - 12;

                // Labels above
                ctx.font = "700 9.5px ui-monospace, Menlo, monospace";
                ctx.textAlign = "center";
                ctx.fillStyle = T.amber;
                ctx.fillText("1 BYTE", px + kindW / 2, py - 10);
                ctx.fillStyle = T.purple;
                ctx.fillText("2 BYTES (!H)", px + kindW + 6 + lenW / 2, py - 10);
                ctx.fillStyle = T.teal;
                ctx.fillText("16 BYTES (RAW UUID)", px + kindW + lenW + 12 + payW / 2, py - 10);

                // Kind block
                drawCard(ctx, px, py, kindW, bh, 8, T, {
                    fill: T.amberFill,
                    stroke: hoverByteIdx === 0 ? T.ink : T.amber,
                    lineWidth: hoverByteIdx === 0 ? 2 : 1.4,
                });
                ctx.fillStyle = T.amber;
                ctx.font = "700 16px ui-monospace, Menlo, monospace";
                ctx.fillText("0x01", px + kindW / 2, py + 31);
                ctx.font = "600 9px 'PT Sans', sans-serif";
                ctx.fillText("FRAME_UUID", px + kindW / 2, py + 50);

                // Length block
                const lx = px + kindW + 6;
                drawCard(ctx, lx, py, lenW, bh, 8, T, {
                    fill: T.purpleFill,
                    stroke: hoverByteIdx === 1 || hoverByteIdx === 2 ? T.ink : T.purple,
                    lineWidth: hoverByteIdx === 1 || hoverByteIdx === 2 ? 2 : 1.4,
                });
                ctx.fillStyle = T.purple;
                ctx.font = "700 16px ui-monospace, Menlo, monospace";
                ctx.fillText("00 10", lx + lenW / 2, py + 31);
                ctx.font = "600 9px 'PT Sans', sans-serif";
                ctx.fillText("length = 16", lx + lenW / 2, py + 50);

                // 16 Payload slices
                const ux = lx + lenW + 6;
                drawCard(ctx, ux, py, payW, bh, 8, T, {
                    fill: T.elev,
                    stroke: T.teal,
                    lineWidth: 1.4,
                });
                const cellW = (payW - 12) / 16;
                for (let i = 0; i < 16; i++) {
                    const cx = ux + 6 + i * cellW;
                    const hot = hoverByteIdx === i + 3;
                    if (hot) {
                        roundRect(ctx, cx + 1, py + 6, cellW - 2, bh - 12, 4);
                        ctx.fillStyle = T.teal;
                        ctx.fill();
                    } else if (i % 2 === 1) {
                        roundRect(ctx, cx + 1, py + 6, cellW - 2, bh - 12, 3);
                        ctx.fillStyle = T.tealFill;
                        ctx.fill();
                    }
                    ctx.fillStyle = hot ? (T.night ? "#10161a" : "#fff") : T.ink;
                    ctx.font = "700 10px ui-monospace, Menlo, monospace";
                    ctx.textAlign = "center";
                    ctx.fillText(hex2(uuidBytes[i]), cx + cellW / 2, py + 36);
                    ctx.fillStyle = hot ? (T.night ? "#10161a" : "#fff") : T.inkFaint;
                    ctx.font = "600 7.5px ui-monospace, Menlo, monospace";
                    ctx.fillText(String(i), cx + cellW / 2, py + 51);
                }

                // Correlation flow below: TCP UUID + HTTP /identify → Caller Memory
                const midY = 186;
                drawCard(ctx, 28, 154, 194, 78, 8, T, { stroke: T.purple });
                ctx.fillStyle = T.purple;
                ctx.font = "700 9.5px ui-monospace, Menlo, monospace";
                ctx.textAlign = "left";
                ctx.fillText("HTTP :9093 /identify", 40, 174);
                ctx.fillStyle = T.ink;
                ctx.font = "600 9px ui-monospace, Menlo, monospace";
                ctx.fillText("pending_identities[uuid]", 40, 194);
                ctx.fillStyle = T.green;
                ctx.fillText('  = "+15551234567"', 40, 211);

                drawCard(ctx, 266, 154, 152, 78, 8, T, { fill: T.tealFill, stroke: T.teal });
                ctx.fillStyle = T.teal;
                ctx.font = "700 10px ui-monospace, Menlo, monospace";
                ctx.textAlign = "center";
                ctx.fillText("UUID Match ✓", 342, 180);
                ctx.fillStyle = T.inkSoft;
                ctx.font = "600 8.5px 'PT Sans', sans-serif";
                ctx.fillText("AudioSocket lacks", 342, 198);
                ctx.fillText("caller ID by design", 342, 212);

                drawCard(ctx, 462, 154, 190, 78, 8, T, { stroke: T.amber });
                ctx.fillStyle = T.amber;
                ctx.font = "700 9.5px ui-monospace, Menlo, monospace";
                ctx.textAlign = "left";
                ctx.fillText("load_caller_memory()", 474, 174);
                ctx.fillStyle = T.inkSoft;
                ctx.font = "600 8.5px 'PT Sans', sans-serif";
                ctx.fillText("Loads caller notes & past", 474, 194);
                ctx.fillText("call summary into GPT-Live", 474, 210);

                // Connector lines
                ctx.strokeStyle = T.teal;
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.moveTo(ux + payW / 2, py + bh);
                ctx.lineTo(ux + payW / 2, 134);
                ctx.lineTo(342, 134);
                ctx.lineTo(342, 154);
                ctx.moveTo(222, 193);
                ctx.lineTo(266, 193);
                ctx.moveTo(418, 193);
                ctx.lineTo(462, 193);
                ctx.stroke();
            } else if (mode === "audio") {
                // ── Top Band: Full 20 ms continuous waveform with draggable magnifying lens ──
                const topX = 28;
                const topY = 22;
                const topW = W - 56;
                const topH = 82;
                drawCard(ctx, topX, topY, topW, topH, 8, T, { flat: true, fill: T.elev });

                // Zero axis
                const mid1 = topY + topH / 2;
                ctx.strokeStyle = T.border;
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(topX + 8, mid1);
                ctx.lineTo(topX + topW - 8, mid1);
                ctx.stroke();

                // Continuous analog wave (320 samples across topW - 16)
                ctx.strokeStyle = T.teal;
                ctx.lineWidth = 1.8;
                ctx.beginPath();
                for (let i = 0; i < 320; i++) {
                    const x = topX + 8 + (i / 319) * (topW - 16);
                    const y = mid1 - (sampleWave(i) / 32768) * (topH * 0.42);
                    if (i === 0) ctx.moveTo(x, y);
                    else ctx.lineTo(x, y);
                }
                ctx.stroke();

                // Highlighted draggable 8-sample window
                const winX0 = topX + 8 + (sampleStart / 319) * (topW - 16);
                const winW = Math.max(20, (8 / 319) * (topW - 16));
                roundRect(ctx, winX0, topY + 4, winW, topH - 8, 4);
                ctx.fillStyle = T.amberFill;
                ctx.fill();
                ctx.strokeStyle = T.amber;
                ctx.lineWidth = 1.8;
                ctx.stroke();

                ctx.fillStyle = T.inkSoft;
                ctx.font = "700 8.5px ui-monospace, Menlo, monospace";
                ctx.textAlign = "left";
                ctx.fillText("20 ms chunk (320 samples @ 16 kHz) — drag amber lens", topX + 10, topY + 14);

                // ── Zoom Funnel Lines ──
                const botX = 28;
                const botY = 128;
                const botW = W - 56;
                const botH = 118;
                ctx.fillStyle = T.amberFill;
                ctx.beginPath();
                ctx.moveTo(winX0, topY + topH - 4);
                ctx.lineTo(winX0 + winW, topY + topH - 4);
                ctx.lineTo(botX + botW, botY);
                ctx.lineTo(botX, botY);
                ctx.closePath();
                ctx.fill();

                // ── Bottom Band: Magnified 8 Discrete 16-bit Signed PCM Samples ──
                drawCard(ctx, botX, botY, botW, botH, 8, T, {
                    flat: true,
                    fill: T.elev,
                    stroke: T.amber,
                });

                const mid2 = botY + botH / 2 + 4;
                ctx.strokeStyle = T.border;
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(botX + 16, mid2);
                ctx.lineTo(botX + botW - 16, mid2);
                ctx.stroke();

                // Faint continuous reference curve behind stems
                ctx.strokeStyle = T.tealGlow;
                ctx.lineWidth = 1.5;
                ctx.beginPath();
                for (let sub = 0; sub <= 70; sub++) {
                    const f = sub / 70;
                    const sPos = sampleStart + f * 7;
                    const t = sPos / 16000;
                    const env = 0.55 + 0.45 * Math.sin(t * Math.PI * 50);
                    const v =
                        (0.65 * Math.sin(2 * Math.PI * freqHz * t) +
                            0.24 * Math.sin(2 * Math.PI * freqHz * 2.0 * t + 0.6) +
                            0.11 * Math.sin(2 * Math.PI * freqHz * 3.0 * t + 1.3)) *
                        env;
                    const x = botX + 46 + f * (botW - 92);
                    const y = mid2 - v * 0.87 * (botH * 0.39);
                    if (sub === 0) ctx.moveTo(x, y);
                    else ctx.lineTo(x, y);
                }
                ctx.stroke();

                // 8 discrete sample stems
                for (let k = 0; k < 8; k++) {
                    const val = sampleWave(sampleStart + k);
                    const x = botX + 46 + (k / 7) * (botW - 92);
                    const y = mid2 - (val / 32768) * (botH * 0.39);
                    const isSel = k === selectedSample;

                    ctx.strokeStyle = isSel ? T.amber : T.teal;
                    ctx.lineWidth = isSel ? 3 : 2;
                    ctx.beginPath();
                    ctx.moveTo(x, mid2);
                    ctx.lineTo(x, y);
                    ctx.stroke();

                    ctx.beginPath();
                    ctx.arc(x, y, isSel ? 6 : 4.5, 0, Math.PI * 2);
                    ctx.fillStyle = isSel ? T.amber : T.teal;
                    ctx.fill();
                    ctx.strokeStyle = T.elev;
                    ctx.lineWidth = 1.5;
                    ctx.stroke();

                    // Value label
                    ctx.fillStyle = isSel ? T.amber : T.inkSoft;
                    ctx.font = (isSel ? "700 " : "600 ") + "8.5px ui-monospace, Menlo, monospace";
                    ctx.textAlign = "center";
                    ctx.fillText(String(val), x, val >= 0 ? y - 10 : y + 16);
                }

                ctx.fillStyle = T.inkFaint;
                ctx.font = "600 8px ui-monospace, Menlo, monospace";
                ctx.textAlign = "left";
                ctx.fillText("Zoom: 8 samples (Δt = 62.5 µs each) — click any stem", botX + 12, botY + 14);
            } else {
                // Hangup frame
                const cy = H / 2 - 14;
                drawCard(ctx, 110, cy - 38, 130, 76, 10, T, {
                    fill: T.coralFill,
                    stroke: T.coral,
                    lineWidth: 1.8,
                });
                ctx.fillStyle = T.coral;
                ctx.font = "700 20px ui-monospace, Menlo, monospace";
                ctx.textAlign = "center";
                ctx.fillText("0x00", 175, cy - 2);
                ctx.font = "700 9.5px 'PT Sans', sans-serif";
                ctx.fillText("FRAME_HANGUP", 175, cy + 20);

                drawCard(ctx, 256, cy - 38, 150, 76, 10, T, {
                    fill: T.purpleFill,
                    stroke: T.purple,
                    lineWidth: 1.5,
                });
                ctx.fillStyle = T.purple;
                ctx.font = "700 20px ui-monospace, Menlo, monospace";
                ctx.fillText("00 00", 331, cy - 2);
                ctx.font = "700 9.5px 'PT Sans', sans-serif";
                ctx.fillText("length = 0 bytes", 331, cy + 20);

                drawCard(ctx, 434, cy - 38, 146, 76, 10, T, { stroke: T.border });
                ctx.fillStyle = T.ink;
                ctx.font = "700 10px 'PT Sans', sans-serif";
                ctx.fillText("Bridge Cleanup", 507, cy - 8);
                ctx.fillStyle = T.inkSoft;
                ctx.font = "600 8.5px ui-monospace, Menlo, monospace";
                ctx.fillText("save audio.wav", 507, cy + 9);
                ctx.fillText("update memory.md", 507, cy + 23);

                ctx.strokeStyle = T.coral;
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.moveTo(406, cy);
                ctx.lineTo(434, cy);
                ctx.stroke();
            }
        }

        modeWrap.addEventListener("click", function (e) {
            const btn = e.target.closest("button[data-mode]");
            if (!btn) return;
            mode = btn.dataset.mode;
            hoverByteIdx = -1;
            modeWrap.querySelectorAll("button").forEach(function (b) {
                b.classList.toggle("is-active", b === btn);
            });
            renderDOM();
            draw();
        });

        regenBtn.addEventListener("click", function () {
            uuidBytes = makeUuidBytes();
            renderDOM();
            draw();
        });

        freqSlider.addEventListener("input", function () {
            freqHz = Number(freqSlider.value);
            renderDOM();
            draw();
        });

        winSlider.addEventListener("input", function () {
            sampleStart = Number(winSlider.value);
            renderDOM();
            draw();
        });

        bytesEl.addEventListener("mouseover", function (e) {
            const tile = e.target.closest(".rv-byte");
            if (!tile) return;
            if (mode === "uuid" && tile.dataset.bidx !== undefined) {
                hoverByteIdx = Number(tile.dataset.bidx);
                renderDOM();
                draw();
            }
        });
        bytesEl.addEventListener("click", function (e) {
            const tile = e.target.closest(".rv-byte");
            if (!tile) return;
            if (mode === "uuid" && tile.dataset.bidx !== undefined) {
                hoverByteIdx = Number(tile.dataset.bidx);
                renderDOM();
                draw();
            } else if (mode === "audio" && tile.dataset.sidx !== undefined) {
                const s = Number(tile.dataset.sidx);
                if (s >= 0) {
                    selectedSample = s;
                    renderDOM();
                    draw();
                }
            }
        });

        // Direct canvas interaction for audio lens dragging and sample stem clicking
        let draggingLens = false;
        function handleAudioPointer(e, isDown) {
            if (mode !== "audio") return;
            const rect = canvas.getBoundingClientRect();
            const lx = ((e.clientX - rect.left) / rect.width) * W;
            const ly = ((e.clientY - rect.top) / rect.height) * H;

            if (ly < 116 || draggingLens) {
                if (isDown) draggingLens = true;
                const f = clamp((lx - 36) / (W - 72), 0, 1);
                sampleStart = Math.round(f * 312);
                winSlider.value = String(sampleStart);
                renderDOM();
                draw();
            } else if (isDown && ly >= 124) {
                const f = clamp((lx - 74) / (W - 148), 0, 1);
                selectedSample = Math.round(f * 7);
                renderDOM();
                draw();
            }
        }

        canvas.addEventListener("pointerdown", function (e) {
            if (mode === "audio") {
                canvas.setPointerCapture(e.pointerId);
                handleAudioPointer(e, true);
            } else if (mode === "uuid") {
                const rect = canvas.getBoundingClientRect();
                const lx = ((e.clientX - rect.left) / rect.width) * W;
                const ly = ((e.clientY - rect.top) / rect.height) * H;
                if (ly >= 46 && ly <= 112) {
                    if (lx >= 28 && lx <= 92) hoverByteIdx = 0;
                    else if (lx >= 98 && lx <= 190) hoverByteIdx = 1;
                    else if (lx >= 196 && lx <= W - 28) {
                        const cellW = (W - 224 - 12) / 16;
                        const idx = clamp(Math.floor((lx - 202) / cellW), 0, 15);
                        hoverByteIdx = 3 + idx;
                    }
                    renderDOM();
                    draw();
                }
            }
        });
        canvas.addEventListener("pointermove", function (e) {
            if (draggingLens) handleAudioPointer(e, false);
        });
        canvas.addEventListener("pointerup", function () {
            draggingLens = false;
        });

        onThemeChange(draw);
        renderDOM();
        draw();
    }

    // ════════════════════════════════════════════════════════════════════════
    // VIZ 4: DTMF DUAL-TONE SYNTHESIZER & VoLTE LOG-TAIL BYPASS
    // ════════════════════════════════════════════════════════════════════════

    function initDtmfViz(root) {
        const W = 440;
        const H = 315;

        const ROWS = [697, 770, 852, 941];
        const COLS = [1209, 1336, 1477];
        const KEYS = [
            { d: "1", sub: " ", r: 0, c: 0 },
            { d: "2", sub: "ABC", r: 0, c: 1 },
            { d: "3", sub: "DEF", r: 0, c: 2 },
            { d: "4", sub: "GHI", r: 1, c: 0 },
            { d: "5", sub: "JKL", r: 1, c: 1 },
            { d: "6", sub: "MNO", r: 1, c: 2 },
            { d: "7", sub: "PQRS", r: 2, c: 0 },
            { d: "8", sub: "TUV", r: 2, c: 1 },
            { d: "9", sub: "WXYZ", r: 2, c: 2 },
            { d: "*", sub: " ", r: 3, c: 0 },
            { d: "0", sub: "+", r: 3, c: 1 },
            { d: "#", sub: " ", r: 3, c: 2 },
        ];

        root.innerHTML =
            '<div class="rv-head">' +
            '  <div class="rv-title">Why VoLTE Drops Keypad Presses (DTMF &amp; Log Tailer)</div>' +
            '  <div class="rv-subtitle rv-mono" data-el="freq-tag">Key 5 · 770 Hz + 1336 Hz</div>' +
            "</div>" +
            '<div class="rv-controls rv-controls-between" style="margin-top:0;margin-bottom:0.75rem;">' +
            '  <div class="rv-segmented" data-el="mode">' +
            '    <button type="button" data-mode="volte" class="is-active">VoLTE Out-of-Band (+RXDTMF)</button>' +
            '    <button type="button" data-mode="inband">Legacy In-Band Audio</button>' +
            "  </div>" +
            '  <button type="button" class="rv-btn rv-btn-sm is-active" data-el="sound" aria-pressed="true">Sound On</button>' +
            "</div>" +
            '<div class="rv-dtmf-grid">' +
            '  <div class="rv-keypad-panel">' +
            '    <div class="rv-keypad-matrix" data-el="matrix"></div>' +
            "  </div>" +
            '  <div class="rv-stage"><canvas></canvas></div>' +
            "</div>" +
            '<div class="rv-log-tail" data-el="log"></div>' +
            '<div class="rv-readout" data-el="readout"></div>';

        const canvas = root.querySelector("canvas");
        const freqTag = root.querySelector('[data-el="freq-tag"]');
        const modeWrap = root.querySelector('[data-el="mode"]');
        const soundBtn = root.querySelector('[data-el="sound"]');
        const matrixEl = root.querySelector('[data-el="matrix"]');
        const logEl = root.querySelector('[data-el="log"]');
        const readoutEl = root.querySelector('[data-el="readout"]');

        // Build 4x5 keypad matrix with frequency headers
        let mHtml = "<div></div>";
        COLS.forEach(function (f, ci) {
            mHtml += '<div class="rv-freq-col" data-col="' + ci + '">' + f + "</div>";
        });
        for (let r = 0; r < 4; r++) {
            mHtml += '<div class="rv-freq-row" data-row="' + r + '">' + ROWS[r] + "</div>";
            for (let c = 0; c < 3; c++) {
                const k = KEYS[r * 3 + c];
                mHtml +=
                    '<button type="button" class="rv-key" data-digit="' +
                    k.d +
                    '" data-r="' +
                    r +
                    '" data-c="' +
                    c +
                    '">' +
                    k.d +
                    "<small>" +
                    k.sub +
                    "</small></button>";
            }
        }
        matrixEl.innerHTML = mHtml;

        let mode = "volte"; // "volte" | "inband"
        let soundOn = true;
        let audioCtx = null;
        let audioOutput = null;
        let soundRevision = 0;

        let activeKey = KEYS[4]; // Pre-select '5' (770 + 1336 Hz) matching post's +RXDTMF: 5
        let pressFlash = 0;
        let lastDigit = null;
        let lastAcceptedAt = -99; // seconds
        let packets = []; // animated packets traversing pipeline
        let animTime = 0;

        async function playTone(fLow, fHigh) {
            if (!soundOn) return;
            const revision = soundRevision;
            try {
                const AC = window.AudioContext || window.webkitAudioContext;
                if (!AC) return;
                if (!audioCtx) {
                    audioCtx = new AC();
                    audioOutput = audioCtx.createGain();
                    audioOutput.connect(audioCtx.destination);
                }
                if (audioCtx.state !== "running") await audioCtx.resume();
                if (revision !== soundRevision) return;

                const now = audioCtx.currentTime;
                const gain = audioCtx.createGain();
                gain.gain.setValueAtTime(0.0001, now);
                gain.gain.linearRampToValueAtTime(0.08, now + 0.012);
                gain.gain.setValueAtTime(0.08, now + 0.14);
                gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.21);
                gain.connect(audioOutput);

                const o1 = audioCtx.createOscillator();
                const o2 = audioCtx.createOscillator();
                o1.type = "sine";
                o2.type = "sine";
                o1.frequency.setValueAtTime(fLow, now);
                o2.frequency.setValueAtTime(fHigh, now);
                o1.connect(gain);
                o2.connect(gain);
                o1.start(now);
                o2.start(now);
                o1.onended = function () { gain.disconnect(); };
                o1.stop(now + 0.22);
                o2.stop(now + 0.22);
            } catch (err) {
                // Audio blocked or unsupported — degrade silently
            }
        }

        function appendLog(text, cls) {
            const line = document.createElement("div");
            line.className = "rv-log-line" + (cls ? " " + cls : "");
            line.textContent = text;
            logEl.appendChild(line);
            while (logEl.children.length > 6) logEl.removeChild(logEl.firstChild);
            logEl.scrollTop = logEl.scrollHeight;
        }

        function highlightMatrix(k) {
            matrixEl.querySelectorAll(".rv-freq-row").forEach(function (el) {
                el.classList.toggle("is-lit", Number(el.dataset.row) === k.r);
            });
            matrixEl.querySelectorAll(".rv-freq-col").forEach(function (el) {
                el.classList.toggle("is-lit", Number(el.dataset.col) === k.c);
            });
            freqTag.textContent =
                "Key " + k.d + " · " + ROWS[k.r] + " Hz + " + COLS[k.c] + " Hz";
        }

        function updateReadout(extra) {
            if (extra) {
                readoutEl.innerHTML = extra;
                return;
            }
            if (mode === "volte") {
                readoutEl.innerHTML =
                    '<div><span class="rv-readout-tag is-coral">VoLTE DROP → RESCUE</span>' +
                    "Press any key on the pad (or tap the same key twice within 1.5 s to watch the dedupe ring reject the repeat).</div>";
            } else {
                readoutEl.innerHTML =
                    '<div><span class="rv-readout-tag is-green">LEGACY IN-BAND</span>' +
                    "On old circuit-switched lines, the summed dual-tone rides right inside the audio stream (<code>/dev/ttyUSB4</code>), so Asterisk decodes it natively.</div>";
            }
        }

        function triggerKey(k) {
            activeKey = k;
            pressFlash = 1.0;
            highlightMatrix(k);
            playTone(ROWS[k.r], COLS[k.c]);

            const now = animTime;
            const elapsed = now - lastAcceptedAt;
            const isDup = mode === "volte" && k.d === lastDigit && elapsed < 1.5;

            if (mode === "volte") {
                appendLog(
                    "chan_quectel: Ignoring unknown result: '+RXDTMF: " + k.d + "'",
                    "is-drop"
                );
                if (isDup) {
                    appendLog(
                        "bridge: deduped '" +
                            k.d +
                            "' (" +
                            elapsed.toFixed(2) +
                            "s < 1.50s window)",
                        "is-dedupe"
                    );
                    updateReadout(
                        '<div><span class="rv-readout-tag is-amber">DEDUPED</span>' +
                            "Repeated digit <code>" +
                            k.d +
                            "</code> arrived after <strong>" +
                            elapsed.toFixed(2) +
                            " s</strong> (&lt; 1.5 s cooldown), so <code>tail_asterisk_dtmf()</code> ignored the bounce.</div>"
                    );
                } else {
                    lastDigit = k.d;
                    lastAcceptedAt = now;
                    appendLog(
                        "bridge: DTMF_RE matched '" + k.d + "' → active_call.on_digit('" + k.d + "')",
                        "is-ok"
                    );
                    updateReadout(
                        '<div><span class="rv-readout-tag is-green">RESCUED</span>' +
                            "<code>chan_quectel</code> dropped <code>+RXDTMF: " +
                            k.d +
                            "</code> into <code>messages.log</code>; the bridge tailed it and forwarded <code>on_digit(\"" +
                            k.d +
                            '")</code>. Tap again quickly to test the 1.5 s dedupe!</div>'
                    );
                }
                packets.push({
                    mode: "volte",
                    digit: k.d,
                    deduped: isDup,
                    p: 0,
                });
            } else {
                appendLog(
                    "asterisk dsp: decoded in-band DTMF '" +
                        k.d +
                        "' (" +
                        ROWS[k.r] +
                        "+" +
                        COLS[k.c] +
                        " Hz)",
                    "is-ok"
                );
                packets.push({
                    mode: "inband",
                    digit: k.d,
                    deduped: false,
                    p: 0,
                });
            }
            ensureLoop();
        }

        const { ctx } = setupRetinaCanvas(canvas, W, H, function () {
            draw();
        });

        function draw() {
            const T = getTheme();
            ctx.clearRect(0, 0, W, H);

            // ── TOP HALF: Live Superposition Oscilloscope (y = 10..146) ──
            const ox = 12;
            const oy = 10;
            const ow = W - 24;
            const oh = 132;
            drawCard(ctx, ox, oy, ow, oh, 8, T, { flat: true, fill: T.elev });

            const fLow = ROWS[activeKey.r];
            const fHigh = COLS[activeKey.c];
            const midY = oy + oh / 2 + 6;
            const amp = 20 + pressFlash * 5;

            // Scope graticule
            ctx.strokeStyle = T.grid;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(ox + 8, midY);
            ctx.lineTo(ox + ow - 8, midY);
            ctx.stroke();

            // Time window = 9 ms across width
            const winSec = 0.009;
            const phaseShift = animTime * 0.0018;

            // Low frequency (teal dashed)
            ctx.save();
            ctx.strokeStyle = T.teal;
            ctx.globalAlpha = 0.42;
            ctx.lineWidth = 1.4;
            ctx.setLineDash([4, 3]);
            ctx.beginPath();
            for (let i = 0; i <= 140; i++) {
                const f = i / 140;
                const t = f * winSec + phaseShift;
                const x = ox + 10 + f * (ow - 20);
                const y = midY - Math.sin(2 * Math.PI * fLow * t) * amp * 0.85;
                if (i === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
            }
            ctx.stroke();

            // High frequency (amber dashed)
            ctx.strokeStyle = T.amber;
            ctx.beginPath();
            for (let i = 0; i <= 140; i++) {
                const f = i / 140;
                const t = f * winSec + phaseShift;
                const x = ox + 10 + f * (ow - 20);
                const y = midY - Math.sin(2 * Math.PI * fHigh * t) * amp * 0.85;
                if (i === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
            }
            ctx.stroke();
            ctx.restore();

            // Composite DTMF sum (bold solid)
            ctx.strokeStyle = mode === "inband" ? T.green : T.ink;
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            for (let i = 0; i <= 200; i++) {
                const f = i / 200;
                const t = f * winSec + phaseShift;
                const x = ox + 10 + f * (ow - 20);
                const sum =
                    0.5 * Math.sin(2 * Math.PI * fLow * t) +
                    0.5 * Math.sin(2 * Math.PI * fHigh * t);
                const y = midY - sum * amp * 1.65;
                if (i === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
            }
            ctx.stroke();

            // Scope legends
            ctx.font = "700 8.5px ui-monospace, Menlo, monospace";
            ctx.textAlign = "left";
            ctx.fillStyle = T.teal;
            ctx.fillText("f₁=" + fLow + "Hz", ox + 10, oy + 16);
            ctx.fillStyle = T.amber;
            ctx.fillText("f₂=" + fHigh + "Hz", ox + 82, oy + 16);
            ctx.fillStyle = T.ink;
            ctx.textAlign = "right";
            ctx.fillText("sin(f₁)+sin(f₂)", ox + ow - 10, oy + 16);

            // ── BOTTOM HALF: Routing Path (y = 154..305) ──
            const py = 154;
            const ph = 150;
            drawCard(ctx, ox, py, ow, ph, 8, T, { flat: true, fill: T.elev });

            if (mode === "inband") {
                // Clean straight audio path
                const cy = py + 76;
                drawCard(ctx, 26, cy - 22, 82, 44, 6, T, { flat: true, fill: T.bg });
                ctx.fillStyle = T.ink;
                ctx.font = "700 9px ui-monospace, Menlo, monospace";
                ctx.textAlign = "center";
                ctx.fillText("Modem", 67, cy - 3);
                ctx.fillStyle = T.green;
                ctx.font = "600 8px ui-monospace, Menlo, monospace";
                ctx.fillText("ttyUSB4", 67, cy + 11);

                // Audio wire with tone wave
                ctx.strokeStyle = T.green;
                ctx.lineWidth = 2.2;
                ctx.beginPath();
                ctx.moveTo(108, cy);
                ctx.lineTo(316, cy);
                ctx.stroke();
                ctx.fillStyle = T.green;
                ctx.font = "700 8.5px ui-monospace, Menlo, monospace";
                ctx.fillText("DTMF tone travels inside PCM audio", 212, cy - 12);

                drawCard(ctx, 316, cy - 22, 98, 44, 6, T, {
                    flat: true,
                    fill: T.greenFill,
                    stroke: T.green,
                });
                ctx.fillStyle = T.green;
                ctx.font = "700 9.5px 'PT Sans', sans-serif";
                ctx.fillText("Asterisk DSP", 365, cy - 2);
                ctx.font = "600 8px ui-monospace, Menlo, monospace";
                ctx.fillText("decoded '" + activeKey.d + "'", 365, cy + 12);

                packets.forEach(function (pk) {
                    if (pk.mode !== "inband") return;
                    const x = lerp(110, 314, pk.p);
                    ctx.beginPath();
                    ctx.arc(x, cy, 7, 0, Math.PI * 2);
                    ctx.fillStyle = T.green;
                    ctx.fill();
                    ctx.fillStyle = "#fff";
                    ctx.font = "700 9px ui-monospace, Menlo, monospace";
                    ctx.textAlign = "center";
                    ctx.textBaseline = "middle";
                    ctx.fillText(pk.digit, x, cy + 0.5);
                    ctx.textBaseline = "alphabetic";
                });
            } else {
                // VoLTE: Top audio lane is stripped; lower serial lane drops & gets rescued via messages.log
                const yAudio = py + 32;
                const ySerial = py + 76;
                const yLog = py + 120;

                // Audio lane (no tone!)
                ctx.strokeStyle = T.border;
                ctx.lineWidth = 1.6;
                ctx.beginPath();
                ctx.moveTo(26, yAudio);
                ctx.lineTo(410, yAudio);
                ctx.stroke();
                ctx.fillStyle = T.inkFaint;
                ctx.font = "600 8px ui-monospace, Menlo, monospace";
                ctx.textAlign = "left";
                ctx.fillText("/dev/ttyUSB4 (VoLTE voice only — tone stripped)", 30, yAudio - 7);

                // Serial lane → chan_quectel (x=148..240)
                ctx.strokeStyle = T.teal;
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.moveTo(26, ySerial);
                ctx.lineTo(148, ySerial);
                ctx.stroke();
                ctx.fillStyle = T.teal;
                ctx.font = "700 8px ui-monospace, Menlo, monospace";
                ctx.fillText("/dev/ttyUSB2", 28, ySerial - 8);

                // chan_quectel box (drops it!)
                drawCard(ctx, 148, ySerial - 17, 94, 34, 6, T, {
                    flat: true,
                    fill: T.coralFill,
                    stroke: T.coral,
                });
                ctx.fillStyle = T.coral;
                ctx.font = "700 8.5px ui-monospace, Menlo, monospace";
                ctx.textAlign = "center";
                ctx.fillText("chan_quectel", 195, ySerial - 2);
                ctx.font = "600 7.2px ui-monospace, Menlo, monospace";
                ctx.fillText("ignores +RXDTMF", 195, ySerial + 10);

                // Drop arrow down to messages.log
                ctx.strokeStyle = T.coral;
                ctx.lineWidth = 1.8;
                ctx.beginPath();
                ctx.moveTo(195, ySerial + 17);
                ctx.lineTo(195, yLog - 14);
                ctx.stroke();

                // messages.log box
                drawCard(ctx, 134, yLog - 14, 108, 28, 6, T, { flat: true, fill: T.bg });
                ctx.fillStyle = T.ink;
                ctx.font = "700 8.5px ui-monospace, Menlo, monospace";
                ctx.fillText("messages.log", 188, yLog + 3);

                // Arrow messages.log → Dedupe Ring → Bridge
                ctx.strokeStyle = T.green;
                ctx.lineWidth = 1.8;
                ctx.beginPath();
                ctx.moveTo(242, yLog);
                ctx.lineTo(286, yLog);
                ctx.moveTo(318, yLog);
                ctx.lineTo(346, yLog);
                ctx.stroke();

                // 1.5s Radial Dedupe Cooldown Gauge (cx=302, cy=yLog, r=15)
                const coolFrac = clamp(1 - (animTime - lastAcceptedAt) / 1.5, 0, 1);
                ctx.beginPath();
                ctx.arc(302, yLog, 15, 0, Math.PI * 2);
                ctx.fillStyle = T.bg;
                ctx.fill();
                ctx.strokeStyle = T.border;
                ctx.lineWidth = 3;
                ctx.stroke();

                if (coolFrac > 0) {
                    ctx.beginPath();
                    ctx.arc(
                        302,
                        yLog,
                        15,
                        -Math.PI / 2,
                        -Math.PI / 2 + coolFrac * Math.PI * 2
                    );
                    ctx.strokeStyle = T.amber;
                    ctx.lineWidth = 3.2;
                    ctx.stroke();
                }
                ctx.fillStyle = coolFrac > 0 ? T.amber : T.green;
                ctx.font = "700 7.2px ui-monospace, Menlo, monospace";
                ctx.textAlign = "center";
                ctx.fillText(
                    coolFrac > 0 ? (coolFrac * 1.5).toFixed(1) + "s" : "1.5s",
                    302,
                    yLog + 2.5
                );
                ctx.fillStyle = T.inkFaint;
                ctx.font = "600 7px 'PT Sans', sans-serif";
                ctx.fillText("dedupe", 302, yLog - 20);

                // Bridge Active Call box
                drawCard(ctx, 346, yLog - 16, 70, 32, 6, T, {
                    flat: true,
                    fill: T.greenFill,
                    stroke: T.green,
                });
                ctx.fillStyle = T.green;
                ctx.font = "700 8.5px ui-monospace, Menlo, monospace";
                ctx.fillText("Bridge", 381, yLog - 2);
                ctx.font = "600 7.2px ui-monospace, Menlo, monospace";
                ctx.fillText("on_digit()", 381, yLog + 9);

                // Animated packet traveling serial → drop → log → dedupe → bridge
                packets.forEach(function (pk) {
                    if (pk.mode !== "volte") return;
                    let x, y, col;
                    if (pk.p < 0.35) {
                        const f = pk.p / 0.35;
                        x = lerp(32, 195, f);
                        y = ySerial;
                        col = T.teal;
                    } else if (pk.p < 0.55) {
                        const f = (pk.p - 0.35) / 0.2;
                        x = 195;
                        y = lerp(ySerial, yLog, f);
                        col = T.coral;
                    } else if (pk.p < 0.8) {
                        const f = (pk.p - 0.55) / 0.25;
                        x = lerp(195, 302, f);
                        y = yLog;
                        col = pk.deduped ? T.amber : T.green;
                    } else {
                        const f = (pk.p - 0.8) / 0.2;
                        if (pk.deduped) {
                            x = 302;
                            y = yLog - f * 24;
                            col = T.amber;
                        } else {
                            x = lerp(302, 380, f);
                            y = yLog;
                            col = T.green;
                        }
                    }
                    ctx.beginPath();
                    ctx.arc(x, y, 7.5, 0, Math.PI * 2);
                    ctx.fillStyle = col;
                    ctx.fill();
                    ctx.fillStyle = "#fff";
                    ctx.font = "700 9px ui-monospace, Menlo, monospace";
                    ctx.textAlign = "center";
                    ctx.textBaseline = "middle";
                    ctx.fillText(pk.deduped && pk.p > 0.8 ? "×" : pk.digit, x, y + 0.5);
                    ctx.textBaseline = "alphabetic";
                });
            }
        }

        const isVisible = createVisibilityGate(root, function (vis) {
            if (vis) ensureLoop();
        });

        let rafId = 0;
        let lastTs = 0;
        function tick(ts) {
            rafId = 0;
            if (!isVisible()) return;
            const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
            lastTs = ts;
            animTime += dt;
            if (pressFlash > 0) pressFlash = Math.max(0, pressFlash - dt * 2.8);

            for (let i = packets.length - 1; i >= 0; i--) {
                packets[i].p += dt * 0.85;
                if (packets[i].p >= 1) packets.splice(i, 1);
            }

            draw();
            rafId = requestAnimationFrame(tick);
        }

        function ensureLoop() {
            if (!rafId) {
                lastTs = 0;
                rafId = requestAnimationFrame(tick);
            }
        }

        matrixEl.addEventListener("click", function (e) {
            const btn = e.target.closest(".rv-key");
            if (!btn) return;
            const r = Number(btn.dataset.r);
            const c = Number(btn.dataset.c);
            btn.classList.add("is-pressed");
            setTimeout(function () {
                btn.classList.remove("is-pressed");
            }, 150);
            triggerKey(KEYS[r * 3 + c]);
        });

        modeWrap.addEventListener("click", function (e) {
            const btn = e.target.closest("button[data-mode]");
            if (!btn) return;
            mode = btn.dataset.mode;
            packets = [];
            modeWrap.querySelectorAll("button").forEach(function (b) {
                b.classList.toggle("is-active", b === btn);
            });
            updateReadout();
        });

        soundBtn.addEventListener("click", function () {
            soundOn = !soundOn;
            soundRevision++;
            if (audioOutput) audioOutput.gain.value = soundOn ? 1 : 0;
            soundBtn.setAttribute("aria-pressed", String(soundOn));
            soundBtn.textContent = soundOn ? "Sound On" : "Muted";
            soundBtn.classList.toggle("is-active", soundOn);
        });

        onThemeChange(draw);
        highlightMatrix(activeKey);
        appendLog("tailing /var/log/asterisk/messages.log — click any key above");
        updateReadout();
        ensureLoop();
    }

    // ════════════════════════════════════════════════════════════════════════
    // VIZ 5: GSM 7-BIT PDU BIT-PACKER, DCS SWITCHBOARD & FLASH SMS SIMULATOR
    // ════════════════════════════════════════════════════════════════════════

    function initPduViz(root) {
        const W = 680;
        const H = 325;

        // Real GSM 03.38 7-bit packing: pack N septets into ceil(7*N/8) octets
        function packGsm7(str) {
            const septets = [];
            for (let i = 0; i < str.length; i++) {
                const code = str.charCodeAt(i);
                septets.push(code >= 32 && code <= 126 ? code & 0x7f : 0x3f);
            }
            const octets = [];
            for (let i = 0; i < septets.length; i++) {
                const shift = i % 8;
                if (shift === 7) continue;
                const cur = septets[i] >> shift;
                const next = i + 1 < septets.length ? septets[i + 1] : 0;
                const highMask = (1 << (shift + 1)) - 1;
                const highBits = (next & highMask) << (7 - shift);
                octets.push((cur | highBits) & 0xff);
            }
            return { septets: septets, octets: octets };
        }

        function hex2(n) {
            return (n & 0xff).toString(16).toUpperCase().padStart(2, "0");
        }

        function decodeDcs(dcs) {
            const hi = (dcs >> 4) & 0x0f;
            const cls = dcs & 0x03;
            const clsNames = [
                "Class 0 (Flash — popup)",
                "Class 1 (ME storage)",
                "Class 2 (SIM storage)",
                "Class 3 (TE equipment)",
            ];
            if (hi === 0x0f) {
                const enc = dcs & 0x04 ? "8-bit data" : "GSM 7-bit";
                return {
                    enc: enc,
                    hasClass: true,
                    cls: cls,
                    isFlash: cls === 0,
                    summary: "Data Coding · " + enc + " · " + clsNames[cls],
                };
            }
            if ((dcs & 0xc0) === 0x00) {
                const hasClass = (dcs & 0x10) !== 0;
                const alpha = (dcs >> 2) & 0x03;
                const encs = ["GSM 7-bit", "8-bit data", "UCS-2 (16-bit)", "Reserved"];
                return {
                    enc: encs[alpha],
                    hasClass: hasClass,
                    cls: hasClass ? cls : -1,
                    isFlash: hasClass && cls === 0,
                    summary:
                        "General · " +
                        encs[alpha] +
                        " · " +
                        (hasClass ? clsNames[cls] : "No message class (standard inbox)"),
                };
            }
            return {
                enc: "Other",
                hasClass: false,
                cls: -1,
                isFlash: false,
                summary: "Special GSM 03.38 coding group (0x" + hex2(dcs) + ")",
            };
        }

        root.innerHTML =
            '<div class="rv-head">' +
            '  <div class="rv-title">GSM 7-Bit PDU Packer &amp; Class 0 Flash SMS</div>' +
            '  <div class="rv-subtitle rv-mono" data-el="cmgs">AT+CMGS=30</div>' +
            "</div>" +
            '<div class="rv-pdu-top">' +
            '  <input type="text" class="rv-text-input" maxlength="24" value="Hello from my server" data-el="msg" aria-label="SMS message text">' +
            '  <button type="button" class="rv-btn is-primary" data-el="send">Send PDU (Ctrl-Z)</button>' +
            "</div>" +
            '<div class="rv-stage"><canvas></canvas></div>' +
            '<div class="rv-controls rv-controls-between">' +
            '  <label class="rv-toggle is-warn">' +
            '    <input type="checkbox" checked data-el="strip">' +
            '    <span class="rv-toggle-track"></span>' +
            "    <span>Carrier strips Class 0 bit (Real-world AT&amp;T / T-Mobile)</span>" +
            "  </label>" +
            '  <div class="rv-segmented" data-el="presets">' +
            '    <button type="button" data-dcs="16" class="is-active">0x10 Flash</button>' +
            '    <button type="button" data-dcs="0">0x00 Normal</button>' +
            '    <button type="button" data-dcs="24">0x18 UCS-2 Flash</button>' +
            '    <button type="button" data-dcs="240">0xF0 Alt Flash</button>' +
            "  </div>" +
            "</div>" +
            '<div class="rv-dcs-panel">' +
            '  <div class="rv-dcs-header">' +
            '    <strong style="font-size:0.82rem;">DCS Byte Switchboard <span class="rv-mono" data-el="dcs-hex" style="color:var(--rv-amber);">0x10</span></strong>' +
            '    <span style="font-size:0.78rem;color:var(--rv-ink-soft);" data-el="dcs-desc"></span>' +
            "  </div>" +
            '  <div class="rv-dcs-bits" data-el="bits"></div>' +
            "</div>" +
            '<div class="rv-pdu-hex-box" data-el="hex"></div>';

        const canvas = root.querySelector("canvas");
        const cmgsEl = root.querySelector('[data-el="cmgs"]');
        const msgInput = root.querySelector('[data-el="msg"]');
        const sendBtn = root.querySelector('[data-el="send"]');
        const stripInput = root.querySelector('[data-el="strip"]');
        const presetsWrap = root.querySelector('[data-el="presets"]');
        const dcsHexEl = root.querySelector('[data-el="dcs-hex"]');
        const dcsDescEl = root.querySelector('[data-el="dcs-desc"]');
        const bitsEl = root.querySelector('[data-el="bits"]');
        const hexEl = root.querySelector('[data-el="hex"]');

        let dcs = 0x10; // Class 0 Flash, GSM 7-bit
        let hoverChar = -1;
        let transit = 1; // 0..1 animation of PDU flying to iPhone; 1 = arrived
        let arrivedDcs = 0x00; // reflects carrier stripping on initial state

        function buildBitsUI() {
            const bitLabels = [
                "b7 grp",
                "b6 grp",
                "b5 cmp",
                "b4 cls?",
                "b3 enc",
                "b2 enc",
                "b1 cls",
                "b0 cls",
            ];
            let html = "";
            for (let b = 7; b >= 0; b--) {
                const isOne = ((dcs >> b) & 1) === 1;
                const isCls = b === 4 || b === 1 || b === 0;
                html +=
                    '<button type="button" class="rv-bit-btn' +
                    (isOne ? " is-one" : "") +
                    (isCls ? " is-class-bit" : "") +
                    '" data-bit="' +
                    b +
                    '">' +
                    '<span class="rv-bit-val">' +
                    (isOne ? "1" : "0") +
                    "</span>" +
                    '<span class="rv-bit-idx">' +
                    bitLabels[7 - b] +
                    "</span></button>";
            }
            bitsEl.innerHTML = html;
            dcsHexEl.textContent = "0x" + hex2(dcs);
            dcsDescEl.textContent = decodeDcs(dcs).summary;

            presetsWrap.querySelectorAll("button").forEach(function (btn) {
                btn.classList.toggle("is-active", Number(btn.dataset.dcs) === dcs);
            });
        }

        function buildPduHex() {
            const text = msgInput.value || " ";
            const packed = packGsm7(text);
            // Real SMS-SUBMIT PDU (00 = use default SMSC, 11 = SMS-SUBMIT+VP, 00 = MR, 0B 91 5155214365F7 = +15551234567, 00 = PID, DCS, AA = VP)
            const smsc = "00";
            const hdr = "1100";
            const dest = "0B915155214365F7";
            const pid = "00";
            const dcsHex = hex2(dcs);
            const vp = "AA";
            const udl = hex2(packed.septets.length);
            const ud = packed.octets.map(hex2).join("");
            const tpduLen = (hdr.length + dest.length + pid.length + 2 + 2 + 2 + ud.length) / 2;

            cmgsEl.textContent =
                "AT+CMGS=" +
                tpduLen +
                " · " +
                packed.septets.length +
                " chars → " +
                packed.octets.length +
                " packed bytes";

            hexEl.innerHTML =
                '<span style="color:var(--rv-ink-faint);">AT+CMGF=0 → AT+CMGS=' +
                tpduLen +
                " → </span>" +
                '<span class="rv-pdu-seg is-smsc" title="SMSC length (00 = SIM default)">' +
                smsc +
                "</span>" +
                '<span class="rv-pdu-seg is-hdr" title="PDU-Type (SMS-SUBMIT) + Message Reference">' +
                hdr +
                "</span>" +
                '<span class="rv-pdu-seg is-dest" title="Destination +15551234567 (semi-octet swapped)">' +
                dest +
                "</span>" +
                '<span class="rv-pdu-seg is-hdr" title="Protocol Identifier (PID = 0x00)">' +
                pid +
                "</span>" +
                '<span class="rv-pdu-seg is-dcs" title="Data Coding Scheme (DCS = 0x' +
                dcsHex +
                ')">' +
                dcsHex +
                "</span>" +
                '<span class="rv-pdu-seg is-hdr" title="Validity Period (4 days)">' +
                vp +
                "</span>" +
                '<span class="rv-pdu-seg is-udl" title="User Data Length (' +
                packed.septets.length +
                ' septets)">' +
                udl +
                "</span>" +
                '<span class="rv-pdu-seg is-ud" title="GSM 7-bit packed payload">' +
                ud +
                "</span>" +
                '<span style="color:var(--rv-ink-faint);"> [0x1A]</span>';
        }

        function computeArrivedDcs() {
            const info = decodeDcs(dcs);
            if (stripInput.checked && info.isFlash) {
                return 0x00; // Carrier stripped Class 0 flag
            }
            return dcs;
        }

        const { ctx } = setupRetinaCanvas(canvas, W, H, function () {
            draw();
        });

        function draw() {
            const T = getTheme();
            ctx.clearRect(0, 0, W, H);

            const text = (msgInput.value || "Hello!").slice(0, 8);
            const packed = packGsm7(text);
            const charCount = Math.max(1, text.length);

            // ── LEFT ZONE (x=14..438): Real GSM 7-Bit Septet → 8-Bit Octet Bit-Packer ──
            drawCard(ctx, 14, 14, 424, H - 28, 9, T, { flat: true, fill: T.elev });

            ctx.fillStyle = T.teal;
            ctx.font = "700 9.5px ui-monospace, Menlo, monospace";
            ctx.textAlign = "left";
            ctx.fillText(
                "GSM 7-BIT PACKING (first " +
                    charCount +
                    " chars × 7b → " +
                    packed.octets.length +
                    " octets)",
                26,
                34
            );

            const slotW = 48;
            const startX = 28;
            const sepY = 56;
            const octY = 204;

            // Color palette per character so bit borrowing is immediately visible
            const palette = [
                T.teal,
                T.amber,
                T.green,
                T.purple,
                T.coral,
                T.teal,
                T.amber,
                T.green,
            ];

            // Draw septet boxes (top row)
            for (let i = 0; i < charCount; i++) {
                const x = startX + i * slotW;
                const ch = text[i];
                const code = packed.septets[i];
                const col = palette[i % palette.length];
                const isHot = hoverChar === i;

                drawCard(ctx, x, sepY, 42, 46, 6, T, {
                    flat: true,
                    fill: isHot ? col : T.bg,
                    stroke: col,
                    lineWidth: isHot ? 2 : 1.3,
                });
                ctx.fillStyle = isHot ? (T.night ? "#10161a" : "#fff") : T.ink;
                ctx.font = "700 13px ui-monospace, Menlo, monospace";
                ctx.textAlign = "center";
                ctx.fillText(ch === " " ? "␣" : ch, x + 21, sepY + 19);
                ctx.font = "600 7.2px ui-monospace, Menlo, monospace";
                ctx.fillStyle = isHot ? (T.night ? "#10161a" : "#fff") : col;
                ctx.fillText(code.toString(2).padStart(7, "0"), x + 21, sepY + 36);
            }

            // Draw bit-borrowing ribbons from septets → octets
            for (let oi = 0; oi < packed.octets.length; oi++) {
                const ox = startX + 20 + oi * slotW;
                const c0 = oi; // primary septet
                const c1 = oi + 1; // borrowed lower bits from next septet

                // Primary flow (c0 → oi)
                const x0 = startX + c0 * slotW + 21;
                const col0 = palette[c0 % palette.length];
                ctx.save();
                ctx.strokeStyle = col0;
                ctx.lineWidth = hoverChar === c0 ? 3.2 : 1.8;
                ctx.globalAlpha = hoverChar === -1 || hoverChar === c0 ? 0.85 : 0.2;
                ctx.beginPath();
                ctx.moveTo(x0, sepY + 46);
                ctx.bezierCurveTo(x0, sepY + 95, ox + 21, octY - 50, ox + 21, octY);
                ctx.stroke();
                ctx.restore();

                // Borrowed high bits flow (c1 → oi)
                if (c1 < charCount) {
                    const x1 = startX + c1 * slotW + 14;
                    const col1 = palette[c1 % palette.length];
                    const borrowedBits = (oi % 7) + 1;
                    ctx.save();
                    ctx.strokeStyle = col1;
                    ctx.lineWidth = hoverChar === c1 ? 3 : 1.5;
                    ctx.setLineDash([4, 3]);
                    ctx.globalAlpha = hoverChar === -1 || hoverChar === c1 ? 0.85 : 0.18;
                    ctx.beginPath();
                    ctx.moveTo(x1, sepY + 46);
                    ctx.bezierCurveTo(x1, sepY + 86, ox + 10, octY - 48, ox + 10, octY);
                    ctx.stroke();
                    ctx.restore();

                    if (hoverChar === c1 || oi === 0) {
                        ctx.fillStyle = col1;
                        ctx.font = "700 7.2px ui-monospace, Menlo, monospace";
                        ctx.textAlign = "center";
                        ctx.fillText("+" + borrowedBits + "b", (x1 + ox + 10) / 2, sepY + 84);
                    }
                }
            }

            // Draw packed 8-bit octets (bottom row)
            for (let oi = 0; oi < packed.octets.length; oi++) {
                const ox = startX + 20 + oi * slotW;
                const val = packed.octets[oi];
                const isRel = hoverChar === oi || hoverChar === oi + 1;

                drawCard(ctx, ox, octY, 42, 46, 6, T, {
                    flat: true,
                    fill: isRel ? T.tealFill : T.bg,
                    stroke: isRel ? T.teal : T.borderStrong,
                    lineWidth: isRel ? 1.8 : 1.2,
                });
                ctx.fillStyle = T.ink;
                ctx.font = "700 12px ui-monospace, Menlo, monospace";
                ctx.textAlign = "center";
                ctx.fillText("0x" + hex2(val), ox + 21, octY + 20);
                ctx.fillStyle = T.inkSoft;
                ctx.font = "600 6.8px ui-monospace, Menlo, monospace";
                ctx.fillText(val.toString(2).padStart(8, "0"), ox + 21, octY + 36);
            }

            ctx.fillStyle = T.inkFaint;
            ctx.font = "600 8.5px 'PT Sans', sans-serif";
            ctx.textAlign = "left";
            ctx.fillText(
                "8 characters (56 bits) pack tightly into 7 bytes — hover any character above.",
                26,
                H - 26
            );

            // ── RIGHT ZONE (x=452..666): Carrier Transit + Miniature iPhone Screen ──
            drawCard(ctx, 452, 14, 214, H - 28, 9, T, { flat: true, fill: T.elev });

            // Top mini transit bar: Modem → Carrier → iPhone
            const ty = 46;
            ctx.strokeStyle = T.borderStrong;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(476, ty);
            ctx.lineTo(642, ty);
            ctx.stroke();

            // Nodes on transit rail
            const nodes = [
                { x: 478, lbl: "+CMGS", col: T.green },
                { x: 558, lbl: "Carriers", col: stripInput.checked ? T.coral : T.teal },
                { x: 640, lbl: "iPhone", col: T.teal },
            ];
            nodes.forEach(function (n) {
                ctx.beginPath();
                ctx.arc(n.x, ty, 5.5, 0, Math.PI * 2);
                ctx.fillStyle = n.col;
                ctx.fill();
                ctx.fillStyle = T.inkSoft;
                ctx.font = "700 8px ui-monospace, Menlo, monospace";
                ctx.textAlign = "center";
                ctx.fillText(n.lbl, n.x, ty - 11);
            });

            // Flying PDU packet during transit
            const sentInfo = decodeDcs(dcs);
            const strippedHere = stripInput.checked && sentInfo.isFlash;
            if (transit < 1) {
                const px = lerp(478, 640, easeInOut(transit));
                const passedCarrier = transit > 0.52;
                const shownDcs = passedCarrier && strippedHere ? 0x00 : dcs;
                roundRect(ctx, px - 18, ty - 9, 36, 18, 4);
                ctx.fillStyle = passedCarrier && strippedHere ? T.coral : T.amber;
                ctx.fill();
                ctx.fillStyle = "#fff";
                ctx.font = "700 8.5px ui-monospace, Menlo, monospace";
                ctx.textAlign = "center";
                ctx.textBaseline = "middle";
                ctx.fillText("0x" + hex2(shownDcs), px, ty + 0.5);
                ctx.textBaseline = "alphabetic";
            }

            // Carrier strip callout
            ctx.font = "700 8px ui-monospace, Menlo, monospace";
            ctx.textAlign = "center";
            if (strippedHere) {
                ctx.fillStyle = T.coral;
                ctx.fillText("stripped 0x" + hex2(dcs) + " → 0x00", 558, ty + 18);
            } else if (sentInfo.isFlash) {
                ctx.fillStyle = T.green;
                ctx.fillText("preserved 0x" + hex2(dcs) + " (spec)", 558, ty + 18);
            } else {
                ctx.fillStyle = T.inkFaint;
                ctx.fillText("standard DCS 0x" + hex2(dcs), 558, ty + 18);
            }

            // Miniature iPhone Frame (x=496..622, y=78..296)
            const phX = 496;
            const phY = 78;
            const phW = 126;
            const phH = 216;
            roundRect(ctx, phX, phY, phW, phH, 20);
            ctx.fillStyle = "#181d22";
            ctx.fill();
            ctx.strokeStyle = T.borderStrong;
            ctx.lineWidth = 2;
            ctx.stroke();

            // Screen inset
            roundRect(ctx, phX + 6, phY + 6, phW - 12, phH - 12, 15);
            ctx.fillStyle = "#22303c";
            ctx.fill();

            // Dynamic island / status bar
            roundRect(ctx, phX + phW / 2 - 17, phY + 11, 34, 8, 4);
            ctx.fillStyle = "#0b0e11";
            ctx.fill();
            ctx.fillStyle = "rgba(255,255,255,0.75)";
            ctx.font = "700 7.5px 'PT Sans', sans-serif";
            ctx.textAlign = "left";
            ctx.fillText("AT&T 5G", phX + 13, phY + 28);
            ctx.textAlign = "right";
            ctx.fillText("9:41", phX + phW - 13, phY + 28);

            const rxInfo = decodeDcs(arrivedDcs);
            const displayMsg = (msgInput.value || "Hello from my server").slice(0, 24);

            if (transit < 0.95) {
                // Waiting for delivery
                ctx.fillStyle = "rgba(255,255,255,0.5)";
                ctx.font = "600 9px ui-monospace, Menlo, monospace";
                ctx.textAlign = "center";
                ctx.fillText("Transmitting...", phX + phW / 2, phY + 112);
            } else if (rxInfo.isFlash) {
                // Authentic Class 0 Flash SMS Modal Popup!
                roundRect(ctx, phX + 12, phY + 64, phW - 24, 102, 10);
                ctx.fillStyle = "rgba(18, 22, 26, 0.94)";
                ctx.fill();
                ctx.strokeStyle = T.amber;
                ctx.lineWidth = 1.4;
                ctx.stroke();

                ctx.fillStyle = T.amber;
                ctx.font = "700 8px ui-monospace, Menlo, monospace";
                ctx.textAlign = "center";
                ctx.fillText("CLASS 0 FLASH SMS", phX + phW / 2, phY + 82);

                ctx.fillStyle = "#fff";
                ctx.font = "600 9.5px 'PT Sans', sans-serif";
                const line1 = displayMsg.slice(0, 14);
                const line2 = displayMsg.slice(14);
                ctx.fillText(line1, phX + phW / 2, phY + 104);
                if (line2) ctx.fillText(line2, phX + phW / 2, phY + 118);

                // Dismiss pill (not saved to inbox)
                ctx.strokeStyle = "rgba(255,255,255,0.16)";
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(phX + 12, phY + 140);
                ctx.lineTo(phX + phW - 12, phY + 140);
                ctx.stroke();
                ctx.fillStyle = "#7ec4dc";
                ctx.font = "700 9px 'PT Sans', sans-serif";
                ctx.fillText("Dismiss", phX + phW / 2, phY + 156);

                ctx.fillStyle = "rgba(255,255,255,0.58)";
                ctx.font = "600 7.5px 'PT Sans', sans-serif";
                ctx.fillText("Not saved to inbox", phX + phW / 2, phY + 188);
            } else {
                // Ordinary Messages Inbox Bubble
                ctx.fillStyle = "rgba(255,255,255,0.72)";
                ctx.font = "700 9px 'PT Sans', sans-serif";
                ctx.textAlign = "center";
                ctx.fillText("Messages", phX + phW / 2, phY + 46);
                ctx.fillStyle = "rgba(255,255,255,0.45)";
                ctx.font = "600 7.5px ui-monospace, Menlo, monospace";
                ctx.fillText("+1 720-345-4122", phX + phW / 2, phY + 58);

                // Gray SMS bubble
                roundRect(ctx, phX + 14, phY + 76, phW - 34, 48, 10);
                ctx.fillStyle = "#3a454f";
                ctx.fill();
                ctx.fillStyle = "#fff";
                ctx.font = "600 9px 'PT Sans', sans-serif";
                ctx.textAlign = "left";
                const line1 = displayMsg.slice(0, 14);
                const line2 = displayMsg.slice(14);
                ctx.fillText(line1, phX + 21, phY + 96);
                if (line2) ctx.fillText(line2, phX + 21, phY + 110);

                // Outcome badge
                roundRect(ctx, phX + 14, phY + 142, phW - 28, 36, 7);
                ctx.fillStyle = strippedHere
                    ? "rgba(232, 114, 95, 0.22)"
                    : "rgba(126, 196, 220, 0.16)";
                ctx.fill();
                ctx.fillStyle = strippedHere ? "#f29b8e" : "#9bd4e8";
                ctx.font = "700 7.8px 'PT Sans', sans-serif";
                ctx.textAlign = "center";
                ctx.fillText(
                    strippedHere ? "Arrived as normal SMS :(" : "Normal SMS inbox",
                    phX + phW / 2,
                    phY + 158
                );
                ctx.font = "600 7px ui-monospace, Menlo, monospace";
                ctx.fillText("RX DCS = 0x" + hex2(arrivedDcs), phX + phW / 2, phY + 171);
            }
        }

        let rafId = 0;
        let lastTs = 0;
        function animateSend() {
            transit = 0;
            arrivedDcs = computeArrivedDcs();
            if (!rafId) {
                lastTs = 0;
                rafId = requestAnimationFrame(tick);
            }
        }
        function tick(ts) {
            rafId = 0;
            const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
            lastTs = ts;
            transit = Math.min(1, transit + dt * 0.9);
            draw();
            if (transit < 1) rafId = requestAnimationFrame(tick);
        }

        function refreshAll(triggerSend) {
            arrivedDcs = computeArrivedDcs();
            buildBitsUI();
            buildPduHex();
            if (triggerSend) animateSend();
            else draw();
        }

        bitsEl.addEventListener("click", function (e) {
            const btn = e.target.closest(".rv-bit-btn");
            if (!btn) return;
            const bit = Number(btn.dataset.bit);
            dcs ^= 1 << bit;
            refreshAll(true);
        });

        presetsWrap.addEventListener("click", function (e) {
            const btn = e.target.closest("button[data-dcs]");
            if (!btn) return;
            dcs = Number(btn.dataset.dcs);
            refreshAll(true);
        });

        msgInput.addEventListener("input", function () {
            refreshAll(false);
        });

        stripInput.addEventListener("change", function () {
            refreshAll(true);
        });

        sendBtn.addEventListener("click", function () {
            refreshAll(true);
        });

        // Hover characters on the bit-packer canvas
        canvas.addEventListener("pointermove", function (e) {
            const rect = canvas.getBoundingClientRect();
            const lx = ((e.clientX - rect.left) / rect.width) * W;
            const ly = ((e.clientY - rect.top) / rect.height) * H;
            const len = Math.min(8, (msgInput.value || " ").length);
            let next = -1;
            if (lx >= 28 && lx <= 28 + len * 48 && ly >= 48 && ly <= 258) {
                next = clamp(Math.floor((lx - 28) / 48), 0, len - 1);
            }
            if (next !== hoverChar) {
                hoverChar = next;
                draw();
            }
        });
        canvas.addEventListener("pointerleave", function () {
            if (hoverChar !== -1) {
                hoverChar = -1;
                draw();
            }
        });

        onThemeChange(draw);
        refreshAll(false);
    }

    // ── Mount All Visualisations on DOM Ready ───────────────────────────────

    function boot() {
        const registry = {
            paging: initPagingViz,
            pipeline: initPipelineViz,
            audiosocket: initAudioSocketViz,
            dtmf: initDtmfViz,
            pdu: initPduViz,
        };
        document.querySelectorAll("[data-ring-viz]").forEach(function (el) {
            const kind = el.getAttribute("data-ring-viz");
            if (registry[kind] && !el.dataset.ringMounted) {
                el.dataset.ringMounted = "1";
                registry[kind](el);
            }
        });
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", boot);
    } else {
        boot();
    }
})();
