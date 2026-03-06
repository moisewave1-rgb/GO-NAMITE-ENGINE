/** * CORE.JS - Wave Engine Logic & Runtime Generator
 * Responsabilité : Gestion des données, Sérialisation, Génération du jeu final.
 * Contrat : Ne manipule pas le DOM de l'éditeur directement.
 * OPTIMISATION : Intégration du moteur de rendu 'Raw WebGL' (Technique 1 Million Particles).
 */

const Core = {
    plugins: [],
    blobCache: {}, 
    registerPlugin: (plugin) => { 
        Core.plugins.push(plugin); 
        if(plugin.init) plugin.init(Core); 
    },
    
    state: { selectedId: null, elements: {}, assets: {}, spritesheets: {}, scene: { w: 800, h: 600, bg: '#ffffff', zoom: 0.5, panX:0, panY:0 }, mouseX: 0, mouseY: 0 },
    
    genId: () => { if(typeof crypto!=='undefined'&&crypto.randomUUID) return `obj-${crypto.randomUUID()}`; return `obj-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`; },
    getLum: (hex) => { const c=hex.substring(1), rgb=parseInt(c, 16); return 0.2126*((rgb>>16)&0xff)+0.7152*((rgb>>8)&0xff)+0.0722*(rgb&0xff); },
    getTransform: (o) => `translate3d(${o.x}px, ${o.y}px, 0) rotate(${o.r}deg)`,
    save: () => { /* Logique de sauvegarde automatique ou locale si nécessaire */ },

    load: () => {
        if(!Core.state.scene) Core.state.scene={ w:800, h:600, bg:'#ffffff', zoom:0.5 };
        if(!Core.state.spritesheets) Core.state.spritesheets={};

        // FIX: INJECTION SÉCURISÉE DU MAIN OBJECT
        if(Object.keys(Core.state.elements).length === 0 || !Core.state.elements['main-obj']) {
            Core.state.elements['main-obj'] = {
                id: 'main-obj', name: 'MainObject', type: 'default', src: '',
                x: 350, y: 250, w: 100, h: 100, r: 0, z: 1, 
                script: "// Script Principal (MainObject)\n// Cet objet est central et permanent.", 
                vals: {}, frame: {use:false,ix:0,iy:0,cols:1,rows:1}, collision: null, 
                app: { sprites: [], activeIdx: 0, opacity: 1, tint: '#ffffff', modulate: '#ffffff', selfModulate: '#ffffff', ySort: false, textureFilter: 'pixelated', textureRepeat: 'no-repeat', lightMask: 1, visibilityLayer: 1, normalMap: '' }
            };
        }

        if(Core.state.assets) {
            Object.keys(Core.state.assets).forEach(k => {
                const content=Core.state.assets[k];
                if(typeof content==='string' && (content.trim().startsWith('{')||k.endsWith('.json'))) {
                    try {
                        const json=JSON.parse(content);
                        if(json.frames && (json.meta || json.frames[Object.keys(json.frames)[0]].frame)) {
                            if(!Core.state.spritesheets[k]) {
                                let imgKey=null;
                                if(json.meta && json.meta.image) { const tName=json.meta.image; imgKey=Object.keys(Core.state.assets).find(ak=>ak===tName||ak.includes(tName.split('.')[0])); }
                                Core.state.spritesheets[k]={ json:json, image:imgKey||null, ready:!!imgKey };
                            }
                        }
                    } catch(e) {}
                }
            });
        }
    },

    registerAsset: (key, content, type) => { Core.state.assets[key]=content; if(type==='application/json'||key.endsWith('.json')) Core.load(); Core.save(); },
    
    getAssetSrc: (key) => {
        const src = Core.state.assets[key] || key;
        // FIX LAG : Seuil abaissé radicalement pour forcer l'usage du cache Blob allégé sur quasi toutes les images
        if(src && src.startsWith('data:') && src.length > 100) {
            if(!Core.blobCache[key]) {
                try {
                    const parts = src.split(','); const mime = parts[0].match(/:(.*?);/)[1]; const bstr = atob(parts[1]); const n = bstr.length; const u8arr = new Uint8Array(n); 
                    for(let i=0; i<n; i++) u8arr[i] = bstr.charCodeAt(i);
                    Core.blobCache[key] = URL.createObjectURL(new Blob([u8arr], {type: mime}));
                } catch(e) { return src; }
            }
            return Core.blobCache[key];
        }
        return src;
    },

    createElement(srcKey, x=100, y=100, type='default') {
        const id=this.genId(), count=Object.keys(this.state.elements).length+1;
        const obj={ id, name:`WaveObject_${count}`, type:type, src:srcKey, x, y, w:100, h:100, r:0, z:1, script:"", vals:{}, frame:{use:false,ix:0,iy:0,cols:1,rows:1}, collision: null, 
            app: { sprites: srcKey ? [srcKey] : [], activeIdx: 0, opacity: 1, tint: '#ffffff', modulate: '#ffffff', selfModulate: '#ffffff', ySort: false, textureFilter: 'pixelated', textureRepeat: 'no-repeat', lightMask: 1, visibilityLayer: 1, normalMap: '' } 
        };
        this.state.elements[id]=obj; this.save(); return obj;
    },

    duplicateElement(id) {
        if (id === 'main-obj') return null; // FIX: Interdiction absolue de dupliquer MainObject
        const o=this.state.elements[id]; if(!o) return null;
        const copy=JSON.parse(JSON.stringify(o)); Object.assign(copy, { id:this.genId(), name:`${o.name}_Copy`, x:o.x+20, y:o.y+20, z:o.z||1 });
        this.state.elements[copy.id]=copy; this.save(); return copy;
    },

    update(id, props) { if(this.state.elements[id]) { Object.assign(this.state.elements[id], props); this.save(); } },
    
    del(id) { 
        if (id === 'main-obj') return; // FIX: Interdiction absolue de supprimer MainObject
        if(this.state.elements[id]) { delete this.state.elements[id]; this.save(); } 
    }
};

/** CORE_SECONDARY - Runtime Generator (ULTIMATE OPTIMIZATION)
 * Utilise la technique "1 Million Particles" : Raw WebGL + Vertex Buffers + Point Sprites.
 */
if(typeof Core !== 'undefined') {
    Core.Runtime = {
        buildGameHTML: (isPreview = false) => {
            const s=Core.state.scene, dataStr=JSON.stringify(Core.state.elements).replace(/<\/script>/g, '<\\/script>');
            const assetsStr = isPreview ? "{}" : JSON.stringify(Core.state.assets).replace(/<\/script>/g, '<\\/script>');
            
            return `
            <!DOCTYPE html><html style="background-color:${s.bg}; overflow:hidden;"><head><title>Wave Game Ultra Runtime</title>
            <script src="https://cdn.jsdelivr.net/npm/gifler@0.1.0/gifler.min.js"></script>
            <style>
                html,body{margin:0;padding:0;overflow:hidden;background-color:${s.bg};width:100vw;height:100vh;user-select:none;font-family:'Courier New',monospace;}
                canvas{display:block;position:absolute;top:0;left:0;width:100%;height:100%;image-rendering:pixelated;}
                #ui-layer{position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none;z-index:10;}
                #fps{position:fixed;top:5px;right:5px;background:rgba(0,0,0,0.7);color:#50fa7b;padding:4px 8px;font-size:12px;border-radius:4px;z-index:99;font-weight:bold;}
                #loader{position:fixed;top:0;left:0;width:100%;height:100%;background:${s.bg};display:flex;justify-content:center;align-items:center;color:white;z-index:999;transition:opacity 0.5s;}
            </style>
            <script id="vs" type="x-shader/x-vertex">
                attribute vec2 a_pos;
                attribute vec2 a_size;
                attribute float a_rot;
                uniform vec2 u_res;
                uniform float u_time;
                varying float v_rot;
                varying vec2 v_size;
                void main() {
                    vec2 clip = (a_pos / u_res) * 2.0 - 1.0;
                    clip.y *= -1.0; 
                    gl_Position = vec4(clip, 0.0, 1.0);
                    float maxDim = max(a_size.x, a_size.y);
                    gl_PointSize = maxDim; 
                    v_rot = a_rot * 0.0174533; 
                    v_size = a_size;
                }
            </script>
            <script id="fs" type="x-shader/x-fragment">
                precision mediump float;
                uniform sampler2D u_tex;
                varying float v_rot;
                varying vec2 v_size;
                void main() {
                    float c = cos(v_rot);
                    float s = sin(v_rot);
                    vec2 uv = gl_PointCoord - 0.5;
                    vec2 pos = vec2(uv.x * c - uv.y * s, uv.x * s + uv.y * c);
                    float maxDim = max(v_size.x, v_size.y);
                    vec2 halfSize = (v_size / maxDim) * 0.5;
                    if(abs(pos.x) > halfSize.x || abs(pos.y) > halfSize.y) discard;
                    vec2 texUV = (pos / (halfSize * 2.0)) + 0.5;
                    vec4 color = texture2D(u_tex, texUV);
                    if(color.a < 0.1) discard;
                    gl_FragColor = color;
                }
            </script>
            </head>
            <body style="background-color:${s.bg}" oncontextmenu="return false;">
            <div id="loader">Chargement GPU...</div><div id="fps">FPS: 60</div><div id="ui-layer"></div>
            <canvas id="glCanvas"></canvas>
            <script>
                const elements=${dataStr}, ui=document.getElementById('ui-layer');
                let assets=${assetsStr};
                if (${isPreview} && window.opener && window.opener.Core) { assets = window.opener.Core.state.assets; }

                const canvas=document.getElementById('glCanvas');
                const gl=canvas.getContext('webgl', {alpha:false, antialias:false, depth:false, stencil:false, preserveDrawingBuffer:false});
                
                function mkShader(type, src){const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))console.error(gl.getShaderInfoLog(s));return s;}
                const prog=gl.createProgram();
                gl.attachShader(prog, mkShader(gl.VERTEX_SHADER, document.getElementById('vs').text));
                gl.attachShader(prog, mkShader(gl.FRAGMENT_SHADER, document.getElementById('fs').text));
                gl.linkProgram(prog); gl.useProgram(prog);
                
                const MAX_OBJ = 100000;
                const STRIDE = 5;
                const f32 = new Float32Array(MAX_OBJ * STRIDE);
                const buffer = gl.createBuffer();
                
                gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
                gl.bufferData(gl.ARRAY_BUFFER, f32.byteLength, gl.DYNAMIC_DRAW);
                
                const locPos = gl.getAttribLocation(prog, 'a_pos');
                const locSize = gl.getAttribLocation(prog, 'a_size');
                const locRot = gl.getAttribLocation(prog, 'a_rot');
                
                const BPE = f32.BYTES_PER_ELEMENT;
                
                gl.enableVertexAttribArray(locPos); gl.vertexAttribPointer(locPos, 2, gl.FLOAT, false, STRIDE*BPE, 0);
                gl.enableVertexAttribArray(locSize); gl.vertexAttribPointer(locSize, 2, gl.FLOAT, false, STRIDE*BPE, 2*BPE);
                gl.enableVertexAttribArray(locRot); gl.vertexAttribPointer(locRot, 1, gl.FLOAT, false, STRIDE*BPE, 4*BPE);
                
                const uRes = gl.getUniformLocation(prog, 'u_res');
                const uTime = gl.getUniformLocation(prog, 'u_time');
                
                const glTextures = {};
                const dynamicTextures = [];
                let loadedCount = 0;
                const assetKeys = Object.keys(assets).filter(k=>!k.endsWith('.json'));
                
                function loadTex(key) {
                    const src = assets[key];
                    const isGif = src.startsWith('data:image/gif');

                    if (isGif && typeof gifler !== 'undefined') {
                        const canvas = document.createElement('canvas');
                        gifler(src).animate(canvas).then(() => {
                            const t = gl.createTexture();
                            gl.bindTexture(gl.TEXTURE_2D, t);
                            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
                            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
                            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
                            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0,0,0,0]));
                            glTextures[key] = t;
                            dynamicTextures.push({ tex: t, el: canvas, lastTime: -1 });
                            loadedCount++;
                            if(loadedCount >= assetKeys.length) start();
                        }).catch(() => { loadedCount++; if(loadedCount >= assetKeys.length) start(); });
                    } else {
                        const img = new Image();
                        img.onload = () => {
                            const t = gl.createTexture();
                            gl.bindTexture(gl.TEXTURE_2D, t);
                            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
                            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
                            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
                            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
                            glTextures[key] = t;
                            loadedCount++;
                            if(loadedCount >= assetKeys.length) start();
                        };
                        img.onerror = () => { loadedCount++; if(loadedCount >= assetKeys.length) start(); };
                        img.src = src;
                    }
                }
                if(assetKeys.length>0) assetKeys.forEach(loadTex); else start();

                const obs = [];
                Object.values(elements).forEach(d => {
                    if(d.type === 'rigidbody' || d.id === 'main-obj') return;
                    let fn=null; if(d.script) try{fn=new Function('vals','keys','ui', d.script+'\\n return vals;');}catch(e){}
                    obs.push({ d: d, vals: {vx:0, vy:0, ...d.vals}, updateFn: fn, texKey: d.src });
                });

                let frame=0, lastT=0;
                const keys={};
                window.onkeydown=e=>keys[e.key]=true; window.onkeyup=e=>keys[e.key]=false;
                window.onresize=resize;
                
                function resize(){
                    canvas.width = window.innerWidth;
                    canvas.height = window.innerHeight;
                    gl.viewport(0, 0, canvas.width, canvas.height);
                    gl.uniform2f(uRes, canvas.width, canvas.height);
                }
                resize();

                function start() {
                    document.getElementById('loader').style.display='none';
                    requestAnimationFrame(loop);
                }

                function loop(ts) {
                    frame++;
                    if(ts-lastT>=1000){document.getElementById('fps').innerText='FPS: '+frame; frame=0; lastT=ts;}
                    
                    gl.clearColor(${parseInt(s.bg.slice(1,3),16)/255}, ${parseInt(s.bg.slice(3,5),16)/255}, ${parseInt(s.bg.slice(5,7),16)/255}, 1.0);
                    gl.clear(gl.COLOR_BUFFER_BIT);
                    gl.uniform1f(uTime, ts*0.001);

                    for(let i=0; i<dynamicTextures.length; i++) {
                        const dt = dynamicTextures[i];
                        gl.bindTexture(gl.TEXTURE_2D, dt.tex);
                        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, dt.el);
                    }

                    const batches = {};
                    
                    let ptr = 0;
                    for(let i=0; i<obs.length; i++) {
                        const o = obs[i];
                        
                        if(o.updateFn) {
                             try { o.updateFn(o.vals, keys, ui); } catch(e){}
                             if(o.vals.vx) o.d.x += o.vals.vx;
                             if(o.vals.vy) o.d.y += o.vals.vy;
                        }

                        const tKey = o.texKey || 'none';
                        if(!batches[tKey]) batches[tKey] = [];
                        batches[tKey].push(o);
                    }
                    
                    gl.enable(gl.BLEND);
                    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

                    for(const [key, list] of Object.entries(batches)) {
                        if(glTextures[key]) gl.bindTexture(gl.TEXTURE_2D, glTextures[key]);
                        else gl.bindTexture(gl.TEXTURE_2D, null);
                        
                        let idx = 0;
                        const count = list.length;
                        
                        for(let k=0; k<count; k++) {
                            const obj = list[k];
                            f32[idx++] = obj.d.x + (obj.d.w * 0.5);
                            f32[idx++] = obj.d.y + (obj.d.h * 0.5);
                            f32[idx++] = obj.d.w; 
                            f32[idx++] = obj.d.h;
                            f32[idx++] = obj.d.r;
                        }
                        
                        gl.bufferSubData(gl.ARRAY_BUFFER, 0, f32.subarray(0, idx));
                        gl.drawArrays(gl.POINTS, 0, count);
                    }
                    
                    requestAnimationFrame(loop);
                }
            </script></body></html>`;
        }
    };
}