// Lyrics Presenter - Panel de Control
// Este archivo maneja toda la lógica de la ventana principal de la app.
// Aquí puedes editar canciones, controlar la proyección y gestionar la biblioteca.

(() => {
    let state = {
        library: [],
        exportSongIds: new Set(),
        activeSongId: null,
        projectedSongId: null,
        projectedLines: [],
        activeLineIndex: -1,
        hidden: true,
        currentBgURL: null,
        currentBgIsVideo: false,
        fontSizeVh: 5,
        animEnabled: false,
        animFadeDuration: 0.8,
        animScaleDuration: 3
    };

    const els = {
        btnOpenProj: document.getElementById("btnOpenProj"),
        btnToggleVis: document.getElementById("btnToggleVis"),
        btnPrev: document.getElementById("btnPrev"),
        btnNext: document.getElementById("btnNext"),
        songList: document.getElementById("songList"),
        search: document.getElementById("search"),
        editor: document.getElementById("editor"),
        songTitle: document.getElementById("songTitle"),
        btnSave: document.getElementById("btnSave"),
        btnNew: document.getElementById("btnNew"),
        btnUpper: document.getElementById("btnUpper"),
        btnLower: document.getElementById("btnLower"),
        btnInsertBreak: document.getElementById("btnInsertBreak"),
        lineByLine: document.getElementById("lineByLine"),
        previewText: document.getElementById("previewText"),
        previewBg: document.getElementById("previewBg"),
        previewCapture: document.getElementById("previewCapture"),
        btnBg: document.getElementById("btnBg"),
        bgFileInput: document.getElementById("bgFile"),
        btnClearBg: document.getElementById("btnClearBg"),
        btnExport: document.getElementById("btnExport"),
        selectAllSongs: document.getElementById("selectAllSongs"),
        btnImport: document.getElementById("btnImport"),
        btnClearLib: document.getElementById("btnClearLib"),
        btnFontInc: document.getElementById("btnFontInc"),
        btnFontDec: document.getElementById("btnFontDec"),
        tabs: document.querySelectorAll(".tab"),
        tabViews: document.querySelectorAll(".tabview"),
        btnImportJson: document.getElementById("btnImportJson"),
        jsonFileInput: document.getElementById("jsonFileInput"),
        displaySelect: document.getElementById("displaySelect"),
        btnAnimToggle: document.getElementById("btnAnimToggle"),
        btnAnimSpeedDown: document.getElementById("btnAnimSpeedDown"),
        btnAnimSpeedUp: document.getElementById("btnAnimSpeedUp")
    };

    let projectionCaptureStream = null;

    function uid() { return Math.random().toString(36).slice(2, 9); }

    function escapeHtml(str) {
        return String(str).replace(/[&<>"]/g, s => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'
        }[s]));
    }

    function showToast(msg) {
        const toast = document.createElement("div");
        toast.textContent = msg;
        toast.style.position = "fixed";
        toast.style.bottom = "20px";
        toast.style.right = "20px";
        toast.style.background = "var(--accent)";
        toast.style.color = "#000";
        toast.style.padding = "10px 20px";
        toast.style.borderRadius = "8px";
        toast.style.zIndex = "9999";
        toast.style.boxShadow = "0 4px 12px rgba(0,0,0,0.5)";
        toast.style.fontWeight = "bold";
        toast.style.pointerEvents = "none";
        toast.style.transition = "opacity 0.3s";
        document.body.appendChild(toast);
        setTimeout(() => {
            toast.style.opacity = "0";
            setTimeout(() => toast.remove(), 300);
        }, 2700);
    }

    async function init() {
        const lib = await window.api.storeGet();
        state.library = Array.isArray(lib) ? lib : [];
        els.btnToggleVis.textContent = state.hidden ? "Oculto (Esc)" : "En vivo (Esc)";
        if (!state.hidden) {
            els.btnToggleVis.style.background = "#ef4444";
            els.btnToggleVis.style.color = "#ffffff";
        }
        renderSongList();
        setupTabs();
        bindUI();
        updatePreview("");
        await populateDisplays();
    }

    function setupTabs() {
        els.tabs.forEach(t => {
            t.addEventListener("click", () => {
                els.tabs.forEach(x => x.classList.remove("active"));
                t.classList.add("active");
                const tab = t.dataset.tab;
                els.tabViews.forEach(tv => tv.style.display = "none");
                document.getElementById("tab-" + tab).style.display = "";
            });
        });
    }

    function renderSongList(filter = "") {
        const list = els.songList;
        list.innerHTML = "";
        const items = state.library.filter(s => (s.title || "").toLowerCase().includes(filter.toLowerCase()));
        if (items.length === 0) {
            list.innerHTML = '<div style="opacity:.7">Sin canciones</div>';
            updateExportSelection();
            return;
        }
        items.forEach(s => {
            const div = document.createElement("div");
            div.tabIndex = 0;
            div.className = "song-item";
            const checkbox = document.createElement("input");
            checkbox.type = "checkbox";
            checkbox.checked = state.exportSongIds.has(s.id);
            checkbox.setAttribute("aria-label", `Exportar ${s.title || "Sin título"}`);
            checkbox.addEventListener("click", e => e.stopPropagation());
            checkbox.addEventListener("dblclick", e => e.stopPropagation());
            checkbox.addEventListener("change", () => {
                if (checkbox.checked) state.exportSongIds.add(s.id);
                else state.exportSongIds.delete(s.id);
                updateExportSelection();
            });
            const label = document.createElement("span");
            label.className = "song-label";
            label.textContent = s.title || "Sin título";
            if (s.id === state.activeSongId) div.classList.add("active");
            div.addEventListener("click", () => selectSong(s.id, false));
            div.addEventListener("dblclick", () => selectSong(s.id, true));
            div.append(checkbox, label);
            list.appendChild(div);
        });
        updateExportSelection();
    }

    function updateExportSelection() {
        const selectedCount = state.exportSongIds.size;
        const totalCount = state.library.length;
        els.selectAllSongs.checked = totalCount > 0 && selectedCount === totalCount;
        els.selectAllSongs.indeterminate = selectedCount > 0 && selectedCount < totalCount;
        els.btnClearLib.textContent = selectedCount > 0 ? "Eliminar selección" : "Vaciar biblioteca";
    }

    function getExportSongs() {
        return state.library.filter(song => state.exportSongIds.has(song.id));
    }

    function selectSong(id, andProcess) {
        const s = state.library.find(x => x.id === id);
        if (!s) return;
        state.activeSongId = id;
        els.songTitle.value = s.title;
        els.editor.value = (s.lines || []).join("\n");
        els.editor.focus();
        renderSongList(els.search.value);
        if (andProcess) {
            state.projectedSongId = id;
            state.projectedLines = getEditorLinesRaw();
            renderLines(state.projectedLines);
        }
    }

    function getEditorLinesRaw() {
        const raw = els.editor.value.replace(/\r\n?/g, "\n");
        return raw.split("\n");
    }

    function insertInEditor(text) {
        const el = els.editor;
        el.focus();
        if (!document.execCommand("insertText", false, text)) {
            el.setRangeText(text, el.selectionStart, el.selectionEnd, "end");
        }
    }

    function changeEditorCase(mode) {
        const el = els.editor;
        const start = el.selectionStart;
        const end = el.selectionEnd;
        const hasSelection = end > start;
        const source = hasSelection ? el.value.slice(start, end) : el.value;
        const converted = mode === "upper"
            ? source.toLocaleUpperCase("es")
            : source.toLocaleLowerCase("es");

        el.focus();
        if (!hasSelection) el.setSelectionRange(0, el.value.length);

        if (document.execCommand("insertText", false, converted)) {
            // Conservar la selección o la posición del cursor tras la conversión
            if (hasSelection) el.setSelectionRange(start, start + converted.length);
            else el.setSelectionRange(start, start);
            return;
        }

        if (hasSelection) {
            el.setRangeText(converted, start, end, "select");
        } else {
            el.value = converted;
            el.setSelectionRange(start, start);
        }
        el.focus();
    }


    function renderLines(lines) {
        state.activeLineIndex = -1;
        els.lineByLine.innerHTML = "";
        if (!lines || lines.length === 0) {
            els.lineByLine.innerHTML = '<div style="opacity:.6">No hay líneas</div>';
            return;
        }
        lines.forEach((txt, i) => {
            const row = document.createElement("div");
            const displayText = (txt && txt.length) ? escapeHtml(txt) : '<span style="opacity:.4">— línea vacía —</span>';
            row.innerHTML = `<strong>${i + 1}</strong> <span style="margin-left:8px">${displayText}</span>`;
            row.addEventListener("click", () => {
                projectLine(i);
                highlightLine(i);
                els.editor.focus();
            });
            row.addEventListener("dblclick", () => {
                projectLine(i);
            });
            els.lineByLine.appendChild(row);
        });
    }

    function highlightLine(i) {
        [...els.lineByLine.children].forEach((el, idx) => {
            el.style.background = idx === i ? "rgba(34,211,238,0.06)" : "transparent";
        });
        state.activeLineIndex = i;
    }

    function projectLine(i) {
        const lines = getProjectionLines();
        if (!lines.length) return;
        if (i < 0) i = 0;
        if (i >= lines.length) i = lines.length - 1;
        const text = lines[i];
        updatePreview(text);
        window.api.sendToProjection({ type: "setLine", text });
        highlightLine(i);
    }

    function getProjectionLines() {
        return state.projectedSongId ? state.projectedLines : getEditorLinesRaw();
    }

    function updatePreview(text) {
        const container = els.previewText;
        const value = text || "";
        // Construir el contenido con text nodes: las letras importadas nunca se
        // interpretan como HTML (evita XSS almacenado desde archivos JSON/TXT).
        container.textContent = "";
        container.style.fontSize = "1.5vh";
        if (!value) {
            container.textContent = "Sin proyección";
        } else {
            value.split("§").forEach((part, i) => {
                if (i > 0) container.appendChild(document.createElement("br"));
                container.appendChild(document.createTextNode(part));
            });
        }
        window.api.sendToProjection({ type: "setLine", text: value });
    }

    function setBackgroundFromFile(file) {
        if (!file) return;
        const url = URL.createObjectURL(file);
        state.currentBgURL = url;
        state.currentBgIsVideo = file.type && file.type.startsWith("video/");
        els.previewBg.innerHTML = "";
        const isVideo = state.currentBgIsVideo;
        if (isVideo) {
            const v = document.createElement("video");
            v.src = url; v.autoplay = true; v.loop = true; v.muted = true; v.playsInline = true;
            v.style.width = "100%"; v.style.height = "100%"; v.style.objectFit = "cover";
            els.previewBg.appendChild(v);
        } else {
            const img = document.createElement("img");
            img.src = url; img.style.width = "100%"; img.style.height = "100%"; img.style.objectFit = "cover";
            els.previewBg.appendChild(img);
        }
        window.api.sendToProjection({ type: "setBackground", url, isVideo });
    }

    async function startProjectionCapture() {
        try {
            const sourceId = await window.api.getProjectionSource();
            if (!sourceId) throw new Error("La ventana de proyección aún no está disponible.");
            if (!navigator.mediaDevices?.getUserMedia) throw new Error("La captura multimedia no está disponible.");

            stopProjectionCapture();
            projectionCaptureStream = await navigator.mediaDevices.getUserMedia({
                audio: false,
                video: {
                    mandatory: {
                        chromeMediaSource: "desktop",
                        chromeMediaSourceId: sourceId
                    }
                }
            });
            els.previewCapture.srcObject = projectionCaptureStream;
            els.previewCapture.style.display = "block";
            await els.previewCapture.play();
        } catch (err) {
            stopProjectionCapture();
            console.warn("No se pudo capturar la ventana de proyección", err);
            showToast("No se pudo activar la vista previa en vivo.");
        }
    }

    function stopProjectionCapture() {
        if (projectionCaptureStream) {
            projectionCaptureStream.getTracks().forEach(track => track.stop());
            projectionCaptureStream = null;
        }
        if (els.previewCapture) {
            els.previewCapture.pause();
            els.previewCapture.srcObject = null;
            els.previewCapture.style.display = "none";
        }
    }

    function bindUI() {
        let projectionOpen = false;

        els.btnOpenProj?.addEventListener("click", async () => {
            const displayId = parseInt(els.displaySelect.value, 10);
            if (!projectionOpen) {
                window.api.openProjection(displayId);
                els.btnOpenProj.textContent = "Cerrar proyección";
                projectionOpen = true;
                setTimeout(() => {
                    startProjectionCapture();
                    if (state.currentBgURL) {
                        window.api.sendToProjection({ type: "setBackground", url: state.currentBgURL, isVideo: !!state.currentBgIsVideo });
                    }
                    window.api.sendToProjection({ type: "toggleVisibility", hidden: state.hidden });
                    window.api.sendToProjection({ type: "setFontSize", vh: state.fontSizeVh });
                    window.api.sendToProjection({ type: "setAnim", enabled: state.animEnabled, fade: state.animFadeDuration, scale: state.animScaleDuration });
                    if (state.activeLineIndex !== -1) projectLine(state.activeLineIndex);
                }, 400);
            } else {
                window.api.closeProjection();
                els.btnOpenProj.textContent = "Abrir proyección";
                projectionOpen = false;
            }
        });

        window.api.onProjectionClosed?.(() => {
            stopProjectionCapture();
            els.btnOpenProj.textContent = "Abrir proyección";
            projectionOpen = false;
        });

        els.btnPrev?.addEventListener("click", () => nextLine(-1));
        els.btnNext?.addEventListener("click", () => nextLine(1));
        els.btnToggleVis?.addEventListener("click", toggleVisibility);

        els.btnSave?.addEventListener("click", () => {
            const title = (els.songTitle.value || "Sin título").trim();
            const lines = getEditorLinesRaw();
            if (state.activeSongId) {
                const idx = state.library.findIndex(x => x.id === state.activeSongId);
                if (idx > -1) { state.library[idx].title = title; state.library[idx].lines = lines; }
            } else {
                state.activeSongId = uid();
                state.library.push({ id: state.activeSongId, title, lines });
            }
            window.api.storeSet(state.library);
            renderSongList(els.search.value);
            // Si la canción guardada es la que está proyectada, actualizar líneas y proyector al instante
            if (state.projectedSongId === state.activeSongId || !state.projectedSongId) {
                const prevIdx = state.activeLineIndex;
                state.projectedSongId = state.activeSongId;
                state.projectedLines = lines;
                renderLines(lines);
                // Mantener la línea activa seleccionada si sigue siendo válida
                if (prevIdx >= 0 && prevIdx < lines.length) {
                    highlightLine(prevIdx);
                }
            }
            showToast("Guardado correctamente");
        });

        els.btnNew?.addEventListener("click", () => {
            state.activeSongId = null; state.activeLineIndex = -1;
            els.songTitle.value = ""; els.editor.value = ""; els.lineByLine.innerHTML = "";
            renderSongList();
            updatePreview("");
        });

        // Mantener el foco y la selección del editor al usar estas acciones
        [els.btnUpper, els.btnLower, els.btnInsertBreak].forEach(btn => {
            btn?.addEventListener("mousedown", e => e.preventDefault());
        });

        els.btnUpper?.addEventListener("click", () => changeEditorCase("upper"));
        els.btnLower?.addEventListener("click", () => changeEditorCase("lower"));
        els.btnInsertBreak?.addEventListener("click", () => insertInEditor("§"));

        els.search?.addEventListener("input", (e) => renderSongList(e.target.value));

        els.selectAllSongs?.addEventListener("change", () => {
            if (els.selectAllSongs.checked) {
                state.library.forEach(song => state.exportSongIds.add(song.id));
            } else {
                state.exportSongIds.clear();
            }
            renderSongList(els.search.value);
        });

        els.bgFileInput?.addEventListener("change", (e) => {
            const f = e.target.files[0]; if (f) setBackgroundFromFile(f); e.target.value = "";
        });
        els.btnBg?.addEventListener("click", () => els.bgFileInput.click());
        els.btnClearBg?.addEventListener("click", () => {
            els.previewBg.innerHTML = ""; state.currentBgURL = null; window.api.sendToProjection({ type: "clearBackground" });
        });

        els.btnExport?.addEventListener("click", async () => {
            const songs = getExportSongs();
            if (songs.length === 0) {
                showToast("Marca al menos una canción para exportarla.");
                return;
            }
            const exportArray = songs.map(s => ({
                titulo: s.title || "Sin título",
                letra: Array.isArray(s.lines) ? s.lines : []
            }));
            const content = JSON.stringify(exportArray, null, 2);
            const defaultName = songs.length === 1
                ? `${(songs[0].title || "Cancion").replace(/[\\/:*?"<>|]/g, "_").trim() || "Cancion"}.json`
                : "Canciones seleccionadas.json";
            try {
                const saved = await window.api.saveFile(defaultName, content, songs.length === 1 ? "Exportar canción" : "Exportar canciones seleccionadas");
                if (saved) showToast(`${songs.length === 1 ? "Canción" : "Canciones seleccionadas"} exportada${songs.length === 1 ? "" : "s"}: ${saved}`);
            } catch (err) {
                showToast("Error al exportar: " + (err && err.message ? err.message : err));
            }
        });

        els.btnImport?.addEventListener("click", async () => {
            const input = document.createElement("input");
            input.type = "file";
            input.multiple = true;
            input.accept = ".json,.txt";
            input.addEventListener("change", async (ev) => {
                const files = Array.from(ev.target.files || []);
                const added = await importFiles(files);
                if (added > 0) showToast(`Importadas ${added} canciones.`);
                else showToast("No se importó ninguna canción (archivos vacíos o formato no reconocido).");
                input.value = "";
            });
            input.click();
        });

        async function importFiles(fileList) {
            const files = Array.from(fileList || []);
            if (files.length === 0) return 0;
            let added = 0;
            for (const file of files) {
                try {
                    const text = await file.text();
                    const name = file.name || "sin-nombre";
                    const ext = (name.split('.').pop() || "").toLowerCase();

                    if (ext === "json") {
                        let parsed = null;
                        try { parsed = JSON.parse(text); } catch (e) { parsed = null; }
                        if (Array.isArray(parsed)) {
                            parsed.forEach(item => {
                                const title = item.titulo || item.title || "Sin título";
                                const lines = Array.isArray(item.letra) ? item.letra
                                    : Array.isArray(item.lines) ? item.lines
                                        : (typeof item.letra === "string" ? item.letra.replace(/\r\n?/g, "\n").split("\n") : []);
                                state.library.push({ id: uid(), title, lines });
                                added++;
                            });
                        } else if (parsed && typeof parsed === "object") {
                            const title = parsed.titulo || parsed.title || name.replace(/\.[^.]+$/, '');
                            const lines = Array.isArray(parsed.letra) ? parsed.letra : Array.isArray(parsed.lines) ? parsed.lines : [];
                            state.library.push({ id: uid(), title, lines });
                            added++;
                        }
                    } else {
                        const fname = name.replace(/\.[^.]+$/, '');
                        const rawLines = text.replace(/\r\n?/g, "\n").split("\n");
                        if (rawLines.length) {
                            state.library.push({ id: uid(), title: fname || "Sin título", lines: rawLines });
                            added++;
                        }
                    }
                } catch (err) {
                    console.warn("Error importando archivo", file.name || file.path, err);
                }
            }
            if (added > 0) {
                window.api.storeSet(state.library);
                renderSongList();
            }
            return added;
        }

        document.addEventListener("dragenter", (e) => {
            if (e.dataTransfer.types && e.dataTransfer.types.includes("Files")) e.preventDefault();
        }, true);
        document.addEventListener("dragover", (e) => {
            if (e.dataTransfer.types && e.dataTransfer.types.includes("Files")) {
                e.preventDefault();
                e.dataTransfer.dropEffect = "copy";
            }
        }, true);
        document.addEventListener("drop", async (e) => {
            const dtFiles = e.dataTransfer.files;
            if (!dtFiles || dtFiles.length === 0) return;
            e.preventDefault();
            const added = await importFiles(Array.from(dtFiles));
            if (added > 0) {
                showToast(`Importadas ${added} canciones desde drag & drop.`);
            }
        }, true);

        els.jsonFileInput?.addEventListener("change", async (e) => {
            const file = e.target.files[0];
            if (!file) return;
            const added = await importFiles([file]);
            if (added > 0) showToast(`Importadas ${added} canciónes.`);
            else showToast("No se importó ninguna canción del JSON.");
            e.target.value = "";
        });

        els.btnClearLib?.addEventListener("click", () => {
            const selectedIds = new Set(state.exportSongIds);
            const hasSelection = selectedIds.size > 0;
            const message = hasSelection ? "¿Eliminar canciones seleccionadas?" : "¿Vaciar biblioteca?";
            if (!confirm(message)) return;

            if (hasSelection) {
                state.library = state.library.filter(song => !selectedIds.has(song.id));
                state.exportSongIds.clear();

                if (selectedIds.has(state.activeSongId)) {
                    state.activeSongId = null;
                    els.editor.value = "";
                    els.songTitle.value = "";
                    els.lineByLine.innerHTML = "";
                }
                if (selectedIds.has(state.projectedSongId)) {
                    state.projectedSongId = null;
                    state.projectedLines = [];
                    updatePreview("");
                }
            } else {
                state.library = [];
                state.exportSongIds.clear();
                state.activeSongId = null;
                state.projectedSongId = null;
                state.projectedLines = [];
                els.editor.value = "";
                els.songTitle.value = "";
                els.lineByLine.innerHTML = "";
                updatePreview("");
            }

            window.api.storeSet(state.library);
            renderSongList();
        });

        els.btnFontInc?.addEventListener("click", () => adjustFontSize(1));
        els.btnFontDec?.addEventListener("click", () => adjustFontSize(-1));

        els.btnAnimToggle?.addEventListener("click", () => {
            state.animEnabled = !state.animEnabled;
            els.btnAnimToggle.textContent = state.animEnabled ? "Animación: ON" : "Animación: OFF";
            window.api.sendToProjection({ type: "setAnim", enabled: state.animEnabled, fade: state.animFadeDuration, scale: state.animScaleDuration });
            if (state.activeLineIndex !== -1) projectLine(state.activeLineIndex);
        });
        els.btnAnimSpeedUp?.addEventListener("click", () => {
            state.animFadeDuration = Math.max(0.2, state.animFadeDuration - 0.1);
            state.animScaleDuration = Math.max(0.5, state.animScaleDuration - 0.2);
            window.api.sendToProjection({ type: "setAnim", enabled: state.animEnabled, fade: state.animFadeDuration, scale: state.animScaleDuration });
            if (state.activeLineIndex !== -1) projectLine(state.activeLineIndex);
        });
        els.btnAnimSpeedDown?.addEventListener("click", () => {
            state.animFadeDuration = Math.min(2, state.animFadeDuration + 0.1);
            state.animScaleDuration = Math.min(6, state.animScaleDuration + 0.2);
            window.api.sendToProjection({ type: "setAnim", enabled: state.animEnabled, fade: state.animFadeDuration, scale: state.animScaleDuration });
            if (state.activeLineIndex !== -1) projectLine(state.activeLineIndex);
        });

        document.addEventListener("keydown", (e) => {
            const tag = document.activeElement.tagName;
            const isEditor = document.activeElement === els.editor;

            if (e.key === "Escape") {
                e.preventDefault();
                toggleVisibility();
                return;
            }

            if (isEditor && (e.ctrlKey || e.metaKey)) {
                const key = e.key.toLowerCase();
                if (key === "z") {
                    e.preventDefault();
                    document.execCommand(e.shiftKey ? "redo" : "undo");
                    return;
                }
                if (key === "y") {
                    e.preventDefault();
                    document.execCommand("redo");
                    return;
                }
                if (key === "s") {
                    e.preventDefault();
                    els.btnSave.click();
                    return;
                }
            }

            if (isEditor) return;

            if (e.ctrlKey && e.key.toLowerCase() === "o") {
                e.preventDefault();
                window.api.openProjection();
                return;
            }
            if (["ArrowDown", "ArrowRight"].includes(e.key)) {
                e.preventDefault(); nextLine(1); return;
            }
            if (["ArrowUp", "ArrowLeft"].includes(e.key)) {
                e.preventDefault(); nextLine(-1); return;
            }
            if (e.key.toLowerCase() === "f") {
                window.api.sendToProjection({ type: "request-fullscreen" });
            }
            if (e.key === "Enter" && tag !== "INPUT" && tag !== "TEXTAREA") {
                e.preventDefault();
                if (state.activeLineIndex === -1) {
                    projectLine(0);
                } else {
                    projectLine(state.activeLineIndex);
                }
            }
        });

        window.api.onFromProjectionRequestToggle?.(() => {
            toggleVisibility();
        });
    }

    async function populateDisplays() {
        const displays = await window.api.listDisplays();
        els.displaySelect.innerHTML = "";
        displays.forEach(d => {
            const opt = document.createElement("option");
            opt.value = d.id;
            opt.textContent = d.isPrimary ? `Principal (${d.bounds.width}x${d.bounds.height})` : `Monitor ${d.id} (${d.bounds.width}x${d.bounds.height})`;
            els.displaySelect.appendChild(opt);
        });
    }

    function adjustFontSize(delta) {
        state.fontSizeVh = Math.max(1, state.fontSizeVh + delta);
        window.api.sendToProjection({ type: "setFontSize", vh: state.fontSizeVh });
    }

    function toggleVisibility() {
        state.hidden = !state.hidden;
        window.api.sendToProjection({ type: "toggleVisibility", hidden: state.hidden });
        els.btnToggleVis.textContent = state.hidden ? "Oculto (Esc)" : "En vivo (Esc)";
        if (!state.hidden) {
            els.btnToggleVis.style.background = "#ef4444";
            els.btnToggleVis.style.color = "#ffffff";
        } else {
            els.btnToggleVis.style.background = "";
            els.btnToggleVis.style.color = "";
        }
    }

    function nextLine(delta) {
        const lines = getProjectionLines();
        if (lines.length === 0) return;
        let i = state.activeLineIndex;
        if (i === -1) i = 0;
        else i = i + delta;
        if (i < 0) i = 0;
        if (i >= lines.length) i = lines.length - 1;
        projectLine(i);
    }

    init();
})();