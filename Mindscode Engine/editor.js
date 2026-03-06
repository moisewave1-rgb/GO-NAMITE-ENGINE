/** * EDITOR.JS - Wave Engine UI & Interactions
 * Responsabilité : Interface utilisateur, Events DOM, Communication avec Core.js.
 * Dépendances : Requiert core.js chargé au préalable.
 */

document.addEventListener('DOMContentLoaded', () => {
    Core.load(); 
    const $ = id => document.getElementById(id);
    
    // UI References - Centralized
    const UI = { 
        vp: $('viewport'), cont: $('scene-container'), frame: $('scene-frame'), hier: $('hierarchy'), insp: $('inspector-content'), 
        cfg: { w: $('cfg-w'), h: $('cfg-h'), bg: $('cfg-bg') }, input: $('raw-script-input'), high: $('highlight-layer'), lines: $('line-numbers'),
        charCount: $('char-count'), scriptName: $('script-name').querySelector('span'), tabBar: $('tab-bar'), fps: $('fps-meter'), autoBox: $('autocomplete-box'),
        caret: $('caret-indicator'), ctxText: $('ctx-menu-text')
    };

    let mode='move';
    let pan={ on:false, startX:0, startY:0, viewStartX:0, viewStartY:0, x:Core.state.scene.panX||(UI.vp.offsetWidth-800)/2, y:Core.state.scene.panY||(UI.vp.offsetHeight-600)/2 };
    let drag={ on:false, id:null, type:null, sx:0, sy:0, ox:0, oy:0, ow:0, oh:0, or:0, ratio:1, anchorX:0, anchorY:0 };
    let frameCount=0, lastTime=performance.now(), editorFontSize=13;

    let monacoEditor = null;
    window.initMonaco = () => {
        const wrapper = $('editor-wrapper');
        UI.lines.style.display = 'none'; UI.high.style.display = 'none'; UI.input.style.display = 'none'; UI.caret.style.display = 'none';
        
        const container = document.createElement('div');
        container.style.cssText = "width:100%; height:100%; position:absolute; top:0; left:0;";
        wrapper.appendChild(container);

        // FIX: THEME MONACO BLANC, JAUNE ET VIOLET
        monaco.editor.defineTheme('waveColorful', {
            base: 'vs',
            inherit: true,
            rules: [
                { token: 'keyword', foreground: '8a2be2', fontStyle: 'bold' }, // Violet
                { token: 'identifier', foreground: '000000' },
                { token: 'string', foreground: 'd4af37' }, // Jaune or
                { token: 'number', foreground: '9370db' }, // Violet clair
                { token: 'comment', foreground: 'a9a9a9', fontStyle: 'italic' }
            ],
            colors: {
                'editor.background': '#ffffff', // Blanc
                'editorLineNumber.foreground': '#8a2be2', // Lignes Violettes
                'editorLineNumber.activeForeground': '#d4af37', // Ligne active Jaune
                'editor.lineHighlightBackground': '#f0f0f0'
            }
        });

        monacoEditor = monaco.editor.create(container, {
            value: "// Script",
            language: 'javascript',
            theme: 'waveColorful',
            automaticLayout: true,
            minimap: { enabled: false },
            scrollbar: {
                verticalScrollbarSize: 8,
                horizontalScrollbarSize: 8,
                verticalHasArrows: false,
                horizontalHasArrows: false
            }
        });

        monacoEditor.onDidChangeModelContent(() => {
            const val = monacoEditor.getValue();
            UI.input.value = val; 
            UI.charCount.innerText = `${val.length} chars`;
            if(TabManager.activeId) { 
                const el=Core.state.elements[TabManager.activeId]; 
                if(el) { el.script=val; clearTimeout(parseTimer); parseTimer = setTimeout(() => { ScriptSystem.parseParams(el); Core.save(); }, 400); } 
            }
        });

        if(TabManager.activeId) {
            const el=Core.state.elements[TabManager.activeId];
            if(el) { monacoEditor.setValue(el.script || ""); monacoEditor.updateOptions({ readOnly: false }); }
        } else {
            monacoEditor.updateOptions({ readOnly: true });
        }
    };

    // FIX: Gestion intelligente du Menu Contextuel (MainObject vs Normal)
    const showCtxMenu = (id, e) => {
        if(id === 'main-obj') {
            $('c-del').style.display='none'; $('c-dup').style.display='none'; $('c-ren').style.display='none';
            $('c-new-obj').style.display='flex'; $('c-new-rb').style.display='flex'; $('c-image').style.display='flex';
            $('c-sep-main').style.display='block';
        } else {
            $('c-del').style.display='flex'; $('c-dup').style.display='flex'; $('c-ren').style.display='flex';
            $('c-new-obj').style.display='none'; $('c-new-rb').style.display='none'; $('c-image').style.display='none';
            $('c-sep-main').style.display='none';
        }
        $('ctx-menu').style.cssText=`display:block;left:${e.clientX}px;top:${e.clientY}px`;
    };

    const RenderSystem = {
        loopFPS: () => {
            const now=performance.now(); frameCount++;
            if(now-lastTime>=1000) { UI.fps.innerText="FPS: "+frameCount; frameCount=0; lastTime=now; }
            requestAnimationFrame(RenderSystem.loopFPS);
        },
        updScene: () => { 
            UI.cont.style.transform=`translate3d(${pan.x}px, ${pan.y}px, 0) scale(${Core.state.scene.zoom})`; 
            Core.state.scene.panX=pan.x; Core.state.scene.panY=pan.y; 
        },
        zoom: (d) => { 
            Core.state.scene.zoom=Math.min(Math.max(0.1, Core.state.scene.zoom+d), 5); 
            Core.save(); RenderSystem.updScene(); 
        },
        restoreAssets: () => {
            $('assets').innerHTML='';
            Object.keys(Core.state.assets).sort((a,b)=>(parseInt(a.split('_')[1]||0)-parseInt(b.split('_')[1]||0))).forEach(k => {
                if(!k.endsWith('.json')) AssetSystem.renderIcon(k, 'image');
                else {
                    const d=document.createElement('div'); d.className='asset';
                    d.innerHTML=`<i class="fas fa-th" style="color:#f1fa8c"></i><span style="font-size:8px;position:absolute;bottom:0;">JSON</span>`; d.title=k;
                    $('assets').appendChild(d);
                }
            });
        },
        renderObject: (o) => {
            if (o.type === 'rigidbody' || o.id === 'main-obj') {
                const existingEl = $(o.id);
                if (existingEl) existingEl.remove();
                return; 
            }

            let el=$(o.id); const imgSrc=Core.getAssetSrc(o.src);
            if(!el) {
                el=document.createElement('div'); el.id=o.id; UI.frame.appendChild(el);
                el.onmousedown=e=>{
                    if(e.target.closest('.col-gizmo') || e.target.closest('.ch')) return;

                    if(e.button!==0 || e.target.tagName === 'rect') return; e.stopPropagation(); 
                    SelectionSystem.select(o.id); 
                    
                    // FIX DEPLACEMENT LIBRE : On applique 'move' si la zone centrale de l'objet est cliquée
                    const a = e.target.dataset.a || 'move'; 
                    if(!a) return;
                    const dragType = a; 
                    const z=Core.state.scene.zoom, contRect=UI.cont.getBoundingClientRect();
                    
                    drag={ on:true, id:o.id, type:dragType, sx:e.clientX, sy:e.clientY, ox:o.x, oy:o.y, ow:o.w, oh:o.h, or:o.r, ratio:o.w/o.h, anchorX:(e.clientX-contRect.left)/z-o.x, anchorY:(e.clientY-contRect.top)/z-o.y };
                };
                el.oncontextmenu=e=>{
                    e.preventDefault(); e.stopPropagation();
                    SelectionSystem.select(o.id); 
                    showCtxMenu(o.id, e); // FIX MainObject UI
                };
            }
            
            // Toujours laisser l'opacité à 1 sur le conteneur principal (.obj) pour que le gizmo reste visible !
            el.className=`obj ${Core.state.selectedId===o.id?'sel':''} ${mode==='rotate'?'rot-mode':''}`;
            el.style.cssText=`width:${o.w}px; height:${o.h}px; transform:${Core.getTransform(o)}; z-index:${(o.app && o.app.ySort) ? Math.floor(o.y) : (o.z||1)}; overflow:visible; opacity:1;`;
            
            // Paramètres avancés Apparence
            const appInfo = o.app || { opacity: 1, modulate: '#ffffff', textureFilter: 'pixelated', textureRepeat: 'no-repeat' };
            const opac = appInfo.opacity !== undefined ? appInfo.opacity : 1;
            const filterCSS = appInfo.textureFilter === 'linear' ? 'auto' : 'pixelated';
            
            let modulateStyle = '';
            if(appInfo.modulate && appInfo.modulate !== '#ffffff') {
                modulateStyle = `<div style="position:absolute; inset:0; background-color:${appInfo.modulate}; mix-blend-mode: multiply; pointer-events:none; -webkit-mask-image: url('${imgSrc}'); -webkit-mask-size: 100% 100%; -webkit-mask-repeat: ${appInfo.textureRepeat || 'no-repeat'}; opacity: ${opac};"></div>`;
            }

            // FIX SUPPRESSION VIDEO : On ne garde que la balise <img>
            const mediaTag = `<img src="${imgSrc}" draggable="false" style="object-fit:${appInfo.textureRepeat==='repeat'?'none':'fill'};width:100%;height:100%; pointer-events:none; opacity:${modulateStyle?1:opac}; image-rendering:${filterCSS};">`;
            
            const domTag = `<div class="sprite-container" style="position:absolute; inset:0; width:100%; height:100%; pointer-events:none;">${mediaTag}${modulateStyle}</div>`;

            const ih=(imgSrc&&imgSrc.length>5&&!imgSrc.endsWith('.json')) ? domTag : `<div style="width:100%;height:100%;background:rgba(255,255,255,0.1);border:1px dashed #666;display:flex;align-items:center;justify-content:center;font-size:10px;color:#aaa; opacity:${opac};">${imgSrc&&imgSrc.endsWith('.json')?'ATLAS':''}</div>`;
            
            const giz = `<div class="gizmo">${['nw','ne','sw','se'].map(d=>`<div class="h h-${d}" data-a="${d}"></div>`).join('')}<div class="h-rot" data-a="rotate"></div></div>`;
            
            el.innerHTML=ih+giz; el.dataset.src=o.src; 

            Core.plugins.forEach(p => { if(p.onRender) p.onRender(o, el); });
        },
        updVis: (o) => {
            const el=$(o.id); 
            if(el){
                el.style.width=o.w+'px'; el.style.height=o.h+'px'; 
                el.style.transform=Core.getTransform(o); el.style.zIndex=(o.app && o.app.ySort) ? Math.floor(o.y) : (o.z||1);
                el.style.opacity = 1; 
                // OPTIMISATION ANTI-LAG: On ne recrée PAS entièrement le innerHTML si on est juste en train de déplacer l'objet
                if (!drag.on) {
                    RenderSystem.renderObject(o);
                }
            }
        },
        refreshHierarchy: () => { 
            UI.hier.innerHTML=''; 
            
            const rbMap = {};
            Object.values(Core.state.elements).forEach(el => {
                if(el.type === 'rigidbody' && el.vals && el.vals.parentId) {
                    rbMap[el.vals.parentId] = el.id;
                }
            });

            Object.values(Core.state.elements).forEach(o => { 
                if(o.type === 'rigidbody') return;

                const isObjSelected = Core.state.selectedId === o.id || Core.state.selectedId === ('app-' + o.id);
                const isRbSelected = rbMap[o.id] && Core.state.selectedId === rbMap[o.id];
                const isAppSelected = Core.state.selectedId === ('app-' + o.id);
                
                const d=document.createElement('div'); 
                d.className=`item ${isObjSelected ? 'active' : ''}`; 
                
                // Différenciation de l'icone pour le MainObject
                let iconClass = o.id === 'main-obj' ? 'fas fa-star' : 'fas fa-layer-group';
                let iconColor = o.id === 'main-obj' ? 'color:#ffd54f;' : '';
                
                let htmlContent = `<i class="${iconClass}" style="${iconColor}"></i> <span>${o.name}</span> <div style="margin-left:auto; display:flex; gap:8px; align-items:center;">`;

                if (o.id !== 'main-obj') {
                    const appColor = isAppSelected ? 'var(--pk)' : 'var(--com)';
                    const appScale = isAppSelected ? 'transform:scale(1.2);' : '';
                    htmlContent += `<i class="fas fa-palette app-icon" data-appid="${o.id}" title="Apparence (Sprites)" style="font-size:11px; color:${appColor}; cursor:pointer; transition:0.2s; ${appScale}"></i>`;
                }

                if(rbMap[o.id]) {
                    const rbColor = isRbSelected ? '#ff79c6' : 'var(--com)';
                    const rbScale = isRbSelected ? 'transform:scale(1.2);' : '';
                    htmlContent += `<i class="fas fa-weight-hanging rb-icon" data-rbid="${rbMap[o.id]}" title="Physique (Rigidbody)" style="font-size:11px; color:${rbColor}; cursor:pointer; transition:0.2s; ${rbScale}"></i>`;
                }

                if(o.script) { htmlContent += `<i class="fas fa-scroll" style="font-size:10px;color:var(--gr)"></i>`; }

                htmlContent += `</div>`;
                d.innerHTML = htmlContent;

                d.draggable=true; d.ondragstart=e=>{e.dataTransfer.setData('obj-id', o.id); e.dataTransfer.setData('type', 'obj');};
                
                d.onclick=()=>SelectionSystem.select(o.id); 
                d.oncontextmenu=e=>{e.preventDefault(); SelectionSystem.select(o.id); showCtxMenu(o.id, e); }; 
                
                const appIcon = d.querySelector('.app-icon');
                if(appIcon) {
                    appIcon.onclick = (e) => {
                        e.stopPropagation(); 
                        SelectionSystem.select('app-' + appIcon.dataset.appid); 
                    };
                }

                const rbIcon = d.querySelector('.rb-icon');
                if(rbIcon) {
                    rbIcon.onclick = (e) => {
                        e.stopPropagation(); 
                        SelectionSystem.select(rbIcon.dataset.rbid); 
                    };
                }

                UI.hier.appendChild(d); 
            }); 
        }
    };

    const SelectionSystem = {
        select: (id) => {
            Core.state.selectedId=id; 
            document.querySelectorAll('.obj').forEach(o=>o.classList.remove('sel','rot-mode')); 
            
            const isApp = typeof id === 'string' && id.startsWith('app-');
            const realId = isApp ? id.substring(4) : id;
            const o = Core.state.elements[realId] || Core.state.elements[id]; 
            
            let visualId = realId;
            if(o && o.type === 'rigidbody' && o.vals && o.vals.parentId) { visualId = o.vals.parentId; }

            const el=$(visualId); 
            if(el && Core.state.elements[visualId]?.type !== 'rigidbody' && visualId !== 'main-obj'){
                el.classList.add('sel'); 
                if(mode==='rotate') el.classList.add('rot-mode'); 
                RenderSystem.renderObject(Core.state.elements[visualId]);
            }

            if(o && (o.type !== 'rigidbody' || o.script) && !isApp) { TabManager.add(realId); }
            
            RenderSystem.refreshHierarchy(); 
            UISystem.updInspector(o, isApp); 
        },
        deselect: () => {
            Core.state.selectedId=null; UI.input.value=""; UI.high.innerHTML=""; UI.input.disabled=true; UI.scriptName.innerText="Aucun script"; 
            if(monacoEditor) { monacoEditor.setValue(""); monacoEditor.updateOptions({ readOnly: true }); }
            ScriptSystem.updateStats(); 
            document.querySelectorAll('.obj').forEach(o=>o.classList.remove('sel')); 
            RenderSystem.refreshHierarchy(); 
            UI.insp.innerHTML='<div style="text-align:center;color:#6c7086;margin-top:50px;font-style:italic;">Aucune sélection</div>'; 
        }
    };

    const UISystem = {
        updInspector: (o, isApp = false) => {
            if(!o) return; 
            UI.insp.innerHTML='';

            if (isApp) {
                if(!o.app) o.app = { sprites: o.src ? [o.src] : [], activeIdx: 0, opacity: 1, tint: '#ffffff', modulate: '#ffffff', selfModulate: '#ffffff', ySort: false, textureFilter: 'pixelated', textureRepeat: 'no-repeat', lightMask: 1, visibilityLayer: 1, normalMap: '' };
                const infHead = document.createElement('div'); infHead.className='grp-title'; infHead.innerText='APPARENCE (SPRITES)'; infHead.style.color='var(--pk)'; UI.insp.appendChild(infHead);
                
                // On utilise plus du tout p-content générique mais les styles compacts Godot
                const appCont = document.createElement('div'); 
                
                const dropZone = document.createElement('div');
                dropZone.className = 'g-dropzone';
                dropZone.innerText = "Glisser une image ici";
                dropZone.ondragover = e => { e.preventDefault(); dropZone.style.borderColor = 'var(--pk)'; dropZone.style.color = 'var(--pk)'; };
                dropZone.ondragleave = e => { dropZone.style.borderColor = 'var(--com)'; dropZone.style.color = 'var(--com)'; };
                dropZone.ondrop = e => {
                    e.preventDefault(); dropZone.style.borderColor = 'var(--com)'; dropZone.style.color = 'var(--com)';
                    const assetKey = e.dataTransfer.getData('asset-key');
                    if(assetKey) {
                        o.app.sprites.push(assetKey);
                        if (o.app.sprites.length === 1) { o.app.activeIdx = 0; o.src = assetKey; }
                        Core.save(); UISystem.updInspector(o, true); RenderSystem.renderObject(o);
                    }
                };
                appCont.appendChild(dropZone);

                // Menu Pliable Liste des Sprites compact
                const spriteDetails = document.createElement('details'); spriteDetails.className = 'g-details'; spriteDetails.open = true;
                spriteDetails.innerHTML = `<summary>Sprites Actifs</summary><div class="g-content"></div>`;
                const spriteListCont = spriteDetails.querySelector('.g-content');

                o.app.sprites.forEach((sp, idx) => {
                    const r = document.createElement('div'); r.className='g-row';
                    const sThumb = Core.getAssetSrc(sp) || '';
                    r.innerHTML = `<span style="font-weight:800; width:10px; color:var(--pk); font-size:9px;">${idx}</span> 
                                   <div style="width:20px;height:20px;border:1px solid var(--cur);border-radius:2px;overflow:hidden;flex-shrink:0;"><img src="${sThumb}" style="width:100%;height:100%;object-fit:cover;"></div>
                                   <span style="flex:1; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size:9px; padding-left:4px;">${sp}</span> 
                                   <button class="btn-imp" style="background:var(--re); color:white; padding:0 4px; border-radius:3px; height:18px;">X</button>`;
                    r.querySelector('button').onclick = () => {
                        o.app.sprites.splice(idx, 1);
                        if (o.app.activeIdx >= o.app.sprites.length) o.app.activeIdx = Math.max(0, o.app.sprites.length - 1);
                        o.src = o.app.sprites[o.app.activeIdx] || '';
                        Core.save(); UISystem.updInspector(o, true); RenderSystem.renderObject(o);
                    };
                    spriteListCont.appendChild(r);
                });
                appCont.appendChild(spriteDetails);

                const actRow = document.createElement('div'); actRow.className='g-row';
                actRow.innerHTML = `<label>Sprite Index</label><input type="number" min="0" max="${Math.max(0, o.app.sprites.length-1)}" value="${o.app.activeIdx}">`;
                actRow.querySelector('input').oninput = e => {
                    const val = parseInt(e.target.value);
                    if (!isNaN(val) && val >= 0 && val < o.app.sprites.length) {
                        o.app.activeIdx = val;
                        o.src = o.app.sprites[val];
                        Core.save(); RenderSystem.renderObject(o);
                    }
                };
                appCont.appendChild(actRow);

                const opRow = document.createElement('div'); opRow.className='g-row';
                opRow.innerHTML = `<label>Opacity</label><input type="range" min="0" max="1" step="0.05" value="${o.app.opacity}"> <span style="font-size:9px;width:24px;text-align:right;">${o.app.opacity}</span>`;
                opRow.querySelector('input').oninput = e => {
                    o.app.opacity = parseFloat(e.target.value);
                    opRow.querySelector('span').innerText = o.app.opacity;
                    RenderSystem.renderObject(o); // Force un rafraichissement car updVis est desormais optimisé
                    Core.save();
                };
                appCont.appendChild(opRow);

                // --- OUTILS COMPACTS GODOT STYLE ---
                
                // VISIBILITY
                const visDetails = document.createElement('details'); visDetails.className = 'g-details'; visDetails.open = true;
                visDetails.innerHTML = `<summary>Visibility</summary><div class="g-content"></div>`;
                const visCont = visDetails.querySelector('.g-content');

                const modRow = document.createElement('div'); modRow.className = 'g-row';
                modRow.innerHTML = `<label>Modulate</label><input type="text" data-coloris value="${o.app.modulate || '#ffffff'}">`;
                modRow.querySelector('input').oninput = e => { o.app.modulate = e.target.value; Core.save(); RenderSystem.renderObject(o); };
                visCont.appendChild(modRow);

                const sModRow = document.createElement('div'); sModRow.className = 'g-row';
                sModRow.innerHTML = `<label>Self Modulate</label><input type="text" data-coloris value="${o.app.selfModulate || '#ffffff'}">`;
                sModRow.querySelector('input').oninput = e => { o.app.selfModulate = e.target.value; Core.save(); RenderSystem.renderObject(o); };
                visCont.appendChild(sModRow);
                appCont.appendChild(visDetails);

                // ORDERING
                const ordDetails = document.createElement('details'); ordDetails.className = 'g-details'; ordDetails.open = true;
                ordDetails.innerHTML = `<summary>Ordering</summary><div class="g-content"></div>`;
                const ordCont = ordDetails.querySelector('.g-content');

                const zRow = document.createElement('div'); zRow.className = 'g-row';
                zRow.innerHTML = `<label>Z Index</label><input type="number" value="${o.z || 1}">`;
                zRow.querySelector('input').oninput = e => { o.z = parseFloat(e.target.value); Core.save(); RenderSystem.updVis(o); };
                ordCont.appendChild(zRow);

                const ySortRow = document.createElement('div'); ySortRow.className = 'g-row';
                ySortRow.innerHTML = `<label>Y Sort Enabled</label><input type="checkbox" ${o.app.ySort ? 'checked' : ''}>`;
                ySortRow.querySelector('input').onchange = e => { o.app.ySort = e.target.checked; Core.save(); RenderSystem.updVis(o); };
                ordCont.appendChild(ySortRow);
                appCont.appendChild(ordDetails);

                // TEXTURE
                const texDetails = document.createElement('details'); texDetails.className = 'g-details'; texDetails.open = true;
                texDetails.innerHTML = `<summary>Texture</summary><div class="g-content"></div>`;
                const texCont = texDetails.querySelector('.g-content');

                const filterRow = document.createElement('div'); filterRow.className = 'g-row';
                filterRow.innerHTML = `<label>Filter</label><select><option value="pixelated" ${o.app.textureFilter==='pixelated'?'selected':''}>Nearest</option><option value="linear" ${o.app.textureFilter==='linear'?'selected':''}>Linear</option></select>`;
                filterRow.querySelector('select').onchange = e => { o.app.textureFilter = e.target.value; Core.save(); RenderSystem.renderObject(o); };
                texCont.appendChild(filterRow);

                const repeatRow = document.createElement('div'); repeatRow.className = 'g-row';
                repeatRow.innerHTML = `<label>Repeat</label><select><option value="no-repeat" ${o.app.textureRepeat==='no-repeat'?'selected':''}>No Repeat</option><option value="repeat" ${o.app.textureRepeat==='repeat'?'selected':''}>Repeat</option></select>`;
                repeatRow.querySelector('select').onchange = e => { o.app.textureRepeat = e.target.value; Core.save(); RenderSystem.renderObject(o); };
                texCont.appendChild(repeatRow);
                appCont.appendChild(texDetails);

                // LIGHTING
                const lightDetails = document.createElement('details'); lightDetails.className = 'g-details'; lightDetails.open = true;
                lightDetails.innerHTML = `<summary>Lighting</summary><div class="g-content"></div>`;
                const lightCont = lightDetails.querySelector('.g-content');

                const lmRow = document.createElement('div'); lmRow.className = 'g-row';
                lmRow.innerHTML = `<label>Light Mask</label><input type="number" value="${o.app.lightMask || 1}">`;
                lmRow.querySelector('input').oninput = e => { o.app.lightMask = parseInt(e.target.value); Core.save(); };
                lightCont.appendChild(lmRow);

                const vlRow = document.createElement('div'); vlRow.className = 'g-row';
                vlRow.innerHTML = `<label>Vis. Layer</label><input type="number" value="${o.app.visibilityLayer || 1}">`;
                vlRow.querySelector('input').oninput = e => { o.app.visibilityLayer = parseInt(e.target.value); Core.save(); };
                lightCont.appendChild(vlRow);

                const nmRow = document.createElement('div'); nmRow.className = 'g-row';
                nmRow.innerHTML = `<label>Normal Map</label><input type="text" placeholder="asset_..." value="${o.app.normalMap || ''}">`;
                nmRow.querySelector('input').oninput = e => { o.app.normalMap = e.target.value; Core.save(); };
                lightCont.appendChild(nmRow);
                appCont.appendChild(lightDetails);

                UI.insp.appendChild(appCont);

                const btnBack = document.createElement('button');
                btnBack.innerText = "Retour à l'Objet";
                btnBack.className = 'btn-imp';
                btnBack.style.width = '100%'; btnBack.style.marginTop = '10px';
                btnBack.style.padding = '8px';
                btnBack.onclick = () => SelectionSystem.select(o.id);
                UI.insp.appendChild(btnBack);

                setTimeout(() => { if(window.Coloris) window.Coloris({ el: '[data-coloris]' }); }, 50);

                return;
            }
    
            const mkInput = (prop, type='number', step=1) => {
                const i = document.createElement('input'); 
                i.type = type; 
                if(type==='text') i.value = o[prop];
                else { i.value = Math.round(o[prop]); i.step = step; }
                
                if (prop === 'name' && o.id === 'main-obj') i.disabled = true; // MainObject Fix
                
                i.oninput = e => { 
                    o[prop] = type==='number' ? parseFloat(e.target.value)||0 : e.target.value; 
                    if(prop==='name') { RenderSystem.refreshHierarchy(); if(TabManager.activeId===o.id) TabManager.render(); }
                    RenderSystem.updVis(o); Core.save(); 
                };
                return i;
            };
            const row = (lbl, el) => { const d = document.createElement('div'); d.className='row'; d.innerHTML=`<label>${lbl}</label>`; d.appendChild(el); return d; };
            const rowMulti = (lbl, el1, el2) => { const d = document.createElement('div'); d.className='row'; d.innerHTML=`<label>${lbl}</label><div style="display:flex;gap:6px;flex:1"></div>`; const c=d.querySelector('div'); el1.style.width='50%'; el2.style.width='50%'; c.append(el1,el2); return d; };
    
            if (o.type === 'rigidbody') {
                const infHead = document.createElement('div'); infHead.className='grp-title'; infHead.innerText='INFO CONFIG'; UI.insp.appendChild(infHead);
                const infCont = document.createElement('div'); infCont.className='p-content';
                const nameInp = mkInput('name', 'text'); nameInp.style.width='100%';
                infCont.appendChild(row('ID Interne', nameInp));
                UI.insp.appendChild(infCont);

                Core.plugins.forEach(p => {
                    if(p.editorUI) {
                        const d=document.createElement('div'); d.className='p-content';
                        p.editorUI(o, d); UI.insp.appendChild(d);
                    }
                });
                
                if(o.vals && o.vals.parentId) {
                     const btnBack = document.createElement('button');
                     btnBack.innerText = "Retour à l'Objet Parent";
                     btnBack.className = 'btn-imp';
                     btnBack.style.width = '100%'; btnBack.style.marginTop = '10px';
                     btnBack.onclick = () => SelectionSystem.select(o.vals.parentId);
                     UI.insp.appendChild(btnBack);
                }
                return; 
            }

            const infHead = document.createElement('div'); infHead.className='grp-title'; infHead.innerText='INFO'; UI.insp.appendChild(infHead);
            const infCont = document.createElement('div'); infCont.className='p-content';
            const nameInp = mkInput('name', 'text'); nameInp.style.width='100%';
            infCont.appendChild(row('Nom', nameInp));
            UI.insp.appendChild(infCont);
    
            const trHead = document.createElement('div'); trHead.className='grp-title'; trHead.innerText='TRANSFORM'; UI.insp.appendChild(trHead);
            const trCont = document.createElement('div'); trCont.className='p-content';
            trCont.appendChild(rowMulti('Pos X/Y', mkInput('x'), mkInput('y')));
            trCont.appendChild(rowMulti('Dim W/H', mkInput('w'), mkInput('h')));
            trCont.appendChild(rowMulti('Rot / Z', mkInput('r'), mkInput('z')));
            UI.insp.appendChild(trCont);
    
            const scHead = document.createElement('div'); scHead.className='grp-title'; scHead.innerText='VARIABLES'; UI.insp.appendChild(scHead);
            const scCont = document.createElement('div'); scCont.className='p-content'; scCont.id='det-script-content';
            UI.insp.appendChild(scCont);
            ScriptSystem.parseParams(o);
    
            Core.plugins.forEach(p => {
                    if(p.editorUI) {
                        const d=document.createElement('div'); d.className='p-content';
                        p.editorUI(o, d); UI.insp.appendChild(d);
                    }
            });
        }
    };

    const ScriptSystem = {
        updateStats: () => {
            const val=UI.input.value; UI.charCount.innerText=`${val.length} chars`;
            UI.lines.innerHTML=Array(val.split('\n').length).fill(0).map((_,i)=>i+1).join('<br>');
        },
        highlight: () => {
            let text = UI.input.value;
            text = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
            text = text.replace(/(\d*\.?\d+)/g, '<span class="token-num">$1</span>');
            text = text.replace(/(#[0-9a-fA-F]{6}|#[0-9a-fA-F]{3})(?![0-9a-fA-F])/g, (match) => `<span class="token-color" style="background-color:${match}; color:rgba(0,0,0,0.6);">${match}</span>`);
            if(text.endsWith("\n")) text += " "; UI.high.innerHTML = text;
            UI.high.scrollTop = UI.input.scrollTop; UI.high.scrollLeft = UI.input.scrollLeft;
        },
        parseParams: (o) => {
            if(!o||!o.script) return;
            const regex=/(?:var|let)\s+(\w+)\s*=\s*(?:(-?[\d\.]+)|"([^"]*)"|'([^']*)'|(true|false))/g; let match;
            const foundVars = {};
            while ((match=regex.exec(o.script))!==null) {
                const varName=match[1]; foundVars[varName] = true;
                if(o.vals[varName]===undefined) {
                    if(match[2]!==undefined) o.vals[varName]=parseFloat(match[2]); else if(match[3]!==undefined) o.vals[varName]=match[3]; else if(match[4]!==undefined) o.vals[varName]=match[4]; else if(match[5]!==undefined) o.vals[varName]=(match[5]==='true');
                }
            }
            const detPar = $('det-script-content');
            if(detPar) {
                const keys=Object.keys(o.vals).filter(k=>foundVars[k]); 
                if(keys.length) {
                    detPar.parentElement.style.display='block';
                    Array.from(detPar.children).forEach(child => { if(!keys.includes(child.dataset.key)) child.remove(); });
                    keys.forEach(k => {
                        let r = detPar.querySelector(`.row[data-key="${k}"]`);
                        if(!r) {
                            r = document.createElement('div'); r.className='row'; r.dataset.key=k;
                            const val=o.vals[k];
                            let html=''; 
                            if(typeof val==='number') html=`<input type="number" value="${val}" id="sc-${k}">`; 
                            else if(typeof val==='boolean') html=`<input type="checkbox" ${val?'checked':''} id="sc-${k}" style="width:auto;">`; 
                            else if(typeof val==='string' && /^#([0-9A-F]{3}){1,2}$/i.test(val)) html=`<input type="text" data-coloris value="${val}" id="sc-${k}">`;
                            else html=`<input type="text" value="${val}" id="sc-${k}">`;
                            r.innerHTML=`<label>${k}</label>${html}`; 
                            const inp=r.querySelector('input');
                            inp.oninput=inp.onchange=e=>{ if(inp.type==='checkbox') o.vals[k]=inp.checked; else if(inp.type==='number') o.vals[k]=parseFloat(e.target.value); else o.vals[k]=e.target.value; Core.save(); };
                            detPar.appendChild(r);
                        }
                    });
                    if(window.Coloris) Coloris({ el: '[data-coloris]' });
                } else if (UI.input.value.trim().length === 0) detPar.parentElement.style.display='none'; 
            }
        }
    };

    const AssetSystem = {
        renderIcon: (key, type) => {
            const d=document.createElement('div'); d.className='asset'; d.style.position='relative'; 
            let idxHtml=''; if(key.startsWith('asset_')) idxHtml=`<div style="position:absolute;bottom:0;right:0;background:#44475a;color:#bd93f9;font-size:9px;font-weight:bold;padding:1px 4px;z-index:99;pointer-events:none;border-top-left-radius:3px;opacity:0.9;">${key.split('_')[1]}</div>`;
            
            // FIX SUPPRESSION VIDEO: Uniquement la logique d'image classique.
            const cachedSrc = Core.getAssetSrc(key);
            let innerHtml = `<img src="${cachedSrc}" style="max-width:100%; max-height:100%; object-fit:cover; pointer-events:none;">`;
            
            d.innerHTML=`${idxHtml}${innerHtml}`; d.title=key;
            d.draggable=true; d.ondragstart=e=> { e.dataTransfer.setData('asset-key', key); e.dataTransfer.setData('type', 'asset'); }; $('assets').appendChild(d);
        },
        add: (src, type, originalName) => { 
            const keys=Object.keys(Core.state.assets); let maxId=-1;
            keys.forEach(k=>{ if(k.startsWith('asset_')) { const id=parseInt(k.split('_')[1]); if(!isNaN(id)&&id>maxId) maxId=id; } });
            const name=originalName.endsWith('.json')?originalName:`asset_${maxId+1}`; Core.registerAsset(name, src, type); AssetSystem.renderIcon(name, type); 
        }
    };

    const TabManager = {
        openIds:[], activeId:null,
        add: function(id) { if(!this.openIds.includes(id)) { this.openIds.push(id); this.render(); } this.activate(id); },
        close: function(id, e) {
            if(e) e.stopPropagation();
            this.openIds=this.openIds.filter(oid=>oid!==id);
            if(this.activeId===id) { this.activeId=this.openIds.length>0?this.openIds[this.openIds.length-1]:null; !this.activeId?SelectionSystem.deselect():SelectionSystem.select(this.activeId); }
            this.render();
        },
        activate: function(id) {
            this.activeId=id; this.render(); const o=Core.state.elements[id];
            if(o) { 
                UI.scriptName.innerText=o.name+".js"; 
                if(monacoEditor) {
                    if (monacoEditor.getValue() !== (o.script||"")) monacoEditor.setValue(o.script||"");
                    monacoEditor.updateOptions({ readOnly: false });
                }
                UI.input.value=o.script||""; UI.input.disabled=false; 
                ScriptSystem.updateStats(); if(!monacoEditor) ScriptSystem.highlight();
            }
            setTimeout(() => { const el = UI.tabBar.querySelector('.tab.active'); if(el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, 10);
        },
        render: function() {
            UI.tabBar.innerHTML='';
            this.openIds.forEach(id => {
                const o=Core.state.elements[id]; if(!o) return;
                const el=document.createElement('div'); el.className=`tab ${this.activeId===id?'active':''}`;
                el.innerHTML=`<span>${o.name}</span> <div class="tab-close"><i class="fas fa-times"></i></div>`;
                el.onclick=()=>{SelectionSystem.select(id);}; el.querySelector('.tab-close').onclick=(e)=>this.close(id, e);
                UI.tabBar.appendChild(el);
            });
        }
    };

    requestAnimationFrame(RenderSystem.loopFPS);
    
    UI.input.addEventListener('scroll', () => { UI.high.scrollTop = UI.input.scrollTop; UI.high.scrollLeft = UI.input.scrollLeft; UI.lines.scrollTop = UI.input.scrollTop; });
    UI.input.addEventListener('wheel', e => {
        if(e.ctrlKey) {
            e.preventDefault(); editorFontSize=Math.max(8, Math.min(30, editorFontSize+(e.deltaY<0?1:-1)));
            UI.input.style.fontSize=editorFontSize+'px'; UI.lines.style.fontSize=editorFontSize+'px'; UI.high.style.fontSize=editorFontSize+'px';
            UI.caret.style.height = (editorFontSize * 1.5) + 'px';
        }
    }, {passive:false});
    
    let parseTimer = null;
    UI.input.oninput = () => {
        ScriptSystem.updateStats(); ScriptSystem.highlight();
        if(TabManager.activeId) { 
            const el=Core.state.elements[TabManager.activeId]; 
            if(el) { el.script=UI.input.value; clearTimeout(parseTimer); parseTimer = setTimeout(() => { ScriptSystem.parseParams(el); Core.save(); }, 400); } 
        }
    };
    UI.input.addEventListener('keydown', e => { if (e.key==='Tab') { e.preventDefault(); document.execCommand('insertText', false, '    '); } });

    const assetP=$('asset-panel-container');
    $('imp').onchange=e=>Array.from(e.target.files).forEach(f=>{ const r=new FileReader(); r.onload=v=>AssetSystem.add(v.target.result,f.type,f.name); if(f.type==='application/json'||f.name.endsWith('.json')) r.readAsText(f); else r.readAsDataURL(f); });
    $('btn-import').onclick=()=>$('imp').click();
    assetP.ondragover=e=>{e.preventDefault(); assetP.style.borderColor='var(--pu)';}; assetP.ondragleave=()=>assetP.style.borderColor='var(--cur)';
    assetP.ondrop=e=>{ e.preventDefault(); assetP.style.borderColor='var(--cur)'; if(e.dataTransfer.files.length) $('imp').files=e.dataTransfer.files; Array.from(e.dataTransfer.files).forEach(f=>{ const r=new FileReader(); r.onload=v=>AssetSystem.add(v.target.result,f.type,f.name); if(f.type==='application/json'||f.name.endsWith('.json')) r.readAsText(f); else r.readAsDataURL(f); }); };
    
    UI.frame.ondragover=e=>e.preventDefault();
    UI.frame.ondrop=e=>{ 
        e.preventDefault(); const assetKey=e.dataTransfer.getData('asset-key');
        if(assetKey) {
            const vpRect=UI.vp.getBoundingClientRect(), x=(e.clientX-vpRect.left-pan.x)/Core.state.scene.zoom-50, y=(e.clientY-vpRect.top-pan.y)/Core.state.scene.zoom-50;
            RenderSystem.renderObject(Core.createElement(assetKey, x, y)); RenderSystem.refreshHierarchy(); 
        } 
    };

    $('ctx-menu-text').onmousedown=e=>e.stopPropagation(); 
    UI.input.oncontextmenu = e => { e.preventDefault(); UI.ctxText.style.display = 'block'; UI.ctxText.style.left = e.clientX + 'px'; UI.ctxText.style.top = e.clientY + 'px'; };
    $('ct-copy').onclick=()=>{ document.execCommand('copy'); UI.ctxText.style.display='none'; UI.input.focus(); };
    $('ct-cut').onclick=()=>{ document.execCommand('cut'); UI.ctxText.style.display='none'; UI.input.focus(); };
    $('ct-paste').onclick=async ()=>{ try { const txt = await navigator.clipboard.readText(); document.execCommand('insertText', false, txt); } catch(e){} UI.ctxText.style.display='none'; UI.input.focus(); };
    $('ct-all').onclick=()=>{ UI.input.select(); UI.ctxText.style.display='none'; UI.input.focus(); };
    $('ct-del').onclick=()=>{ document.execCommand('delete'); UI.ctxText.style.display='none'; UI.input.focus(); };

    // FIX: NOUVELLES ACTIONS DU MAIN OBJECT
    $('c-new-obj').onclick=()=>{ 
        const mo = Core.state.elements['main-obj'];
        RenderSystem.renderObject(Core.createElement('', mo.x + 50, mo.y + 50)); 
        RenderSystem.refreshHierarchy(); $('ctx-menu').style.display='none'; 
    };
    $('c-new-rb').onclick=()=>{ 
        const mo = Core.state.elements['main-obj'];
        const nObj = Core.createElement('', mo.x + 50, mo.y + 50);
        RenderSystem.renderObject(nObj);
        if(typeof WavePhysics !== 'undefined' && WavePhysics.createRigidBody) WavePhysics.createRigidBody(nObj.id);
        RenderSystem.refreshHierarchy(); $('ctx-menu').style.display='none'; 
    };
    $('c-image').onclick=()=>{ $('imp').click(); $('ctx-menu').style.display='none'; };

    // ACTIONS NORMALES
    $('c-ren').onclick=()=>{ if(Core.state.selectedId === 'main-obj') return; const o=Core.state.elements[Core.state.selectedId], n=prompt("Nom:", o.name); if(n) { Core.update(o.id,{name:n}); RenderSystem.refreshHierarchy(); UISystem.updInspector(o); TabManager.render(); } $('ctx-menu').style.display='none';};
    $('c-dup').onclick=()=>{ if(Core.state.selectedId === 'main-obj') return; RenderSystem.renderObject(Core.duplicateElement(Core.state.selectedId)); RenderSystem.refreshHierarchy(); $('ctx-menu').style.display='none';};
    $('c-del').onclick=()=>{ const id=Core.state.selectedId; if(id === 'main-obj') return; if(id) { TabManager.close(id); const el=$(id); if(el) el.remove(); Core.del(id); SelectionSystem.deselect(); } $('ctx-menu').style.display='none'; };
    $('c-script').onclick=()=>{ const o=Core.state.elements[Core.state.selectedId]; if(!o.script) o.script="// Script vide"; o.vals={}; Core.save(); SelectionSystem.select(o.id); $('ctx-menu').style.display='none'; };
    
    $('c-coll').onclick=()=>{ 
        const o=Core.state.elements[Core.state.selectedId];
        if(!o.collision) o.collision = { type:'box', x:0, y:0, w:o.w, h:o.h };
        Core.save();
        UISystem.updInspector(o); 
        RenderSystem.updVis(o);   
        $('ctx-menu').style.display='none'; 
    };

    $('c-rigid').onclick=()=>{
        const oId = Core.state.selectedId;
        if(oId && typeof WavePhysics !== 'undefined' && WavePhysics.createRigidBody) {
             const rb = WavePhysics.createRigidBody(oId);
             if(rb) {
                 RenderSystem.renderObject(rb);
                 RenderSystem.refreshHierarchy();
             }
        }
        $('ctx-menu').style.display='none';
    };

    $('btn-play').onclick = () => {
        if(!Core || !Core.Runtime) { alert("Core Runtime not loaded."); return; }
        const w=Core.state.scene.w, h=Core.state.scene.h;
        const win=window.open(URL.createObjectURL(new Blob([Core.Runtime.buildGameHTML(true)], {type:'text/html'})), '_blank', `width=${w},height=${h},top=${(screen.height-h)/2},left=${(screen.width-w)/2},resizable=no`);
        if(!win) alert("Pop-up bloqué.");
    };
    
    $('t-zoom-in').onclick=()=>RenderSystem.zoom(0.1); $('t-zoom-out').onclick=()=>RenderSystem.zoom(-0.1);
    UI.vp.addEventListener('wheel', e=>{if(e.ctrlKey||e.metaKey){e.preventDefault();RenderSystem.zoom(e.deltaY<0?0.1:-0.1);}}, {passive:false});
    
    const rs = (rid, pid, dir) => {
        $(rid).onmousedown = e => {
            e.preventDefault(); const sx=e.clientX, rect=$(pid).getBoundingClientRect(), w0=rect.width, h0=rect.height;
            const mv=em=>{ em.preventDefault(); if(dir==='h') $(pid).style.height=Math.max(100, Math.min(window.innerHeight-100, h0-(em.clientY-e.clientY)))+'px'; else { const d=dir==='w'?w0+(em.clientX-sx):w0-(em.clientX-sx); if(d>=150 && d<=310) $(pid).style.width=d+'px'; } };
            const up=()=>{ window.removeEventListener('mousemove', mv); window.removeEventListener('mouseup', up); };
            window.addEventListener('mousemove', mv); window.addEventListener('mouseup', up);
        };
    };
    rs('res-l','panel-left','w'); rs('res-r','panel-right','r'); rs('res-b','bot-panel','h');

    window.oncontextmenu=e=>{e.preventDefault(); return false;};
    document.onmousedown=e=>{ 
        if(!e.target.closest('#ctx-menu')) $('ctx-menu').style.display='none';
        if(!e.target.closest('#ctx-menu-text')) $('ctx-menu-text').style.display='none';
        if(!e.target.closest('#autocomplete-box')) UI.autoBox.style.display='none';
        if($('settings').style.display==='block' && !$('settings').contains(e.target) && !$('btn-set').contains(e.target)) $('settings').style.display='none';
    };
    window.addEventListener('keydown', e=>{ 
        if(e.target.tagName==='INPUT' && e.code==='Enter') { e.target.blur(); Core.save(); e.preventDefault(); return; }
        if(e.target.tagName==='TEXTAREA' && e.ctrlKey && e.code==='Enter') { Core.save(); e.preventDefault(); return; }
        if(e.target.tagName==='TEXTAREA'||e.target.tagName==='INPUT') return;
        if(e.code==='Delete'&&Core.state.selectedId) {
            if (Core.state.selectedId !== 'main-obj' && !Core.state.selectedId.startsWith('app-')) $('c-del').click(); // Bloque le raccourci Suppr.
        }
    });

    $('btn-set').onclick=e=>{ e.stopPropagation(); UI.cfg.w.value=Core.state.scene.w; UI.cfg.h.value=Core.state.scene.h; UI.cfg.bg.value=Core.state.scene.bg; $('settings').style.display=$('settings').style.display==='block'?'none':'block'; };
    $('settings').onmousedown=e=>e.stopPropagation();

    ['move','resize','rotate'].forEach(m=>$(`t-${m}`).onclick=()=>{ document.querySelectorAll('.btn-tool').forEach(b=>b.classList.remove('active')); $(`t-${m}`).classList.add('active'); mode=m; UI.vp.classList.toggle('tool-rot', m==='rotate'); if(Core.state.selectedId) RenderSystem.renderObject(Core.state.elements[Core.state.selectedId]); });

    UI.cfg.w.oninput=e=>{ Core.state.scene.w=parseInt(e.target.value); UI.frame.style.width=e.target.value+'px'; };
    UI.cfg.h.oninput=e=>{ Core.state.scene.h=parseInt(e.target.value); UI.frame.style.height=e.target.value+'px'; };
    UI.cfg.bg.oninput=UI.cfg.bg.onchange=e=>{ Core.state.scene.bg=e.target.value; document.documentElement.style.setProperty('--frame', Core.getLum(e.target.value)>=128?'#000000':'#ffffff'); };
    
    UI.vp.onmousedown=e=>{ 
        if([UI.vp,UI.cont,UI.frame].includes(e.target)) { 
            // FIX CONSERVATION SELECTION: On ne désélectionne plus l'objet si on clique sur le décor
            pan.on=true; pan.startX=e.clientX; pan.startY=e.clientY; pan.viewStartX=pan.x; pan.viewStartY=pan.y; UI.vp.style.cursor='grabbing';
        } 
    };
    window.onmouseup=()=>{ 
        if(drag.on) Core.save(); 
        pan.on=false; drag.on=false; UI.vp.style.cursor=''; Core.save(); 
    };
    window.onmousemove=e=>{
        if(pan.on) { pan.x=pan.viewStartX+(e.clientX-pan.startX); pan.y=pan.viewStartY+(e.clientY-pan.startY); RenderSystem.updScene(); return; }
        
        const z = Core.state.scene.zoom, contRect = UI.cont.getBoundingClientRect();
        
        if(drag.on && drag.id) {
            const worldMx=(e.clientX-contRect.left)/z, worldMy=(e.clientY-contRect.top)/z;
            const o=Core.state.elements[drag.id];
            if(drag.type==='move') { o.x=worldMx-drag.anchorX; o.y=worldMy-drag.anchorY; }
            else if(drag.type==='rotate') {
                const rect=$(o.id).getBoundingClientRect(), cx=rect.left+rect.width/2, cy=rect.top+rect.height/2;
                let deg=Math.atan2(e.clientY-cy, e.clientX-cx)*(180/Math.PI)+90; if(e.shiftKey) deg=Math.round(deg/15)*15; o.r=deg;
            } else {
                const dx=(e.clientX-drag.sx)/z, dy=(e.clientY-drag.sy)/z; let fDx=dx, fDy=dy;
                if(e.shiftKey) { if(drag.type.includes('e')||drag.type.includes('w')) fDy=fDx/drag.ratio; else if(drag.type.includes('s')||drag.type.includes('n')) fDx=fDy*drag.ratio; }
                if(drag.type.includes('e')) o.w=Math.max(10, drag.ow+fDx); if(drag.type.includes('s')) o.h=Math.max(10, drag.oh+fDy);
                if(drag.type.includes('w')) { const d=Math.min(fDx, drag.ow-10); o.w=drag.ow-d; o.x=drag.ox+d; }
                if(drag.type.includes('n')) { const d=Math.min(fDy, drag.oh-10); o.h=drag.oh-d; o.y=drag.oy+d; }
            }
            RenderSystem.updVis(o); UISystem.updInspector(o);
        }
    };

    UI.input.disabled=true; ScriptSystem.updateStats(); 
    RenderSystem.restoreAssets(); 
    Object.values(Core.state.elements).forEach(o=>RenderSystem.renderObject(o));
    UI.frame.style.width=Core.state.scene.w+'px'; UI.frame.style.height=Core.state.scene.h+'px';
    UI.cfg.w.value=Core.state.scene.w; UI.cfg.h.value=Core.state.scene.h; UI.cfg.bg.value=Core.state.scene.bg;
    RenderSystem.updScene(); RenderSystem.refreshHierarchy(); ScriptSystem.highlight();
    
    if(window.Coloris) {
        Coloris({ theme: 'polaroid', themeMode: 'light', alpha: false });
    }
});