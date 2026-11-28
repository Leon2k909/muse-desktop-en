
    /**
     * Muse Canvas · Professional AI visual workflow infinite canvas
     * 100% vanilla JS + inline CSS, zero external dependencies
     */
    (function () {
      'use strict';

      /* ========================================================================
         1. Constants and presets
         ======================================================================== */
      // Reuse the desktop icon geometry for existing actions; playback icons
      // share its 24px grid and 1.65px rounded stroke, never font/emoji glyphs.
      const UI_ICONS = {
        play: '<path d="M7 4v16l13 -8z" fill="currentColor"/>',
        pause: '<path d="M9 5v14M15 5v14"/>',
        volume: '<path d="M11 5L6 9H3v6h3l5 4zM15 8a6 6 0 0 1 0 8M18 5a10 10 0 0 1 0 14"/>',
        muted: '<path d="M11 5L6 9H3v6h3l5 4zM16 9l5 6M21 9l-5 6"/>',
        expand: '<path d="M16 4h4v4M14 10l6 -6M8 20H4v-4M4 20l6 -6"/>',
        prompt: '<path d="M9 5H7a2 2 0 0 0 -2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2V7a2 2 0 0 0 -2 -2h-2M9 12h6M9 16h4"/><path d="M9 5a2 2 0 0 1 2 -2h2a2 2 0 0 1 2 2a2 2 0 0 1 -2 2h-2a2 2 0 0 1 -2 -2z"/>',
        settings: '<path d="M10.325 4.317c.426 -1.756 2.924 -1.756 3.35 0a1.724 1.724 0 0 0 2.573 1.066c1.543 -.94 3.31 .826 2.37 2.37a1.724 1.724 0 0 0 1.065 2.572c1.756 .426 1.756 2.924 0 3.35a1.724 1.724 0 0 0 -1.066 2.573c.94 1.543 -.826 3.31 -2.37 2.37a1.724 1.724 0 0 0 -2.572 1.065c-.426 1.756 -2.924 1.756 -3.35 0a1.724 1.724 0 0 0 -2.573 -1.066c-1.543 .94 -3.31 -.826 -2.37 -2.37a1.724 1.724 0 0 0 -1.065 -2.572c-1.756 -.426 -1.756 -2.924 0 -3.35a1.724 1.724 0 0 0 1.066 -2.573c-.94 -1.543 .826 -3.31 2.37 -2.37c1 .608 2.296 .07 2.572 -1.065"/><path d="M9 12a3 3 0 1 0 6 0a3 3 0 0 0 -6 0"/>',
      };
      const uiIcon = name => `<svg class="canvas-ui-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${UI_ICONS[name] || ''}</svg>`;
      const snapPixel = value => Math.round(value * (window.devicePixelRatio || 1)) / (window.devicePixelRatio || 1);

      const IMAGE_RATIOS = [
        { value: '1:1',  w: 300, h: 300, renderW: 768, renderH: 768 },
        { value: '16:9', w: 368, h: 207, renderW: 960, renderH: 540 },
        { value: '9:16', w: 230, h: 408, renderW: 540, renderH: 960 },
        { value: '4:3',  w: 320, h: 240, renderW: 800, renderH: 600 },
        { value: '3:4',  w: 255, h: 340, renderW: 600, renderH: 800 },
      ];

      const VIDEO_RATIOS = [
        { value: '16:9', label: '16:9 Landscape', w: 368, h: 207 },
        { value: '9:16', label: '9:16 Portrait', w: 230, h: 408 },
      ];

      const VIDEO_DURATIONS = [5, 6, 8, 10];

      const PROMPT_PRESETS = [
        { name: 'Sony 35mm night', text: 'Sony A7S3, 35mm f/1.4 cinematic prime, realistic low-light photography of a neon-lit street after rain, strong contrast between cool blue and warm amber light, reflections on wet pavement, fine film grain' },
        { name: 'Isometric 3D miniature', text: 'Isometric miniature architectural model, minimalist Bauhaus glass greenhouse studio, soft volumetric morning light, tilt-shift depth of field, fine matte materials, C4D Octane-quality realistic render' },
        { name: 'Cyberpunk neon rain', text: 'Rainy night on a futuristic Tokyo overpass, holographic billboards cutting through thin mist, cyberpunk widescreen cinematic composition, teal-and-orange color grade, lens flare and rain refraction details' },
        { name: 'Cinematic push-in', text: 'Very slow, smooth push-in, focus pulling from raindrops in the foreground to the lit buildings in the midground, fine dust particles floating in the air, 24fps cinematic motion blur' },
      ];

      const CAMERA_TAGS = [
        '35mm f/1.4 low light',
        '85mm close-up',
        'Slow push-in',
        'Orbiting aerial',
        'Locked-off shot',
        'Tilt-shift miniature',
      ];
      // Canvases saved by the original Chinese build store these tag strings.
      const LEGACY_CAMERA_TAGS = {
        '35mm f/1.4 低光': '35mm f/1.4 low light',
        '85mm 特写': '85mm close-up',
        '缓慢推镜': 'Slow push-in',
        '环绕航拍': 'Orbiting aerial',
        '固定机位': 'Locked-off shot',
        '移轴微缩': 'Tilt-shift miniature',
      };

      /* ========================================================================
         2. Global app state and undo/redo stacks
         ======================================================================== */
      const state = {
        mode: 'desktop',
        viewport: { x: 0, y: 0, scale: 1 },
        minScale: 0.25,
        maxScale: 2.5,
        gridSize: 40,
        // The desktop account's status: { name, running, busy }.
        account: null,
        nodes: [],
        connections: [],
        selectedIds: new Set(),
        hoveredEdgeId: null,
        nextZ: 10,
        uid: 1,
        isSpaceDown: false,
        history: [],
        historyIndex: -1,
      };

      const interact = {
        mode: null, // 'pan' | 'drag-nodes' | 'connect' | 'marquee' | 'minimap'
        startX: 0,
        startY: 0,
        viewX: 0,
        viewY: 0,
        dragOrigins: new Map(),
        movedDuringDrag: false,
        connectFromNodeId: null,
        connectFromPort: null,
        snapTarget: null,
        pendingQuickWire: null,
        fileTargetNodeId: null,
        fileTargetMode: 'ref', // 'ref' | 'replace-image' | 'replace-video'
        dragDepth: 0,
      };

      const activeTasks = new Map();


      /* ========================================================================
         3. DOM references
         ======================================================================== */
      const canvasEl = document.getElementById('canvas-container');
      const viewportEl = document.getElementById('viewport');
      const sceneEl = document.getElementById('canvas-scene');
      const edgesGroup = document.getElementById('edges-group');
      const tempEdge = document.getElementById('temp-edge');
      const edgeBadgesLayer = document.getElementById('edge-badges-layer');
      const nodesLayer = document.getElementById('nodes-layer');
      const marqueeBox = document.getElementById('marquee-box');

      const topActionPill = document.getElementById('top-action-pill');
      const nodeInfoPopover = document.getElementById('node-info-popover');
      const genPanel = document.getElementById('gen-floating-panel');
      const panelRefStrip = document.getElementById('panel-ref-strip');
      const panelUpstreamPills = document.getElementById('panel-upstream-pills');
      const panelPromptInput = document.getElementById('panel-prompt-input');
      const panelErrorBanner = document.getElementById('panel-error-banner');
      const panelEndpointHint = document.getElementById('panel-endpoint-hint');
      const panelParamsLabel = document.getElementById('panel-params-label');
      const panelCameraLabel = document.getElementById('panel-camera-label');
      const btnPanelCamera = document.getElementById('btn-panel-camera');
      const btnPanelGenerate = document.getElementById('btn-panel-generate');

      const inlinePopover = document.getElementById('inline-popover');
      const quickCreateMenu = document.getElementById('quick-create-menu');
      const zoomResetBtn = document.getElementById('btn-zoom-reset');
      const btnUndo = document.getElementById('btn-undo');
      const btnRedo = document.getElementById('btn-redo');

      const minimapWrap = document.getElementById('minimap-wrap');
      const minimapCanvas = document.getElementById('minimap-canvas');
      const minimapCtx = minimapCanvas.getContext('2d');

      const lightboxModal = document.getElementById('lightbox-modal');
      const lightboxContent = document.getElementById('lightbox-content');
      const lightboxDownload = document.getElementById('lightbox-download');
      const toastContainer = document.getElementById('toast-container');
      const dropOverlay = document.getElementById('drop-overlay');

      const fileInputImage = document.getElementById('file-input-image');
      const fileInputVideo = document.getElementById('file-input-video');
      const fileInputJson = document.getElementById('file-input-json');

      /* ========================================================================
         4. Utilities
         ======================================================================== */
      const genId = (prefix = 'n') => `${prefix}_${Date.now().toString(36)}_${state.uid++}`;
      const clamp = (v, min, max) => Math.min(Math.max(v, min), max);
      const sleep = (ms) => new Promise(r => setTimeout(r, ms));
      const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

      function getAccount() {
        return state.account || { name: 'Muse account', running: false, busy: false };
      }

      function screenToWorld(cx, cy) {
        return {
          x: (cx - state.viewport.x) / state.viewport.scale,
          y: (cy - state.viewport.y) / state.viewport.scale,
        };
      }

      function worldToScreen(wx, wy) {
        return {
          x: wx * state.viewport.scale + state.viewport.x,
          y: wy * state.viewport.scale + state.viewport.y,
        };
      }

      function isInputFocused() {
        const el = document.activeElement;
        return el && (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || el.isContentEditable);
      }

      function copyTextReliable(text) {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        try {
          document.execCommand('copy');
          showToast('Copied to clipboard');
        } catch (_) {
          showToast('Copy failed', 'error');
        }
        ta.remove();
      }

      function showToast(msg, type = 'info') {
        const el = document.createElement('div');
        el.className = `toast-item ${type === 'error' ? 'is-error' : ''}`;
        el.textContent = msg;
        toastContainer.appendChild(el);
        requestAnimationFrame(() => el.classList.add('is-visible'));
        setTimeout(() => {
          el.classList.remove('is-visible');
          setTimeout(() => el.remove(), 200);
        }, 2200);
      }

      function getNodeDimensions(node) {
        if (node.type === 'text') {
          const dom = document.getElementById(node.id);
          return { w: node.width || 272, h: dom ? dom.offsetHeight : 168 };
        }
        if (node.type === 'image') {
          const cfg = IMAGE_RATIOS.find(r => r.value === node.aspectRatio) || IMAGE_RATIOS[1];
          return { w: cfg.w, h: cfg.h };
        }
        const vcfg = VIDEO_RATIOS.find(r => r.value === node.aspectRatio) || VIDEO_RATIOS[0];
        return { w: vcfg.w, h: vcfg.h };
      }

      /* ========================================================================
         5. History (undo / redo)
         ======================================================================== */
      function serializeGraph() {
        return JSON.stringify({
          viewport: { ...state.viewport },
          nodes: state.nodes.map(n => ({
            ...n,
            isGenerating: false,
            error: '',
            localRefs: (n.localRefs || []).map(r => ({ id: r.id, name: r.name, url: r.url })),
          })),
          connections: state.connections.map(c => ({ ...c })),
        });
      }

      function pushHistory() {
        const snap = historySnapshot();
        if (state.history[state.historyIndex] === snap) return;
        state.history = state.history.slice(0, state.historyIndex + 1);
        state.history.push(snap);
        if (state.history.length > 50) state.history.shift();
        state.historyIndex = state.history.length - 1;
        updateHistoryButtons();
        scheduleSave();
      }

      function historySnapshot() {
        // Viewport motion, selection stacking and job progress are not edits.
        const graph=validateGraph(JSON.parse(serializeGraph()));
        for(const node of graph.nodes) {
          delete node.z;delete node.elapsed;delete node.genStage;delete node.status;delete node.taskId;delete node.requestId;
        }
        return JSON.stringify(graph);
      }

      function restoreSnapshot(snapStr) {
        try {
          const data = JSON.parse(snapStr);
          const graph = validateGraph(data);
          [...activeTasks.values()].filter(task => task.canvasId === library.active).forEach(task => cancelTask(task.nodeId));

          state.nodes = graph.nodes;
          state.connections = graph.connections;
          state.nextZ = Math.max(10, ...state.nodes.map(n => n.z || 10));
          state.selectedIds.clear();
          nodesLayer.innerHTML = '';
          state.nodes.forEach(n => renderNode(n));
          renderEdges();
          updateFloatingUI();
          drawMinimap();
          return true;
        } catch (err) {
          showToast('Unsupported workflow format; current canvas not replaced', 'error');
          return false;
        }
      }

      function undo() {
        if (state.historyIndex <= 0) return;
        state.historyIndex--;
        restoreSnapshot(state.history[state.historyIndex]);
        updateHistoryButtons();
        scheduleSave();
        showToast('Undone');
      }

      function redo() {
        if (state.historyIndex >= state.history.length - 1) return;
        state.historyIndex++;
        restoreSnapshot(state.history[state.historyIndex]);
        updateHistoryButtons();
        scheduleSave();
        showToast('Redone');
      }

      function updateHistoryButtons() {
        btnUndo.disabled = state.historyIndex <= 0;
        btnRedo.disabled = state.historyIndex >= state.history.length - 1;
      }

      /* ========================================================================
         6. Viewport pan, zoom and fit view
         ======================================================================== */
      function applyViewport() {
        state.viewport.x = snapPixel(state.viewport.x);
        state.viewport.y = snapPixel(state.viewport.y);
        const { x, y, scale } = state.viewport;
        viewportEl.style.left = `${x}px`;
        viewportEl.style.top = `${y}px`;
        sceneEl.style.zoom = scale;
        const g = state.gridSize * scale;
        canvasEl.style.backgroundSize = `${g}px ${g}px`;
        canvasEl.style.backgroundPosition = `${x}px ${y}px`;
        zoomResetBtn.textContent = `${Math.round(scale * 100)}%`;
        updateFloatingUI();
        drawMinimap();
        scheduleSave();
      }

      function zoomAt(nextScale, cx, cy) {
        const s = clamp(nextScale, state.minScale, state.maxScale);
        if (Math.abs(s - state.viewport.scale) < 0.0001) return;
        const w = screenToWorld(cx, cy);
        state.viewport.scale = s;
        state.viewport.x = cx - w.x * s;
        state.viewport.y = cy - w.y * s;
        applyViewport();
      }

      function fitToView(silent = false, focusNodeId = null) {
        if (state.nodes.length === 0) {
          state.viewport = { x: window.innerWidth / 2, y: window.innerHeight / 2, scale: 1 };
          applyViewport();
          return;
        }
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        state.nodes.forEach(n => {
          const d = getNodeDimensions(n);
          minX = Math.min(minX, n.x);
          minY = Math.min(minY, n.y - 30);
          maxX = Math.max(maxX, n.x + d.w);
          maxY = Math.max(maxY, n.y + d.h + 180);
        });
        const padX = window.innerWidth < 720 ? 36 : 80;
        const padY = 80;
        const cw = Math.max(maxX - minX, 320);
        const ch = Math.max(maxY - minY, 260);
        const aw = Math.max(window.innerWidth - padX * 2, 240);
        const ah = Math.max(window.innerHeight - padY * 2, 240);
        const s = clamp(Math.min(aw / cw, ah / ch, 1), state.minScale, 1);
        state.viewport.scale = s;

        if (focusNodeId) {
          const fn = state.nodes.find(x => x.id === focusNodeId);
          if (fn) {
            const fd = getNodeDimensions(fn);
            state.viewport.x = window.innerWidth / 2 - (fn.x + fd.w / 2) * s;
            state.viewport.y = window.innerHeight * 0.36 - (fn.y + fd.h / 2) * s;
            applyViewport();
            return;
          }
        }
        state.viewport.x = window.innerWidth / 2 - ((minX + maxX) / 2) * s;
        state.viewport.y = window.innerHeight / 2 - ((minY + maxY) / 2) * s;
        applyViewport();
        if (!silent) showToast('Fit all nodes');
      }

      /* ========================================================================
         7. Upstream/downstream data aggregation and semantic roles
         ======================================================================== */
      function getUpstream(nodeId) {
        const texts = [];
        const images = [];
        state.connections.filter(c => c.to === nodeId).forEach(c => {
          const src = state.nodes.find(n => n.id === c.from);
          if (!src) return;
          if (src.type === 'text') {
            texts.push({ edgeId: c.id, nodeId: src.id, title: src.title || 'Text', text: (src.content || '').trim() });
          } else if (src.type === 'image') {
            images.push({ edgeId: c.id, nodeId: src.id, source: 'upstream', title: src.title || 'Image', url: src.outputUrl || '' });
          }
        });
        return { texts, images };
      }

      function getAllRefs(node) {
        const { images } = getUpstream(node.id);
        const validUpstream = images.filter(i => i.url);
        const locals = (node.localRefs || []).map(r => ({ ...r, source: 'local' }));
        return [...validUpstream, ...locals];
      }

      function getEffectivePrompt(node) {
        const { texts } = getUpstream(node.id);
        const parts = [];
        texts.forEach(t => { if (t.text) parts.push(t.text); });
        if ((node.prompt || '').trim()) parts.push(node.prompt.trim());
        if (Array.isArray(node.cameraTags) && node.cameraTags.length) {
          parts.push(`Camera settings: ${node.cameraTags.join(', ')}`);
        }
        return parts.join(', ');
      }

      function getEdgeRoleLabel(conn) {
        const src = state.nodes.find(n => n.id === conn.from);
        const dst = state.nodes.find(n => n.id === conn.to);
        if (!src || !dst) return 'Connection';
        if (src.type === 'text') return 'Prompt';
        if (src.type === 'image') {
          const imgEdges = state.connections.filter(c => {
            const s = state.nodes.find(n => n.id === c.from);
            return c.to === conn.to && s && s.type === 'image';
          });
          const idx = imgEdges.findIndex(c => c.id === conn.id);
          if (dst.type === 'video' && idx === 0) return 'First frame';
          return `Reference #${idx + 1}`;
        }
        return 'Media';
      }

      /* ========================================================================
         8. Desktop media is generated by real accounts and saved locally
         ======================================================================== */
      /* ========================================================================
         9. SVG connections and midpoint badge rendering
         ======================================================================== */
      function getPortWorldPos(node, side) {
        const d = getNodeDimensions(node);
        return {
          x: side === 'out' ? node.x + d.w : node.x,
          y: node.y + d.h / 2,
        };
      }

      function computeBezier(x1, y1, x2, y2) {
        const dx = Math.max(Math.abs(x2 - x1) * 0.48, 72);
        const cx1 = x1 + dx, cy1 = y1;
        const cx2 = x2 - dx, cy2 = y2;
        const path = `M ${x1} ${y1} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${x2} ${y2}`;
        // Exact midpoint of the cubic Bezier at t=0.5
        const midX = 0.125 * x1 + 0.375 * cx1 + 0.375 * cx2 + 0.125 * x2;
        const midY = 0.125 * y1 + 0.375 * cy1 + 0.375 * cy2 + 0.125 * y2;
        return { path, midX, midY };
      }

      function renderEdges() {
        edgesGroup.innerHTML = '';
        edgeBadgesLayer.innerHTML = '';

        // Mark connected ports
        document.querySelectorAll('.node-port').forEach(p => p.classList.remove('port-connected'));

        state.connections.forEach(conn => {
          const src = state.nodes.find(n => n.id === conn.from);
          const dst = state.nodes.find(n => n.id === conn.to);
          if (!src || !dst) return;

          document.getElementById(src.id)?.querySelector('.port-out')?.classList.add('port-connected');
          document.getElementById(dst.id)?.querySelector('.port-in')?.classList.add('port-connected');

          const p1 = getPortWorldPos(src, 'out');
          const p2 = getPortWorldPos(dst, 'in');
          const { path, midX, midY } = computeBezier(p1.x, p1.y, p2.x, p2.y);

          const isImageEdge = src.type === 'image';
          const isHovered = state.hoveredEdgeId === conn.id;
          const isGenerating = Boolean(dst.isGenerating);
          const roleLabel = getEdgeRoleLabel(conn);

          // SVG connection group
          const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
          g.setAttribute('class', `edge-group ${isHovered ? 'is-hovered' : ''}`);
          g.dataset.edgeId = conn.id;

          const hit = document.createElementNS('http://www.w3.org/2000/svg', 'path');
          hit.setAttribute('d', path);
          hit.setAttribute('class', 'edge-hit');

          const vis = document.createElementNS('http://www.w3.org/2000/svg', 'path');
          vis.setAttribute('d', path);
          vis.setAttribute('class', `edge-path ${isImageEdge ? 'edge-type-image' : 'edge-type-text'}`);

          g.appendChild(hit);
          g.appendChild(vis);

          // Downstream generating: flowing light pulse animation
          if (isGenerating) {
            const flow = document.createElementNS('http://www.w3.org/2000/svg', 'path');
            flow.setAttribute('d', path);
            flow.setAttribute('class', `edge-flow-overlay ${isImageEdge ? 'edge-flow-image' : 'edge-flow-text'}`);
            g.appendChild(flow);

            if (isImageEdge) {
              const pulse = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
              pulse.setAttribute('r', '3.5');
              pulse.setAttribute('fill', 'var(--edge-image)');
              pulse.setAttribute('filter', 'url(#blue-glow)');
              const anim = document.createElementNS('http://www.w3.org/2000/svg', 'animateMotion');
              anim.setAttribute('dur', '1.15s');
              anim.setAttribute('repeatCount', 'indefinite');
              anim.setAttribute('path', path);
              pulse.appendChild(anim);
              g.appendChild(pulse);
            }
          }

          // Connection hover interaction
          g.addEventListener('pointerenter', () => setEdgeHover(conn.id));
          g.addEventListener('pointerleave', () => setEdgeHover(null));
          edgesGroup.appendChild(g);

          // Midpoint badge
          const badge = document.createElement('div');
          badge.className = `edge-badge ${isImageEdge ? 'badge-image' : ''} ${isHovered ? 'is-hovered' : ''}`;
          badge.style.left = `${midX}px`;
          badge.style.top = `${midY}px`;
          badge.dataset.edgeId = conn.id;
          badge.innerHTML = `
            <span class="badge-dot"></span>
            <span>${esc(roleLabel)}</span>
            <button type="button" class="badge-remove" title="Remove connection">×</button>
          `;
          badge.addEventListener('pointerenter', () => setEdgeHover(conn.id));
          badge.addEventListener('pointerleave', () => setEdgeHover(null));
          badge.addEventListener('pointerdown', e => e.stopPropagation());
          badge.querySelector('.badge-remove').addEventListener('click', (e) => {
            e.stopPropagation();
            disconnectEdge(conn.id);
          });
          edgeBadgesLayer.appendChild(badge);
        });

        drawMinimap();
      }

      function setEdgeHover(edgeId) {
        state.hoveredEdgeId = edgeId;
        edgesGroup.querySelectorAll('.edge-group').forEach(g => {
          g.classList.toggle('is-hovered', g.dataset.edgeId === edgeId);
        });
        edgeBadgesLayer.querySelectorAll('.edge-badge').forEach(b => {
          b.classList.toggle('is-hovered', b.dataset.edgeId === edgeId);
        });
      }

      function connectNodes(fromId, toId) {
        if (!fromId || !toId || fromId === toId) return false;
        const src = state.nodes.find(n => n.id === fromId);
        const dst = state.nodes.find(n => n.id === toId);
        if (!src || !dst) return false;
        if (dst.type === 'text') {
          showToast('Text nodes can only output prompts', 'error');
          return false;
        }
        if (src.type === 'video') {
          showToast('Video nodes cannot be used as upstream input yet', 'error');
          return false;
        }
        if (state.connections.some(c => c.from === fromId && c.to === toId)) {
          showToast('This connection already exists');
          return false;
        }
        state.connections.push({ id: genId('e'), from: fromId, to: toId });
        pushHistory();
        refreshNodeContent(dst);
        renderEdges();
        updateFloatingUI();
        return true;
      }

      function disconnectEdge(edgeId) {
        const edge = state.connections.find(c => c.id === edgeId);
        if (!edge) return;
        state.connections = state.connections.filter(c => c.id !== edgeId);
        state.hoveredEdgeId = null;
        pushHistory();
        const dst = state.nodes.find(n => n.id === edge.to);
        if (dst) refreshNodeContent(dst);
        renderEdges();
        updateFloatingUI();
        showToast('Connection removed');
      }

      /* ========================================================================
         10. Node creation, rendering and internals
         ======================================================================== */
      function createNode(opts, recordHistory = true) {
        const center = screenToWorld(window.innerWidth / 2, window.innerHeight * 0.42);

        const presets = {
          text: {
            title: 'Text',
            width: 272,
            content: '',
          },
          image: {
            title: 'Image',
            aspectRatio: '16:9',
            responseFormat: 'url',
            prompt: '',
            cameraTags: [],
            localRefs: [],
            outputUrl: '',
            isGenerating: false,
            genStage: '',
            elapsed: 0,
            lastMeta: null,
            error: '',
          },
          video: {
            title: 'Video',
            aspectRatio: '16:9',
            duration: 6,
            prompt: '',
            cameraTags: [],
            localRefs: [],
            outputUrl: '',
            isMockVideo: false,
            isGenerating: false,
            taskId: '',
            status: '',
            progress: 0,
            elapsed: 0,
            lastMeta: null,
            error: '',
          },
        };

        const base = presets[opts.type] || presets.text;
        const node = {
          ...base,
          ...opts,
          id: opts.id || genId('n'),
          z: ++state.nextZ,
        };
        const dims = getNodeDimensions(node);
        if (opts.x === undefined) node.x = Math.round(center.x - dims.w / 2 + (Math.random() - 0.5) * 30);
        if (opts.y === undefined) node.y = Math.round(center.y - dims.h / 2 + (Math.random() - 0.5) * 30);

        state.nodes.push(node);
        renderNode(node);
        if (recordHistory) pushHistory();
        drawMinimap();
        return node;
      }

      function duplicateNode(node) {
        const clone = {
          ...node,
          id: genId('n'),
          x: node.x + 36,
          y: node.y + 36,
          localRefs: (node.localRefs || []).map(r => ({ ...r, id: genId('r') })),
          cameraTags: [...(node.cameraTags || [])],
          isGenerating: false,
          error: '',
        };
        const created = createNode(clone, true);
        setSelection([created.id]);
        showToast('Node duplicated');
      }

      function deleteSelectedNodes() {
        if (state.selectedIds.size === 0) return;
        const toDel = new Set(state.selectedIds);
        toDel.forEach(id => {
          cancelTask(id);

          document.getElementById(id)?.remove();
        });
        state.nodes = state.nodes.filter(n => !toDel.has(n.id));
        state.connections = state.connections.filter(c => !toDel.has(c.from) && !toDel.has(c.to));
        state.selectedIds.clear();
        closePopovers();
        pushHistory();
        state.nodes.forEach(n => { if (n.type !== 'text') refreshNodeContent(n); });
        renderEdges();
        updateFloatingUI();
        showToast(`Deleted ${toDel.size} node(s)`);
      }

      function cancelTask(nodeId) {
        const key = taskKey(library.active, nodeId);
        const t = activeTasks.get(key);
        if (t) {
          post({kind:'cancel', canvasId:library.active, nodeId, requestId:t.requestId});
          t.cancelled = true;
          try { t.abort?.abort(); } catch (_) {}
          if (t.timer) clearInterval(t.timer);
          activeTasks.delete(key);
          const node = state.nodes.find(n => n.id === nodeId);
          if (node) { node.isGenerating = false; node.requestId = ''; node.error = 'Stopped'; refreshNodeContent(node); updateFloatingUI(); renderEdges(); }
        }
      }

      function setSelection(ids) {
        state.selectedIds = new Set(ids);
        document.querySelectorAll('.canvas-node').forEach(el => {
          el.classList.toggle('is-selected', state.selectedIds.has(el.id));
        });
        if (ids.length === 1) {
          const n = state.nodes.find(x => x.id === ids[0]);
          if (n) {
            n.z = ++state.nextZ;
            const dom = document.getElementById(n.id);
            if (dom) dom.style.zIndex = n.z;
          }
        }
        closePopovers();
        updateFloatingUI();
        drawMinimap();
      }

      function renderNode(node) {
        document.getElementById(node.id)?.remove();

        const dims = getNodeDimensions(node);
        const el = document.createElement('div');
        el.id = node.id;
        el.className = `canvas-node ${state.selectedIds.has(node.id) ? 'is-selected' : ''}`;
        el.style.left = `${node.x}px`;
        el.style.top = `${node.y}px`;
        el.style.width = `${dims.w}px`;
        if (node.type !== 'text') el.style.height = `${dims.h}px`;
        el.style.zIndex = node.z;

        // Floating label at top left
        const extLabel = document.createElement('div');
        extLabel.className = 'node-external-label';
        const labelInput = document.createElement('input');
        labelInput.type = 'text';
        labelInput.className = 'node-label-input';
        labelInput.value = node.title || (node.type === 'text' ? 'Text' : node.type === 'image' ? 'Image' : 'Video');
        labelInput.addEventListener('pointerdown', e => {
          if (document.activeElement === labelInput) e.stopPropagation();
        });
        labelInput.addEventListener('dblclick', e => {
          e.stopPropagation();
          labelInput.focus();
          labelInput.select();
        });
        labelInput.addEventListener('input', e => {
          node.title = e.target.value;
          updateFloatingUI();
        });
        extLabel.appendChild(labelInput);
        el.appendChild(extLabel);

        // Content container
        const contentWrap = document.createElement('div');
        contentWrap.className = 'node-content-wrap';
        contentWrap.style.width = '100%';
        contentWrap.style.height = '100%';
        el.appendChild(contentWrap);

        // Connection ports
        if (node.type !== 'text') {
          el.appendChild(createPortEl(node, 'in'));
        }
        if (node.type !== 'video') {
          el.appendChild(createPortEl(node, 'out'));
        }

        // Node click and drag
        el.addEventListener('pointerdown', (e) => {
          if (state.isSpaceDown || e.button === 1) return;
          if (e.target.closest('.node-port, .vid-ctrl-btn, .vid-scrubber, .icon-circle-btn, .gen-cancel-btn')) return;
          if (el.classList.contains('is-editing') && e.target.closest('.text-node-editor')) return;

          e.stopPropagation();
          closePopovers();

          if (e.shiftKey) {
            const next = new Set(state.selectedIds);
            if (next.has(node.id)) next.delete(node.id);
            else next.add(node.id);
            setSelection([...next]);
            return;
          }

          if (!state.selectedIds.has(node.id)) {
            setSelection([node.id]);
          }

          interact.mode = 'drag-nodes';
          interact.startX = e.clientX;
          interact.startY = e.clientY;
          interact.movedDuringDrag = false;
          interact.dragOrigins.clear();
          state.selectedIds.forEach(sid => {
            const sn = state.nodes.find(x => x.id === sid);
            if (sn) interact.dragOrigins.set(sid, { x: sn.x, y: sn.y });
          });
        });

        // Node file drop (images become reference images, videos replace the video)
        if (node.type === 'image' || node.type === 'video') {
          el.addEventListener('dragover', (e) => {
            if (!e.dataTransfer?.types?.includes('Files')) return;
            e.preventDefault();
            e.stopPropagation();
            el.classList.add('is-drag-over');
          });
          el.addEventListener('dragleave', (e) => {
            if (!el.contains(e.relatedTarget)) el.classList.remove('is-drag-over');
          });
          el.addEventListener('drop', (e) => {
            e.preventDefault();
            e.stopPropagation();
            el.classList.remove('is-drag-over');
            interact.dragDepth = 0;
            dropOverlay.classList.remove('is-open');
            const files = Array.from(e.dataTransfer?.files || []);
            const imgs = files.filter(f => f.type.startsWith('image/'));
            const vids = files.filter(f => f.type.startsWith('video/'));
            if (node.type === 'video' && vids.length) {
              setLocalVideo(node, vids[0]);
            } else if (imgs.length) {
              if (node.type === 'image' && !node.outputUrl && imgs.length === 1) {
                setLocalImage(node, imgs[0]);
              } else {
                addLocalRefs(node, imgs);
              }
            }
          });
        }

        nodesLayer.appendChild(el);
        refreshNodeContent(node);
      }

      function createPortEl(node, side) {
        const port = document.createElement('div');
        port.className = `node-port port-${side}`;
        port.dataset.nodeId = node.id;
        port.dataset.port = side;
        port.title = side === 'out' ? 'Drag to connect output' : 'Drag to connect input';

        port.addEventListener('pointerdown', (e) => {
          if (e.button !== 0) return;
          e.stopPropagation();
          closePopovers();
          interact.mode = 'connect';
          interact.connectFromNodeId = node.id;
          interact.connectFromPort = side;
          interact.snapTarget = null;
          port.classList.add('port-active');
          document.body.classList.add('is-connecting');

          const p = getPortWorldPos(node, side);
          tempEdge.setAttribute('d', computeBezier(p.x, p.y, p.x, p.y).path);
          tempEdge.style.display = 'block';
        });
        return port;
      }

      function refreshNodeContent(node) {
        const el = document.getElementById(node.id);
        if (!el) return;
        const dims = getNodeDimensions(node);
        el.style.width = `${dims.w}px`;
        if (node.type !== 'text') el.style.height = `${dims.h}px`;

        const wrap = el.querySelector('.node-content-wrap');
        if (!wrap) return;

        if (node.type === 'text') {
          renderTextContent(node, el, wrap);
        } else if (node.type === 'image') {
          renderImageContent(node, el, wrap);
        } else if (node.type === 'video') {
          renderVideoContent(node, el, wrap);
        }
      }

      function renderTextContent(node, el, wrap) {
        wrap.innerHTML = `
          <div class="text-node-body">
            <div class="text-node-display ${node.content ? '' : 'is-empty'}">${esc(node.content || 'Double-click to edit text')}</div>
            <textarea class="text-node-editor thin-scroll" placeholder="Double-click to edit text">${esc(node.content || '')}</textarea>
            <div class="text-char-count">${(node.content || '').length} chars</div>
          </div>
        `;
        const display = wrap.querySelector('.text-node-display');
        const editor = wrap.querySelector('.text-node-editor');
        const countEl = wrap.querySelector('.text-char-count');

        const enterEdit = () => {
          el.classList.add('is-editing');
          editor.focus();
          editor.setSelectionRange(editor.value.length, editor.value.length);
        };

        display.addEventListener('dblclick', (e) => {
          e.stopPropagation();
          enterEdit();
        });
        display.addEventListener('click', (e) => {
          if (state.selectedIds.has(node.id) && state.selectedIds.size === 1 && !interact.movedDuringDrag) {
            e.stopPropagation();
            enterEdit();
          }
        });

        editor.addEventListener('input', (e) => {
          node.content = e.target.value;
          scheduleSave();
          display.textContent = node.content || 'Double-click to edit text';
          display.classList.toggle('is-empty', !node.content);
          countEl.textContent = `${node.content.length} chars`;
          renderEdges();
          updateFloatingUI();
        });
        editor.addEventListener('blur', () => {
          el.classList.remove('is-editing');
          pushHistory();
        });
        editor.addEventListener('wheel', (e) => {
          if (editor.scrollHeight > editor.clientHeight) e.stopPropagation();
        }, { passive: true });
      }

      function renderImageContent(node, el, wrap) {
        const refs = getAllRefs(node);
        const modeText = refs.length > 0 ? 'Image to image' : 'Text to image';

        if (node.isGenerating) {
          wrap.innerHTML = `
            <div class="media-stage">
              ${node.outputUrl ? `<img class="media-img" src="${esc(node.outputUrl)}" style="opacity:0.35;filter:blur(4px);" />` : ''}
              <div class="gen-overlay">
                <div class="gen-spinner"></div>
                <div class="gen-stage-text">${esc(node.genStage || 'Waiting for Muse to generate the image…')}</div>
                <div class="gen-meta-row">
                  <span>${node.aspectRatio}</span>
                  <span>·</span>
                  <span class="gen-elapsed">${node.elapsed || 0}s</span>
                </div>
              </div>
            </div>
          `;
          return;
        }

        if (node.outputUrl) {
          wrap.innerHTML = `
            <div class="media-stage">
              <img class="media-img" src="${esc(node.outputUrl)}" alt="${esc(node.title)}" />
              <div class="media-badges">
                <span class="media-badge">${modeText}</span>
                <span class="media-badge mono">${node.aspectRatio}</span>
              </div>
              <div class="media-hover-tools">
                <button class="icon-circle-btn btn-zoom-media" type="button" title="Full-screen preview">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="15 3 21 3 21 9"></polyline><polyline points="9 21 3 21 3 15"></polyline><line x1="21" y1="3" x2="14" y2="10"></line><line x1="3" y1="21" x2="10" y2="14"></line></svg>
                </button>
                <a class="icon-circle-btn btn-dl-media" href="${esc(node.outputUrl)}" download="${esc(node.title || 'muse_image')}.png" title="Download image">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
                </a>
              </div>
            </div>
          `;
          wrap.querySelector('.btn-zoom-media').addEventListener('click', (e) => {
            e.stopPropagation();
            openLightbox('image', node.outputUrl, node.title);
          });
          wrap.querySelector('.btn-dl-media').addEventListener('click', e => e.stopPropagation());
          return;
        }

        wrap.innerHTML = `
          <div class="media-stage">
            <div class="media-empty">
              <div class="media-empty-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="3" width="18" height="18" rx="3"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline></svg>
              </div>
              <div class="media-empty-label">Empty image node</div>
            </div>
          </div>
        `;
      }

      function renderVideoContent(node, el, wrap) {
        const refs = getAllRefs(node);
        const modeText = refs.length > 0 ? 'Image to video' : 'Text to video';

        if (node.isGenerating) {
          const existing = wrap.querySelector('.gen-overlay');
          if (existing) {
            const st = existing.querySelector('.gen-stage-text');
            const bar = existing.querySelector('.gen-progress-bar');
            const elap = existing.querySelector('.gen-elapsed');
            const tid = existing.querySelector('.gen-task-id');
            if (st) st.textContent = node.genStage || 'Waiting for Muse to generate the video…';
            if (bar) bar.style.width = `${clamp(node.progress || 8, 6, 100)}%`;
            if (elap) elap.textContent = `${node.elapsed || 0}s`;
            if (tid && node.taskId) tid.textContent = node.taskId;
            return;
          }

          wrap.innerHTML = `
            <div class="media-stage">
              <div class="gen-overlay">
                <div class="gen-spinner"></div>
                <div class="gen-stage-text">Waiting for Muse to generate the video…</div>
                <div class="gen-progress-track">
                  <div class="gen-progress-bar" style="width:${clamp(node.progress || 10, 6, 100)}%"></div>
                </div>
                <div class="gen-meta-row">
                  <span class="gen-task-id">${esc(node.taskId || 'vid_pending')}</span>
                  <span>·</span>
                  <span class="gen-elapsed">${node.elapsed || 0}s</span>
                </div>
                <button class="gen-cancel-btn" type="button">Cancel job</button>
              </div>
            </div>
          `;
          wrap.querySelector('.gen-cancel-btn').addEventListener('click', (e) => {
            e.stopPropagation();
            cancelTask(node.id);
            node.isGenerating = false;
            node.status = '';
            refreshNodeContent(node);
            renderEdges();
            updateFloatingUI();
            showToast('Video job canceled');
          });
          return;
        }

        if (node.outputUrl) {

          wrap.innerHTML = `
            <div class="media-stage">
              <video class="video-el" src="${esc(node.outputUrl)}" playsinline loop muted></video>
              <div class="media-badges">
                <span class="media-badge">${modeText}</span>
                <span class="media-badge mono">${node.aspectRatio} · ${node.duration}s</span>
              </div>
              <div class="video-controls">
                <button class="vid-ctrl-btn btn-vid-play" type="button" title="Play/pause" aria-label="Play">${uiIcon('play')}</button>
                <div class="vid-scrubber" title="Drag to seek">
                  <div class="vid-scrubber-track"><div class="vid-scrubber-fill"></div></div>
                </div>
                <span class="vid-time-pill">00:00 / 00:${String(node.duration || 6).padStart(2, '0')}</span>
                <button class="vid-ctrl-btn btn-vid-mute" type="button" title="Mute/unmute" aria-label="Unmute">${uiIcon('muted')}</button>
                <button class="vid-ctrl-btn btn-vid-full" type="button" title="Full-screen preview" aria-label="Full-screen preview">${uiIcon('expand')}</button>
              </div>
            </div>
          `;

          const playBtn = wrap.querySelector('.btn-vid-play');
          const muteBtn = wrap.querySelector('.btn-vid-mute');
          const fullBtn = wrap.querySelector('.btn-vid-full');
          const scrubber = wrap.querySelector('.vid-scrubber');

          {
            const vid = wrap.querySelector('.video-el');
            const fill = wrap.querySelector('.vid-scrubber-fill');
            const timeEl = wrap.querySelector('.vid-time-pill');
            const updatePlaybackIcon = () => {
              playBtn.innerHTML = uiIcon(vid.paused ? 'play' : 'pause');
              playBtn.setAttribute('aria-label', vid.paused ? 'Play' : 'Pause');
            };
            vid.addEventListener('play', updatePlaybackIcon);
            vid.addEventListener('pause', updatePlaybackIcon);
            vid.addEventListener('ended', updatePlaybackIcon);
            playBtn.addEventListener('click', (e) => {
              e.stopPropagation();
              if (vid.paused) vid.play().catch(updatePlaybackIcon);
              else vid.pause();
            });
            muteBtn.addEventListener('click', (e) => {
              e.stopPropagation();
              vid.muted = !vid.muted;
              muteBtn.innerHTML = uiIcon(vid.muted ? 'muted' : 'volume');
              muteBtn.setAttribute('aria-label', vid.muted ? 'Unmute' : 'Mute');
            });
            vid.addEventListener('timeupdate', () => {
              const dur = vid.duration || node.duration || 6;
              fill.style.width = `${clamp((vid.currentTime / dur) * 100, 0, 100)}%`;
              timeEl.textContent = `00:${String(Math.floor(vid.currentTime)).padStart(2, '0')} / 00:${String(Math.floor(dur)).padStart(2, '0')}`;
            });
            scrubber.addEventListener('pointerdown', (e) => {
              e.stopPropagation();
              const rect = scrubber.getBoundingClientRect();
              const ratio = clamp((e.clientX - rect.left) / rect.width, 0, 1);
              if (vid.duration) vid.currentTime = ratio * vid.duration;
            });
            fullBtn.addEventListener('click', (e) => {
              e.stopPropagation();
              openLightbox('video', node.outputUrl, node.title);
            });
          }
          return;
        }

        wrap.innerHTML = `
          <div class="media-stage">
            <div class="media-empty">
              <div class="media-empty-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><polygon points="23 7 16 12 23 17 23 7"></polygon><rect x="1" y="5" width="15" height="14" rx="2"></rect></svg>
              </div>
              <div class="media-empty-label">Empty video node</div>
            </div>
          </div>
        `;
      }

      /* ========================================================================
         11. Contextual floating UI (top action pill + bottom generation panel)
         ======================================================================== */
      function getSingleSelectedNode() {
        if (state.selectedIds.size !== 1) return null;
        const id = [...state.selectedIds][0];
        return state.nodes.find(n => n.id === id) || null;
      }

      function updateFloatingUI() {
        const node = getSingleSelectedNode();
        if (!node || interact.mode === 'drag-nodes' || interact.mode === 'marquee') {
          topActionPill.style.display = 'none';
          genPanel.style.display = 'none';
          nodeInfoPopover.style.display = 'none';
          return;
        }

        const dims = getNodeDimensions(node);
        const topLeft = worldToScreen(node.x, node.y);
        const botRight = worldToScreen(node.x + dims.w, node.y + dims.h);
        const centerX = (topLeft.x + botRight.x) / 2;

        // 1. Top action pill (12px above node)
        topActionPill.style.display = 'inline-flex';

        const hasMedia = (node.type === 'image' || node.type === 'video') && Boolean(node.outputUrl);
        const typeBtn = node.type === 'text'
          ? `<button class="pill-action-btn" data-act="copy-text" type="button">Copy text</button>`
          : node.type === 'image'
          ? `<button class="pill-action-btn" data-act="upload-img" type="button">Upload image</button>`
          : `<button class="pill-action-btn" data-act="upload-vid" type="button">Upload video</button>`;

        topActionPill.innerHTML = `
          <button class="pill-action-btn" data-act="info" type="button">Info</button>
          <button class="pill-action-btn" data-act="dup" type="button">Duplicate</button>
          ${typeBtn}
          ${hasMedia ? `<button class="pill-action-btn" data-act="download" type="button">Download</button>` : ''}
          <div class="pill-divider"></div>
          <button class="pill-action-btn danger" data-act="delete" type="button">Delete</button>
        `;
        topActionPill.style.left = `${snapPixel(clamp(centerX - topActionPill.offsetWidth / 2, 12, window.innerWidth - topActionPill.offsetWidth - 12))}px`;
        topActionPill.style.top = `${snapPixel(Math.max(topLeft.y - 30 - topActionPill.offsetHeight, 12))}px`;

        topActionPill.querySelectorAll('.pill-action-btn').forEach(btn => {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            handleTopAction(node, btn.dataset.act, btn);
          });
        });

        // 2. Bottom generation panel (image/video nodes only, anchored 14px below)
        if (node.type === 'image' || node.type === 'video') {
          genPanel.style.display = 'block';
          populateGenPanel(node);
          const panelW = Math.min(472, window.innerWidth - 24);
          const safeX = clamp(centerX, panelW / 2 + 12, window.innerWidth - panelW / 2 - 12);
          const panelH = genPanel.offsetHeight || 195;
          const desiredY = botRight.y + 14;
          const safeY = clamp(desiredY, 68, window.innerHeight - panelH - 72);
          genPanel.style.left = `${snapPixel(safeX - panelW / 2)}px`;
          genPanel.style.top = `${snapPixel(safeY)}px`;
        } else {
          genPanel.style.display = 'none';
        }
      }

      function populateGenPanel(node) {
        const refs = getAllRefs(node);
        const { texts } = getUpstream(node.id);

        // Endpoint hint
        panelEndpointHint.textContent = 'Desktop account · saved locally';

        // Reference strip
        panelRefStrip.innerHTML = `
          <button class="ref-add-box" id="btn-panel-add-ref" type="button" title="Upload a local reference image">+</button>
        `;
        panelRefStrip.querySelector('#btn-panel-add-ref').addEventListener('click', (e) => {
          e.stopPropagation();
          interact.fileTargetNodeId = node.id;
          interact.fileTargetMode = 'ref';
          fileInputImage.value = '';
          fileInputImage.click();
        });

        refs.forEach((r, idx) => {
          const thumb = document.createElement('div');
          thumb.className = 'ref-thumb';
          const isFirstFrame = node.type === 'video' && idx === 0;
          const tagHtml = isFirstFrame
            ? `<span class="ref-tag first-frame">First frame</span>`
            : r.source === 'upstream'
            ? `<span class="ref-tag">Upstream</span>`
            : `<span class="ref-tag">#${idx + 1}</span>`;
          const rmHtml = r.source === 'local'
            ? `<button class="ref-rm-btn" type="button" title="Remove reference image">×</button>`
            : '';
          thumb.innerHTML = `<img src="${esc(r.url)}" alt="ref" />${tagHtml}${rmHtml}`;
          if (r.source === 'local') {
            thumb.querySelector('.ref-rm-btn').addEventListener('click', (e) => {
              e.stopPropagation();
              node.localRefs = (node.localRefs || []).filter(x => x.id !== r.id);
              pushHistory();
              refreshNodeContent(node);
              updateFloatingUI();
            });
          }
          panelRefStrip.appendChild(thumb);
        });

        // Upstream text pill
        panelUpstreamPills.innerHTML = '';
        panelUpstreamPills.style.display = texts.length ? 'flex' : 'none';
        texts.forEach(t => {
          const pill = document.createElement('button');
          pill.type = 'button';
          pill.className = 'upstream-pill';
          pill.title = t.text || '(empty text)';
          pill.innerHTML = `${uiIcon('prompt')}<span>${esc(t.title)}</span>`;
          pill.addEventListener('click', (e) => {
            e.stopPropagation();
            setSelection([t.nodeId]);
          });
          panelUpstreamPills.appendChild(pill);
        });

        // Prompt input (sync the value only when unfocused to avoid cursor jumps)
        panelPromptInput.placeholder = node.type === 'image'
          ? 'Describe the image to generate (connected text nodes are merged automatically)'
          : 'Describe the video content and camera movement';
        if (document.activeElement !== panelPromptInput) {
          panelPromptInput.value = node.prompt || '';
        }

        // Error message
        if (node.error) {
          panelErrorBanner.textContent = node.error;
          panelErrorBanner.style.display = 'block';
        } else {
          panelErrorBanner.style.display = 'none';
        }

        // Settings and camera button labels
        if (node.type === 'image') {
          const modeLabel = refs.length > 0 ? 'Image to image' : 'Text to image';
          panelParamsLabel.textContent = `${node.aspectRatio} · ${modeLabel}`;
        } else {
          const modeLabel = refs.length > 0 ? 'Image to video' : 'Text to video';
          panelParamsLabel.textContent = `${node.aspectRatio} · ${node.duration}s · ${modeLabel}`;
        }

        const camCount = (node.cameraTags || []).length;
        panelCameraLabel.textContent = camCount > 0 ? `Camera (${camCount})` : 'Camera';
        btnPanelCamera.classList.toggle('is-active', camCount > 0);

        btnPanelGenerate.disabled = false;
        btnPanelGenerate.innerHTML = node.isGenerating
          ? `<span>Stop</span>`
          : `<span>Generate</span><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7 -7l7 7"/></svg>`;
      }

      function handleTopAction(node, action, anchorBtn) {
        if (action === 'delete') {
          deleteSelectedNodes();
        } else if (action === 'dup') {
          duplicateNode(node);
        } else if (action === 'copy-text') {
          copyTextReliable(node.content || '');
        } else if (action === 'upload-img') {
          interact.fileTargetNodeId = node.id;
          interact.fileTargetMode = 'replace-image';
          fileInputImage.value = '';
          fileInputImage.click();
        } else if (action === 'upload-vid') {
          interact.fileTargetNodeId = node.id;
          interact.fileTargetMode = 'replace-video';
          fileInputVideo.value = '';
          fileInputVideo.click();
        } else if (action === 'download') {
          if (!node.outputUrl) return;
          const a = document.createElement('a');
          a.href = node.outputUrl;
          a.download = `${(node.title || 'muse').replace(/\s+/g, '_')}.${node.type === 'video' ? 'mp4' : 'png'}`;
          a.click();
        } else if (action === 'info') {
          toggleInfoPopover(node, anchorBtn);
        }
      }

      function toggleInfoPopover(node, anchorBtn) {
        if (nodeInfoPopover.style.display === 'block') {
          nodeInfoPopover.style.display = 'none';
          return;
        }
        const dims = getNodeDimensions(node);
        const acc = getAccount();
        const refs = node.type === 'text' ? [] : getAllRefs(node);
        const endpoint = node.type === 'text' ? 'Upstream prompt output' : 'Muse desktop account';

        nodeInfoPopover.innerHTML = `
          <div class="info-title">
            <span>Node metadata</span>
            <span style="font-size:10px;font-family:var(--font-mono);color:var(--text-muted);">${esc(node.id)}</span>
          </div>
          <div class="info-grid">
            <div class="info-row"><span class="info-k">Type / size</span><span class="info-v">${node.type} · ${dims.w}×${dims.h}</span></div>
            ${node.type !== 'text' ? `<div class="info-row"><span class="info-k">Account</span><span class="info-v">${esc(acc.name)}</span></div>` : ''}
            <div class="info-row"><span class="info-k">Run via</span><span class="info-v">${esc(endpoint)}</span></div>
            ${node.type === 'image' ? `<div class="info-row"><span class="info-k">Ratio / format</span><span class="info-v">${node.aspectRatio} · ${node.responseFormat || 'url'}</span></div>` : ''}
            ${node.type === 'video' ? `<div class="info-row"><span class="info-k">Ratio / duration</span><span class="info-v">${node.aspectRatio} · ${node.duration}s</span></div>` : ''}
            ${node.taskId ? `<div class="info-row"><span class="info-k">Last task ID</span><span class="info-v">${esc(node.taskId)}</span></div>` : ''}
            ${node.lastMeta ? `<div class="info-row"><span class="info-k">Last run</span><span class="info-v">${esc(node.lastMeta)}</span></div>` : ''}
          </div>
        `;

        const rect = anchorBtn.getBoundingClientRect();
        nodeInfoPopover.style.display = 'block';
        nodeInfoPopover.style.left = `${clamp(rect.left, 12, window.innerWidth - 290)}px`;
        nodeInfoPopover.style.top = `${Math.min(rect.bottom + 8, window.innerHeight - 210)}px`;
      }

      /* ========================================================================
         12. Panel popup menus (presets / settings / camera / JSON import-export)
         ======================================================================== */
      let activePopoverKey = null;

      function closePopovers() {
        inlinePopover.style.display = 'none';
        quickCreateMenu.style.display = 'none';
        nodeInfoPopover.style.display = 'none';
        activePopoverKey = null;
      }

      function openInlinePopover(key, anchorEl, renderFn) {
        if (activePopoverKey === key && inlinePopover.style.display === 'block') {
          closePopovers();
          return;
        }
        closePopovers();
        activePopoverKey = key;
        inlinePopover.innerHTML = '';
        renderFn(inlinePopover);
        inlinePopover.style.display = 'block';

        const r = anchorEl.getBoundingClientRect();
        const pw = inlinePopover.offsetWidth || 220;
        const ph = inlinePopover.offsetHeight || 160;
        const left = clamp(r.left, 12, window.innerWidth - pw - 12);
        const top = (r.top - ph - 8 > 12) ? (r.top - ph - 8) : Math.min(r.bottom + 8, window.innerHeight - ph - 12);
        inlinePopover.style.left = `${left}px`;
        inlinePopover.style.top = `${top}px`;
      }

      // Prompt input sync
      panelPromptInput.addEventListener('input', (e) => {
        const node = getSingleSelectedNode();
        if (!node || node.type === 'text') return;
        node.prompt = e.target.value;
        scheduleSave();
      });
      panelPromptInput.addEventListener('blur', () => pushHistory());

      // Prompt expansion
      document.getElementById('btn-panel-expand').addEventListener('click', (e) => {
        e.stopPropagation();
        const node = getSingleSelectedNode();
        if (!node || node.type === 'text') return;
        const base = (node.prompt || '').trim();
        const suffix = node.type === 'image'
          ? 'Ultra-detailed realistic materials, cinematic layers of cool and warm light, soft volumetric light with shallow depth of field, clean image with no watermark'
          : 'Smooth cinematic camera movement, natural 24fps motion blur, fine airborne dust particles and gradual light shifts';
        node.prompt = base ? `${base}，${suffix}` : suffix;
        panelPromptInput.value = node.prompt;
        pushHistory();
        showToast('Prompt expanded');
      });

      // Prompt presets popover
      document.getElementById('btn-panel-presets').addEventListener('click', (e) => {
        e.stopPropagation();
        const node = getSingleSelectedNode();
        if (!node) return;
        openInlinePopover('presets', e.currentTarget, (box) => {
          box.innerHTML = `<div class="popover-header">Prompt presets</div>`;
          PROMPT_PRESETS.forEach(p => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'popover-item';
            btn.innerHTML = `<span>${esc(p.name)}</span><span style="font-size:10px;color:var(--text-muted);">Insert</span>`;
            btn.addEventListener('click', () => {
              node.prompt = p.text;
              panelPromptInput.value = p.text;
              pushHistory();
              closePopovers();
              showToast(`Preset applied: ${p.name}`);
            });
            box.appendChild(btn);
          });
        });
      });

      // Settings popover (aspect ratio + format/duration)
      document.getElementById('btn-panel-params').addEventListener('click', (e) => {
        e.stopPropagation();
        const node = getSingleSelectedNode();
        if (!node) return;
        openInlinePopover('params', e.currentTarget, (box) => {
          if (node.type === 'image') {
            box.innerHTML = `<div class="popover-header">Aspect ratio</div><div class="popover-chips" id="pop-ratios"></div>`;
            const rWrap = box.querySelector('#pop-ratios');
            IMAGE_RATIOS.forEach(r => {
              const chip = document.createElement('button');
              chip.type = 'button';
              chip.className = `popover-chip ${node.aspectRatio === r.value ? 'is-selected' : ''}`;
              chip.textContent = r.value;
              chip.addEventListener('click', () => {
                node.aspectRatio = r.value;
                pushHistory();
                refreshNodeContent(node);
                renderEdges();
                updateFloatingUI();
                closePopovers();
              });
              rWrap.appendChild(chip);
            });
          } else {
            box.innerHTML = `<div class="popover-header">Video ratio</div><div class="popover-chips" id="pop-vratios"></div><div class="popover-header">Duration (Muse)</div><div class="popover-chips" id="pop-vdurs"></div>`;
            const vr = box.querySelector('#pop-vratios');
            VIDEO_RATIOS.forEach(r => {
              const chip = document.createElement('button');
              chip.type = 'button';
              chip.className = `popover-chip ${node.aspectRatio === r.value ? 'is-selected' : ''}`;
              chip.textContent = r.label;
              chip.addEventListener('click', () => {
                node.aspectRatio = r.value;
                pushHistory();
                refreshNodeContent(node);
                renderEdges();
                updateFloatingUI();
                closePopovers();
              });
              vr.appendChild(chip);
            });
            const vd = box.querySelector('#pop-vdurs');
            VIDEO_DURATIONS.forEach(d => {
              const chip = document.createElement('button');
              chip.type = 'button';
              chip.className = `popover-chip ${node.duration === d ? 'is-selected' : ''}`;
              chip.style.fontFamily = 'var(--font-mono)';
              chip.textContent = `${d}s`;
              chip.addEventListener('click', () => {
                node.duration = d;
                pushHistory();
                refreshNodeContent(node);
                updateFloatingUI();
                closePopovers();
              });
              vd.appendChild(chip);
            });
          }
        });
      });

      // Camera / lens tag popover
      btnPanelCamera.addEventListener('click', (e) => {
        e.stopPropagation();
        const node = getSingleSelectedNode();
        if (!node) return;
        openInlinePopover('camera', e.currentTarget, (box) => {
          box.style.width = '252px';
          box.innerHTML = `<div class="popover-header">Camera, lens and movement (multi-select)</div><div class="popover-chips" id="pop-cams"></div>`;
          const wrap = box.querySelector('#pop-cams');
          const renderChips = () => {
            wrap.innerHTML = '';
            CAMERA_TAGS.forEach(tag => {
              const active = (node.cameraTags || []).includes(tag);
              const chip = document.createElement('button');
              chip.type = 'button';
              chip.className = `popover-chip ${active ? 'is-selected' : ''}`;
              chip.textContent = tag;
              chip.addEventListener('click', () => {
                if (!Array.isArray(node.cameraTags)) node.cameraTags = [];
                if (active) node.cameraTags = node.cameraTags.filter(t => t !== tag);
                else node.cameraTags.push(tag);
                pushHistory();
                renderChips();
                updateFloatingUI();
              });
              wrap.appendChild(chip);
            });
          };
          renderChips();
        });
      });

      // Generate button trigger
      btnPanelGenerate.addEventListener('click', (e) => {
        e.stopPropagation();
        const node = getSingleSelectedNode();
        if (!node) return;
        if (node.isGenerating) { cancelTask(node.id); pushHistory(); return; }
        if (node.type === 'image') runDesktopGeneration(node);
        else if (node.type === 'video') runDesktopGeneration(node);
      });

      /* ========================================================================
         13. Generation requests run through the desktop job queue
         ======================================================================== */
      /* ========================================================================
         14. Local media upload and drop
         ======================================================================== */
      async function addLocalRefs(node, files) {
        try {
        if (!Array.isArray(node.localRefs)) node.localRefs = [];
        for (const f of files) {
          const url = await persistFile(f);
          node.localRefs.push({ id: genId('r'), name: f.name, url });
        }
        pushHistory();
        refreshNodeContent(node);
        updateFloatingUI();
        showToast(`Added ${files.length} reference image(s)`);
        } catch(error) { pushHistory(); refreshNodeContent(node); updateFloatingUI(); showToast(error.message, 'error'); }
      }

      async function setLocalImage(node, file) {
        try {
        node.outputUrl = await persistFile(file);
        node.lastMeta = `Local upload · ${file.name}`;
        pushHistory();
        refreshNodeContent(node);
        state.connections.filter(c => c.from === node.id).forEach(c => {
          const dst = state.nodes.find(n => n.id === c.to);
          if (dst) refreshNodeContent(dst);
        });
        updateFloatingUI();
        showToast('Local image loaded');
        } catch(error) { showToast(error.message, 'error'); }
      }

      async function setLocalVideo(node, file) {
        try {

        node.isMockVideo = false;
        node.outputUrl = await persistFile(file);
        node.lastMeta = `Local video · ${file.name}`;
        pushHistory();
        refreshNodeContent(node);
        updateFloatingUI();
        showToast('Local video loaded');
        } catch(error) { showToast(error.message, 'error'); }
      }

      fileInputImage.addEventListener('change', (e) => {
        const files = Array.from(e.target.files || []);
        const node = state.nodes.find(n => n.id === interact.fileTargetNodeId);
        if (!node || !files.length) return;
        if (interact.fileTargetMode === 'replace-image') setLocalImage(node, files[0]);
        else addLocalRefs(node, files);
      });

      fileInputVideo.addEventListener('change', (e) => {
        const file = e.target.files?.[0];
        const node = state.nodes.find(n => n.id === interact.fileTargetNodeId);
        if (node && file) setLocalVideo(node, file);
      });

      /* ========================================================================
         15. Interactive minimap (bottom right)
         ======================================================================== */
      let minimapBounds = { minX: 0, minY: 0, scale: 1, ox: 0, oy: 0 };

      function drawMinimap() {
        const w = minimapWrap.clientWidth;
        const h = minimapWrap.clientHeight;
        if (!w || !h) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        if (minimapCanvas.width !== w * dpr || minimapCanvas.height !== h * dpr) {
          minimapCanvas.width = w * dpr;
          minimapCanvas.height = h * dpr;
        }
        const ctx = minimapCtx;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);
        const palette = getComputedStyle(document.documentElement);
        const color = token => palette.getPropertyValue(token).trim();

        // Compute world bounds covering all nodes and the current viewport
        const vTopLeft = screenToWorld(0, 0);
        const vBotRight = screenToWorld(window.innerWidth, window.innerHeight);
        let minX = vTopLeft.x, minY = vTopLeft.y, maxX = vBotRight.x, maxY = vBotRight.y;

        state.nodes.forEach(n => {
          const d = getNodeDimensions(n);
          minX = Math.min(minX, n.x - 100);
          minY = Math.min(minY, n.y - 100);
          maxX = Math.max(maxX, n.x + d.w + 100);
          maxY = Math.max(maxY, n.y + d.h + 100);
        });

        const worldW = Math.max(maxX - minX, 400);
        const worldH = Math.max(maxY - minY, 300);
        const pad = 10;
        const s = Math.min((w - pad * 2) / worldW, (h - pad * 2) / worldH);
        const ox = (w - worldW * s) / 2;
        const oy = (h - worldH * s) / 2;
        minimapBounds = { minX, minY, scale: s, ox, oy };

        const toMini = (wx, wy) => ({ x: ox + (wx - minX) * s, y: oy + (wy - minY) * s });

        // Draw connections
        state.connections.forEach(c => {
          const src = state.nodes.find(n => n.id === c.from);
          const dst = state.nodes.find(n => n.id === c.to);
          if (!src || !dst) return;
          const p1 = toMini(getPortWorldPos(src, 'out').x, getPortWorldPos(src, 'out').y);
          const p2 = toMini(getPortWorldPos(dst, 'in').x, getPortWorldPos(dst, 'in').y);
          ctx.strokeStyle = color(src.type === 'image' ? '--edge-image' : '--edge-text');
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.stroke();
        });

        // Draw nodes
        state.nodes.forEach(n => {
          const d = getNodeDimensions(n);
          const pos = toMini(n.x, n.y);
          const nw = Math.max(d.w * s, 5);
          const nh = Math.max(d.h * s, 4);
          ctx.fillStyle = color(state.selectedIds.has(n.id) ? '--accent-blue' : '--minimap-node');
          ctx.beginPath();
          ctx.roundRect ? ctx.roundRect(pos.x, pos.y, nw, nh, 2) : ctx.rect(pos.x, pos.y, nw, nh);
          ctx.fill();
        });

        // Draw the current viewport frame
        const vp1 = toMini(vTopLeft.x, vTopLeft.y);
        const vp2 = toMini(vBotRight.x, vBotRight.y);
        ctx.strokeStyle = color('--minimap-frame');
        ctx.fillStyle = color('--minimap-fill');
        ctx.lineWidth = 1;
        ctx.fillRect(vp1.x, vp1.y, vp2.x - vp1.x, vp2.y - vp1.y);
        ctx.strokeRect(vp1.x, vp1.y, vp2.x - vp1.x, vp2.y - vp1.y);
      }

      function panFromMinimap(clientX, clientY) {
        const rect = minimapWrap.getBoundingClientRect();
        const mx = clientX - rect.left;
        const my = clientY - rect.top;
        const { minX, minY, scale, ox, oy } = minimapBounds;
        const wx = minX + (mx - ox) / scale;
        const wy = minY + (my - oy) / scale;
        state.viewport.x = window.innerWidth / 2 - wx * state.viewport.scale;
        state.viewport.y = window.innerHeight / 2 - wy * state.viewport.scale;
        applyViewport();
      }

      minimapWrap.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        interact.mode = 'minimap';
        panFromMinimap(e.clientX, e.clientY);
      });

      /* ========================================================================
         16. Canvas pointer, wheel, marquee select, connection snapping and quick-create
         ======================================================================== */
      canvasEl.addEventListener('pointerdown', (e) => {
        closePopovers();
        if (e.button === 1 || (e.button === 0 && state.isSpaceDown)) {
          e.preventDefault();
          interact.mode = 'pan';
          interact.startX = e.clientX;
          interact.startY = e.clientY;
          interact.viewX = state.viewport.x;
          interact.viewY = state.viewport.y;
          canvasEl.classList.add('is-panning');
          return;
        }
        if (e.button === 0 && e.target === canvasEl) {
          if (e.shiftKey) {
            interact.mode = 'marquee';
            interact.startX = e.clientX;
            interact.startY = e.clientY;
            canvasEl.classList.add('is-marquee');
            marqueeBox.style.left = `${e.clientX}px`;
            marqueeBox.style.top = `${e.clientY}px`;
            marqueeBox.style.width = '0px';
            marqueeBox.style.height = '0px';
            marqueeBox.style.display = 'block';
          } else {
            setSelection([]);
            interact.mode = 'pan';
            interact.startX = e.clientX;
            interact.startY = e.clientY;
            interact.viewX = state.viewport.x;
            interact.viewY = state.viewport.y;
            canvasEl.classList.add('is-panning');
          }
        }
      });

      window.addEventListener('pointermove', (e) => {
        if (!interact.mode) return;

        if (interact.mode === 'pan') {
          state.viewport.x = interact.viewX + (e.clientX - interact.startX);
          state.viewport.y = interact.viewY + (e.clientY - interact.startY);
          applyViewport();
        } else if (interact.mode === 'minimap') {
          panFromMinimap(e.clientX, e.clientY);
        } else if (interact.mode === 'drag-nodes') {
          const dx = (e.clientX - interact.startX) / state.viewport.scale;
          const dy = (e.clientY - interact.startY) / state.viewport.scale;
          if (Math.abs(dx) > 2 || Math.abs(dy) > 2) {
            interact.movedDuringDrag = true;
            topActionPill.style.display = 'none';
            genPanel.style.display = 'none';
          }
          interact.dragOrigins.forEach((orig, sid) => {
            const n = state.nodes.find(x => x.id === sid);
            if (!n) return;
            n.x = orig.x + dx;
            n.y = orig.y + dy;
            const dom = document.getElementById(sid);
            if (dom) { dom.style.left = `${n.x}px`; dom.style.top = `${n.y}px`; }
          });
          renderEdges();
        } else if (interact.mode === 'marquee') {
          const x = Math.min(interact.startX, e.clientX);
          const y = Math.min(interact.startY, e.clientY);
          const w = Math.abs(e.clientX - interact.startX);
          const h = Math.abs(e.clientY - interact.startY);
          marqueeBox.style.left = `${x}px`;
          marqueeBox.style.top = `${y}px`;
          marqueeBox.style.width = `${w}px`;
          marqueeBox.style.height = `${h}px`;

          const p1 = screenToWorld(x, y);
          const p2 = screenToWorld(x + w, y + h);
          const hitIds = [];
          state.nodes.forEach(n => {
            const d = getNodeDimensions(n);
            if (n.x + d.w >= p1.x && n.x <= p2.x && n.y + d.h >= p1.y && n.y <= p2.y) {
              hitIds.push(n.id);
            }
          });
          state.selectedIds = new Set(hitIds);
          document.querySelectorAll('.canvas-node').forEach(el => {
            el.classList.toggle('is-selected', state.selectedIds.has(el.id));
          });
        } else if (interact.mode === 'connect') {
          const src = state.nodes.find(x => x.id === interact.connectFromNodeId);
          if (!src) return;
          const pStart = getPortWorldPos(src, interact.connectFromPort);
          let cur = screenToWorld(e.clientX, e.clientY);

          // Snap to compatible ports (36px radius in world coordinates)
          document.querySelectorAll('.node-port.port-snap').forEach(el => el.classList.remove('port-snap'));
          interact.snapTarget = null;
          const wantSide = interact.connectFromPort === 'out' ? 'in' : 'out';
          let bestDist = 38 / state.viewport.scale;

          state.nodes.forEach(cand => {
            if (cand.id === src.id) return;
            if (wantSide === 'in' && cand.type === 'text') return;
            if (wantSide === 'out' && cand.type === 'video') return;
            const pos = getPortWorldPos(cand, wantSide);
            const dist = Math.hypot(pos.x - cur.x, pos.y - cur.y);
            if (dist < bestDist) {
              bestDist = dist;
              interact.snapTarget = { nodeId: cand.id, port: wantSide, pos };
            }
          });

          if (interact.snapTarget) {
            cur = interact.snapTarget.pos;
            document.getElementById(interact.snapTarget.nodeId)?.querySelector(`.port-${wantSide}`)?.classList.add('port-snap');
          }

          const bez = interact.connectFromPort === 'out'
            ? computeBezier(pStart.x, pStart.y, cur.x, cur.y)
            : computeBezier(cur.x, cur.y, pStart.x, pStart.y);
          tempEdge.setAttribute('d', bez.path);
        }
      });

      window.addEventListener('pointerup', (e) => {
        if (!interact.mode) return;
        const prevMode = interact.mode;
        interact.mode = null;

        if (prevMode === 'pan') {
          canvasEl.classList.remove('is-panning');
        } else if (prevMode === 'marquee') {
          canvasEl.classList.remove('is-marquee');
          marqueeBox.style.display = 'none';
          updateFloatingUI();
          drawMinimap();
        } else if (prevMode === 'drag-nodes') {
          if (interact.movedDuringDrag) pushHistory();
          updateFloatingUI();
          drawMinimap();
        } else if (prevMode === 'connect') {
          tempEdge.style.display = 'none';
          document.body.classList.remove('is-connecting');
          document.querySelectorAll('.node-port.port-active, .node-port.port-snap').forEach(p => {
            p.classList.remove('port-active', 'port-snap');
          });

          if (interact.snapTarget) {
            if (interact.connectFromPort === 'out') {
              connectNodes(interact.connectFromNodeId, interact.snapTarget.nodeId);
            } else {
              connectNodes(interact.snapTarget.nodeId, interact.connectFromNodeId);
            }
          } else {
            // Dropped on empty canvas: show the quick-create menu and connect automatically
            const hitNode = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.canvas-node');
            if (!hitNode) {
              const wPos = screenToWorld(e.clientX, e.clientY);
              interact.pendingQuickWire = {
                fromNodeId: interact.connectFromNodeId,
                fromPort: interact.connectFromPort,
                worldX: wPos.x,
                worldY: wPos.y,
              };
              quickCreateMenu.style.display = 'block';
              quickCreateMenu.style.left = `${clamp(e.clientX, 12, window.innerWidth - 180)}px`;
              quickCreateMenu.style.top = `${clamp(e.clientY, 12, window.innerHeight - 150)}px`;
            }
          }
          interact.connectFromNodeId = null;
          interact.snapTarget = null;
        }
      });

      // Quick-create menu click
      quickCreateMenu.querySelectorAll('[data-create-type]').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const info = interact.pendingQuickWire;
          if (!info) return;
          const type = btn.dataset.createType;
          const newNode = createNode({
            type,
            x: Math.round(info.fromPort === 'out' ? info.worldX : info.worldX - 300),
            y: Math.round(info.worldY - 100),
          }, false);
          if (info.fromPort === 'out') connectNodes(info.fromNodeId, newNode.id);
          else connectNodes(newNode.id, info.fromNodeId);
          setSelection([newNode.id]);
          quickCreateMenu.style.display = 'none';
          interact.pendingQuickWire = null;
        });
      });

      // Mouse wheel zoom
      canvasEl.addEventListener('wheel', (e) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.09 : 0.91;
        zoomAt(state.viewport.scale * factor, e.clientX, e.clientY);
      }, { passive: false });

      // Keyboard shortcuts
      window.addEventListener('keydown', (e) => {
        if (library.busy) { e.preventDefault(); return; }
        if (isInputFocused()) {
          if (e.key === 'Escape') document.activeElement.blur();
          return;
        }
        if (e.code === 'Space' && !state.isSpaceDown) {
          e.preventDefault();
          state.isSpaceDown = true;
          canvasEl.classList.add('is-panning');
        } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
          e.preventDefault();
          if (e.shiftKey) redo(); else undo();
        } else if (e.key === 'Delete' || e.key === 'Backspace') {
          if (state.selectedIds.size > 0) {
            e.preventDefault();
            deleteSelectedNodes();
          }
        } else if (e.key === 'Escape') {
          closePopovers();
          lightboxModal.classList.remove('is-open');
          setSelection([]);
        }
      });

      window.addEventListener('keyup', (e) => {
        if (e.code === 'Space') {
          state.isSpaceDown = false;
          if (interact.mode !== 'pan') canvasEl.classList.remove('is-panning');
        }
      });

      // Global click closes popups
      window.addEventListener('pointerdown', (e) => {
        if (!e.target.closest('#inline-popover, #quick-create-menu, #node-info-popover, #gen-floating-panel, #top-action-pill, #bottom-dock')) {
          closePopovers();
        }
      });

      // Global file drop onto the canvas
      window.addEventListener('dragenter', (e) => {
        if (!e.dataTransfer?.types?.includes('Files')) return;
        e.preventDefault();
        interact.dragDepth++;
        dropOverlay.classList.add('is-open');
      });
      window.addEventListener('dragover', (e) => {
        if (e.dataTransfer?.types?.includes('Files')) e.preventDefault();
      });
      window.addEventListener('dragleave', (e) => {
        if (!e.dataTransfer?.types?.includes('Files')) return;
        interact.dragDepth = Math.max(0, interact.dragDepth - 1);
        if (interact.dragDepth === 0) dropOverlay.classList.remove('is-open');
      });
      window.addEventListener('drop', (e) => {
        e.preventDefault();
        interact.dragDepth = 0;
        dropOverlay.classList.remove('is-open');
        const files = Array.from(e.dataTransfer?.files || []);
        if (!files.length) return;
        const pos = screenToWorld(e.clientX, e.clientY);
        files.forEach((f, idx) => {
          if (f.type.startsWith('image/')) {
            const n = createNode({
              type: 'image',
              x: pos.x - 160 + idx * 32,
              y: pos.y - 100 + idx * 32,
              title: f.name.replace(/\.[^.]+$/, ''),
              outputUrl: URL.createObjectURL(f),
            });
            setSelection([n.id]);
          } else if (f.type.startsWith('video/')) {
            const n = createNode({
              type: 'video',
              x: pos.x - 160 + idx * 32,
              y: pos.y - 100 + idx * 32,
              title: f.name.replace(/\.[^.]+$/, ''),
              outputUrl: URL.createObjectURL(f),
              isMockVideo: false,
            });
            setSelection([n.id]);
          }
        });
      });

      /* ========================================================================
         17. Lightbox and JSON import/export
         ======================================================================== */
      function openLightbox(type, url, title) {
        lightboxContent.innerHTML = type === 'video'
          ? `<video src="${url}" controls autoplay loop style="max-width:86vw;max-height:74vh;display:block;"></video>`
          : `<img src="${url}" alt="${esc(title)}" style="max-width:86vw;max-height:74vh;display:block;object-fit:contain;" />`;
        lightboxDownload.href = url;
        lightboxDownload.download = `${(title || 'muse').replace(/\s+/g, '_')}.${type === 'video' ? 'mp4' : 'png'}`;
        lightboxModal.classList.add('is-open');
      }
      document.getElementById('btn-close-lightbox').addEventListener('click', () => lightboxModal.classList.remove('is-open'));
      lightboxModal.addEventListener('click', (e) => { if (e.target === lightboxModal) lightboxModal.classList.remove('is-open'); });

      // JSON import / export
      document.getElementById('btn-json-io').addEventListener('click', (e) => {
        e.stopPropagation();
        openInlinePopover('json-io', e.currentTarget, (box) => {
          box.innerHTML = `<div class="popover-header">Workflow JSON</div>`;
          const expBtn = document.createElement('button');
          expBtn.type = 'button';
          expBtn.className = 'popover-item';
          expBtn.textContent = 'Export workflow JSON';
          expBtn.addEventListener('click', () => {
            const blob = new Blob([serializeGraph()], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `muse_workflow_${Date.now()}.json`;
            a.click();
            URL.revokeObjectURL(url);
            closePopovers();
            showToast('JSON file exported');
          });
          const impBtn = document.createElement('button');
          impBtn.type = 'button';
          impBtn.className = 'popover-item';
          impBtn.textContent = 'Import workflow JSON';
          impBtn.addEventListener('click', () => {
            closePopovers();
            fileInputJson.value = '';
            fileInputJson.click();
          });
          box.appendChild(expBtn);
          box.appendChild(impBtn);
        });
      });

      fileInputJson.addEventListener('change', (e) => {
        const destinationCanvas = library.active;
        const f = e.target.files?.[0];
        if (!f) return;
        if (f.size > 8000000) { showToast('Workflow file exceeds 8 MB', 'error'); return; }
        const fr = new FileReader();
        fr.onload = () => {
          if (destinationCanvas !== library.active) { showToast('Canvas changed; workflow not imported'); return; }
          if (!restoreSnapshot(fr.result)) return;
          pushHistory();
          fitToView(true);
          showToast('Workflow imported');
        };
        fr.readAsText(f);
      });

      /* ========================================================================
         18. Top mode buttons and bottom dock bindings
         ======================================================================== */
      document.getElementById('btn-studio-history').addEventListener('click', () => {
        saveNow();
        if (window.ipc) post({kind:'studio',canvasId:library.active}); else showToast('Studio history opens in the Muse desktop client');
      });

      document.getElementById('btn-add-text').addEventListener('click', () => setSelection([createNode({ type: 'text' }).id]));
      document.getElementById('btn-add-image').addEventListener('click', () => setSelection([createNode({ type: 'image' }).id]));
      document.getElementById('btn-add-video').addEventListener('click', () => setSelection([createNode({ type: 'video' }).id]));
      btnUndo.addEventListener('click', undo);
      btnRedo.addEventListener('click', redo);
      document.getElementById('btn-fit-view').addEventListener('click', () => fitToView(false));
      document.getElementById('btn-zoom-out').addEventListener('click', () => zoomAt(state.viewport.scale * 0.85, window.innerWidth / 2, window.innerHeight / 2));
      document.getElementById('btn-zoom-in').addEventListener('click', () => zoomAt(state.viewport.scale * 1.15, window.innerWidth / 2, window.innerHeight / 2));
      zoomResetBtn.addEventListener('click', () => zoomAt(1, window.innerWidth / 2, window.innerHeight / 2));

      window.addEventListener('resize', () => {

        updateFloatingUI();
        drawMinimap();
      });

      /* ========================================================================
         19. Init: preload a 4-node cinematic workflow and select the image node
         ======================================================================== */
      function initShowcase() {
        const scenePrompt = 'Sony A7S3, 35mm f/1.4 cinematic prime, realistic low-light photography of a neon-lit street after rain, strong contrast between cool blue and warm amber light, reflections on wet pavement, fine film grain';
        const motionPrompt = 'Very slow, smooth push-in, focus pulling from raindrops in the foreground to the neon-lit buildings in the midground, fine dust particles floating in the air, 24fps cinematic motion blur';

        const nScene = createNode({
          type: 'text',
          title: 'Scene prompt',
          x: 60,
          y: 120,
          content: scenePrompt,
        }, false);

        const preRenderedImg = '';
        const nImage = createNode({
          type: 'image',
          title: 'Image',
          x: 430,
          y: 100,
          aspectRatio: '16:9',
          responseFormat: 'url',
          cameraTags: ['35mm f/1.4 low light'],
          outputUrl: preRenderedImg,
          lastMeta: 'Not generated · 16:9',
        }, false);

        const nMotion = createNode({
          type: 'text',
          title: 'Camera prompt',
          x: 60,
          y: 390,
          content: motionPrompt,
        }, false);

        const nVideo = createNode({
          type: 'video',
          title: 'Video',
          x: 910,
          y: 180,
          aspectRatio: '16:9',
          duration: 6,
          outputUrl: '',
          isMockVideo: false,
          mockCoverUrl: preRenderedImg,
          lastMeta: 'Not generated · 6s',
        }, false);

        state.connections = [
          { id: genId('e'), from: nScene.id, to: nImage.id },
          { id: genId('e'), from: nImage.id, to: nVideo.id },
          { id: genId('e'), from: nMotion.id, to: nVideo.id },
        ];

        refreshNodeContent(nImage);
        refreshNodeContent(nVideo);
        renderEdges();
        pushHistory();

        requestAnimationFrame(() => {
          fitToView(true);
          setSelection([nImage.id]);
        });
      }

      window.addEventListener('load', initializeDesktop);

      // Desktop integration: only explicit user generation reaches account pages.
      let saveTimer = null;
      let initialized = false;
      const library = {active:null, canvases:[], busy:false};
      const canvasHistories = new Map();
      const previewKey = 'muse_desktop_canvas_library_v1';
      const taskKey = (canvas, node) => `${canvas}:${node}`;
      const currentCanvas = () => library.canvases.find(c=>c.id===library.active);
      let importingFiles = 0;
      const pendingAssets = new Map();
      const post = message => window.ipc?.postMessage(JSON.stringify(message));
      const saveLabel = text => { document.getElementById('save-state').textContent = text; };

      function scheduleSave() {
        if (!initialized || library.busy) return;
        document.getElementById('canvas-empty').hidden = state.nodes.length !== 0;
        clearTimeout(saveTimer);
        saveLabel('Saving…');
        saveTimer = setTimeout(saveNow, 250);
      }
      function saveNow() {
        if (!initialized || library.busy) return;
        clearTimeout(saveTimer);
        const graph = JSON.parse(serializeGraph());
        if (window.ipc) post({kind:'save', canvasId:library.active, graph});
        else {
          try { const saved=readPreviewLibrary(); saved.graphs[library.active]=graph; saved.active=library.active; localStorage.setItem(previewKey,JSON.stringify(saved)); saveLabel('Preview · saved'); }
          catch { saveLabel('Preview · save failed'); }
        }
      }
      window.addEventListener('beforeunload', saveNow);
      document.addEventListener('visibilitychange', () => { if(document.hidden) saveNow(); });

      function safeMedia(value) {
        if (typeof value !== 'string') return '';
        if (/^http:\/\/muse-canvas\.localhost\/media\/[a-zA-Z0-9_.-]+$/.test(value)) return value;
        if (/^data:(image\/(png|jpeg|webp|gif)|video\/(mp4|webm));base64,[a-zA-Z0-9+/=]+$/.test(value)) return value;
        return '';
      }
      function validateGraph(data) {
        if (!data || !Array.isArray(data.nodes) || !Array.isArray(data.connections) || data.nodes.length > 500 || data.connections.length > 2000) throw Error('graph');
        const ids = new Set();
        const nodes = data.nodes.map((n, i) => {
          if (!n || !['text','image','video'].includes(n.type) || typeof n.id !== 'string' || !/^[a-zA-Z][a-zA-Z0-9_-]{0,120}$/.test(n.id) || ids.has(n.id) || document.getElementById(n.id) && !document.getElementById(n.id).classList.contains('canvas-node')) throw Error('node');
          ids.add(n.id);
          const text = value => typeof value === 'string' ? value.slice(0, 50000) : '';
          const coordinate = value => Number.isFinite(value) ? clamp(value, -100000, 100000) : 0;
          return {id:n.id, type:n.type, title:text(n.title).slice(0,120), x:coordinate(n.x), y:coordinate(n.y), z:i+10,
            width:272, content:text(n.content), prompt:text(n.prompt),
            aspectRatio:(n.type==='video' ? VIDEO_RATIOS : IMAGE_RATIOS).some(r=>r.value===n.aspectRatio) ? n.aspectRatio : '16:9',
            duration:VIDEO_DURATIONS.includes(n.duration) ? n.duration : 6, responseFormat:'url',
            cameraTags:Array.isArray(n.cameraTags) ? [...new Set(n.cameraTags.map(t=>LEGACY_CAMERA_TAGS[t]||t))].filter(t=>CAMERA_TAGS.includes(t)) : [],
            outputUrl:safeMedia(n.outputUrl), localRefs:Array.isArray(n.localRefs) ? n.localRefs.slice(0,20).map(r=>({id:/^r_[a-zA-Z0-9_-]+$/.test(r?.id)?r.id:genId('r'),name:text(r?.name),url:safeMedia(r?.url)})).filter(r=>r.url) : [],
            requestId:text(n.requestId), isGenerating:false, isMockVideo:false, error:'', elapsed:0, lastMeta:text(n.lastMeta)};
        });
        const edges = new Set();
        const connections = data.connections.filter(c=>c && ids.has(c.from) && ids.has(c.to) && c.from!==c.to).filter(c=>{
          const key=c.from+'>'+c.to; if(edges.has(key)) return false; edges.add(key);
          const source=nodes.find(n=>n.id===c.from), target=nodes.find(n=>n.id===c.to);
          return source.type !== 'video' && target.type !== 'text';
        }).map(c=>({id:/^e_[a-zA-Z0-9_-]+$/.test(c.id)?c.id:genId('e'),from:c.from,to:c.to}));
        return {nodes, connections};
      }

      async function persistFile(file) {
        importingFiles++;
        try {
        if (!file || file.size > 32*1024*1024) throw Error('File exceeds 32 MB; choose a smaller media file');
        const data = await new Promise((resolve,reject)=>{
          const reader=new FileReader(); reader.onload=()=>resolve(reader.result);
          reader.onerror=()=>reject(Error('Failed to read file')); reader.readAsDataURL(file);
        });
        if (!safeMedia(data)) throw Error('Supported formats: PNG, JPG, WebP, GIF, MP4 or WebM');
        if (!window.ipc) return data;
        return await new Promise((resolve,reject)=>{
          const requestId=genId('asset');
          const timer=setTimeout(()=>{pendingAssets.delete(requestId);reject(Error('Saving local media timed out'));},30000);
          pendingAssets.set(requestId,{resolve,reject,timer});
          post({kind:'import',requestId,data});
        });
        } finally { importingFiles--; }
      }

      function runDesktopGeneration(node) {
        if (!window.ipc) { node.error='Sign in to Muse in the desktop client to generate'; updateFloatingUI(); return; }
        const account=state.account;
        const prompt=getEffectivePrompt(node), references=getAllRefs(node).map(r=>r.url);
        if (!account || !account.running) { node.error='Open the account from the sidebar and sign in to Muse first'; updateFloatingUI(); return; }
        if (account.busy) { node.error='The account is busy with another job; try again when it finishes'; updateFloatingUI(); return; }
        if (!prompt) { node.error='Enter a prompt or connect an upstream text node'; updateFloatingUI(); return; }
        if (references.length>1) { node.error='Only one reference image is supported; keep only one reference image or first frame'; updateFloatingUI(); return; }
        if (getUpstream(node.id).images.some(image=>!image.url)) { node.error='Upstream image is not generated yet; generate or upload a first-frame image first'; updateFloatingUI(); return; }
        const requestId=genId('job');
        activeTasks.set(taskKey(library.active,node.id),{canvasId:library.active,nodeId:node.id,requestId});
        node.requestId=requestId;
        node.isGenerating=true; node.error=''; node.elapsed=0; node.genStage='Connecting to account…';
        refreshNodeContent(node); renderEdges(); updateFloatingUI();
        post({kind:'generate',canvasId:library.active,graph:JSON.parse(serializeGraph()),nodeId:node.id,requestId,mode:node.type,
          prompt,ratio:node.aspectRatio,duration:node.duration||6,references});
      }

      window.museCanvasDesktop = { receive(message) {
        if(message.kind==='theme') {
          applyTheme(message.theme);
        } else if(message.kind==='canvasLoaded') {
          applyCanvasLoaded(message);
        } else if(message.kind==='canvasError') {
          setLibraryBusy(false); saveLabel('Action not completed'); showToast(message.error,'error');
        } else if(message.kind==='account') {
          state.account=message.account&&typeof message.account==='object'?message.account:null;
          updateFloatingUI();
        } else if(message.kind==='saved') {
          if(message.canvasId!==library.active)return;
          saveLabel(message.error?'Save failed':'Saved locally');
          if(message.error) showToast(message.error,'error');
        } else if(message.kind==='asset') {
          const pending=pendingAssets.get(message.requestId); if(!pending)return;
          clearTimeout(pending.timer); pendingAssets.delete(message.requestId);
          if(message.error)pending.reject(Error(message.error));else pending.resolve(message.url);
        } else if(message.kind==='result') {
          const key=taskKey(message.canvasId,message.nodeId);
          const task=activeTasks.get(key);
          if(!task || task.requestId!==message.requestId)return;
          if(message.canvasId!==library.active) {
            if(!message.running) {activeTasks.delete(key);canvasHistories.delete(message.canvasId);}
            renderCanvasLibrary();
            if(!message.running) showToast(`${library.canvases.find(c=>c.id===message.canvasId)?.name||'Canvas'}: ${message.error||'Generation complete'}`,message.error?'error':'success');
            return;
          }
          const node=state.nodes.find(n=>n.id===message.nodeId);
          if(!node || node.requestId!==message.requestId)return;
          node.isGenerating=Boolean(message.running); node.genStage=message.status||'';
          node.elapsed=message.elapsed||0; node.taskId=message.jobId||''; node.error=message.error||'';
          if(message.url)node.outputUrl=safeMedia(message.url);
          refreshNodeContent(node); renderEdges(); updateFloatingUI();
          if(!message.running) {
            activeTasks.delete(key); node.lastMeta=message.status||'';
            for(const edge of state.connections.filter(c=>c.from===node.id)) {
              const target=state.nodes.find(n=>n.id===edge.to);if(target)refreshNodeContent(target);
            }
            pushHistory(); drawMinimap(); showToast(message.error||'Generation complete; saved locally',message.error?'error':'success');
          }
          renderCanvasLibrary();
          if(message.warning)showToast(message.warning,'error');
        }
      }};

      function setLibraryBusy(busy) {
        library.busy=busy;
        document.body.classList.toggle('is-board-loading',busy);
        document.getElementById('btn-canvas-library').disabled=busy;
      }

      function renderCanvasLibrary() {
        const current=currentCanvas();
        document.getElementById('canvas-current-name').textContent=current?.name||'My canvas';
        document.getElementById('canvas-count').textContent=`· ${library.canvases.length}`;
        document.title=`${current?.name||'My canvas'} · Muse Canvas`;
        const list=document.getElementById('canvas-library-list');
        list.replaceChildren();
        for(const canvas of library.canvases) {
          const row=document.createElement('button');
          row.type='button'; row.className=`canvas-library-row ${canvas.id===library.active?'is-active':''}`;
          row.dataset.canvasId=canvas.id;
          row.setAttribute('aria-current',canvas.id===library.active?'true':'false');
          const name=document.createElement('span');name.className='canvas-name';name.textContent=canvas.name;row.title=canvas.name;
          const detail=document.createElement('small');
          const running=[...activeTasks.values()].filter(task=>task.canvasId===canvas.id).length;
          detail.textContent=running?`${running} generating`:canvas.id===library.active?'Current':'';
          row.append(name,detail);
          row.addEventListener('click',()=>{if(canvas.id!==library.active)canvasAction('select',{targetId:canvas.id});else closeCanvasLibrary();});
          list.appendChild(row);
        }
        const busy=[...activeTasks.values()].some(task=>task.canvasId===library.active);
        document.getElementById('btn-delete-canvas').disabled=busy;
        document.getElementById('btn-delete-canvas').title=busy?"Finish or stop this canvas's generation jobs first":'Delete current canvas';
      }

      function closeCanvasLibrary() {
        document.getElementById('canvas-library').hidden=true;
        document.getElementById('btn-canvas-library').setAttribute('aria-expanded','false');
        document.getElementById('canvas-name-form').hidden=true;
        document.getElementById('canvas-delete-confirm').hidden=true;
      }
      function showCanvasNameForm(action) {
        const form=document.getElementById('canvas-name-form');
        form.dataset.action=action;form.hidden=false;
        document.getElementById('canvas-delete-confirm').hidden=true;
        document.getElementById('canvas-name-label').textContent=action==='create'?'New canvas name':'Rename current canvas';
        document.getElementById('btn-save-canvas-name').textContent=action==='create'?'Create canvas':'Save name';
        const input=document.getElementById('canvas-name-input');
        input.value=action==='create'?`Untitled canvas ${library.canvases.length+1}`:currentCanvas()?.name||'';
        input.focus();input.select();
      }
      document.getElementById('btn-canvas-library').addEventListener('click',e=>{
        e.stopPropagation();if(!initialized)return;
        const panel=document.getElementById('canvas-library');
        if(!panel.hidden){closeCanvasLibrary();return;}
        closePopovers();renderCanvasLibrary();panel.hidden=false;
        e.currentTarget.setAttribute('aria-expanded','true');
      });
      document.getElementById('btn-new-canvas').addEventListener('click',()=>showCanvasNameForm('create'));
      document.getElementById('btn-rename-canvas').addEventListener('click',()=>showCanvasNameForm('rename'));
      document.getElementById('btn-cancel-canvas-name').addEventListener('click',()=>{document.getElementById('canvas-name-form').hidden=true;});
      document.getElementById('canvas-name-form').addEventListener('submit',e=>{
        e.preventDefault();const name=document.getElementById('canvas-name-input').value.trim();
        if(!name||[...name].length>80||/[\u0000-\u001f\u007f]/.test(name)){showToast('Enter a canvas name of 1 to 80 characters','error');return;}
        canvasAction(e.currentTarget.dataset.action,{name});
      });
      document.getElementById('btn-delete-canvas').addEventListener('click',()=>{
        document.getElementById('canvas-name-form').hidden=true;
        document.getElementById('canvas-delete-message').textContent=`Delete “${currentCanvas()?.name}” and its nodes and connections? Generated media and Studio history are kept.`;
        document.getElementById('canvas-delete-confirm').hidden=false;
      });
      document.getElementById('btn-cancel-delete-canvas').addEventListener('click',()=>{document.getElementById('canvas-delete-confirm').hidden=true;});
      document.getElementById('btn-confirm-delete-canvas').addEventListener('click',()=>canvasAction('delete'));
      document.addEventListener('pointerdown',e=>{if(!e.target.closest('#canvas-library,#btn-canvas-library'))closeCanvasLibrary();});
      document.addEventListener('keydown',e=>{if(e.key==='Escape')closeCanvasLibrary();});

      function readPreviewLibrary() {
        const saved=JSON.parse(localStorage.getItem(previewKey)||'null');
        if(!saved||saved.version!==1||!Array.isArray(saved.canvases)||!saved.graphs)throw Error('Could not read canvas list');
        return saved;
      }
      function canvasAction(action,extra={}) {
        if(!initialized||library.busy)return;
        if(importingFiles||pendingAssets.size){showToast('Media is still saving; try switching canvases later');return;}
        clearTimeout(saveTimer);
        const graph=JSON.parse(serializeGraph());
        setLibraryBusy(true);
        if(window.ipc) {post({kind:'canvasAction',action,canvasId:library.active,graph,...extra});return;}
        try {
          const saved=readPreviewLibrary();
          saved.graphs[library.active]=graph;
          if(action==='create') {
            if(saved.canvases.length>=500)throw Error('Canvas limit reached');
            const id=crypto.randomUUID();saved.canvases.push({id,name:extra.name});
            saved.graphs[id]={nodes:[],connections:[]};saved.active=id;
          } else if(action==='select') {
            if(!saved.canvases.some(c=>c.id===extra.targetId))throw Error('Canvas not found');
            validateGraph(saved.graphs[extra.targetId]);saved.active=extra.targetId;
          } else if(action==='rename') {
            saved.canvases.find(c=>c.id===library.active).name=extra.name;
          } else if(action==='delete') {
            if([...activeTasks.values()].some(t=>t.canvasId===library.active))throw Error('Finish or stop generation jobs first');
            saved.canvases=saved.canvases.filter(c=>c.id!==library.active);delete saved.graphs[library.active];
            if(!saved.canvases.length){const id=crypto.randomUUID();saved.canvases.push({id,name:'Untitled canvas'});saved.graphs[id]={nodes:[],connections:[]};}
            saved.active=saved.canvases[0].id;
          }
          localStorage.setItem(previewKey,JSON.stringify(saved));
          applyCanvasLoaded({library:saved,canvasId:saved.active,graph:saved.graphs[saved.active]});
        } catch(error) {setLibraryBusy(false);showToast(error.message,'error');}
      }

      function applyCanvasLoaded(message) {
        try {
          const graph=validateGraph(message.graph);
          if(!message.library?.canvases?.some(c=>c.id===message.canvasId))throw Error('Invalid canvas list');
          const previous=library.active;
          if(initialized && previous!==message.canvasId) {
            // Include the latest edits even when an input has not blurred yet.
            const snap=historySnapshot();
            if(state.history[state.historyIndex]!==snap) {
              state.history=state.history.slice(0,state.historyIndex+1);state.history.push(snap);state.historyIndex=state.history.length-1;
            }
            canvasHistories.set(previous,{history:state.history.slice(-50),index:Math.min(state.historyIndex,49)});
          }
          library.active=message.canvasId;library.canvases=message.library.canvases;
          if(Array.isArray(message.tasks)) {
            activeTasks.clear();
            for(const task of message.tasks)activeTasks.set(taskKey(task.canvasId,task.nodeId),task);
          }
          const switching=!initialized||previous!==library.active;
          if(switching) {
            initialized=false;closePopovers();state.selectedIds.clear();
            state.nodes=graph.nodes;state.connections=graph.connections;state.nextZ=Math.max(10,...state.nodes.map(n=>n.z||10));
            nodesLayer.replaceChildren();
            state.nodes.forEach(node=>{
              const task=activeTasks.get(taskKey(library.active,node.id));
              if(task?.requestId===node.requestId){node.isGenerating=true;node.genStage='Generation job in progress…';}
              renderNode(node);
            });
            const view=message.graph.viewport;
            if(view&&Number.isFinite(view.x)&&Number.isFinite(view.y)&&Number.isFinite(view.scale)) {
              state.viewport={x:clamp(view.x,-1000000,1000000),y:clamp(view.y,-1000000,1000000),scale:clamp(view.scale,state.minScale,state.maxScale)};applyViewport();
            } else fitToView(true);
            const previousHistory=canvasHistories.get(library.active);
            state.history=previousHistory?.history||[historySnapshot()];state.historyIndex=previousHistory?.index??0;
            renderEdges();updateFloatingUI();drawMinimap();updateHistoryButtons();
          }
          for(const id of canvasHistories.keys())if(!library.canvases.some(c=>c.id===id))canvasHistories.delete(id);
          initialized=true;setLibraryBusy(false);renderCanvasLibrary();closeCanvasLibrary();
          document.getElementById('canvas-empty').hidden=state.nodes.length!==0;
          saveLabel(window.ipc?'Saved locally':'Preview · saved');
          if(message.error)showToast(message.error,'error');
        } catch(error) {setLibraryBusy(false);saveLabel('Load failed');showToast(error.message||'Failed to load canvas; current content kept','error');}
      }

      function applyTheme(theme) {
        if(theme!=='light'&&theme!=='dark')return;
        document.documentElement.dataset.theme=theme;
        drawMinimap();
      }
      const systemTheme = window.matchMedia('(prefers-color-scheme: dark)');
      systemTheme.addEventListener('change',event=>{
        // In the desktop app, its resolved theme always wins over the OS.
        if(!window.ipc)applyTheme(event.matches?'dark':'light');
      });

      async function initializeDesktop() {
        applyTheme(document.documentElement.dataset.theme||(systemTheme.matches?'dark':'light'));
        if(window.ipc) { setLibraryBusy(true); post({kind:'ready'}); return; }
        try {
          let saved=JSON.parse(localStorage.getItem(previewKey)||'null');
          if(!saved) {
            const legacy=JSON.parse(localStorage.getItem('muse_desktop_canvas_preview')||'null');
            const id=crypto.randomUUID();
            saved={version:1,active:id,canvases:[{id,name:legacy?'My canvas':'Untitled canvas'}],graphs:{[id]:legacy||{nodes:[],connections:[]}}};
            localStorage.setItem(previewKey,JSON.stringify(saved));
          }
          applyCanvasLoaded({library:saved,canvasId:saved.active,graph:saved.graphs[saved.active]});
        } catch { setLibraryBusy(false); saveLabel('Load failed'); showToast('Could not read canvas list; original data kept','error'); }
      }

    })();
